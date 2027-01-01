import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { accessService } from '../application/access.ts';
import { command } from '../application/contract.ts';
import { toCsv } from '../application/csv.ts';
import { groupService } from '../application/groups.ts';
import type { Vault } from '../application/ports.ts';
import { tell } from '../application/story.ts';
import { CATEGORIES, CATEGORY_IDS, categorizer, suggest, type Category } from '../domain/category.ts';
import type { Expense } from '../domain/expense.ts';
import { breakdown, inGroup, totalOf } from '../domain/expense.ts';
import { stats } from '../domain/stats.ts';
import { expense as anyExpense, MEMBERS } from './arbitrary.ts';
import { memoryStore } from './memory.ts';
import { GROUP, scene } from './suite.ts';

const RUNS = Number(process.env['FC_RUNS'] ?? 2000), sum = (l: Iterable<number>) => [...l].reduce((a, b) => a + b, 0);
const spend = (id: string, title: string, amount: number, x: Partial<Expense> = {}): Expense => ({ id, kind: 'expense', title, date: '2026-12-10', note: '', payers: [{ member: 'ana', amount: null }], items: [{ id: `${id}-l`, name: '', amount, shares: ['ana', 'luis'].map((member) => ({ member, mode: 'weight', value: 1 })) }], extras: [], ...x });

test('el nombre sugiere la categoría: manda la primera palabra que se reconoce, con o sin tildes y mayúsculas', () => {
  for (const [title, want] of [['Cena', 'eat'], ['CAÑAS', 'eat'], ['Cafés y churros', 'eat'], ['Hamburguesas', 'eat'], ['Mercadona', 'market'], ['La compra', 'market'], ['Pan', 'market'], ['Pantalla', null], ['Luz de diciembre', 'home'], ['Taxi al hotel', 'transport'], ['Hotel + taxi', 'travel'], ['Casa rural', 'travel'], ['Nochevieja', null], ['Entradas del museo', 'fun'], ['Regalo de Marta', 'shopping'], ['Farmacia', 'health'], ['Xyz', null], ['', null], ['🍷', null], ['constructor', null]] as const) assert.equal(suggest(title), want, title);
});
test('lo que se elige a mano manda, y se aprende para los que se llaman igual', () => {
  const all = [{ title: 'Cena', category: 'fun' as Category, seq: 2 }, { title: 'cena ', seq: 9 }, { title: 'CENA', category: 'travel' as Category, seq: 5 }, { title: 'Cosas', category: null, seq: 7 }], of = categorizer(all);
  assert.deepEqual(all.map(of), ['fun', 'travel', 'travel', 'other']); assert.equal(categorizer([...all].reverse())({ title: 'Cena' }), 'travel', 'vale la última que se eligió, venga en el orden que venga'); assert.equal(categorizer([])({ title: 'Cena' }), 'eat'); assert.equal(categorizer([{ title: 'Cena', category: 'other' }])({ title: 'Cena' }), 'other', '«Otros» también se puede elegir');
});
test('totales por categoría, por mes y por persona; los pagos no cuentan y lo que se ingresa resta', () => {
  const all = [spend('a', 'Cena', 3001), spend('b', 'Mercadona', 2000, { date: '2026-11-30', payers: [{ member: 'luis', amount: null }] }), spend('c', 'Cena de ayer', 999, { date: '2026-11-02' }), spend('d', 'Devolución de la cena', 500, { kind: 'income' }), spend('e', 'Pago', 9999, { kind: 'transfer' })], s = stats(all);
  assert.equal(s.total, 3001 + 2000 + 999 - 500); assert.deepEqual(s.categories.map((c) => [c.key, c.amount, c.expenses.map((e) => e.id).join('')]), [['eat', 3500, 'acd'], ['market', 2000, 'b']]); assert.deepEqual(s.months.map((m) => [m.key, m.amount]), [['2026-12', 2501], ['2026-11', 2999]]);
  assert.deepEqual(s.people.map((p) => [p.member, p.paid]), [['ana', 3500], ['luis', 2000]]); assert.equal(sum(s.people.map((p) => p.share)), s.total); assert.equal(s.unassigned, 0);
  const nov = stats(all, { month: '2026-11' }); assert.equal(nov.total, 2999); assert.deepEqual(nov.categories.map((c) => [c.key, c.amount]), [['market', 2000], ['eat', 999]]); assert.deepEqual(nov.months, s.months, 'los meses se siguen viendo todos'); assert.deepEqual(nov.people.map((p) => [p.member, p.paid]), [['luis', 2000], ['ana', 999]]);
  const luis = stats(all, { member: 'luis' }); assert.equal(luis.total, s.people.find((p) => p.member === 'luis')!.share); assert.deepEqual(luis.people, s.people); assert.deepEqual(stats(all, { member: 'zoe' }).categories, []); assert.deepEqual(stats([], {}), { total: 0, unassigned: 0, months: [], categories: [], people: [] });
});
test('las categorías, de mayor a menor y con empate siempre igual; los meses, del último al primero', () => {
  const on = (id: string, title: string, amount: number, month: string) => spend(id, title, amount, { date: `${month}-10` }), all = [on('a', 'Taxi', 100, '2026-11'), on('b', 'Farmacia', 300, '2027-01'), on('c', 'Cena', 200, '2025-12'), on('d', 'Ropa', 300, '2026-12'), on('e', 'Cine', 300, '2026-02')];
  for (const l of [all, [...all].reverse(), [all[2]!, all[4]!, all[0]!, all[3]!, all[1]!]]) { const s = stats(l); assert.deepEqual(s.categories.map((c) => c.key), ['fun', 'health', 'shopping', 'eat', 'transport']); assert.deepEqual(s.months.map((m) => m.key), ['2027-01', '2026-12', '2026-11', '2026-02', '2025-12']); }
});
test('lo que no es de nadie se dice aparte, y un gasto en otra moneda cuenta por lo que fue en la del grupo', () => {
  const s = stats([spend('a', 'Cena', 1000, { items: [{ id: 'x', name: 'Vino', amount: 1000, shares: [] }] }), spend('b', 'Ramen', 17_211, { exchange: { currency: 'JPY', from: 17_211, to: 10_000 } })]);
  assert.deepEqual([s.total, s.unassigned, sum(s.people.map((p) => p.share))], [11_000, 1000, 10_000]); assert.equal(s.people.find((p) => p.member === 'ana')!.paid, 11_000);
});
test('propiedad: todo cuadra al céntimo con la lista de gastos, se mire como se mire', () => {
  const when = fc.constantFrom('2026-10-01', '2026-11-15', '2026-12-31'), category = fc.constantFrom<(Category | null | undefined)[]>(...CATEGORY_IDS, null, undefined), yen = fc.constantFrom(null, { currency: 'JPY', from: 17_211, to: 10_000 });
  const one = fc.tuple(anyExpense, when, category, yen).map(([e, date, c, exchange]): Expense => ({ ...e, date, category: c, exchange })).filter((e) => totalOf(e) >= 0 && e.payers.every((p) => p.amount === null));
  fc.assert(fc.property(fc.array(one, { maxLength: 6 }), fc.constantFrom(null, '2026-11', '2026-12'), fc.constantFrom(null, ...MEMBERS), (l, month, member) => {
    const s = stats(l, { month, member }), seen = l.filter((e) => month === null || e.date.startsWith(month)), sign = (e: Expense) => (e.kind === 'income' ? -1 : 1), cost = (e: Expense) => sign(e) * (member === null ? breakdown(inGroup(e)).total : breakdown(inGroup(e)).shares.get(member) ?? 0);
    assert.equal(s.total, sum(seen.map(cost)) + 0); assert.equal(sum(s.categories.map((c) => c.amount)) + 0, s.total); for (const c of [...s.categories, ...s.months]) assert.equal(sum(c.expenses.map((e) => e.amount)) + 0, c.amount + 0);
    assert.equal(sum(s.months.map((m) => m.amount)) + 0, sum(l.map(cost)) + 0); const all = stats(l, { month }); assert.equal(sum(all.people.map((p) => p.share)) + all.unassigned, all.total); assert.equal(sum(all.people.map((p) => p.paid)) + 0, all.total);
  }), { numRuns: RUNS / 4 });
});
test('la categoría se guarda solo si se elige, sale en el historial, se deshace y va en la hoja de cálculo', async () => {
  const t = await scene(memoryStore()); await t.dinner(); assert.ok(!('category' in (await t.expense()))); const r = await t.run({ type: 'expense.edit', expense: 'cena', changes: { category: 'fun' } }); assert.equal(r.expense!.category, 'fun');
  const cast = async () => ({ ...(await t.app.read(GROUP)).group, expense: await t.expense(), day: (d: string) => d }), said = async (c: typeof r) => tell(c.change!, await cast()).details; assert.deepEqual(await said(r), ['Categoría: Ocio']);
  assert.equal((await t.run({ type: 'expense.edit', expense: 'cena', changes: { category: 'fun' } })).change, null, 'elegir la misma no es un cambio'); const row = async () => { const { group, expenses } = await t.app.read(GROUP); return toCsv(group, expenses).split('\r\n')[1]!; }; assert.match(await row(), /;Ocio;$/);
  assert.deepEqual(await said(await t.run({ type: 'change.undo', change: r.change!.id })), ['Categoría: la que sugiere el nombre']); assert.ok(!('category' in (await t.expense()))); assert.match(await row(), /;Bares y restaurantes;$/);
  await t.run({ type: 'expense.create', expense: { id: 'x', title: 'Cosas', date: '2026-12-28', category: 'health', payers: [{ member: 'ana', amount: null }], items: [{ id: 'x1', name: '', amount: 100 }] } }); assert.equal((await t.expense('x')).category, 'health'); await t.run({ type: 'expense.edit', expense: 'x', changes: { category: null } }); assert.equal((await t.expense('x')).category ?? null, null);
  assert.throws(() => command.parse({ id: 'c', type: 'expense.edit', expense: 'x', changes: { category: 'nada' } }, ''), /category/);
});

/** Ana y Luis, con cuenta, comparten dos grupos. En el segundo hay otro Luis que no es el mismo. */
async function neighbours() {
  let n = 0; const store = memoryStore(), vault: Vault = { int: (max) => (n = (n * 31 + 7) % 9973) % max, digest: (t) => `#${t}`, hash: async (p) => `h:${p}`, verify: async (p, h) => h === `h:${p}`, sign: (k, t) => `${k}|${t}` };
  const app = accessService({ store, clock: { now: () => 1e12 }, ids: { next: () => `id-${++n}` }, vault }), groups = groupService({ store, clock: { now: () => 1e12 }, calendar: { today: () => '2026-12-28' }, publisher: { changed: () => undefined } });
  await app.ensureAdmin('Admin', 'clave-admin'); await app.setRegistration(true); const as = (t: string | null) => app.viewer(t), reg = async (name: string) => (await app.register('x', null, { username: name, displayName: `Cuenta de ${name}`, password: 'clave-larga' })).token;
  const ana = await reg('ana'), luis = await reg('luis'), ids = ['grupo-de-prueba-0000001', 'grupo-de-prueba-0000002', 'grupo-de-prueba-0000003'] as const;
  for (const [i, id] of ids.entries()) await app.createGroup(await as(ana), { id, name: `Grupo ${i + 1}`, members: [{ id: 'ana', name: 'Ana' }, { id: 'luis', name: i === 1 ? 'Luisito' : 'Luis' }, { id: 'otro', name: 'Luis P.' }], me: 'ana', ...(i === 2 ? { currency: 'USD' } : {}) });
  const enter = async (token: string | null, id: string, member: string) => { const t = (await app.enter('x', await as(token), id, (await app.invitation(await as(ana), id)).password)).token ?? token; await app.choose(await as(t), id, member); return t!; };
  const pay = (group: string, id: string, payer: string, amount: number, people = ['ana', 'luis']) => groups.execute(group, { id: 'x', name: 'x', member: null }, { id: `c-${id}`, type: 'expense.create', expense: { id, title: 'Cena', date: '2026-12-27', payers: [{ member: payer, amount: null }], items: [{ id: `${id}-l`, name: '', amount, shares: people.map((member) => ({ member, mode: 'weight', value: 1 })) }] } });
  return { app, as, ana, luis, ids, enter, pay, of: async (t: string | null) => (await app.people(await as(t))).people.map((p) => [p.name, ...p.groups.map((g) => `${g.name} ${g.amount} ${g.currency}`)]) };
}
test('con cada persona se junta lo de todos los grupos que se comparten, y cada uno lo ve desde su lado', async () => {
  const s = await neighbours(), [a, b, c] = s.ids; await s.pay(a, 'e1', 'ana', 2000); await s.pay(b, 'e2', 'luis', 600); await s.pay(c, 'e3', 'ana', 500); assert.deepEqual(await s.of(s.ana), [], 'aún no ha entrado nadie');
  await s.enter(s.luis, a, 'luis'); assert.deepEqual(await s.of(s.ana), [], 'con un solo grupo no hay nada que juntar'); await s.enter(s.luis, b, 'luis'); assert.deepEqual(await s.of(s.ana), [['Luis', 'Grupo 1 1000 EUR', 'Grupo 2 -300 EUR']]); assert.deepEqual(await s.of(s.luis), [['Ana', 'Grupo 1 -1000 EUR', 'Grupo 2 300 EUR']]);
  await s.enter(s.luis, c, 'luis'); assert.deepEqual(await s.of(s.ana), [['Luis', 'Grupo 1 1000 EUR', 'Grupo 2 -300 EUR', 'Grupo 3 250 USD']]);
});
test('no se junta a nadie por llamarse igual, ni a un invitado, ni se ve un grupo ajeno, dejado o borrado', async () => {
  const s = await neighbours(), [a, b] = s.ids, eva = await s.app.register('x', null, { username: 'eva', displayName: 'Luis', password: 'clave-larga' }); await s.pay(a, 'e1', 'ana', 2000); await s.enter(s.luis, a, 'luis'); await s.enter(eva.token, b, 'luis'); const guest = await s.enter(null, a, 'otro'); await s.enter(guest, b, 'otro');
  assert.deepEqual(await s.of(s.ana), []); assert.deepEqual(await s.of(null), []); assert.deepEqual(await s.of(guest), [['Ana', 'Grupo 1 0 EUR', 'Grupo 2 0 EUR']], 'un invitado sí ve lo suyo');
  await s.enter(s.luis, b, 'otro'); assert.equal((await s.of(s.ana)).length, 1, 'con otro nombre, pero con su cuenta'); await s.app.leave(await s.as(s.luis), b); assert.deepEqual(await s.of(s.ana), []); assert.deepEqual(await s.of(s.luis), []);
  await s.enter(s.luis, b, 'ana'); assert.deepEqual(await s.of(s.ana), [], 'quien entra como yo no me debe nada'); await s.enter(s.luis, b, 'otro'); await s.app.deleteGroup(await s.as(s.ana), a); assert.deepEqual(await s.of(s.ana), []); assert.deepEqual(await s.of(s.luis), []);
});
test('cada categoría tiene nombre', () => { assert.equal(new Set(Object.values(CATEGORIES)).size, CATEGORY_IDS.length); assert.equal(CATEGORY_IDS.at(-1), 'other'); });
