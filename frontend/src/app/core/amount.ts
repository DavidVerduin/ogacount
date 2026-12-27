import { evaluate } from '@core/domain/calc';
import type { Cents } from '@core/domain/money';

/** Importe para escribir en un campo: «12,50». */
export const plain = (c: Cents) => (c / 100).toFixed(2).replace('.', ',');
/** Lo escrito en un campo, en céntimos. Vacío es cero; `null`, no se entiende. */
export function readAmount(text: string): Cents | null {
  const s = text.trim().replace('.', ',');
  return /^\d{0,8}(,\d{0,2})?$/.test(s) ? evaluate(s.startsWith(',') ? `0${s}` : s) : null;
}
