/** Calculadora del teclado de importes. El estado es solo el texto que se ve, p. ej. «12,50+3». Todo se calcula en céntimos. */
import { MAX_AMOUNT, type Cents } from './money.ts';

export const OPERATORS = ['+', '−', '×', '÷'];
const isOp = (c: string) => OPERATORS.includes(c);
const lastNumber = (e: string) => e.slice(Math.max(...OPERATORS.map((o) => e.lastIndexOf(o))) + 1);

/** Pulsa una tecla: cifra, «,», operador, «borrar» o «vaciar». Lo que no tiene sentido (dos comas, tres decimales) se ignora. */
export function press(expr: string, key: string): string {
  if (key === 'vaciar') return '';
  if (key === 'borrar') return expr.slice(0, -1);
  const n = lastNumber(expr);
  if (isOp(key)) return expr === '' ? '' : (isOp(expr.at(-1)!) ? expr.slice(0, -1) : expr.replace(/,$/, '')) + key;
  if (key === ',') return n.includes(',') ? expr : expr + (n === '' ? '0,' : ',');
  if (!/^\d$/.test(key)) return expr;
  if (n === '0') return expr.slice(0, -1) + key;
  const [whole, dec] = n.split(',') as [string, string?];
  return (dec === undefined ? whole.length >= 8 : dec.length >= 2) ? expr : expr + key;
}

/** Resultado en céntimos, redondeado. Un operador al final se ignora. null si no es un importe válido (dividir por cero, negativo, enorme). */
export function evaluate(expr: string): Cents | null {
  const tokens = expr.replace(/[+−×÷,]+$/, '').split(/([+−×÷])/);
  const first = tokens[0]!;
  if (first === '') return 0;
  const cents = (t: string) => { const [w, d = ''] = t.split(','); return Number(w) * 100 + Number(d.padEnd(2, '0')); };
  let total = 0, term = cents(first), sign = 1;
  for (let i = 1; i < tokens.length; i += 2) {
    const op = tokens[i], v = cents(tokens[i + 1]!);
    if (op === '×') term = (term * v) / 100;
    else if (op === '÷') { if (!v) return null; term = (term * 100) / v; }
    else { total += sign * term; term = v; sign = op === '+' ? 1 : -1; }
  }
  const r = Math.round(total + sign * term);
  return r >= 0 && r <= MAX_AMOUNT ? r : null;
}
export const hasOperation = (expr: string): boolean => OPERATORS.some((o) => expr.includes(o));
/** Texto editable de un importe guardado. */
export const toExpr = (cents: Cents): string => { const d = String(cents % 100).padStart(2, '0'); return `${Math.floor(cents / 100)}${d === '00' ? '' : ',' + d}`; };
