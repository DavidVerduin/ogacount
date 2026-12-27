/** Importes en céntimos enteros. Nunca se opera con decimales. */
export type Cents = number;

/** 10 millones: con los pesos más altos, las multiplicaciones siguen siendo exactas. */
export const MAX_AMOUNT: Cents = 1_000_000_000;

export const isAmount = (v: unknown): v is Cents => Number.isSafeInteger(v) && Math.abs(v as number) <= MAX_AMOUNT;

const formats = new Map<string, Intl.NumberFormat>();
/** «12,50 €», con un espacio que no se parte entre líneas. */
export function money(cents: Cents, currency = 'EUR'): string {
  let f = formats.get(currency);
  if (!f) formats.set(currency, (f = new Intl.NumberFormat('es-ES', { style: 'currency', currency, useGrouping: true, minimumFractionDigits: 2, maximumFractionDigits: 2 })));
  return f.format(cents / 100).replace(/\u00a0/g, '\u202f').replace('-', '−');
}
