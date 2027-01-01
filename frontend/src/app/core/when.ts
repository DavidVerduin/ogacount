/** Fechas para leer. Siempre las del calendario de quien mira. */
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const today = () => iso(new Date());
/** El día y la hora de un instante. */
export const dayOf = (ms: number) => dayName(iso(new Date(ms))), timeOf = (ms: number) => new Date(ms).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
/** «3 feb 2026». */
export const shortDay = (date: string) => new Date(`${date}T12:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
/** «Diciembre de 2026», de «2026-12». */
export const monthName = (month: string) => { const s = new Date(`${month}-15T12:00`).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }); return s[0]!.toUpperCase() + s.slice(1); };
/** «Hoy», «Ayer» o «sábado, 26 de diciembre», con el año si no es el actual. */
export function dayName(date: string): string {
  const now = new Date(), [y, m, d] = date.split('-').map(Number) as [number, number, number];
  if (date === iso(now)) return 'Hoy';
  if (date === iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return 'Ayer';
  return new Date(y, m - 1, d).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', ...(y === now.getFullYear() ? {} : { year: 'numeric' }) });
}
