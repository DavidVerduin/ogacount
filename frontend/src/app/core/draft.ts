import { evaluate, toExpr } from '@core/domain/calc';
import type { Category } from '@core/domain/category';
import type { Exchange } from '@core/domain/exchange';
import { totalOf } from '@core/domain/expense';
import { decimalsOf } from '@core/domain/money';
import type { ExpenseRecord } from '@core/application/ports';
import type { Every } from '@core/domain/repeat';
import type { Share } from '@core/domain/split';
import { plain, readAmount } from './amount';
import { DRAFTS, shelf } from './shelf';

/** Un gasto a medio escribir. Los importes son el texto tal como se teclea. */
export interface Draft { title: string; date: string; note: string; amount: string; /** Con varios, cuánto puso cada uno. */ payers: { member: string; amount: string }[]; shares: Share[]; /** Cada cuánto se repite. Sin nada, no se repite. */ every?: Every | ''; /** Se pagó en otra moneda. Con `from` a cero aún no se sabe el cambio. */ exchange?: Exchange | null; /** El cambio está puesto a mano o ya guardado. */ typed?: boolean; /** Elegida a mano. Sin ella, la que sugiere el nombre. */ category?: Category | null; }
interface Saved { /** Versión del gasto sobre la que se escribía. */ seq: number; draft: Draft; }

const key = (group: string, expense: string) => `${DRAFTS}${group}.${expense}`;
/** Lo que quedó a medias. Si el gasto ha cambiado mientras tanto, ya no sirve. */
export function readDraft(group: string, expense: string, seq: number): Draft | null {
  try { const s = JSON.parse(shelf.getItem(key(group, expense)) ?? 'null') as Saved | null; return s?.seq === seq ? s.draft : null; } catch { return null; }
}
/** Con `null` se olvida. Sin espacio en el dispositivo se sigue sin borrador. */
export function writeDraft(group: string, expense: string, seq: number, draft: Draft | null): void {
  try { if (draft) shelf.setItem(key(group, expense), JSON.stringify({ seq, draft })); else shelf.removeItem(key(group, expense)); } catch { /* no es imprescindible */ }
}
export function dropDrafts(group: string): void { for (const k of Array.from({ length: shelf.length }, (_, i) => shelf.key(i)!)) if (k.startsWith(key(group, ''))) shelf.removeItem(k); }

/** `home`: la moneda del grupo. */
export function draftOf(e: ExpenseRecord, home: string): Draft {
  const d = decimalsOf(e.exchange?.currency ?? home); return { title: e.title, date: e.date, note: e.note, amount: toExpr(totalOf(e), d), payers: e.payers.map((p) => ({ member: p.member, amount: p.amount === null ? '' : plain(p.amount, d) })), shares: e.items[0]?.shares ?? [], exchange: e.exchange ?? null, typed: !!e.exchange, category: e.category ?? null };
}
/** Lo escrito, con los decimales de otra moneda: «1200» sigue siendo 1200, y «12,50» en una que no los tiene, 13. */
export function recast(d: Draft, from: number, to: number): Partial<Draft> {
  if (from === to) return {}; const k = 10 ** (to - from), put = (t: string, v: number | null, write: (c: number, d: number) => string) => (t && v !== null ? write(Math.round(v * k), to) : t);
  return { amount: put(d.amount, evaluate(d.amount, from), toExpr), payers: d.payers.map((p) => ({ ...p, amount: put(p.amount, readAmount(p.amount, from), plain) })), shares: d.shares.map((s) => (s.mode === 'fixed' ? { ...s, value: Math.round(s.value * k) } : s)) };
}
