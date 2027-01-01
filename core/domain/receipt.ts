/** Escribir un ticket deprisa: cada renglón de texto es una línea. */
import { isAmount, type Cents } from './money.ts';

export interface ParsedLine { name: string; units: number; amount: Cents; }
const PRICE = String.raw`(-?\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|-?\d+(?:[.,]\d{1,2})?)`;
const EACH = new RegExp(String.raw`^(\d{1,2})\s*[x×*]\s*${PRICE}\s*€?\s+(.+)$`, 'i'), LINE = new RegExp(String.raw`^(?:(\d{1,2})\s*[x×*]?\s+)?(.+?)[\s.:…]+${PRICE}\s*€?$`, 'i');

function cents(text: string, decimals: number): Cents {
  const t = /\.\d{3}/.test(text) ? text.replaceAll('.', '') : text, [w, d = ''] = t.replace('-', '').split(/[.,]/) as [string, string?];
  return (t.startsWith('-') ? -1 : 1) * Math.round(Number(`${w}.${d}`) * 10 ** decimals);
}
/** Cuántas unidades dice el nombre de una línea: «3 cañas» son tres. */
export function unitsOf(name: string): { units: number; name: string } {
  const m = /^([1-9]\d?)\s*[x×*]?\s+(.+)$/i.exec(name.trim());
  return m ? { units: Number(m[1]), name: m[2]! } : { units: 1, name: name.trim() };
}
/** El nombre con el que se guarda una línea escrita deprisa: conserva la cantidad. */
export const lineName = (l: Pick<ParsedLine, 'name' | 'units'>): string => (l.units > 1 ? `${l.units} ${l.name}` : l.name).slice(0, 80);
/** «3 cañas 7,50» son tres por 7,50 € en total; «3x2,50 cañas», tres a 2,50 € cada una. `null` si no se entiende. `decimals`: los de la moneda. */
export function parseLine(text: string, decimals = 2): ParsedLine | null {
  const t = text.trim().replace(/\s+/g, ' ').replace('−', '-'), each = EACH.exec(t), line = each ? null : LINE.exec(t);
  const units = Number((each ?? line)?.[1] ?? 1), name = (each ? each[3] : line?.[2])?.trim(), amount = each ? cents(each[2]!, decimals) * units : line ? cents(line[3]!, decimals) : 0;
  return name && /\p{L}/u.test(name) && units > 0 && amount !== 0 && isAmount(amount) ? { name: name.slice(0, 80), units, amount } : null;
}
