import type { Breakdown, Expense } from '@core/domain/expense';
import { everyName, type Every } from '@core/domain/repeat';

/** «+12,00 €» o «−12,00 €»: el signo se ve sin depender del color. */
export const signed = (c: number, cash: (c: number) => string) => `${c > 0 ? '+' : c < 0 ? '−' : ''}${cash(Math.abs(c))}`;

/** «Ana y Luis». */
export const listed = (names: readonly string[]) => new Intl.ListFormat('es').format(names);

type Names = (id: string) => string;
/** «Pagaste tú», «Pagó Luis», «Pagaron Ana y Luis», «Pagaron 3». */
export function whoPaid(e: Pick<Expense, 'kind' | 'payers' | 'items'>, me: string | null, name: Names): string {
  const l = e.payers, one = l[0]?.member ?? '', who = (id: string) => (id === me ? 'tú' : name(id));
  if (e.kind === 'transfer') { const to = e.items[0]?.shares[0]?.member ?? ''; return one === me ? `Pagaste a ${name(to)}` : to === me ? `${name(one)} te pagó` : `${name(one)} pagó a ${name(to)}`; }
  const [tu, uno, varios] = e.kind === 'income' ? ['Cobraste', 'Cobró', 'Cobraron'] : ['Pagaste', 'Pagó', 'Pagaron'];
  if (l.length === 1) return one === me ? `${tu} tú` : `${uno} ${name(one)}`;
  return `${varios} ${l.length === 2 ? `${who(l[0]!.member)} y ${who(l[1]!.member)}` : l.length}`;
}
/** «Pagas tú», «Paga Luis», «Pagan 2». */
export const whoPays = (l: Expense['payers'], me: string | null, name: Names): string => (l.length > 1 ? `Pagan ${l.length}` : l[0]!.member === me ? 'Pagas tú' : `Paga ${name(l[0]!.member)}`);
/** Qué días toca: «Todos los lunes», «El día 5 de cada mes», «El 31, o el último del mes», «Cada 6 de enero». */
export function cadence(every: Every, from: string): string {
  const d = new Date(`${from}T12:00`), n = d.getDate(), week = d.toLocaleDateString('es-ES', { weekday: 'long' });
  if (every === 'week') return `Todos los ${week.endsWith('s') ? week : `${week}s`}`;
  if (every === 'year') return `Cada ${d.toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}`;
  return n > 28 ? `El ${n}, o el último del mes` : `El día ${n} ${everyName(every).replace('cada', 'de cada')}`;
}
/** Lo que le falta a un ticket. Vacío si está todo. `cash` escribe un importe. */
export function missing(b: Breakdown, cash: (c: number) => string): string[] {
  const lines = b.paid - b.total, out: string[] = [];
  if (lines > 0) out.push(`Faltan líneas por ${cash(lines)}`); if (lines < 0) out.push(`Las líneas suman ${cash(-lines)} más que lo pagado`);
  if (b.unassigned) out.push(`${cash(b.unassigned)} sin asignar`);
  return out;
}
