/** Fechas para leer. Siempre las del calendario de quien mira. */
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const today = () => iso(new Date());
/** «Hoy», «Ayer» o «sábado, 26 de diciembre», con el año si no es el actual. */
export function dayName(date: string): string {
  const now = new Date(), [y, m, d] = date.split('-').map(Number) as [number, number, number];
  if (date === iso(now)) return 'Hoy';
  if (date === iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return 'Ayer';
  return new Date(y, m - 1, d).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', ...(y === now.getFullYear() ? {} : { year: 'numeric' }) });
}
