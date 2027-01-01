import { evaluate } from '@core/domain/calc';
import type { Exchange } from '@core/domain/exchange';
import { CURRENCIES, type Cents } from '@core/domain/money';

/** Importe para escribir en un campo: «12,50». */
export const plain = (c: Cents, decimals = 2) => (c / 10 ** decimals).toFixed(decimals).replace('.', ',');
/** Lo escrito en un campo, en la unidad más pequeña de su moneda. Vacío es cero; `null`, no se entiende. */
export function readAmount(text: string, decimals = 2): Cents | null {
  // Sin decimales, un punto o una coma solo pueden separar los miles.
  const t = text.trim(), s = decimals ? t.replace('.', ',') : t.replace(/[.,](?=\d{3}(?:\D|$))/g, '');
  return new RegExp(decimals ? `^\\d{0,8}(,\\d{0,${decimals}})?$` : '^\\d{0,9}$').test(s) ? evaluate(s.startsWith(',') ? `0${s}` : s, decimals) : null;
}

/** En qué moneda van los importes de un gasto. `home`: la del grupo. */
export const coinOf = (e: { exchange?: Exchange | null | undefined } | null | undefined, home: string): string => e?.exchange?.currency ?? home;
const names = new Intl.DisplayNames('es', { type: 'currency' }), order = new Intl.Collator('es');
/** Para elegir moneda: primero `first`, y el resto por su nombre. */
export function currencyList(first: readonly string[]): { code: string; name: string }[] {
  const name = (code: string) => ({ code, name: `${names.of(code)} (${code})` }); return [...first.map(name), ...CURRENCIES.filter((c) => !first.includes(c)).map(name).sort((a, b) => order.compare(a.name, b.name))];
}
