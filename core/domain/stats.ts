/** En qué se ha ido el dinero de un grupo. Todo sale de los gastos y cuadra al céntimo con ellos. Los pagos entre personas no cuentan: solo saldan cuentas. */
import { categorizer, type Category } from './category.ts';
import { breakdown, inGroup, type Expense } from './expense.ts';
import type { Cents } from './money.ts';

/** Una parte del total y los gastos que la forman. Lo que se ingresa, resta. */
export interface Slice<K extends string> { key: K; amount: Cents; expenses: { id: string; amount: Cents }[]; }
export interface Stats {
  total: Cents; /** De mayor a menor. */ categories: Slice<Category>[]; /** Los meses con gastos, del último al primero, aunque se mire solo uno. */ months: Slice<string>[];
  /** Lo que pagó y lo que gastó cada uno, sea quien sea a quien se mira. */ people: { member: string; paid: Cents; share: Cents }[]; /** Lo que aún no es de nadie. */ unassigned: Cents;
}
/** `month`: «2026-12», solo ese. `member`: solo lo que le tocó a esa persona. */
export interface View { month?: string | null; member?: string | null; }
export function stats(expenses: readonly (Expense & { seq?: number })[], { month = null, member = null }: View = {}): Stats {
  const of = categorizer(expenses), categories = new Map<Category, Slice<Category>>(), months = new Map<string, Slice<string>>(), people = new Map<string, { member: string; paid: Cents; share: Cents }>(); let total = 0, unassigned = 0;
  const add = <K extends string>(m: Map<K, Slice<K>>, key: K, id: string, amount: Cents) => { const s = m.get(key) ?? { key, amount: 0, expenses: [] }; s.amount += amount; s.expenses.push({ id, amount }); m.set(key, s); };
  const who = (id: string) => { let p = people.get(id); if (!p) people.set(id, (p = { member: id, paid: 0, share: 0 })); return p; };
  for (const x of expenses) {
    if (x.kind === 'transfer') continue; const e = inGroup(x), b = breakdown(e), sign = e.kind === 'income' ? -1 : 1, at = e.date.slice(0, 7), mine = member === null ? b.total : b.shares.get(member); if (mine !== undefined) add(months, at, e.id, sign * mine);
    if (month !== null && at !== month) continue; if (mine !== undefined) { total += sign * mine; add(categories, of(e), e.id, sign * mine); } unassigned += sign * b.unassigned;
    for (const p of e.payers) who(p.member).paid += sign * (p.amount ?? b.total); for (const [k, v] of b.shares) who(k).share += sign * v;
  }
  return { total, unassigned, months: [...months.values()].sort((a, b) => (a.key < b.key ? 1 : -1)), categories: [...categories.values()].sort((a, b) => b.amount - a.amount || (a.key < b.key ? -1 : 1)), people: [...people.values()] };
}
