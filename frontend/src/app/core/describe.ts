import type { Expense } from '@core/domain/expense';

type Names = (id: string) => string;
/** «Pagaste tú», «Pagó Luis», «Pagaron Ana y Luis», «Pagaron 3». */
export function whoPaid(e: Pick<Expense, 'kind' | 'payers' | 'items'>, me: string | null, name: Names): string {
  const l = e.payers, one = l[0]?.member ?? '', who = (id: string) => (id === me ? 'tú' : name(id));
  if (e.kind === 'transfer') return `${name(one)} pagó a ${name(e.items[0]?.shares[0]?.member ?? '')}`;
  const [tu, uno, varios] = e.kind === 'income' ? ['Cobraste', 'Cobró', 'Cobraron'] : ['Pagaste', 'Pagó', 'Pagaron'];
  if (l.length === 1) return one === me ? `${tu} tú` : `${uno} ${name(one)}`;
  return `${varios} ${l.length === 2 ? `${who(l[0]!.member)} y ${who(l[1]!.member)}` : l.length}`;
}
