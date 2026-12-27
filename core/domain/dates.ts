/** Fechas de calendario como texto `AAAA-MM-DD`: sin horas ni husos, no cambian de día al viajar. */
export function isDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number) as [number, number, number];
  return y >= 1970 && m >= 1 && m <= 12 && d >= 1 && d <= daysIn(y, m);
}
export const daysIn = (y: number, m: number): number => (m === 2 ? (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 29 : 28) : [4, 6, 9, 11].includes(m) ? 30 : 31);
