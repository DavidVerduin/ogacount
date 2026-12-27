/** Reparto exacto de un importe. Nunca se pierde ni se inventa un céntimo. */
import type { Cents } from './money.ts';
import { rule } from './rule.ts';

/** Peso máximo de una persona en un reparto. */
export const MAX_WEIGHT = 1_000_000;

/** Cómo participa alguien: con un peso (`weight`) o con un importe fijo en céntimos (`fixed`). */
export interface Share { member: string; mode: 'weight' | 'fixed'; value: number; }

/** Número estable a partir de un texto. Solo se usa para desempatar. */
function hash(s: string): number {
  let x = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 0x01000193);
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b); x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

/**
 * Reparte `total` según los pesos. Los céntimos sueltos van a quien más se acerca a ellos; en caso de empate decide `seed`:
 * no caen siempre en la misma persona, no dependen del orden de la lista y no cambian al volver a calcular.
 */
export function allocate(total: Cents, weights: Iterable<readonly [string, number]>, seed: string): Map<string, Cents> {
  const list = [...weights].filter(([, w]) => w > 0), sum = list.reduce((a, [, w]) => a + BigInt(w), 0n);
  if (!sum) throw new RangeError('Hace falta algún peso');
  const sign = total < 0 ? -1 : 1, abs = BigInt(Math.abs(total));
  const parts = list.map(([key, w]) => { const p = abs * BigInt(w); return { key, base: Number(p / sum), rest: p % sum, tie: hash(`${seed}|${key}`) }; });
  let left = Number(abs) - parts.reduce((a, p) => a + p.base, 0);
  const order = [...parts].sort((a, b) => (a.rest === b.rest ? a.tie - b.tie || (a.key < b.key ? -1 : 1) : a.rest > b.rest ? -1 : 1));
  for (const p of order) { if (!left) break; p.base++; left--; }
  return new Map(parts.map((p) => [p.key, p.base ? sign * p.base : 0]));
}

/** «Entre todos»: cada participante con su coeficiente. Quien tiene coeficiente cero no entra. */
export const everyone = (weights: Iterable<readonly [string, number]>): Share[] =>
  [...weights].filter(([, w]) => w > 0).map(([member, value]) => ({ member, mode: 'weight', value }));

/** Resultado de repartir algo: lo de cada uno y lo que todavía no es de nadie. */
export interface Portion { shares: Map<string, Cents>; unassigned: Cents; }

/** Primero los importes fijos; lo que queda, entre quienes van con peso. Si no hay nadie con peso, queda sin asignar. */
export function portion(amount: Cents, shares: readonly Share[], seed: string): Portion {
  const out = new Map<string, Cents>(); let rest = amount;
  for (const s of shares) if (s.mode === 'fixed') { out.set(s.member, s.value); rest -= s.value; }
  const weights = shares.filter((s) => s.mode === 'weight').map((s) => [s.member, s.value] as const);
  if (!weights.length) return { shares: out, unassigned: rest };
  for (const [k, v] of allocate(rest, weights, seed)) out.set(k, v);
  return { shares: out, unassigned: 0 };
}

/** Comprueba los apuntados de una línea. `what` nombra la línea en los mensajes y `format` escribe un importe. */
export function checkShares(shares: readonly Share[], amount: Cents, members: ReadonlySet<string>, what: string, format: (c: Cents) => string): void {
  const seen = new Set<string>(); let fixed = 0;
  for (const s of shares) {
    rule(members.has(s.member), `${what}: hay alguien que no está en el grupo`);
    rule(!seen.has(s.member), `${what}: hay alguien repetido`); seen.add(s.member);
    rule(Number.isSafeInteger(s.value) && s.value > 0, `${what}: cada parte debe ser mayor que cero`);
    if (s.mode === 'fixed') { rule(amount > 0, `${what}: un descuento no admite importes fijos`); fixed += s.value; }
    else rule(s.mode === 'weight' && s.value <= MAX_WEIGHT, `${what}: coeficiente no válido`);
  }
  rule(fixed <= Math.max(0, amount), `${what}: los importes fijos suman ${format(fixed)} y solo hay ${format(amount)}`);
}
