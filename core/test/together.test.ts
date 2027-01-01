import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { accessService } from '../application/access.ts';
import { groupContent, groupService } from '../application/groups.ts';
import type { Vault } from '../application/ports.ts';
import { tell } from '../application/story.ts';
import { balances, settle, sumOf } from '../domain/balance.ts';
import type { Expense } from '../domain/expense.ts';
import { together } from '../domain/group.ts';
import { expense as anyExpense, MEMBERS } from './arbitrary.ts';
import { memoryStore } from './memory.ts';
import { GROUP, scene } from './suite.ts';

const RUNS = Number(process.env['FC_RUNS'] ?? 2000), A = ['ana', 'luis'].map((id) => ({ id, unit: 'u' })), ALONE = [{ id: 'marta' }, { id: 'zoe', unit: null }];
const pay = (from: string, to: string, amount: number): Expense => ({ id: `p-${from}-${to}`, kind: 'transfer', title: 'Pago', date: '2026-12-27', note: '', payers: [{ member: from, amount: null }], items: [{ id: 'l', name: '', amount, shares: [{ member: to, mode: 'weight', value: 1 }] }], extras: [] });

test('quién paga con quién', () => {
  const l = [...A, ...ALONE]; assert.deepEqual(['ana', 'luis', 'marta', 'zoe', 'nadie'].map((id) => together(l, id)), [['ana', 'luis'], ['ana', 'luis'], ['marta'], ['zoe'], ['nadie']]); assert.equal(sumOf(new Map([['ana', 5], ['luis', -2]]), ['ana', 'luis', 'nadie']), 3);
});
test('lo que hay entre quienes pagan juntos no se propone, y hacia fuera cuentan como uno', () => {
  const b = new Map([['ana', -5000], ['luis', 5000], ['marta', 0]]); assert.equal(settle(b).length, 1); assert.deepEqual(settle(b, A), []);
  assert.deepEqual(settle(new Map([['luis', 2000], ['ana', -5000], ['marta', 3000]]), A), [{ from: 'ana', to: 'marta', amount: 3000 }], 'paga el primero de la lista'); assert.deepEqual(settle(new Map([['ana', 100], ['luis', 200], ['marta', -300]]), A), [{ from: 'marta', to: 'ana', amount: 300 }]);
});
test('propiedad: nunca un pago entre ellos, todos quedan en paz, y al separarse cada saldo es el de antes', () => {
  const units = fc.array(fc.constantFrom('a', 'b', null), { minLength: MEMBERS.length, maxLength: MEMBERS.length });
  fc.assert(fc.property(fc.array(anyExpense, { maxLength: 6 }), units, fc.nat(), (l, u, pick) => {
    const members = MEMBERS.map((id, i) => ({ id, unit: u[i] })), b = balances(l, MEMBERS), t = settle(b, members), same = (x: string, y: string) => together(members, x).includes(y); assert.ok(t.every((x) => x.amount > 0 && !same(x.from, x.to)));
    const after = balances([...l, ...t.map((x) => pay(x.from, x.to, x.amount))], MEMBERS); for (const m of MEMBERS) assert.equal(sumOf(after, together(members, m)) + 0, 0);
    assert.deepEqual(settle(b, members.map((m) => ({ ...m, unit: null }))), settle(b)); if (!t.length) return; const done = t[pick % t.length]!, next = balances([...l, pay(done.from, done.to, done.amount)], MEMBERS); assert.deepEqual(settle(next, members), t.filter((x) => x !== done), 'al hacer uno, los demás no cambian');
  }), { numRuns: RUNS / 2 });
});
test('unir y separar no toca los gastos, sale en el historial y se deshace', async () => {
  const t = await scene(memoryStore()); await t.dinner(); await t.run({ type: 'expense.everyone', expense: 'cena' }); const before = await t.app.read(GROUP), owed = await t.app.balances(GROUP); assert.equal(owed.transfers.length, 2);
  const set = (unit: string | null, ...ids: string[]) => t.run({ type: 'group.edit', changes: { members: ids.map((id) => ({ id, unit })) } }), said = (r: Awaited<ReturnType<typeof set>>) => { const { head, details } = tell(r.change!, { members: r.group.members, expense: null, currency: 'EUR', day: (d) => d }); return [head, ...details]; };
  const r = await set('u', 'luis', 'marta'); assert.deepEqual(said(r), ['Luis y Marta pagan juntos']); const joint = await t.app.balances(GROUP); assert.deepEqual(joint.balances, owed.balances, 'cada uno conserva el suyo'); assert.deepEqual(joint.transfers, [{ from: 'luis', to: 'ana', amount: owed.transfers.reduce((a, x) => a + x.amount, 0) }]); assert.deepEqual((await t.app.read(GROUP)).expenses, before.expenses);
  const apart = await set(null, 'luis', 'marta'); assert.deepEqual(said(apart), ['Luis y Marta pagan por separado']); assert.deepEqual(await t.app.balances(GROUP), owed); assert.equal((await set(null, 'luis')).change, null); await t.run({ type: 'change.undo', change: apart.change!.id }); assert.deepEqual(await t.app.balances(GROUP), joint);
  assert.deepEqual(said(await set('v', 'ana')), ['Cambio en el grupo', 'Ana: paga junto a otros']); assert.deepEqual(said(await t.run({ type: 'group.edit', changes: { members: [{ id: 'ana', unit: null }, { id: 'luis', unit: 'v' }] } })).slice(0, 2), ['Cambio en el grupo', 'Ana: paga por su cuenta']); assert.ok(groupContent((await t.app.read(GROUP)).group).members.every((m) => m.name));
});
test('en la lista de grupos sale el saldo de todos ellos, y con cada persona la deuda sale una sola vez', async () => {
  let n = 0; const store = memoryStore(), vault: Vault = { int: (max) => (n = (n * 31 + 7) % 9973) % max, digest: (t) => `#${t}`, hash: async (p) => `h:${p}`, verify: async (p, h) => h === `h:${p}`, sign: (k, t) => `${k}|${t}` }, app = accessService({ store, clock: { now: () => 1e12 }, ids: { next: () => `id-${++n}` }, vault }), groups = groupService({ store, clock: { now: () => 1e12 }, calendar: { today: () => '2026-12-28' }, publisher: { changed: () => undefined } });
  await app.ensureAdmin('Admin', 'clave-admin'); await app.setRegistration(true); const reg = async (name: string) => (await app.register('x', null, { username: name, displayName: name, password: 'clave-larga' })).token, as = (t: string) => app.viewer(t), [ana, luis, marta] = [await reg('ana'), await reg('luis'), await reg('marta')], ids = ['grupo-de-prueba-0000001', 'grupo-de-prueba-0000002'], run = (g: string, c: object) => groups.execute(g, { id: 'x', name: 'x', member: null }, { id: `c${++n}`, ...c } as never);
  for (const id of ids) {
    await app.createGroup(await as(ana), { id, name: id, members: ['ana', 'zoe', 'luis', 'marta'].map((m) => ({ id: m, name: m })), me: 'ana' }); const { password } = await app.invitation(await as(ana), id); for (const [t, m] of [[luis, 'luis'], [marta, 'marta']] as const) { await app.enter('x', await as(t), id, password); await app.choose(await as(t), id, m); }
    await run(id, { type: 'expense.create', expense: { id: 'e', title: 'Cena', date: '2026-12-27', payers: [{ member: 'ana', amount: null }], items: [{ id: 'l', name: '', amount: 4000 }] } });
  }
  const list = async (t: string) => (await app.myGroups(await as(t))).groups.map((g) => [g.balance, g.joint]), people = async (t: string) => (await app.people(await as(t))).people.map((p) => [p.name, ...p.groups.map((g) => g.amount)]); assert.deepEqual(await list(luis), [[-1000, false], [-1000, false]]); assert.deepEqual(await people(ana), [['luis', 1000, 1000], ['marta', 1000, 1000]]);
  for (const id of ids) await run(id, { type: 'group.edit', changes: { members: ['zoe', 'luis', 'marta'].map((m) => ({ id: m, unit: 'u' })) } });
  assert.deepEqual(await list(luis), [[-3000, true], [-3000, true]]); assert.deepEqual(await list(ana), [[3000, false], [3000, false]]); assert.deepEqual(await people(ana), [['luis', 3000, 3000], ['marta', 0, 0]], 'responde el primero con cuenta: Zoe no tiene'); assert.deepEqual(await people(marta), [['ana', -3000, -3000], ['luis', 0, 0]]);
});
