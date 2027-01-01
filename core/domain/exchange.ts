/** Pagar en una moneda distinta de la del grupo. El cambio se guarda con el gasto: los saldos no varían con los días. */
import { CURRENCIES, decimalsOf, tidy, type Cents } from './money.ts';
import { rule } from './rule.ts';

interface Ratio { from: number; to: number; }
/** `from` de `currency` equivalen a `to` de la moneda del grupo, las dos en su unidad más pequeña. Son dos enteros para que no se pierda nada: valen el cambio del día y lo que cobró el banco. */
export interface Exchange extends Ratio { currency: string; }
const MAX = 1e15, PRECISION = 1e6;

export function checkExchange(x: Exchange, home: string): void {
  rule((CURRENCIES as readonly string[]).includes(x.currency), 'Esa moneda no está disponible');
  rule(x.currency !== home, 'El gasto ya está en la moneda del grupo');
  for (const n of [x.from, x.to]) rule(Number.isSafeInteger(n) && n > 0 && n <= MAX, 'Escribe a cuánto está el cambio');
}

/** Redondeado a la unidad más cercana. Los negativos, como los positivos. */
export function convert(amount: Cents, { from, to }: Ratio): Cents {
  const abs = (BigInt(Math.abs(amount)) * BigInt(to) * 2n + BigInt(from)) / (BigInt(from) * 2n); return amount < 0 ? 0 - Number(abs) : Number(abs);
}
/** Convierte varios importes de forma que sumen `total`: lo que se pierde al redondear va a los que más cerca estaban de la unidad siguiente. */
export function convertAll(amounts: readonly Cents[], { from, to }: Ratio, total: Cents): Cents[] {
  const f = BigInt(from), parts = amounts.map((a, i) => { const n = BigInt(a) * BigInt(to), rest = ((n % f) + f) % f; return { i, base: Number((n - rest) / f), rest }; });
  let left = total - parts.reduce((a, p) => a + p.base, 0); const out = parts.map((p) => p.base);
  for (const p of [...parts].sort((a, b) => (a.rest === b.rest ? a.i - b.i : a.rest > b.rest ? -1 : 1))) { if (left <= 0) break; out[p.i]!++; left--; }
  return out;
}

/** «1 € son 172,11 ¥», o al revés si así el número es mayor que uno: nadie dice «1 ¥ son 0,0058 €». `one`: la moneda de la que se dice una unidad. */
export interface Quote { one: string; other: string; value: number; }
export function quoteOf({ currency, from, to }: Exchange, home: string): Quote {
  const value = from / 10 ** decimalsOf(currency) / (to / 10 ** decimalsOf(home)); return value >= 1 ? { one: home, other: currency, value } : { one: currency, other: home, value: 1 / value };
}
export function fromQuote({ one, other, value }: Quote, home: string): Exchange {
  const a = PRECISION * 10 ** decimalsOf(one), b = Math.round(value * PRECISION) * 10 ** decimalsOf(other), d = divisor(a, b) || 1; return one === home ? { currency: other, from: b / d, to: a / d } : { currency: one, from: a / d, to: b / d };
}
const nice = (v: number, currency: string, decimals: number) => tidy(new Intl.NumberFormat('es-ES', { style: 'currency', currency, useGrouping: true, minimumFractionDigits: 0, maximumFractionDigits: decimals }).format(v));
/** «1 € = 172,11 JPY». */
export function quoteText(x: Exchange, home: string): string { const q = quoteOf(x, home); return `${nice(1, q.one, 0)} = ${nice(q.value, q.other, q.value < 1000 ? 4 : 2)}`; }
const divisor = (a: number, b: number): number => (b ? divisor(b, a % b) : a);
