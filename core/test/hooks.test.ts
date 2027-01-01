import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accessService } from '../application/access.ts';
import type { Command, HookEvent } from '../application/contract.ts';
import { AccessError, ForbiddenError, NotFoundError } from '../application/errors.ts';
import { groupService } from '../application/groups.ts';
import { hookService, MAX_HOOKS, waitAfter } from '../application/hooks.ts';
import type { Vault } from '../application/ports.ts';
import { RuleError } from '../domain/rule.ts';
import { memoryStore } from './memory.ts';

const G = 'grupo-de-prueba-0000001', H = 'grupo-de-prueba-0000002', URL = 'http://ogaspendio/aviso', HERE = '10.0.0.1';
/** Ana y Luis con cuenta en el mismo grupo, y otra aplicación que se puede apagar. */
async function scene() {
  let now = 1e12, n = 0; const store = memoryStore(), clock = { now: () => now }, ids = { next: () => `id-${++n}` }, lines: string[] = [], got: { url: string; signature: string; body: string }[] = [], other = { on: true, during: async () => {} };
  const vault: Vault = { int: (max) => (n = (n * 31 + 7) % 9973) % max, digest: (t) => `#${t}`, hash: async (p) => `h:${p}`, verify: async (p, h) => h === `h:${p}`, sign: (k, t) => `${k}|${t}` };
  const access = accessService({ store, clock, ids, vault }), groups = groupService({ store, clock, calendar: { today: () => '2026-12-28' }, publisher: { changed: () => {} } });
  const hooks = hookService({ store, clock, ids, vault, log: (x) => lines.push(x), courier: { allows: (u) => u.startsWith('http://ogaspendio'), send: async (url, signature, body) => { await other.during(); if (!other.on) throw new Error('apagada'); got.push({ url, signature, body }); } } });
  await access.ensureAdmin('admin', 'clave-admin'); await access.setRegistration(true); const reg = async (name: string) => (await access.register(HERE, null, { username: name, displayName: name, password: 'clave-larga' })).token, ana = await reg('ana'), luis = await reg('luis'), as = (t: string | null) => access.viewer(t);
  const make = async (id: string) => { await access.createGroup(await as(ana), { id, name: 'Piso', members: [{ id: 'ana', name: 'Ana' }, { id: 'luis', name: 'Luis' }], me: 'ana' }); await access.enter(HERE, await as(luis), id, (await access.invitation(await as(ana), id)).password); await access.choose(await as(luis), id, 'luis'); };
  await make(G); await make(H); const run = async (c: object, group = G) => groups.execute(group, await access.actor(await as(ana), group), { id: `c${++n}`, ...c } as Command);
  const spend = (id: string, amount: number, group = G) => run({ type: 'expense.create', expense: { id, title: 'Cena', date: '2026-12-27', payers: [{ member: 'ana', amount: null }], items: [{ id: `${id}-l`, name: '', amount }] } }, group);
  /** Lo que ha recibido la otra aplicación desde la última vez. */
  const received = async () => { await hooks.deliver(); return got.splice(0).map((x) => JSON.parse(x.body) as HookEvent); };
  const seqs = async () => (await store.atomic((tx) => tx.hooks()))[0]!.sent;
  return { store, access, hooks, as, ana, luis, run, spend, got, received, other, lines, seqs, wait: (ms: number) => { now += ms; } };
}
const shares = (l: HookEvent[]) => l.flatMap((e) => e.expenses.map((x) => [x.id, x.share, x.deleted]));

test('cada uno recibe su parte, no el total, y solo de los grupos elegidos y desde que lo pide', async () => {
  const s = await scene(); await s.spend('antes', 1000); const { secret } = await s.hooks.save(await s.as(s.luis), { name: 'Ogaspendio', url: URL, groups: [G] }); assert.deepEqual(await s.received(), []);
  await s.spend('cena', 3000); await s.spend('otro', 500, H); await s.hooks.deliver(); const [x] = s.got; assert.equal(s.got.length, 1); assert.equal(x!.url, URL);
  assert.equal(x!.signature, `t=1000000000,v1=${secret}|1000000000.${x!.body}`);
  assert.deepEqual(await s.received(), [{ group: { id: G, name: 'Piso', currency: 'EUR' }, me: 'luis', expenses: [{ id: 'cena', deleted: false, title: 'Cena', date: '2026-12-27', kind: 'expense', category: 'eat', credit: 0, share: 1500, net: -1500 }] }]); assert.deepEqual(await s.received(), [], 'lo confirmado no se repite');
  await s.run({ type: 'group.edit', changes: { name: 'Casa' } }); assert.deepEqual(await s.received(), [], 'no ha cambiado ningún gasto');
});
test('al cambiar o borrar se cuenta cómo ha quedado, una vez por gasto', async () => {
  const s = await scene(); await s.hooks.save(await s.as(s.luis), { name: 'Ogaspendio', url: URL, groups: [G] }); await s.spend('a', 1000); await s.spend('b', 600); await s.run({ type: 'expense.edit', expense: 'a', changes: { items: [{ id: 'a-l', amount: 2000 }] } });
  assert.deepEqual(shares(await s.received()), [['b', 300, false], ['a', 1000, false]]); await s.run({ type: 'expense.delete', expense: 'a' }); assert.deepEqual(shares(await s.received()), [['a', 0, true]]);
});
test('apagada no se pierde nada: se reintenta cada vez más despacio y al volver llega todo una vez', async () => {
  const s = await scene(); await s.hooks.save(await s.as(s.luis), { name: 'Ogaspendio', url: URL, groups: [G] }); s.other.on = false; let tries = 0; s.other.during = async () => { tries++; };
  await s.spend('a', 1000); await s.hooks.deliver(); assert.equal(tries, 1); const retry = async () => (await s.hooks.list(await s.as(s.luis))).hooks[0]!.retryAt; assert.equal(await retry(), 1e12 + 60_000);
  await s.spend('b', 600); await s.hooks.deliver(); assert.equal(tries, 1, 'todavía no toca'); s.wait(60_000); await s.hooks.deliver(); assert.equal(tries, 2); s.wait(60_000); await s.hooks.deliver(); assert.equal(tries, 2, 'el segundo intento espera el doble'); assert.deepEqual(s.lines, ['no se ha podido avisar: apagada'], 'una línea, no una por intento');
  s.other.on = true; s.wait(60_000); assert.deepEqual(shares(await s.received()), [['a', 500, false], ['b', 300, false]]); assert.equal(await retry(), null); assert.deepEqual([1, 2, 3, 6, 7, 50].map((n) => waitAfter(n) / 60_000), [1, 2, 4, 32, 60, 60]);
});
test('una importación entera es un solo cambio: se parte, y si se corta se repite sin dejar huecos', async () => {
  const s = await scene(); await s.hooks.save(await s.as(s.luis), { name: 'Ogaspendio', url: URL, groups: [G] }); await s.spend('uno', 1000);
  await s.store.atomic(async (tx) => { const g = (await tx.group(G))!, e = (await tx.expense(G, 'uno'))!; for (let i = 0; i < 250; i++) await tx.saveExpense(G, { ...e, id: `x${i}`, seq: g.seq + 1 }); await tx.saveGroup({ ...g, seq: g.seq + 1 }); });
  let n = 0; s.other.during = async () => { if (++n === 3) s.other.on = false; }; const first = await s.received(); assert.deepEqual(first.map((e) => e.expenses.length), [100, 100]); assert.deepEqual(await s.seqs(), { [G]: 1 }, 'solo el primero, que es un cambio aparte, está contado del todo');
  s.other.on = true; s.wait(60_000); const again = await s.received(); assert.deepEqual(again.map((e) => e.expenses.length), [100, 100, 50]); assert.deepEqual(await s.seqs(), { [G]: 2 }); assert.equal(new Set([...first, ...again].flatMap((e) => e.expenses.map((x) => x.id))).size, 251); assert.deepEqual(await s.received(), []);
});
test('lo que cambia mientras se envía sale después, y quitar el aviso a medias lo detiene', async () => {
  const s = await scene(), v = await s.as(s.luis), { id } = await s.hooks.save(v, { name: 'Ogaspendio', url: URL, groups: [G] }); await s.spend('a', 1000);
  s.other.during = async () => { s.other.during = async () => {}; await s.spend('b', 600); void s.hooks.deliver(); }; assert.deepEqual(shares(await s.received()), [['a', 500, false], ['b', 300, false]]);
  await s.spend('c', 200); s.other.during = async () => { s.other.during = async () => {}; await s.hooks.save(v, { name: 'Ogaspendio', url: URL, groups: [H] }); }; await s.received(); assert.deepEqual(await s.seqs(), { [H]: 0 }, 'el que se ha quitado no vuelve');
  await s.spend('d', 200, H); s.other.during = async () => { await s.hooks.remove(v, id); }; await s.received(); assert.deepEqual((await s.hooks.list(v)).hooks, []);
});
test('repetir la petición cambia los grupos, sin otro secreto ni perder por dónde iba', async () => {
  const s = await scene(), v = await s.as(s.luis), one = await s.hooks.save(v, { name: 'Ogaspendio', url: URL, groups: [G] }); await s.spend('a', 1000); await s.spend('z', 1000, H); assert.deepEqual(await s.hooks.save(v, { name: 'Ogaspendio', url: URL, groups: [G, H] }), one);
  assert.deepEqual((await s.hooks.list(v)).hooks, [{ id: one.id, name: 'Ogaspendio', url: URL, groups: [G, H], retryAt: null }]); assert.deepEqual(shares(await s.received()), [['a', 500, false]]); assert.deepEqual((await s.hooks.list(await s.as(s.ana))).hooks, [], 'cada uno ve los suyos');
});
test('solo a direcciones permitidas, de grupos en los que se está, y con un tope', async () => {
  const s = await scene(), v = await s.as(s.luis); await assert.rejects(s.hooks.save(v, { name: 'Ogaspendio', url: 'http://router/', groups: [G] }), (e) => e instanceof RuleError && /no ha permitido/.test(e.message)); await assert.rejects(s.hooks.save(v, { name: 'Ogaspendio', url: URL, groups: ['grupo-de-otra-gente-01'] }), AccessError); for (const f of [() => s.hooks.list(null), () => s.hooks.save(null, { name: 'Ogaspendio', url: URL, groups: [G] }), () => s.hooks.remove(null, 'x')]) await assert.rejects(f, AccessError);
  const { id } = await s.hooks.save(v, { name: 'Ogaspendio', url: URL, groups: [G] }); await assert.rejects(s.hooks.remove(await s.as(s.ana), id), NotFoundError); for (let i = 1; i < MAX_HOOKS; i++) await s.hooks.save(v, { name: 'Ogaspendio', url: `${URL}${i}`, groups: [G] }); await assert.rejects(s.hooks.save(v, { name: 'Ogaspendio', url: `${URL}x`, groups: [G] }), RuleError); await s.hooks.save(v, { name: 'Ogaspendio', url: URL, groups: [H] });
});
test('quien no está dentro, no ha dicho quién es o tiene la cuenta cerrada no recibe nada; si vuelve, le llega', async () => {
  const s = await scene(), v = await s.as(s.luis), admin = await s.as((await s.access.login(HERE, null, { username: 'admin', password: 'clave-admin' })).token); await s.hooks.save(v, { name: 'Ogaspendio', url: URL, groups: [G] }); await s.spend('a', 1000);
  await s.access.editUser(admin!, v!.user!.id, { disabled: true }); assert.deepEqual(await s.received(), []); await s.access.editUser(admin!, v!.user!.id, { disabled: false }); await s.access.deleteGroup(await s.as(s.ana), G); assert.deepEqual(await s.received(), []); await s.access.recoverGroup(await s.as(s.ana), G);
  await s.access.renewPassword(await s.as(s.ana), G, { closeSessions: true }); assert.deepEqual(await s.received(), []); const t = (await s.access.login(HERE, null, { username: 'luis', password: 'clave-larga' })).token; await s.access.enter(HERE, await s.as(t), G, (await s.access.invitation(await s.as(s.ana), G)).password); assert.deepEqual(shares(await s.received()), [['a', 500, false]]);
});

test('una llave actúa como su cuenta, se dice una vez y anulada deja de valer al momento', async () => {
  const s = await scene(), v = await s.as(s.luis), { id, key } = await s.access.addKey(v, { name: 'Hoja de gastos', write: false }), robot = await s.as(key); assert.equal(robot!.subject, v!.subject); assert.equal(robot!.key!.write, false); assert.equal((await s.access.myGroups(robot)).groups.length, 2); assert.equal(await s.access.allowed(key, G), true);
  assert.deepEqual((await s.access.keys(v)).keys, [{ id, name: 'Hoja de gastos', write: false, createdAt: 1e12, usedAt: 1e12 }]); assert.ok(!JSON.stringify(await s.access.keys(v)).includes(key)); s.wait(60_000); await s.as(key); assert.equal((await s.access.keys(v)).keys[0]!.usedAt, 1e12, 'no se escribe en cada petición'); s.wait(3600_000); await s.as(key); assert.equal((await s.access.keys(v)).keys[0]!.usedAt, 1e12 + 3660_000);
  await assert.rejects(s.access.dropKey(await s.as(s.ana), id), NotFoundError); assert.ok(await s.as(key)); await s.access.dropKey(v, id); assert.equal(await s.as(key), null); assert.equal(await s.access.allowed(key, G), false);
});
test('con una llave no se toca la cuenta ni se hacen otras llaves, aunque sea de escritura', async () => {
  const s = await scene(), v = await s.as(s.luis), robot = await s.as((await s.access.addKey(v, { name: 'x', write: true })).key), NEW = { id: 'grupo-de-prueba-0000009', name: 'x', members: [{ id: 'a', name: 'a' }], me: 'a' };
  for (const f of [() => s.access.keys(robot), () => s.access.addKey(robot, { name: 'y', write: true }), () => s.access.dropKey(robot, 'x'), () => s.access.update(HERE, robot, { displayName: 'z' }), () => s.access.createGroup(robot, NEW), async () => s.access.startImport(robot), async () => s.access.admin(robot)]) await assert.rejects(f, ForbiddenError);
  for (let i = 1; i < 20; i++) await s.access.addKey(v, { name: `${i}`, write: false }); await assert.rejects(s.access.addKey(v, { name: 'otra', write: false }), RuleError);
  const admin = await s.as((await s.access.login(HERE, null, { username: 'admin', password: 'clave-admin' })).token), key = (await s.access.addKey(await s.as(s.ana), { name: 'x', write: false })).key; await s.access.editUser(admin!, (await s.as(s.ana))!.user!.id, { disabled: true }); assert.equal(await s.as(key), null);
});
