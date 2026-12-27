/** Saldos y liquidación. Los saldos no se guardan: salen siempre de los gastos. */
import { breakdown, type Expense } from './expense.ts';
import type { Cents } from './money.ts';

/** Saldo de cada participante. Positivo: le deben. Negativo: debe. Suma siempre cero. */
export function balances(expenses: readonly Expense[], members: readonly string[]): Map<string, Cents> {
  const out = new Map<string, Cents>(members.map((m) => [m, 0]));
  for (const e of expenses) for (const [k, v] of breakdown(e).net) out.set(k, (out.get(k) ?? 0) + v);
  return out;
}

/** Un renglón de «¿Por qué debo esto?»: lo que ese gasto suma o resta al saldo. `share` es lo consumido; `credit`, lo que se le reconoce por haber pagado. */
export interface StatementLine { expense: string; credit: Cents; share: Cents; net: Cents; }
/** Todos los gastos que forman el saldo de alguien. La suma de `net` es exactamente su saldo. */
export function statement(expenses: readonly Expense[], member: string): StatementLine[] {
  return expenses.flatMap((e) => {
    const b = breakdown(e), net = b.net.get(member);
    if (net === undefined) return [];
    const share = (e.kind === 'income' ? -1 : 1) * (b.shares.get(member) ?? 0);
    return [{ expense: e.id, credit: net + share, share, net }];
  });
}

export interface Transfer { from: string; to: string; amount: Cents; }
/**
 * Pagos para quedar en paz: como mucho, uno menos que personas.
 * Se emparejan siempre en el orden de la lista y no de mayor a menor. Así, al hacer uno de los pagos, los demás no cambian.
 */
export function settle(balance: ReadonlyMap<string, Cents>): Transfer[] {
  const debts = [...balance].filter(([, v]) => v < 0).map(([id, v]) => ({ id, left: -v })), credits = [...balance].filter(([, v]) => v > 0).map(([id, v]) => ({ id, left: v }));
  const out: Transfer[] = [];
  for (let i = 0, j = 0; i < debts.length && j < credits.length;) {
    const d = debts[i]!, c = credits[j]!, amount = Math.min(d.left, c.left);
    out.push({ from: d.id, to: c.id, amount });
    d.left -= amount; c.left -= amount;
    if (!d.left) i++;
    if (!c.left) j++;
  }
  return out;
}
