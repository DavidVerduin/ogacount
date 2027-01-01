/** Saldos y liquidación. Los saldos no se guardan: salen siempre de los gastos. */
import { breakdown, inGroup, type Expense } from './expense.ts';
import { together, type Member } from './group.ts';
import type { Cents } from './money.ts';

/** Saldo de cada participante. Positivo: le deben. Negativo: debe. Suma siempre cero. */
export function balances(expenses: readonly Expense[], members: readonly string[]): Map<string, Cents> {
  const out = new Map<string, Cents>(members.map((m) => [m, 0]));
  for (const e of expenses) for (const [k, v] of breakdown(inGroup(e)).net) out.set(k, (out.get(k) ?? 0) + v);
  return out;
}

/**
 * Un renglón de «¿Por qué debo esto?»: lo que ese gasto suma o resta al saldo. `share` es lo consumido; `credit`, lo que se le reconoce por haber pagado.
 * `pending`: lo que pagó y todavía no es de nadie. Lo que pagó de verdad es `credit + pending`.
 */
export interface StatementLine { expense: string; credit: Cents; share: Cents; net: Cents; pending: Cents; }
/** Todos los gastos que forman el saldo de alguien. La suma de `net` es exactamente su saldo. */
export function statement(expenses: readonly Expense[], member: string): StatementLine[] {
  return expenses.flatMap((x) => {
    const e = inGroup(x), b = breakdown(e), net = b.net.get(member);
    if (net === undefined) return [];
    const sign = e.kind === 'income' ? -1 : 1, share = sign * (b.shares.get(member) ?? 0), credit = net + share, payer = e.payers.find((p) => p.member === member);
    return [{ expense: e.id, credit, share, net, pending: (payer ? sign * (payer.amount ?? b.total) : 0) - credit }];
  });
}
/** El saldo de alguien en una sola cuenta: `paid − pending − share + sent − received`. */
export interface Account { paid: Cents; pending: Cents; share: Cents; sent: Cents; received: Cents; balance: Cents; }
export function account(expenses: readonly Expense[], member: string): Account {
  const transfers = new Set(expenses.filter((e) => e.kind === 'transfer').map((e) => e.id)), out: Account = { paid: 0, pending: 0, share: 0, sent: 0, received: 0, balance: 0 };
  for (const l of statement(expenses, member)) {
    out.balance += l.net;
    if (transfers.has(l.expense)) { out.sent += l.credit; out.received += l.share; } else { out.paid += l.credit + l.pending; out.pending += l.pending; out.share += l.share; }
  }
  return out;
}

/** El saldo de varias personas juntas. */
export const sumOf = (balance: ReadonlyMap<string, Cents>, ids: readonly string[]): Cents => ids.reduce((a, id) => a + (balance.get(id) ?? 0), 0);

/** Entre quienes pagan juntos, da igual quién lo haga: va el primero de la lista. */
export interface Transfer { from: string; to: string; amount: Cents; }
/**
 * Pagos para quedar en paz: como mucho, uno menos que personas.
 * Se emparejan siempre en el orden de la lista y no de mayor a menor. Así, al hacer uno de los pagos, los demás no cambian.
 * Con `members`, quienes pagan juntos cuentan como uno: lo que haya entre ellos no sale.
 */
export function settle(balance: ReadonlyMap<string, Cents>, members: readonly Pick<Member, 'id' | 'unit'>[] = []): Transfer[] {
  const sums = new Map<string, Cents>(); for (const [id, v] of balance) { const first = together(members, id)[0]!; sums.set(first, (sums.get(first) ?? 0) + v); }
  const debts = [...sums].filter(([, v]) => v < 0).map(([id, v]) => ({ id, left: -v })), credits = [...sums].filter(([, v]) => v > 0).map(([id, v]) => ({ id, left: v }));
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
