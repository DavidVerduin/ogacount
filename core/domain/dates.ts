/** Fechas de calendario como texto `AAAA-MM-DD`: sin horas ni husos, no cambian de día al viajar. */
export function isDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number) as [number, number, number];
  return y >= 1970 && m >= 1 && m <= 12 && d >= 1 && d <= daysIn(y, m);
}
export const daysIn = (y: number, m: number): number => (m === 2 ? (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 29 : 28) : [4, 6, 9, 11].includes(m) ? 30 : 31);

const DAY = 864e5;
/** `days` días después, o antes si es negativo. */
export const shift = (date: string, days: number): string => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string): number => (Date.parse(b) - Date.parse(a)) / DAY;
const monthOf = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
export const monthsBetween = (a: string, b: string): number => monthOf(b) - monthOf(a);
/** El mismo día `months` meses después. Si ese mes no llega, su último día. */
export function shiftMonths(date: string, months: number): string {
  const n = monthOf(date) + months, y = Math.floor(n / 12), m = (n % 12) + 1;
  return [String(y).padStart(4, '0'), ...[m, Math.min(Number(date.slice(8)), daysIn(y, m))].map((x) => String(x).padStart(2, '0'))].join('-');
}
