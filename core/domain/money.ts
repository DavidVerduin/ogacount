/** Importes enteros en la unidad más pequeña de su moneda: céntimos de euro, o yenes, que no tienen. Nunca se opera con decimales. */
export type Cents = number;

/** 10 millones: con los pesos más altos, las multiplicaciones siguen siendo exactas. */
export const MAX_AMOUNT: Cents = 1_000_000_000;

export const isAmount = (v: unknown): v is Cents => Number.isSafeInteger(v) && Math.abs(v as number) <= MAX_AMOUNT;

/** Las que se pueden elegir, para un grupo o para un gasto. */
export const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'MXN', 'ARS', 'COP', 'PEN', 'BRL', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'RON', 'MAD', 'TRY', 'CAD', 'AUD', 'THB', 'JPY', 'KRW', 'CNY', 'HKD', 'TWD', 'SGD', 'INR', 'IDR', 'MYR', 'PHP', 'VND', 'ILS', 'HUF', 'ISK', 'NZD', 'ZAR', 'CLP', 'UYU', 'DOP', 'CRC', 'TND', 'EGP', 'AED', 'ALL', 'RSD', 'GEL'] as const;
/** La rupia indonesia tiene céntimos en teoría: nadie los usa, y con ellos una noche de hotel no cabría en el importe máximo. */
const DECIMALS: Record<string, number> = { JPY: 0, KRW: 0, VND: 0, IDR: 0, ISK: 0, CLP: 0, TND: 3 };
export const decimalsOf = (currency: string): number => DECIMALS[currency] ?? 2;

const formats = new Map<string, Intl.NumberFormat>();
/** «12,50 €», con un espacio que no se parte entre líneas. */
export function money(cents: Cents, currency = 'EUR'): string {
  let f = formats.get(currency); const d = decimalsOf(currency);
  if (!f) formats.set(currency, (f = new Intl.NumberFormat('es-ES', { style: 'currency', currency, useGrouping: true, minimumFractionDigits: d, maximumFractionDigits: d })));
  return tidy(f.format(cents / 10 ** d));
}
export const tidy = (s: string): string => s.replace(/\u00a0/g, '\u202f').replace('-', '−');
