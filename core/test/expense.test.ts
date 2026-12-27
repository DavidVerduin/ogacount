import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { breakdown, checkExpense, extraName, isTicket, itemize, simplify, splitUnits, totalOf, type Expense, type Item } from '../domain/expense.ts';
import { RuleError } from '../domain/rule.ts';
import { allocate, everyone, portion, type Share } from '../domain/split.ts';
import { expense, MEMBERS } from './arbitrary.ts';

const RUNS = Number(process.env['FC_RUNS'] ?? 2000), all = new Set(MEMBERS);
const w = (member: string, value = 100): Share => ({ member, mode: 'weight', value }), f = (member: string, value: number): Share => ({ member, mode: 'fixed', value });
const item = (id: string, amount: number, shares: Share[] = []): Item => ({ id, name: id, amount, shares });
const make = (x: Partial<Expense>): Expense => ({ id: 'g', kind: 'expense', title: 'Cena', date: '2026-12-27', note: '', payers: [{ member: 'ana', amount: null }], items: [], extras: [], ...x });
const obj = (m: Map<string, number>) => Object.fromEntries(m), sum = (m: Iterable<number>) => [...m].reduce((a, b) => a + b, 0);

test('reparte exacto: la suma cuadra y nadie se aleja un céntimo de lo que le toca', () => {
  fc.assert(fc.property(fc.integer({ min: -1e9, max: 1e9 }), fc.array(fc.integer({ min: 1, max: 1e6 }), { minLength: 1, maxLength: 12 }), fc.string(), (total, ws, seed) => {
    const r = [...allocate(total, ws.map((x, i) => [`m${i}`, x] as const), seed).values()], s = sum(ws);
    return sum(r) === total && r.every((v, i) => Math.abs(v - (total * ws[i]!) / s) < 1.001);
  }), { numRuns: RUNS });
});
test('el orden de la lista no cambia el reparto', () => {
  fc.assert(fc.property(fc.integer({ min: 1, max: 9999 }), fc.shuffledSubarray(MEMBERS, { minLength: 2 }), fc.string(), (t, l, seed) => {
    const a = allocate(t, l.map((m) => [m, 1] as const), seed), b = allocate(t, [...l].reverse().map((m) => [m, 1] as const), seed); return l.every((m) => a.get(m) === b.get(m));
  }), { numRuns: RUNS });
});
test('el céntimo suelto se reparte entre todos con el tiempo', () => {
  const n: Record<string, number> = { ana: 0, luis: 0, marta: 0 };
  for (let i = 0; i < 3000; i++) for (const [k, v] of allocate(1000, Object.keys(n).map((m) => [m, 1] as const), `gasto-${i}`)) if (v === 334) n[k]!++;
  assert.equal(sum(Object.values(n)), 3000); for (const v of Object.values(n)) assert.ok(v > 850 && v < 1150, JSON.stringify(n));
});
test('el céntimo suelto va a quien más se acerca, no a quien más pone', () => {
  for (const seed of ['a', 'b', 'c', 'd']) {
    assert.deepEqual(obj(allocate(100, [['ana', 1], ['luis', 2]], seed)), { ana: 33, luis: 67 });
    assert.deepEqual(obj(allocate(10, [['ana', 3], ['luis', 2], ['marta', 2]], seed)), { ana: 4, luis: 3, marta: 3 });
    assert.deepEqual(obj(allocate(-100, [['ana', 1], ['luis', 2]], seed)), { ana: -33, luis: -67 });
  }
});
test('sin pesos no se puede repartir', () => { assert.throws(() => allocate(10, [['a', 0]], 's'), RangeError); assert.deepEqual(obj(allocate(10, [['a', 0], ['b', 2]], 's')), { b: 10 }); });

test('primero los fijos y después los proporcionales', () => {
  assert.deepEqual(obj(portion(3000, [f('ana', 1000), w('luis'), w('marta')], 'x').shares), { ana: 1000, luis: 1000, marta: 1000 });
  assert.deepEqual(obj(portion(3000, [f('ana', 1000), w('luis', 60), w('marta', 40)], 'x').shares), { ana: 1000, luis: 1200, marta: 800 });
  assert.deepEqual(obj(portion(10_000, [w('ana', 60), w('luis', 40)], 'x').shares), { ana: 6000, luis: 4000 });
  assert.equal(portion(3000, [f('ana', 1000)], 'x').unassigned, 2000); assert.equal(portion(3000, [], 'x').unassigned, 3000); assert.equal(portion(3000, [w('ana')], 'x').unassigned, 0);
});
test('«entre todos» usa los coeficientes del grupo y deja fuera a quien tiene cero', () => {
  assert.deepEqual(everyone([['ana', 60], ['luis', 40], ['marta', 0]]), [w('ana', 60), w('luis', 40)]); assert.deepEqual(everyone([]), []);
  assert.deepEqual(obj(portion(10_000, everyone([['ana', 60], ['luis', 40]]), 'x').shares), { ana: 6000, luis: 4000 });
});
test('ticket del plan: croquetas, vino, carne sin nadie y propina según consumo', () => {
  const e = make({ items: [item('croquetas', 900, [w('ana'), w('luis'), w('oga')]), item('vino', 1800, [w('luis'), w('oga')]), item('carne', 1300)], extras: [{ id: 'p', kind: 'tip', amount: 400, shares: null }] }), b = breakdown(e);
  assert.equal(b.total, 4400); assert.equal(b.paid, 4400); assert.equal(b.unassigned, 1430); assert.deepEqual(obj(b.shares), { ana: 330, luis: 1320, oga: 1320 });
  assert.deepEqual(obj(b.net), { ana: 2640, luis: -1320, oga: -1320 }, 'lo que falta corre a cargo de quien pagó'); assert.equal(b.items.get('carne')!.unassigned, 1300); assert.equal(b.extras.get('p')!.unassigned, 130);
});
test('propina entre todos, descuento según consumo e impuesto sin nadie apuntado', () => {
  const x = (kind: 'tip' | 'tax' | 'discount', amount: number, shares: Share[] | null) => ({ id: kind, kind, amount, shares });
  assert.deepEqual(obj(breakdown(make({ items: [item('a', 1000, [w('ana')])], extras: [x('tip', 200, [w('ana'), w('luis')])] })).shares), { ana: 1100, luis: 100 });
  assert.deepEqual(obj(breakdown(make({ items: [item('a', 1000, [w('ana')]), item('b', 3000, [w('luis')])], extras: [x('discount', 400, null)] })).shares), { ana: 900, luis: 2700 });
  const b = breakdown(make({ extras: [x('tax', 100, null)] })); assert.equal(b.unassigned, 100); assert.equal(b.shares.size, 0);
  assert.deepEqual(['tip', 'tax', 'discount'].map((k) => extraName(k as 'tip')), ['Propina', 'Impuesto', 'Descuento']);
});
test('varios pagadores: a cada uno se le reconoce su parte', () => {
  const e = make({ payers: [{ member: 'ana', amount: 3000 }, { member: 'luis', amount: 1000 }], items: [item('a', 4000, [w('ana'), w('luis'), w('oga'), w('zoe')])] });
  assert.deepEqual(obj(breakdown(e).net), { ana: 2000, luis: 0, oga: -1000, zoe: -1000 });
  const short = breakdown({ ...e, payers: [{ member: 'ana', amount: 3000 }] }); assert.equal(short.paid, 3000); assert.equal(short.total, 4000); assert.equal(sum(short.net.values()), 0);
});
test('un ingreso va al revés y un pago salda la deuda', () => {
  assert.deepEqual(obj(breakdown(make({ kind: 'income', items: [item('a', 1000, [w('ana'), w('luis')])] })).net), { ana: -500, luis: 500 });
  assert.deepEqual(obj(breakdown(make({ kind: 'transfer', payers: [{ member: 'luis', amount: null }], items: [item('a', 700, [w('ana')])] })).net), { luis: 700, ana: -700 });
});
test('cualquier gasto: todo cuadra y recalcular da lo mismo', () => {
  fc.assert(fc.property(expense, (e) => {
    const b = breakdown(e), again = breakdown(structuredClone(e));
    assert.equal(sum(b.shares.values()) + b.unassigned, b.total); assert.equal(b.total, totalOf(e)); assert.equal(sum(b.net.values()), 0); assert.deepEqual(again, b);
    const r = breakdown({ ...e, items: [...e.items].reverse(), extras: [...e.extras].reverse() }); for (const m of MEMBERS) assert.equal(r.net.get(m), b.net.get(m));
    if (b.total >= 0) checkExpense(e, all);
  }), { numRuns: RUNS });
});
test('separar en unidades conserva el total y a los apuntados', () => {
  const l = splitUnits(item('cañas', 1000, [w('ana', 60), w('luis', 40)]), ['1', '2', '3']); assert.deepEqual(l.map((x) => x.amount), [334, 333, 333]); assert.deepEqual(l[1], { id: '2', name: 'cañas', amount: 333, shares: [w('ana', 60), w('luis', 40)] }); assert.notEqual(l[0]!.shares[0], l[1]!.shares[0]);
  assert.equal(splitUnits(item('x', 100), Array.from({ length: 50 }, String)).length, 50); assert.throws(() => splitUnits(item('x', 100, [f('ana', 5), w('luis')]), ['1', '2']), /importes fijos/);
  assert.throws(() => splitUnits(item('x', 100), ['1']), /2 a 50/); assert.throws(() => splitUnits(item('x', 100), Array.from({ length: 51 }, String)), /2 a 50/); assert.throws(() => splitUnits(item('x', 100, [f('ana', 5)]), ['1', '2']), /importes fijos/);
});
test('separar «3 cañas» en tres quita la cantidad del nombre; en otro número, no', () => {
  assert.deepEqual(splitUnits(item('3 cañas', 750), ['a', 'b', 'c']).map((i) => [i.name, i.amount]), [['cañas', 250], ['cañas', 250], ['cañas', 250]]); assert.deepEqual(splitUnits(item('3 cañas', 750), ['a', 'b']).map((i) => i.name), ['3 cañas', '3 cañas']);
});
test('un ticket real calculado a mano: diez líneas, propina, un importe fijo y líneas compartidas', () => {
  const [A, L, M] = [w('ana', 1), w('luis', 1), w('marta', 1)], all3 = [A, L, M];
  const e = make({ items: [item('pan', 150, all3), item('agua', 300, all3), item('croquetas', 900, all3), item('caña 1', 250, [L]), item('caña 2', 250, [M]), item('vino', 1800, [A, L]), item('carne', 3000, [f('ana', 1000), L, M]), item('ensalada', 800, [M]), item('tarta', 500, [A, M]), item('café', 150, [L])], extras: [{ id: 'propina', kind: 'tip', amount: 810, shares: null }] });
  const b = breakdown(e); assert.equal(b.total, 8910); assert.equal(b.unassigned, 0); assert.deepEqual(obj(b.shares), { ana: 2860, luis: 3025, marta: 3025 }); assert.deepEqual(obj(b.net), { ana: 8910 - 2860, luis: -3025, marta: -3025 });
});
test('un gasto normal se convierte en ticket, y al revés sin que cambie lo que le toca a nadie', () => {
  const plain = make({ items: [{ ...item('l', 4400, [w('ana'), w('luis')]), name: '' }] }); assert.equal(isTicket(plain), false); const t = itemize(plain); assert.equal(isTicket(t), true); assert.deepEqual([t.items, t.payers], [[], [{ member: 'ana', amount: 4400 }]]); assert.deepEqual([breakdown(t).paid, breakdown(t).total], [4400, 0]);
  assert.deepEqual(itemize(make({ payers: [{ member: 'ana', amount: 1000 }, { member: 'luis', amount: 3400 }], items: plain.items })).payers.map((p) => p.amount), [1000, 3400]); assert.deepEqual(itemize({ ...plain, items: [{ ...plain.items[0]!, amount: 0 }] }).payers, plain.payers);
  assert.equal(isTicket(make({ items: [item('vino', 100)] })), true); assert.equal(isTicket({ ...plain, extras: [{ id: 'x', kind: 'tip', amount: 1, shares: null }] }), true); assert.equal(isTicket({ ...plain, kind: 'transfer', items: [] }), false);
  assert.throws(() => itemize(t), /ya tiene líneas/); assert.throws(() => itemize({ ...plain, kind: 'transfer' }), /Un pago/); assert.throws(() => simplify(plain, 'x'), /no tiene líneas/); assert.throws(() => simplify(t, 'x'), /alguna línea/); assert.throws(() => simplify(make({ items: [item('a', 500, [w('luis')]), item('vale', -100, [w('ana')])] }), 'x'), /negativo/);
  fc.assert(fc.property(expense, (e) => {
    if (!isTicket(e)) return; let s: Expense; try { s = simplify(e, 'nueva'); } catch (x) { assert.ok(x instanceof RuleError); return; }
    checkExpense(s, all); assert.equal(isTicket(s), false); const a = breakdown(e), b = breakdown(s); assert.deepEqual([b.total, b.unassigned], [a.total, a.unassigned]); for (const m of MEMBERS) { assert.equal(b.shares.get(m) ?? 0, a.shares.get(m) ?? 0); assert.equal(b.net.get(m) ?? 0, a.net.get(m) ?? 0); }
  }), { numRuns: RUNS });
});
test('lo que no se puede guardar se explica', () => {
  const bad: [Partial<Expense>, RegExp][] = [
    [{ title: '  ' }, /nombre al gasto/], [{ title: 'x'.repeat(81) }, /80 caracteres/], [{ date: '2026-02-30' }, /fecha/], [{ note: 'x'.repeat(501) }, /nota/],
    [{ items: [item('carne', 3000, [f('ana', 2000), f('luis', 1500)])] }, /carne: los importes fijos suman 35,00.€ y solo hay 30,00.€/], [{ items: [item('a', 100, [w('nadie')])] }, /no está en el grupo/], [{ items: [item('a', 100, [w('ana'), f('ana', 3)])] }, /repetido/],
    [{ items: [item('a', 100, [w('ana', 0)])] }, /mayor que cero/], [{ items: [item('a', 100, [w('ana', 1.5)])] }, /mayor que cero/], [{ items: [item('a', 100, [w('ana', 1_000_001)])] }, /coeficiente/], [{ items: [item('a', 100, [{ member: 'ana', mode: 'otro' as 'fixed', value: 1 }])] }, /coeficiente/],
    [{ items: [item('a', 500), item('oferta', -100, [f('ana', 50)])] }, /descuento no admite/], [{ items: [item('a', 1.5)] }, /importe no válido/], [{ items: [{ ...item('a', 1.5), name: ' ' }] }, /^Reparto: importe/], [{ items: [{ ...item('a', 1), name: 'x'.repeat(81) }] }, /línea admite/], [{ items: [item('a', 1), item('a', 1)] }, /mismo identificador/],
    [{ items: Array.from({ length: 201 }, (_, i) => item(String(i), 1)) }, /200 líneas/], [{ items: [item('a', 1e9), item('b', 1e9)] }, /demasiado grande/], [{ items: [item('a', -100)] }, /superan el total/],
    [{ extras: [{ id: 'a', kind: 'tip', amount: 0, shares: null }] }, /Propina: importe/], [{ extras: [{ id: 'a', kind: 'tax', amount: 1.5, shares: null }] }, /Impuesto: importe/], [{ extras: Array.from({ length: 11 }, (_, i) => ({ id: String(i), kind: 'tip' as const, amount: 1, shares: null })) }, /Demasiadas/], [{ extras: [{ id: 'a', kind: 'tip', amount: 10, shares: [w('x')] }] }, /Propina: hay alguien/],
    [{ payers: [] }, /quién ha pagado/], [{ payers: [{ member: 'x', amount: null }] }, /Quien paga/], [{ payers: [{ member: 'ana', amount: 1 }, { member: 'ana', amount: 1 }] }, /pagador repetido/], [{ payers: [{ member: 'ana', amount: null }, { member: 'luis', amount: 1 }] }, /cuánto ha pagado/], [{ payers: [{ member: 'ana', amount: 0 }] }, /cuánto ha pagado/],
    [{ kind: 'transfer', items: [item('a', 100, [w('ana')])] }, /a sí mismo/], [{ kind: 'transfer', items: [] }, /de una persona a otra/], [{ kind: 'transfer', items: [item('a', 100, [w('luis'), w('oga')])] }, /de una persona a otra/], [{ kind: 'transfer', items: [item('a', 0, [w('luis')])] }, /mayor que cero/], [{ kind: 'transfer', items: [item('a', 100, [w('luis')])], extras: [{ id: 'x', kind: 'tip', amount: 1, shares: null }] }, /de una persona a otra/],
    [{ kind: 'transfer', payers: [{ member: 'ana', amount: 50 }, { member: 'oga', amount: 50 }], items: [item('a', 100, [w('luis')])] }, /de una persona a otra/],
  ];
  for (const [x, message] of bad) assert.throws(() => checkExpense(make(x), all), (e) => e instanceof RuleError && message.test(e.message), String(message));
  const many = (n: number) => Array.from({ length: n }, (_, i) => item(`l${i}`, 1));
  checkExpense(make({ items: many(200), extras: Array.from({ length: 10 }, (_, i) => ({ id: `x${i}`, kind: 'tip' as const, amount: 1, shares: null })) }), all);
  checkExpense(make({ items: [{ ...item('a', 1), name: 'x'.repeat(80) }] }), all);
  checkExpense(make({ kind: 'transfer', items: [item('a', 100, [w('luis')])] }), all);
  assert.throws(() => checkExpense(make({ items: [item('a', 0, [f('ana', 1)])] }), all), /descuento no admite/);
  checkExpense(make({ title: 'x'.repeat(80), note: 'x'.repeat(500), items: [item('a', 100, [f('ana', 100), w('luis', 1_000_000)]), item('b', -100, [w('ana')])] }), all);
  assert.throws(() => checkExpense(make({ items: [item('a', 100, [f('ana', 200)])] }), all, 'USD'), /2,00.(US)?\$/);
});
