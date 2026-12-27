/** Gastos aleatorios válidos para los tests de propiedades. */
import fc from 'fast-check';
import type { Expense, Extra, Item } from '../domain/expense.ts';
import type { Share } from '../domain/split.ts';

export const MEMBERS = ['ana', 'luis', 'marta', 'oga', 'zoe'];
const subset = (min = 0) => fc.uniqueArray(fc.constantFrom(...MEMBERS), { minLength: min, maxLength: MEMBERS.length });
const weights = (min = 0) => subset(min).chain((l) => fc.tuple(...l.map((member) => fc.integer({ min: 1, max: 1000 }).map((value): Share => ({ member, mode: 'weight', value })))));

/** Apuntados de una línea: con peso, con importe fijo o mezclados, sin pasarse nunca del importe. */
export const shares = (amount: number): fc.Arbitrary<Share[]> => fc.tuple(weights(), fc.array(fc.nat({ max: 100 }), { minLength: 5, maxLength: 5 }), fc.boolean()).map(([list, cut, mixed]) => {
  let left = amount;
  return list.map((s, i) => { const v = Math.floor((left * cut[i]!) / 100); if (!mixed || i % 2 || amount <= 0 || v <= 0) return s; left -= v; return { member: s.member, mode: 'fixed' as const, value: v }; });
});
const item = (id: string): fc.Arbitrary<Item> => fc.integer({ min: 0, max: 50_000 }).chain((amount) => shares(amount).map((s) => ({ id, name: id, amount, shares: s })));
const extra = (id: string): fc.Arbitrary<Extra> => fc.record({ id: fc.constant(id), kind: fc.constantFrom('tip' as const, 'tax' as const, 'discount' as const), amount: fc.integer({ min: 1, max: 3000 }), shares: fc.oneof(fc.constant(null), weights(1)) });

let n = 0;
export const expense: fc.Arbitrary<Expense> = fc.tuple(fc.nat({ max: 6 }), fc.nat({ max: 3 }), fc.constantFrom('expense' as const, 'expense' as const, 'income' as const)).chain(([ni, nx, kind]) => {
  const id = `g${n++}`;
  return fc.record({
    id: fc.constant(id), kind: fc.constant(kind), title: fc.constant('Cena'), date: fc.constant('2026-12-27'), note: fc.constant(''),
    payers: fc.oneof(fc.constantFrom(...MEMBERS).map((member) => [{ member, amount: null }]), subset(1).chain((l) => fc.tuple(...l.map((member) => fc.integer({ min: 1, max: 90_000 }).map((amount) => ({ member, amount })))))),
    items: fc.tuple(...Array.from({ length: ni }, (_, i) => item(`${id}-l${i}`))), extras: fc.tuple(...Array.from({ length: nx }, (_, i) => extra(`${id}-x${i}`))),
  });
});
