import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { account, balances, settle, statement } from '../domain/balance.ts';
import { daysIn, isDate } from '../domain/dates.ts';
import type { Expense } from '../domain/expense.ts';
import { lineName, parseLine, unitsOf } from '../domain/receipt.ts';
import { expense, MEMBERS } from './arbitrary.ts';

const RUNS = Number(process.env['FC_RUNS'] ?? 2000), sum = (l: Iterable<number>) => [...l].reduce((a, b) => a + b, 0);
const pay = (from: string, to: string, amount: number): Expense => ({ id: `p-${from}-${to}`, kind: 'transfer', title: 'Pago', date: '2026-12-27', note: '', payers: [{ member: from, amount: null }], items: [{ id: 'l', name: '', amount, shares: [{ member: to, mode: 'weight', value: 1 }] }], extras: [] });

test('los saldos suman cero y cada uno se explica gasto a gasto', () => {
  fc.assert(fc.property(fc.array(expense, { maxLength: 8 }), (l) => {
    const b = balances(l, MEMBERS); assert.equal(sum(b.values()), 0); assert.deepEqual([...b.keys()], MEMBERS);
    for (const m of MEMBERS) { const s = statement(l, m); assert.equal(sum(s.map((x) => x.net)), b.get(m)); for (const x of s) assert.equal(x.credit - x.share, x.net); const a = account(l, m); assert.equal(a.balance, b.get(m)); assert.equal(a.paid - a.pending - a.share + a.sent - a.received, a.balance); }
  }), { numRuns: RUNS / 4 });
});
test('un ingreso también se explica: quien lo cobra debe a los demás', () => {
  const e: Expense = { id: 'i', kind: 'income', title: 'Fianza', date: '2026-12-27', note: '', payers: [{ member: 'ana', amount: null }], items: [{ id: 'l', name: '', amount: 1000, shares: [{ member: 'ana', mode: 'weight', value: 1 }, { member: 'luis', mode: 'weight', value: 1 }] }], extras: [] };
  assert.deepEqual(statement([e], 'ana'), [{ expense: 'i', credit: -1000, share: -500, net: -500, pending: 0 }]); assert.deepEqual(statement([e], 'luis'), [{ expense: 'i', credit: 0, share: -500, net: 500, pending: 0 }]);
  assert.deepEqual(statement([{ ...e, kind: 'expense' }], 'ana'), [{ expense: 'i', credit: 1000, share: 500, net: 500, pending: 0 }]); assert.deepEqual(statement([e], 'zoe'), []);
});
test('la cuenta de alguien separa gastos, pagos y lo que pagó y aún no es de nadie', () => {
  const one = (member: string) => [{ member, mode: 'weight' as const, value: 1 }], cena: Expense = { id: 'c', kind: 'expense', title: 'Cena', date: '2026-12-27', note: '', payers: [{ member: 'ana', amount: 2500 }], items: [{ id: 'a', name: 'Vino', amount: 1000, shares: one('luis') }, { id: 'b', name: 'Pan', amount: 600, shares: one('ana') }, { id: 'd', name: 'Agua', amount: 400, shares: [] }], extras: [] }, l = [cena, pay('luis', 'ana', 700), pay('ana', 'marta', 50)];
  assert.deepEqual(statement(l, 'ana')[0], { expense: 'c', credit: 1600, share: 600, net: 1000, pending: 900 }, 'faltan 4,00 sin asignar y 5,00 sin anotar'); assert.deepEqual(account(l, 'ana'), { paid: 2500, pending: 900, share: 600, sent: 50, received: 700, balance: 350 });
  assert.deepEqual(account(l, 'luis'), { paid: 0, pending: 0, share: 1000, sent: 700, received: 0, balance: -300 }); assert.deepEqual(account(l, 'zoe'), { paid: 0, pending: 0, share: 0, sent: 0, received: 0, balance: 0 }); assert.equal(statement([{ ...cena, kind: 'income' }], 'ana')[0]!.pending, -900);
});
test('liquidar deja a todos en paz, con pocos pagos', () => {
  fc.assert(fc.property(fc.array(expense, { maxLength: 6 }), (l) => {
    const b = balances(l, MEMBERS), t = settle(b); assert.ok(t.length < MEMBERS.length); assert.ok(t.every((x) => x.amount > 0 && x.from !== x.to));
    const after = balances([...l, ...t.map((x) => pay(x.from, x.to, x.amount))], MEMBERS); assert.ok([...after.values()].every((v) => v === 0));
  }), { numRuns: RUNS / 4 });
});
test('al hacer un pago sugerido, los demás no cambian', () => {
  fc.assert(fc.property(fc.array(fc.integer({ min: -90_000, max: 90_000 }), { minLength: 1, maxLength: 9 }), fc.nat(), (l, pick) => {
    const b = new Map([...l, -sum(l)].map((v, i) => [`m${i}`, v])), t = settle(b); if (!t.length) return;
    const done = t[pick % t.length]!, next = new Map(b); next.set(done.from, b.get(done.from)! + done.amount); next.set(done.to, b.get(done.to)! - done.amount);
    assert.deepEqual(settle(next), t.filter((x) => x !== done));
  }), { numRuns: RUNS });
});
test('un pago a medias deja la diferencia, y quien ya no está sigue contando', () => {
  assert.deepEqual(settle(new Map([['ana', 1000], ['luis', -1000]])), [{ from: 'luis', to: 'ana', amount: 1000 }]);
  assert.deepEqual(settle(balances([pay('ana', 'luis', 1000), pay('luis', 'ana', 400)], ['ana', 'luis'])), [{ from: 'luis', to: 'ana', amount: 600 }]);
  assert.deepEqual([...balances([pay('ana', 'viejo', 5)], ['ana'])], [['ana', 5], ['viejo', -5]]); assert.deepEqual(settle(new Map()), []);
  assert.deepEqual(settle(new Map([['ana', 5]])), []); assert.deepEqual(settle(new Map([['ana', -5]])), []);
});
test('fechas', () => {
  for (const d of ['2026-12-31', '2024-02-29', '2000-02-29', '1970-01-01', '2026-04-30']) assert.ok(isDate(d), d);
  for (const d of ['2026-02-29', '1900-02-29', '2100-02-29', '2026-13-01', '2026-00-10', '2026-04-31', '2026-01-00', '2026-1-1', 'x2026-01-01', '2026-01-01x', '1969-12-31', 20260101, null]) assert.ok(!isDate(d), String(d));
  assert.deepEqual(Array.from({ length: 12 }, (_, i) => daysIn(2026, i + 1)), [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]);
});
test('un renglón de texto se convierte en línea', () => {
  const ok: [string, string, number, number][] = [
    ['3 cañas 7,50', 'cañas', 3, 750], ['3x2,50 cañas', 'cañas', 3, 750], ['2 x 1.234,50 € Sofá', 'Sofá', 2, 246900], ['Croquetas 9', 'Croquetas', 1, 900], ['Pan....... 1.2 €', 'Pan', 1, 120], ['  Agua   con gas  2,30€ ', 'Agua con gas', 1, 230],
    ['Oferta 2ª unidad -1,20', 'Oferta 2ª unidad', 1, -120], ['Oferta −0,5', 'Oferta', 1, -50], ['7up 2,00', '7up', 1, 200], ['TV 1.299,00', 'TV', 1, 129900], ['2x Café: 3,00', 'Café', 2, 300],
  ];
  for (const [text, name, units, amount] of ok) assert.deepEqual(parseLine(text), { name, units, amount }, text);
  for (const t of ['', 'Croquetas', '9,50', '3 7,50', 'Pan 0,00', '0 cañas 3,00', 'Yate 99999999']) assert.equal(parseLine(t), null, t);
  assert.equal(parseLine(`${'a'.repeat(100)} 1,00`)!.name.length, 80);
  // El nombre guardado conserva la cantidad, y de él se vuelve a sacar.
  assert.equal(lineName(parseLine('3 cañas 7,50')!), '3 cañas'); assert.equal(lineName(parseLine('Pan 1,50')!), 'Pan'); assert.equal(lineName({ units: 12, name: 'a'.repeat(80) }).length, 80);
  for (const [name, units, rest] of [['3 cañas', 3, 'cañas'], [' 12x  tapas ', 12, 'tapas'], ['2 × agua', 2, 'agua'], ['Pan', 1, 'Pan'], ['2x1 cubatas', 1, '2x1 cubatas'], ['0 cañas', 1, '0 cañas'], ['120 g jamón', 1, '120 g jamón']] as const) assert.deepEqual(unitsOf(name), { units, name: rest }, name);
});
