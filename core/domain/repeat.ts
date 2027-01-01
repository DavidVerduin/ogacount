/** Gastos que se repiten: el alquiler, internet… Cada vez que toca se apunta un gasto normal. Cambiar la regla no toca los que ya hay. */
import { daysBetween, isDate, monthsBetween, shift, shiftMonths } from './dates.ts';
import { checkExpense, type Expense, type Payer } from './expense.ts';
import type { Weight } from './group.ts';
import type { Cents } from './money.ts';
import { rule } from './rule.ts';
import { everyone, type Share } from './split.ts';

export type Every = 'week' | 'month' | 'year';
/**
 * `from`: el primer día. De él salen los demás: el 31 es el último día en los meses cortos, y vuelve a ser 31 en los largos.
 * `until`: no toca después de ese día. `shares` a `null`: entre todos los que haya cuando toque, con sus coeficientes.
 * `next`: cuándo toca ahora. `null`: ha terminado.
 */
export interface Repeat { id: string; title: string; note: string; every: Every; from: string; until: string | null; paused: boolean; payers: Payer[]; amount: Cents; shares: Share[] | null; next: string | null; }
/** Lo que decide una persona. `next` se calcula. */
export type Rule = Omit<Repeat, 'next'>;

export const MAX_REPEATS = 50;
const NAMES = { week: 'cada semana', month: 'cada mes', year: 'cada año' } as const;
export const everyName = (every: Every): string => NAMES[every];

/** La primera vez que toca desde `since`, ese día incluido. */
export function firstAt({ from, every, until }: Rule, since: string): string | null {
  // Siempre contando desde el primer día, y no desde el anterior: si no, tras un febrero el día 31 se quedaría en 28.
  let date = from;
  if (since > from && every === 'week') date = shift(from, Math.ceil(daysBetween(from, since) / 7) * 7);
  else if (since > from) { const step = every === 'month' ? 1 : 12, n = Math.floor(monthsBetween(from, since) / step) * step; date = shiftMonths(from, n); if (date < since) date = shiftMonths(from, n + step); }
  return until && date > until ? null : date;
}
/** Cuándo toca una regla después de un cambio. Lo que tocaba mientras estaba en pausa o terminada no se recupera. */
export function upcoming(r: Rule, old: Repeat | undefined, today: string): string | null {
  const same = old && old.from === r.from && old.every === r.every && old.paused === r.paused;
  return firstAt(r, (same && old.next) || today);
}

/** El gasto de un día. Su identificador sale de la regla y de la fecha: repetirlo no lo duplica. */
export const occurrenceId = (r: Pick<Rule, 'id'>, date: string): string => `${r.id}-${date}`;
export function occurrence(r: Rule, date: string, weights: readonly Weight[]): Expense {
  const id = occurrenceId(r, date); // el de la línea también cambia cada vez: decide a quién le toca el céntimo suelto
  return { id, kind: 'expense', title: r.title, date, note: r.note, payers: r.payers, items: [{ id: `${id}-l`, name: '', amount: r.amount, shares: r.shares ?? everyone(weights.map((w) => [w.member, w.weight] as const)) }], extras: [] };
}

/** `members`: quienes participan ahora. Una regla no puede contar con alguien que ya no está. */
export function checkRepeat(r: Rule, members: ReadonlySet<string>, currency: string): void {
  rule(isDate(r.from), 'La fecha no es válida');
  rule(r.until === null || isDate(r.until), 'La fecha en que termina no es válida');
  rule(r.until === null || r.until >= r.from, 'Termina antes de empezar');
  rule(r.amount > 0, 'Escribe el importe');
  for (const m of [...r.payers, ...(r.shares ?? [])]) rule(members.has(m.member), `«${r.title}» se repite y cuenta con alguien que ya no participa: cámbialo antes`);
  rule(r.shares?.length !== 0, 'Elige entre quién se reparte');
  rule(r.payers.every((p) => p.amount === null) || r.payers.reduce((a, p) => a + (p.amount ?? 0), 0) === r.amount, 'Lo que paga cada uno no suma el importe');
  checkExpense(occurrence(r, r.from, []), members, currency);
}
