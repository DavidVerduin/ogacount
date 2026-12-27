/** Los gastos de un grupo para una hoja de cálculo en español: punto y coma, coma decimal y marca de UTF-8. */
import { breakdown } from '../domain/expense.ts';
import type { Group } from '../domain/group.ts';
import type { Cents } from '../domain/money.ts';
import type { ExpenseRecord } from './ports.ts';

const KINDS = { expense: 'Gasto', income: 'Ingreso', transfer: 'Pago' };
/** Un texto que empieza por «=» u otro de estos signos se ejecutaría como fórmula: con el apóstrofo se queda en texto. */
const text = (s: string) => { const v = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; return /[";\r\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v; };
const cash = (c: Cents | undefined) => (c ? (c / 100).toFixed(2).replace('.', ',') : '0,00');
const day = (d: string) => d.split('-').reverse().join('/');

/** Un renglón por gasto, y por cada persona lo que pagó y lo que le toca. Un ingreso va en negativo: quien lo cobra debe. */
export function toCsv(group: Pick<Group, 'members' | 'currency'>, expenses: readonly ExpenseRecord[]): string {
  const all = expenses.filter((e) => !e.deleted).sort((a, b) => (a.date === b.date ? a.createdAt - b.createdAt : a.date < b.date ? -1 : 1));
  const rows = all.map((e) => {
    const b = breakdown(e), sign = e.kind === 'income' ? -1 : 1, paid = new Map(e.payers.map((p) => [p.member, p.amount ?? b.total]));
    return [day(e.date), KINDS[e.kind], text(e.title), cash(b.total * sign), group.currency, cash(b.unassigned * sign), ...group.members.map((m) => cash((paid.get(m.id) ?? 0) * sign)), ...group.members.map((m) => cash((b.shares.get(m.id) ?? 0) * sign)), text(e.note)];
  });
  const head = ['Fecha', 'Tipo', 'Nombre', 'Importe', 'Moneda', 'Sin repartir', ...group.members.map((m) => text(`Pagó ${m.name}`)), ...group.members.map((m) => text(`Le toca a ${m.name}`)), 'Nota'];
  return '\ufeff' + [head, ...rows].map((r) => r.join(';') + '\r\n').join('');
}
