import type { Breakdown, Expense } from '@core/domain/expense';

/** «+12,00 €» o «−12,00 €»: el signo se ve sin depender del color. */
export const signed = (c: number, cash: (c: number) => string) => `${c > 0 ? '+' : c < 0 ? '−' : ''}${cash(Math.abs(c))}`;

type Names = (id: string) => string;
/** «Pagaste tú», «Pagó Luis», «Pagaron Ana y Luis», «Pagaron 3». */
export function whoPaid(e: Pick<Expense, 'kind' | 'payers' | 'items'>, me: string | null, name: Names): string {
  const l = e.payers, one = l[0]?.member ?? '', who = (id: string) => (id === me ? 'tú' : name(id));
  if (e.kind === 'transfer') { const to = e.items[0]?.shares[0]?.member ?? ''; return one === me ? `Pagaste a ${name(to)}` : to === me ? `${name(one)} te pagó` : `${name(one)} pagó a ${name(to)}`; }
  const [tu, uno, varios] = e.kind === 'income' ? ['Cobraste', 'Cobró', 'Cobraron'] : ['Pagaste', 'Pagó', 'Pagaron'];
  if (l.length === 1) return one === me ? `${tu} tú` : `${uno} ${name(one)}`;
  return `${varios} ${l.length === 2 ? `${who(l[0]!.member)} y ${who(l[1]!.member)}` : l.length}`;
}
/** Lo que le falta a un ticket. Vacío si está todo. `cash` escribe un importe. */
export function missing(b: Breakdown, cash: (c: number) => string): string[] {
  const lines = b.paid - b.total, out: string[] = [];
  if (lines > 0) out.push(`Faltan líneas por ${cash(lines)}`); if (lines < 0) out.push(`Las líneas suman ${cash(-lines)} más que lo pagado`);
  if (b.unassigned) out.push(`${cash(b.unassigned)} sin asignar`);
  return out;
}
