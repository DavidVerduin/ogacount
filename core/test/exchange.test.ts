import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { unpack } from '../application/backup.ts';
import { backup } from '../application/contract.ts';
import { toCsv } from '../application/csv.ts';
import { OutsideError, TooManyError } from '../application/errors.ts';
import { rateService } from '../application/rates.ts';
import { atTheTime, tell } from '../application/story.ts';
import { balances, statement } from '../domain/balance.ts';
import { evaluate, press, toExpr } from '../domain/calc.ts';
import { convert, convertAll, fromQuote, quoteOf, quoteText, type Exchange } from '../domain/exchange.ts';
import { breakdown, checkExpense, inGroup, restate, totalOf, type Expense } from '../domain/expense.ts';
import { money } from '../domain/money.ts';
import { parseLine } from '../domain/receipt.ts';
import { expense as anyExpense, MEMBERS } from './arbitrary.ts';
import { memoryStore } from './memory.ts';
import { GROUP, scene } from './suite.ts';

const RUNS = Number(process.env['FC_RUNS'] ?? 2000), nb = (s: string) => s.replace(/[\u202f\u00a0]/g, ' '), YEN: Exchange = { currency: 'JPY', from: 17_211, to: 10_000 };
const ramen = (x: Partial<Expense> = {}): Expense => ({ id: 'r', kind: 'expense', title: 'Ramen', date: '2026-12-27', note: '', payers: [{ member: 'ana', amount: null }], items: [{ id: 'l', name: '', amount: 5000, shares: ['ana', 'luis', 'zoe'].map((member) => ({ member, mode: 'weight', value: 1 })) }], extras: [], exchange: YEN, ...x });
const sum = (l: Iterable<number>) => [...l].reduce((a, b) => a + b, 0);

test('cada moneda con sus decimales: el yen no tiene y el dinar tunecino tiene tres', () => {
  assert.deepEqual([money(5000, 'JPY'), money(12_345, 'TND'), money(-1250), money(1250, 'USD')].map(nb), ['5.000 JPY', '12,345 TND', '−12,50 €', '12,50 US$']);
  const type = (s: string, d: number) => [...s].reduce((e, k) => press(e, k, d), ''); assert.equal(type('12,5', 0), '125'); assert.equal(type('1,2345', 3), '1,234'); assert.equal(evaluate('1200+300', 0), 1500); assert.equal(evaluate('1000÷3', 0), 333); assert.equal(evaluate('3×1200', 0), 3600); assert.equal(evaluate('1,5×2', 3), 3000); assert.equal(evaluate('1,25', 3), 1250);
  assert.deepEqual([toExpr(5000, 0), toExpr(1250, 3), toExpr(1005, 3), toExpr(1205)], ['5000', '1,250', '1,005', '12,05']); assert.equal(parseLine('2 ramen 2400', 0)!.amount, 2400); assert.equal(parseLine('2x1.200 ramen', 0)!.amount, 2400); assert.equal(parseLine('té 1,5', 3)!.amount, 1500); assert.equal(parseLine('té 1,15')!.amount, 115);
});
test('convertir redondea al más cercano, y varios importes suman justo el total', () => {
  assert.equal(convert(5000, YEN), 2905); assert.equal(convert(-5000, YEN), -2905); assert.equal(convert(0, YEN), 0); assert.equal(convert(1, { from: 2, to: 1 }), 1); assert.equal(convert(-1, { from: 2, to: 1 }), -1); assert.equal(convert(1, { from: 3, to: 1 }), 0); assert.equal(convert(999_999_999, { from: 1, to: 1 }), 999_999_999);
  assert.deepEqual(convertAll([1, 1, 1], { from: 3, to: 100 }, 100), [34, 33, 33]); assert.deepEqual(convertAll([10, 25, -5], { from: 10, to: 1 }, 3), [1, 3, -1]); assert.deepEqual(convertAll([], YEN, 0), []);
  fc.assert(fc.property(fc.array(fc.integer({ min: -100_000, max: 1_000_000 }), { maxLength: 12 }), fc.integer({ min: 1, max: 1e9 }), fc.integer({ min: 1, max: 1e9 }), (l, from, to) => {
    const x = { from, to }, out = convertAll(l, x, convert(sum(l), x)); assert.equal(sum(out), convert(sum(l), x)); out.forEach((v, i) => assert.ok(Math.abs(v - (l[i]! * to) / from) <= 1 + 1e-6 * Math.abs(v), 'nadie se desvía más de una unidad'));
  }), { numRuns: RUNS });
});
test('el cambio se dice del lado que da un número mayor que uno', () => {
  assert.equal(nb(quoteText(YEN, 'EUR')), '1 € = 172,11 JPY'); assert.deepEqual(quoteOf({ currency: 'GBP', from: 8330, to: 10_000 }, 'EUR').one, 'GBP'); assert.equal(nb(quoteText({ currency: 'GBP', from: 8330, to: 10_000 }, 'EUR')), '1 GBP = 1,2005 €'); assert.equal(nb(quoteText({ currency: 'VND', from: 27_573, to: 100 }, 'EUR')), '1 € = 27.573 ₫');
  assert.deepEqual(fromQuote({ one: 'EUR', other: 'JPY', value: 172.11 }, 'EUR'), YEN); assert.deepEqual(fromQuote({ one: 'GBP', other: 'EUR', value: 1.2 }, 'EUR'), { currency: 'GBP', from: 5, to: 6 }); assert.deepEqual(fromQuote({ one: 'EUR', other: 'TND', value: 3.3284 }, 'EUR'), { currency: 'TND', from: 8321, to: 250 });
  fc.assert(fc.property(fc.integer({ min: 1_000_000, max: 30_000_000_000 }), fc.constantFrom('JPY', 'USD', 'TND'), fc.constantFrom('EUR', 'KRW'), fc.boolean(), (micro, a, home, flip) => { const value = micro / 1e6, q = flip ? { one: a, other: home, value } : { one: home, other: a, value }, x = fromQuote(q, home), back = quoteOf(x, home); assert.equal(x.currency, a); if (value > 1) assert.equal(back.one, q.one); assert.ok(Math.abs(back.value - value) < 1e-5 * value); }), { numRuns: RUNS });
});
test('en la moneda del grupo, el mismo gasto: cuadra al céntimo y cada uno conserva su parte', () => {
  // Encontrado de noche: a la línea le faltan 2 por repartir y el descuento, al redondear, deja el total a cero. No está repartido entero, y al convertirlo aparece el céntimo.
  const lucky = ramen({ payers: [{ member: 'ana', amount: null }], items: [{ id: 'l', name: '', amount: 5, shares: [{ member: 'ana', mode: 'fixed', value: 3 }] }], extras: [{ id: 'd', kind: 'discount', amount: 4, shares: null }, { id: 'p', kind: 'tip', amount: 1, shares: [{ member: 'ana', mode: 'weight', value: 1 }] }], exchange: { currency: 'JPY', from: 1, to: 2 } }), was = breakdown({ ...lucky, exchange: null }), now = breakdown(inGroup(lucky));
  assert.deepEqual([was.unassigned, was.items.get('l')!.unassigned, now.unassigned, sum(now.net.values())], [0, 2, 1, 0]);
  const e = inGroup(ramen()), b = breakdown(e); assert.deepEqual([b.total, sum(b.shares.values()), sum(b.net.values()), e.exchange], [2905, 2905, 0, null]); assert.equal(inGroup(ramen({ exchange: null })).items[0]!.amount, 5000); const dust = ramen({ payers: [{ member: 'ana', amount: 20 }], items: [{ ...ramen().items[0]!, amount: 20 }], exchange: { currency: 'VND', from: 27_573, to: 100 } }); assert.deepEqual([...balances([dust], MEMBERS).values()].filter((v) => v), [], 'menos de un céntimo no rompe las cuentas');
  const crumbs = breakdown(inGroup(ramen({ items: [{ ...ramen().items[0]!, amount: 1, shares: [{ member: 'zoe', mode: 'weight', value: 1 }] }], extras: [1, 2].map((amount) => ({ id: `t${amount}`, kind: 'tip' as const, amount, shares: null })), exchange: { currency: 'JPY', from: 3, to: 1 } }))); assert.deepEqual([crumbs.total, crumbs.unassigned, crumbs.shares.get('zoe')], [1, 0, 1], 'si las líneas se quedan en nada, la propina sigue siendo de quien tomó algo');
  const mixed = inGroup(ramen({ payers: [{ member: 'ana', amount: 3001 }, { member: 'luis', amount: 1999 }], items: [{ id: 'a', name: 'A', amount: 3000, shares: [{ member: 'ana', mode: 'fixed', value: 1000 }, { member: 'luis', mode: 'fixed', value: 2000 }] }, { id: 'b', name: 'B', amount: 2500, shares: [{ member: 'zoe', mode: 'weight', value: 1 }] }], extras: [{ id: 'd', kind: 'discount', amount: 500, shares: null }] })), m = breakdown(mixed);
  assert.deepEqual([m.total, m.paid, m.unassigned], [2905, 2905, 0]); assert.equal(sum(mixed.items[0]!.shares.map((s) => s.value)), mixed.items[0]!.amount, 'lo repartido entero lo sigue estando'); assert.equal(mixed.extras[0]!.amount, 291);
  fc.assert(fc.property(anyExpense.filter((x) => totalOf(x) >= 0), fc.integer({ min: 1, max: 1e7 }), fc.integer({ min: 1, max: 1e7 }), (x, from, to) => {
    const own = { ...x, exchange: { currency: 'JPY', from, to } }, c = inGroup(own), a = breakdown(x), g = breakdown(c), whole = [...a.items.values(), ...a.extras.values()].every((p) => !p.unassigned) && x.items.every((i) => i.shares.length); assert.equal(g.total, convert(a.total, own.exchange)); assert.equal(sum(g.shares.values()) + g.unassigned, g.total); assert.equal(sum(g.net.values()), 0); if (whole) assert.equal(g.unassigned, 0, 'repartido entero, sigue entero');
    assert.equal(g.paid, x.payers.some((p) => p.amount === null) ? g.total : convert(a.paid, own.exchange)); const all = balances([own, x], MEMBERS), lines = MEMBERS.map((k) => sum(statement([own, x], k).map((l) => l.net))); assert.deepEqual(lines, MEMBERS.map((k) => all.get(k)));
  }), { numRuns: RUNS });
});
test('lo que no se puede guardar se explica', () => {
  const here = new Set(['ana', 'luis', 'zoe']), bad = (x: Partial<Expense>, why: RegExp, home = 'EUR') => assert.throws(() => checkExpense(ramen(x), here, home), why); checkExpense(ramen(), here, 'EUR');
  bad({ exchange: { ...YEN, currency: 'XXX' } }, /no está disponible/); bad({}, /ya está en la moneda/, 'JPY'); for (const x of [{ from: 0 }, { to: 0 }, { from: 1.5 }, { to: 2e15 }]) bad({ exchange: { ...YEN, ...x } }, /a cuánto está/); bad({ exchange: { currency: 'USD', from: 1, to: 1e9 } }, /demasiado grande/);
  bad({ kind: 'transfer', items: [{ id: 'l', name: '', amount: 5000, shares: [{ member: 'luis', mode: 'weight', value: 1 }] }] }, /moneda del grupo/); bad({ items: [{ id: 'l', name: '', amount: 500, shares: [{ member: 'ana', mode: 'fixed', value: 600 }] }] }, /600.JPY/);
});
test('cambiar de moneda conserva los números: «1200» que eran yenes sigue siendo 1200', () => {
  const euros = ramen({ exchange: null, payers: [{ member: 'ana', amount: 120_000 }], items: [{ id: 'l', name: '', amount: 120_000, shares: [{ member: 'ana', mode: 'fixed', value: 20_000 }, { member: 'luis', mode: 'weight', value: 20_000 }] }], extras: [{ id: 'p', kind: 'tip', amount: 1000, shares: [{ member: 'ana', mode: 'fixed', value: 1000 }] }, { id: 'q', kind: 'tip', amount: 1000, shares: null }] }), yen = restate(euros, 'EUR', YEN);
  assert.deepEqual([yen.items[0]!.amount, yen.items[0]!.shares.map((s) => s.value), yen.payers[0]!.amount, yen.extras.map((x) => [x.amount, x.shares?.[0]!.value])], [1200, [200, 20_000], 1200, [[10, 10], [10, undefined]]]); assert.deepEqual(restate(yen, 'EUR', null), euros); assert.deepEqual(restate(euros, 'EUR', { currency: 'USD', from: 1, to: 1 }).items, euros.items); assert.equal(restate(ramen(), 'EUR', YEN).payers[0]!.amount, null);
});

async function trip() {
  const t = await scene(memoryStore()), item = { id: 'l', name: '', amount: 5000 }, pay = [{ member: 'ana', amount: null }]; await t.run({ type: 'expense.create', expense: { id: 'ramen', title: 'Ramen', date: '2026-12-27', payers: pay, items: [item], exchange: YEN } });
  const last = async () => { const { changes: [c] } = await t.app.history(GROUP, { limit: 1 }), { group, expenses } = await t.app.read(GROUP), s = tell(c!, { members: group.members, expense: expenses.find((e) => e.id === c!.expense) ?? null, currency: 'EUR', day: (d) => d }); return [s.head, ...s.details].map(nb); }, owes = async () => (await t.app.balances(GROUP)).balances.map((b) => b.amount);
  /** En qué moneda estaba el gasto en cada cambio, del más reciente al más antiguo. */
  const all = async () => { const { changes } = await t.app.history(GROUP), e = await t.expense('ramen'); return changes.filter((c) => c.expense).map((c, i, l) => nb(money(c === l[0] ? e.items[0]!.amount : 5000, atTheTime(e, c, l.slice(0, i)).exchange?.currency))); };
  return { ...t, last, owes, all };
}
test('los saldos usan el cambio guardado, y solo cambian si alguien lo corrige', async () => {
  const t = await trip(); assert.deepEqual(await t.last(), ['Gasto nuevo: «Ramen»', '5.000 JPY, pagó Ana']); const before = await t.owes(); assert.equal(before[0], 2905 - Number((await t.app.statement(GROUP, 'ana')).lines[0]!.share)); assert.equal(sum(before), 0);
  await t.run({ type: 'expense.edit', expense: 'ramen', changes: { exchange: { currency: 'JPY', from: 5000, to: 3000 } } }); assert.deepEqual(await t.last(), ['Cambio en «Ramen»', 'Moneda: JPY, a 1 € = 166,6667 JPY (antes, JPY, a 1 € = 172,11 JPY)']); assert.deepEqual(await t.owes(), [2000, -1000, -1000]); const edit = (await t.app.history(GROUP, { limit: 1 })).changes[0]!.id;
  await t.run({ type: 'change.undo', change: edit }); assert.deepEqual(await t.owes(), before); await t.run({ type: 'expense.edit', expense: 'ramen', changes: { exchange: null } }); const now = await t.expense('ramen'); assert.equal(now.items[0]!.amount, 500_000); assert.deepEqual((await t.last()).slice(1), ['Moneda: la del grupo', 'Importe: 5.000,00 € (antes, 5.000 JPY)']);
  assert.deepEqual(await t.all(), ['5.000,00 €', '5.000 JPY', '5.000 JPY', '5.000 JPY'], 'cada cambio, en la moneda que tenía entonces');
  await t.run({ type: 'expense.edit', expense: 'ramen', changes: { title: 'Cena' } }); await t.run({ type: 'expense.edit', expense: 'ramen', changes: { exchange: YEN, items: [{ id: 'l', amount: 900 }] } }); assert.equal((await t.expense('ramen')).items[0]!.amount, 900, 'lo que se escribe a la vez manda');
});
test('deshacer un alta en otra moneda y recuperarla la deja igual; sin otra moneda, el gasto no lleva el dato', async () => {
  const t = await trip(), was = await t.expense('ramen'), made = (await t.app.history(GROUP)).changes[0]!.id; await t.run({ type: 'change.undo', change: made }); await t.run({ type: 'expense.restore', expense: 'ramen' }); assert.deepEqual({ ...(await t.expense('ramen')), seq: 0 }, { ...was, seq: 0 }); await t.dinner(); assert.equal('exchange' in (await t.expense('cena')), false);
});
test('la copia y la hoja de cálculo llevan el importe original', async () => {
  const t = await trip(); await t.dinner(); await t.run({ type: 'expense.edit', expense: 'ramen', changes: { exchange: { currency: 'JPY', from: 5000, to: 3000 } } }); const file = backup.parse(JSON.parse(JSON.stringify(await t.app.backup(GROUP))), ''), x = unpack(file, 'grupo-copiado-000000001'); assert.deepEqual(x.expenses.map((e) => e.exchange?.currency), [undefined, 'JPY']); assert.equal(x.changes.length, 3, 'con todo su historial');
  const { group, expenses } = await t.app.read(GROUP), rows = toCsv(group, expenses).split('\r\n'); assert.match(rows[0]!, /;Importe original;Moneda original;Categoría;Nota$/); assert.ok(rows.some((r) => r.startsWith('27/12/2026;Gasto;Ramen;30,00;EUR;0,00;30,00;') && r.endsWith(';5000;JPY;Bares y restaurantes;'))); assert.ok(rows.some((r) => r.includes('Cena') && r.endsWith(';;;Bares y restaurantes;')));
});

/** Un servicio de cambio de mentira. */
function rates(perHour?: number) {
  const s = { asked: [] as string[], down: false, now: 0, today: '2027-01-01', table: { EUR: 1, JPY: 172.11, USD: 1.0585, GBP: 0.833, TND: 3.3284 } as Record<string, number> };
  const app = rateService({ clock: { now: () => s.now }, calendar: { today: () => s.today }, source: { on: async (d) => { s.asked.push(d); if (s.down) throw new OutsideError('sin red'); return { rates: s.table }; } }, ...(perHour ? { perHour } : {}) }); return { s, on: app.on };
}
test('el cambio del día: se pregunta una vez por día, y uno que no ha llegado vale como hoy', async () => {
  const { s, on } = rates(); assert.deepEqual(await on('JPY', 'EUR', '2026-12-30'), { exchange: YEN, date: '2026-12-30' }); assert.equal(nb(quoteText((await on('GBP', 'EUR', '2026-12-30')).exchange, 'EUR')), '1 GBP = 1,2005 €'); assert.equal(nb(quoteText((await on('JPY', 'USD', '2026-12-30')).exchange, 'USD')), '1 US$ = 162,5980 JPY'.replace('5980', '598')); assert.equal(nb(quoteText((await on('EUR', 'JPY', '2026-12-30')).exchange, 'JPY')), '1 € = 172,11 JPY'); assert.deepEqual(s.asked, ['2026-12-30']);
  assert.equal((await on('JPY', 'EUR', '2027-05-01')).date, '2027-01-01'); await on('JPY', 'EUR', '2027-01-01'); assert.equal(s.asked.length, 2); s.now = 3600_000; await on('JPY', 'EUR', '2027-01-01'); assert.equal(s.asked.length, 3, 'el de hoy puede cambiar durante el día'); await on('JPY', 'EUR', '2026-12-30'); assert.equal(s.asked.length, 3, 'el de un día pasado, no');
});
test('si no se sabe el cambio se dice, y no se insiste sin límite', async () => {
  const { s, on } = rates(3); await assert.rejects(on('ARS', 'EUR', '2026-12-30'), /Escríbelo a mano/); await assert.rejects(on('JPY', 'ARS', '2026-12-30'), OutsideError); await assert.rejects(on('EUR', 'EUR', '2026-12-30'), /moneda del grupo/); await assert.rejects(on('JPY', 'EUR', '2026-02-30'), /fecha/); s.down = true; await assert.rejects(on('JPY', 'EUR', '2026-12-29'), /sin red/); s.down = false; await on('JPY', 'EUR', '2026-12-29'); await assert.rejects(on('JPY', 'EUR', '2026-12-28'), TooManyError); await on('JPY', 'EUR', '2026-12-29');
  const many = rates(1000); for (let i = 0; i < 61; i++) await many.on('JPY', 'EUR', `2026-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`); await many.on('JPY', 'EUR', '2026-01-02'); assert.equal(many.s.asked.length, 61); await many.on('JPY', 'EUR', '2026-01-01'); assert.equal(many.s.asked.length, 62, 'solo se recuerdan los últimos');
});
