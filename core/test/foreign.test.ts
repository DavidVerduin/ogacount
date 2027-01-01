import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { accessService } from '../application/access.ts';
import { unpack } from '../application/backup.ts';
import { backup } from '../application/contract.ts';
import { AccessError, ConflictError, NotFoundError, OutsideError } from '../application/errors.ts';
import { foreignService, sameSplit } from '../application/foreign.ts';
import { groupService } from '../application/groups.ts';
import type { Actor, Foreign, ForeignEntry } from '../application/ports.ts';
import { tell } from '../application/story.ts';
import { breakdown } from '../domain/expense.ts';
import { RuleError } from '../domain/rule.ts';
import { portion } from '../domain/split.ts';
import { memoryStore } from './memory.ts';

const G = 'grupo-importado-0000001', LINK = 'https://otra.example/piso', YO: Actor = { id: 'u:1', name: 'Ana', member: 'ana' };
const entry = (id: string, x: Partial<ForeignEntry> = {}): ForeignEntry => ({ id, kind: 'expense', title: `Gasto ${id}`, remarks: [], date: '2026-12-20', at: 5, payer: 'ana', amount: 1001, shares: [{ member: 'ana', amount: 501, weight: 1 }, { member: 'luis', amount: 500, weight: 1 }], ...x });
const piso = (entries: ForeignEntry[] = [entry('luz'), entry('agua', { payer: 'luis', date: '2026-12-22' }), entry('paga', { kind: 'transfer', payer: 'luis', amount: 300, shares: [{ member: 'ana', amount: 300, weight: 1 }] })]): Foreign => ({ title: 'Piso', currency: 'EUR', members: [{ id: 'ana', name: 'Ana', active: true }, { id: 'luis', name: 'Luis', active: true }], entries });

async function scene(first: Foreign | null = piso()) {
  const store = memoryStore(), at = { now: 1000 }, clock = { now: () => at.now }, seen: number[] = [], there = { now: first, asked: 0, down: false }; let n = 0;
  const access = accessService({ store, clock, ids: { next: () => `id-${++n}-aaaaaaaaaaaaaaaa` }, vault: { int: () => 0, digest: (t) => `#${t}`, hash: async (p) => p, verify: async (p, h) => p === h, sign: (_, t) => t }, policy: { importsPerHour: 50 } }), publisher = { changed: (_: string, seq: number) => void seen.push(seq) };
  const foreign = foreignService({ store, clock, publisher, access, source: { ref: (l) => /example\/(\w+)/.exec(l)?.[1] ?? null, read: async () => { there.asked++; if (there.down) throw new OutsideError('no contesta'); return there.now; } } }), app = groupService({ store, clock, calendar: { today: () => '2026-12-28' }, publisher });
  await access.ensureAdmin('ana', 'x'); const v = (await access.viewer((await access.login('o', null, { username: 'ana', password: 'x' })).token))!;
  const create = (id = G, change = 'imp') => foreign.create(v, { id, link: LINK, me: 'ana', change }), balance = async () => Object.fromEntries((await app.balances(G)).balances.map((b) => [b.member, b.amount])), alive = async () => (await app.read(G)).expenses.filter((e) => !e.deleted).map((e) => e.id).sort();
  return { store, access, foreign, app, v, there, at, seen, create, balance, alive, undo: (change: string, id = `u-${change}`) => app.execute(G, YO, { type: 'change.undo', id, change }) };
}

test('cada uno queda con el importe que tenía allí, y por partes siempre que se pueda', () => {
  const split = (amount: number, ...l: [string, number, number | null][]) => { const r = sameSplit({ id: 'x', amount, shares: l.map(([member, a, weight]) => ({ member, amount: a, weight })) }); return { modes: r.shares.map((s) => `${s.member} ${s.mode} ${s.value}`), got: Object.fromEntries([...portion(amount, r.shares, r.id).shares].filter(([, v]) => v)) }; };
  for (const extra of ['ana', 'luis', 'zoe']) { const r = split(100, ...(['ana', 'luis', 'zoe'] as const).map((m) => [m, m === extra ? 34 : 33, 1] as [string, number, number])); assert.equal(r.got[extra], 34, 'el céntimo suelto sigue siendo del mismo'); assert.deepEqual(r.modes, ['ana weight 1', 'luis weight 1', 'zoe weight 1']); }
  assert.deepEqual(split(5000, ['ana', 2000, null], ['luis', 1000, 1], ['zoe', 2000, 2]).modes, ['ana fixed 2000', 'luis weight 1', 'zoe weight 2']); assert.deepEqual(split(900, ['ana', 0, null], ['luis', 900, 1]).modes, ['luis weight 1'], 'quien no pone nada no participa');
  assert.deepEqual(split(1000, ['ana', 700, 1], ['luis', 300, 1]), { modes: ['ana fixed 700', 'luis fixed 300'], got: { ana: 700, luis: 300 } }, 'sus partes no dan esos importes: mandan los importes'); assert.deepEqual(split(100, ['ana', 52, 1], ['luis', 48, 1]).modes, ['ana fixed 52', 'luis fixed 48']); assert.deepEqual(split(1, ['ana', 0, 1], ['luis', 1, 1]).modes, ['ana weight 1', 'luis weight 1']);
});
test('con cualquier reparto, nadie cambia ni un céntimo', () => {
  fc.assert(fc.property(fc.integer({ min: 1, max: 500_000 }), fc.array(fc.integer({ min: 1, max: 9 }), { minLength: 1, maxLength: 8 }), fc.nat(), (amount, weights, who) => {
    // Como lo haría otra aplicación: hacia abajo, y los céntimos que sobran, a los siguientes desde uno cualquiera.
    const sum = weights.reduce((a, b) => a + b, 0), parts = weights.map((w) => Math.floor((amount * w) / sum)); let left = amount - parts.reduce((a, b) => a + b, 0); for (let i = who; left; i++, left--) parts[i % parts.length]!++;
    const shares = weights.map((weight, i) => ({ member: `m${i}`, amount: parts[i]!, weight })), r = sameSplit({ id: 'x', amount, shares }), got = portion(amount, r.shares, r.id); assert.equal(got.unassigned, 0); for (const s of shares) assert.equal(got.shares.get(s.member) ?? 0, s.amount);
  }), { numRuns: 500 });
});

test('lo que se pagó en otra moneda la conserva, con los importes que tenía cada uno allí', async () => {
  const shares = (...l: [string, number, number | null][]) => l.map(([member, amount, weight]) => ({ member, amount, weight })), local = (amount: number, ...parts: number[]) => ({ currency: 'JPY', amount, shares: parts });
  const t = await scene(piso([entry('ramen', { amount: 2905, shares: shares(['ana', 1452, 1], ['luis', 1453, 1]), local: local(5000, 2500, 2500) }), entry('tren', { amount: 1162, shares: shares(['ana', 581, null], ['luis', 581, null]), local: local(2000, 1000, 1000) }), entry('raro', { amount: 100, remarks: ['Hola'], shares: shares(['ana', 90, null], ['luis', 10, null]), local: local(200, 20, 180) }), entry('paga', { kind: 'transfer', payer: 'luis', amount: 300, shares: shares(['ana', 300, 1]) })]));
  await t.create(); const all = Object.fromEntries((await t.app.read(G)).expenses.map((e) => [e.id, e])); assert.deepEqual(await t.balance(), { ana: 1453 + 581 + 10 - 300, luis: -1453 - 581 - 10 + 300 });
  assert.deepEqual([all['ramen']!.exchange, all['ramen']!.items[0]!.amount, all['ramen']!.items[0]!.shares.map((s) => s.mode), all['ramen']!.note], [{ currency: 'JPY', from: 5000, to: 2905 }, 5000, ['weight', 'weight'], '']); assert.deepEqual(all['tren']!.items[0]!.shares.map((s) => s.value), [1000, 1000]);
  assert.deepEqual([all['raro']!.exchange, all['raro']!.items[0]!.amount, all['raro']!.note.replace(/\s/g, ' ')], [undefined, 100, 'Hola Importe original: 200 JPY'], 'si no daría lo mismo, se queda como estaba y el original va en la nota'); assert.equal(all['paga']!.exchange, undefined);
});
test('primero se enseña y no se guarda nada; al aceptar entra todo en un solo cambio', async () => {
  const t = await scene(), p = await t.foreign.preview(t.v, LINK);
  assert.deepEqual({ ...p, latest: p.latest.map((e) => e.id) }, { title: 'Piso', currency: 'EUR', group: null, members: [{ id: 'ana', name: 'Ana', balance: -301, fresh: true }, { id: 'luis', name: 'Luis', balance: 301, fresh: true }], expenses: 2, transfers: 1, spent: 2002, from: '2026-12-20', to: '2026-12-22', latest: ['agua', 'luz', 'paga'] }); assert.deepEqual((await t.access.myGroups(t.v)).groups, []);
  const lobby = await t.create(); assert.deepEqual([lobby.name, lobby.me, lobby.owner, lobby.imported], ['Piso', 'ana', true, true]); assert.equal(t.there.asked, 1, 'se guarda lo que se ha enseñado, sin volver a preguntar'); assert.deepEqual(await t.balance(), { ana: -301, luis: 301 });
  const { changes } = await t.app.history(G); assert.deepEqual(changes.map((c) => [c.id, c.type, c.seq, c.actor.name, c.batch]), [['imp', 'imported', 1, 'Ana', ['luz', 'agua', 'paga']]]); assert.deepEqual((await t.app.history(G, { expense: 'agua' })).changes.map((c) => c.id), ['imp'], 'cada gasto sabe de dónde vino'); assert.deepEqual((await t.app.history(G, { expense: 'otro' })).changes, []);
  assert.deepEqual(tell(changes[0]!, { members: [], expense: null, currency: 'EUR', day: (d) => d }), { head: 'Importados 3 gastos', details: [] }); assert.equal((await t.create()).id, G, 'el mismo envío repetido'); assert.equal((await t.app.read(G)).group.seq, 1);
});
test('se deshace entera, aunque alguien haya corregido un gasto, y se recupera igual', async () => {
  const t = await scene(); await t.create(); await t.app.execute(G, YO, { type: 'expense.edit', id: 'e1', expense: 'luz', changes: { title: 'Luz de diciembre' } }); await t.app.execute(G, YO, { type: 'expense.create', id: 'e2', expense: { id: 'mio', title: 'Pan', date: '2026-12-30', payers: [{ member: 'ana', amount: null }], items: [{ id: 'p', name: '', amount: 200 }] } });
  const r = await t.undo('imp'); assert.deepEqual(r.change!.batch, ['luz', 'agua', 'paga']); assert.equal(r.expense, null); assert.deepEqual(await t.alive(), ['mio']); assert.deepEqual(t.seen, [2, 3, 4]); await assert.rejects(t.undo('imp', 'otra'), /ya está deshecho/);
  assert.deepEqual(tell(r.change!, { members: [], expense: null, currency: 'EUR', day: (d) => d }).head, 'Deshecha la importación de 3 gastos'); const back = await t.undo('u-imp'); assert.equal(tell(back.change!, { members: [], expense: null, currency: 'EUR', day: (d) => d }).head, 'Recuperada la importación de 3 gastos'); assert.deepEqual(await t.alive(), ['agua', 'luz', 'mio', 'paga']); assert.equal((await t.app.read(G)).expenses.find((e) => e.id === 'luz')!.title, 'Luz de diciembre');
  await t.app.execute(G, YO, { type: 'expense.delete', id: 'e3', expense: 'luz' }); assert.deepEqual((await t.undo('imp', 'u2')).change!.batch, ['agua', 'paga'], 'solo los que seguían ahí');
});
test('volver a importar trae solo lo nuevo; lo borrado aquí no vuelve', async () => {
  const t = await scene(); await t.create(); await t.app.execute(G, YO, { type: 'expense.delete', id: 'd', expense: 'agua' }); const now = piso(); now.members.push({ id: 'zoe', name: 'Ana', active: true }, { id: 'eva', name: 'Eva', active: false }); now.entries.push(entry('gas', { payer: 'zoe', shares: [{ member: 'zoe', amount: 501, weight: 1 }, { member: 'luis', amount: 500, weight: 1 }] })); t.there.now = now;
  const again = await t.foreign.preview(t.v, LINK); assert.deepEqual(again.group, { id: G, name: 'Piso' }, 'sabe que ya lo tiene'); assert.deepEqual([again.expenses, again.transfers, again.latest.map((e) => e.id)], [1, 0, ['gas']]); assert.deepEqual(again.members.map((m) => [m.name, m.balance, m.fresh]), [['Ana', 200, false], ['Luis', -700, false], ['Ana (2)', 500, true]]); assert.deepEqual(await t.foreign.pending(t.v, G), again);
  const r = await t.foreign.bring(t.v, G, YO, 'imp2'); assert.deepEqual([r.change!.batch, r.group.members.map((m) => [m.name, m.active])], [['gas'], [['Ana', true], ['Luis', true], ['Ana (2)', true], ['Eva', false]]]); assert.deepEqual(tell(r.change!, { members: r.group.members, expense: null, currency: 'EUR', day: (d) => d }), { head: 'Importado 1 gasto', details: ['Personas nuevas: Ana (2) y Eva'] });
  assert.deepEqual((await t.foreign.bring(t.v, G, YO, 'imp2')).change, r.change, 'repetir el envío no hace nada'); await assert.rejects(t.foreign.bring(t.v, G, YO, 'd'), ConflictError); await assert.rejects(t.foreign.bring(t.v, G, YO, 'imp3'), /No hay nada nuevo/); assert.deepEqual(await t.alive(), ['gas', 'luz', 'paga']);
  const gone = await t.undo('imp2'); assert.deepEqual(gone.group.members.map((m) => m.active), [true, true, false, false], 'quien llegó con ella deja de participar'); assert.deepEqual(await t.alive(), ['luz', 'paga']); await t.undo('u-imp2'); assert.deepEqual(await t.alive(), ['gas', 'luz', 'paga']);
});
test('si algo falla no queda un grupo a medias', async () => {
  const t = await scene(), none = async () => assert.equal(await t.store.atomic((tx) => tx.group(G)), null); t.there.down = true; await assert.rejects(t.foreign.preview(t.v, LINK), OutsideError); await assert.rejects(t.create(), OutsideError); await none(); t.there.down = false;
  t.there.now = null; await assert.rejects(t.create(), NotFoundError); await assert.rejects(t.foreign.preview(t.v, 'https://otra'), /no es de un grupo de Tricount/);
  const fails = async (f: Foreign, why: RegExp) => { t.at.now += 3600_000; t.there.now = f; await assert.rejects(t.create(), (e) => e instanceof RuleError && why.test(e.message)); await none(); };
  await fails(piso([entry('a'), entry('b', { title: 'Cena', shares: [{ member: 'ana', amount: 1, weight: null }] })]), /«Cena», del 2026-12-20: las partes no suman/); await fails(piso([entry('b', { title: 'Cena', amount: 100, shares: [{ member: 'ana', amount: 101, weight: null }] })]), /«Cena»/); await fails({ ...piso(), currency: 'XAU' }, /moneda/); await fails({ ...piso(), members: [] }, /participar/);
  t.at.now += 3600_000; t.there.now = piso(); await assert.rejects(t.foreign.create(t.v, { id: G, link: LINK, me: 'nadie', change: 'c' }), /quién eres/); await none(); await assert.rejects(t.foreign.preview(null, LINK), AccessError);
});
test('lo que no cabe o no tiene sitio aquí queda en la nota', async () => {
  const long = 'x'.repeat(78) + '🍷🍷', t = await scene({ ...piso([entry('a', { title: long, remarks: ['Categoría: Ocio'] }), entry('b', { title: '  ' }), entry('c', { kind: 'income', title: '' })]), title: ' ' }); t.there.now!.members[1]!.name = '  '; await t.create(); const { group, expenses } = await t.app.read(G), by = (id: string) => expenses.find((e) => e.id === id)!;
  assert.equal(group.name, 'Grupo importado'); assert.equal(group.members[1]!.name, 'Sin nombre'); assert.equal(by('a').title, 'x'.repeat(78) + '…', 'sin partir el emoji'); assert.equal(by('a').note, `${long}\nCategoría: Ocio`); assert.equal(by('b').title, 'Gasto'); assert.equal(by('c').title, 'Ingreso'); assert.equal(breakdown(by('c')).net.get('luis'), 500, 'un ingreso se reparte al revés');
});
test('lo leído se olvida a los diez minutos, y no se acumula', async () => {
  const t = await scene(); await t.foreign.preview(t.v, LINK); t.at.now += 11 * 60_000; await t.create(); assert.equal(t.there.asked, 2); for (let i = 0; i < 6; i++) await t.foreign.preview(t.v, `https://otra.example/g${i}`); await t.foreign.create(t.v, { id: `${G}b`, link: 'https://otra.example/g5', me: 'ana', change: 'x' }); assert.equal(t.there.asked, 8); await t.foreign.create(t.v, { id: `${G}c`, link: 'https://otra.example/g0', me: 'ana', change: 'x' }); assert.equal(t.there.asked, 9, 'el más antiguo ya no estaba');
});
test('un grupo que no se ha importado, uno archivado y uno borrado', async () => {
  const t = await scene(); await t.create(); await t.access.createGroup(t.v, { id: `${G}z`, name: 'Otro', members: [{ id: 'ana', name: 'Ana' }], me: 'ana' }); await assert.rejects(t.foreign.pending(t.v, `${G}z`), NotFoundError); await assert.rejects(t.foreign.bring(t.v, `${G}z`, YO, 'x'), NotFoundError); assert.equal((await t.access.lobby(t.v, `${G}z`)).imported, false);
  t.there.now!.entries.push(entry('gas')); await t.app.execute(G, YO, { type: 'group.edit', id: 'ar', changes: { archived: true } }); await assert.rejects(t.foreign.bring(t.v, G, YO, 'x'), /archivado/); await t.access.deleteGroup(t.v, G); assert.equal((await t.foreign.preview(t.v, LINK)).group, null, 'si lo borró, puede importarlo otra vez');
  const empty = await scene(piso([])); await empty.create(); assert.deepEqual((await empty.app.history(G)).changes, [], 'un grupo sin gastos no deja un cambio vacío');
});
test('la copia de un grupo importado conserva su historial, y una manipulada no cuela', async () => {
  const t = await scene(); await t.create(); t.there.now!.members.push({ id: 'zoe', name: 'Zoe', active: true }); t.there.now!.entries.push(entry('gas')); await t.foreign.pending(t.v, G); await t.foreign.bring(t.v, G, YO, 'imp2'); await t.app.execute(G, YO, { type: 'expense.edit', id: 'e', expense: 'luz', changes: { title: 'Luz' } }); await t.undo('imp2'); await t.undo('u-imp2');
  const file = backup.parse(JSON.parse(JSON.stringify(await t.app.backup(G))), ''), ids = (f: typeof file) => unpack(f, `${G}x`).changes.map((c) => c.id), edit = (id: string, x: object) => ({ ...file, changes: file.changes.map((c) => (c.id === id ? { ...c, ...x } : c)) }); assert.ok(!JSON.stringify(file).includes('piso'), 'sin el enlace de origen');
  assert.deepEqual(unpack(file, `${G}x`).changes, file.changes); assert.deepEqual(ids(file), ['imp', 'imp2', 'e', 'u-imp2', 'u-u-imp2']);
  // En cuanto un cambio no cuadra, caen él y los anteriores de lo mismo: los gastos siguen ahí.
  assert.deepEqual(ids(edit('u-imp2', { batch: ['gas', 'inventado'] })), ['e', 'u-u-imp2']); assert.deepEqual(ids(edit('u-u-imp2', { edits: [] })), ['e']); assert.deepEqual(ids(edit('imp', { edits: [{ path: ['deleted'], before: false, after: true }] })), ['imp2', 'e', 'u-imp2', 'u-u-imp2']); assert.deepEqual(ids(edit('imp', { expense: 'luz' })), ['imp2', 'e', 'u-imp2', 'u-u-imp2']);
  assert.deepEqual(ids(edit('imp2', { edits: [{ path: ['deleted'], before: true, after: false }, { path: ['members', 'ana'], before: null, after: 'x' }] })), ['e', 'u-imp2', 'u-u-imp2']); assert.deepEqual(ids(edit('imp2', { edits: [{ path: ['deleted'], before: true, after: false }, { path: ['members', 'ana', 'name'], before: 5, after: 'Ana' }] })), ['e', 'u-imp2', 'u-u-imp2']);
});
