/** Los gastos de un grupo para una hoja de cálculo en español: punto y coma, coma decimal y marca de UTF-8. */
import { CATEGORIES, categorizer } from '../domain/category.ts';
import { breakdown, inGroup, totalOf } from '../domain/expense.ts';
import type { Group } from '../domain/group.ts';
import { decimalsOf, type Cents } from '../domain/money.ts';
import type { ExpenseRecord } from './ports.ts';

const KINDS = { expense: 'Gasto', income: 'Ingreso', transfer: 'Pago' };
/** Un texto que empieza por «=» u otro de estos signos se ejecutaría como fórmula: con el apóstrofo se queda en texto. */
const text = (s: string) => { const v = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; return /[";\r\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v; };
const cashIn = (currency: string) => { const d = decimalsOf(currency); return (c: Cents) => (c / 10 ** d).toFixed(d).replace('.', ','); };
const day = (d: string) => d.split('-').reverse().join('/');

/** Un renglón por gasto, y por cada persona lo que pagó y lo que le toca. Un ingreso va en negativo: quien lo cobra debe. */
export function toCsv(group: Pick<Group, 'members' | 'currency'>, expenses: readonly ExpenseRecord[]): string {
  const all = expenses.filter((e) => !e.deleted).sort((a, b) => (a.date === b.date ? a.createdAt - b.createdAt : a.date < b.date ? -1 : 1));
  const cash = cashIn(group.currency), other = all.some((e) => e.exchange), category = categorizer(all), rows = all.map((own) => {
    const e = inGroup(own), b = breakdown(e), sign = e.kind === 'income' ? -1 : 1, paid = new Map(e.payers.map((p) => [p.member, p.amount ?? b.total]));
    return [day(e.date), KINDS[e.kind], text(e.title), cash(b.total * sign), group.currency, cash(b.unassigned * sign), ...group.members.map((m) => cash((paid.get(m.id) ?? 0) * sign)), ...group.members.map((m) => cash((b.shares.get(m.id) ?? 0) * sign)), ...(own.exchange ? [cashIn(own.exchange.currency)(totalOf(own) * sign), own.exchange.currency] : other ? ['', ''] : []), e.kind === 'transfer' ? '' : CATEGORIES[category(e)], text(e.note)];
  });
  const head = ['Fecha', 'Tipo', 'Nombre', 'Importe', 'Moneda', 'Sin repartir', ...group.members.map((m) => text(`Pagó ${m.name}`)), ...group.members.map((m) => text(`Le toca a ${m.name}`)), ...(other ? ['Importe original', 'Moneda original'] : []), 'Categoría', 'Nota'];
  return '\ufeff' + [head, ...rows].map((r) => r.join(';') + '\r\n').join('');
}
