import { toExpr } from '@core/domain/calc';
import { totalOf } from '@core/domain/expense';
import type { ExpenseRecord } from '@core/application/ports';
import type { Every } from '@core/domain/repeat';
import type { Share } from '@core/domain/split';
import { plain } from './amount';
import { DRAFTS, shelf } from './shelf';

/** Un gasto a medio escribir. Los importes son el texto tal como se teclea. */
export interface Draft { title: string; date: string; note: string; amount: string; /** Con varios, cuánto puso cada uno. */ payers: { member: string; amount: string }[]; shares: Share[]; /** Cada cuánto se repite. Sin nada, no se repite. */ every?: Every | ''; }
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

export const draftOf = (e: ExpenseRecord): Draft => ({ title: e.title, date: e.date, note: e.note, amount: toExpr(totalOf(e)), payers: e.payers.map((p) => ({ member: p.member, amount: p.amount === null ? '' : plain(p.amount) })), shares: e.items[0]?.shares ?? [] });
