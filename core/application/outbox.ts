/**
 * Órdenes apuntadas en el dispositivo hasta que el servidor las confirma. Aquí no se pierde nada: cada una sale de la lista solo cuando
 * está guardada o cuando alguien la descarta. Repetir un envío no duplica, porque el servidor reconoce el identificador.
 */
import { applyToExpense, createExpense, type OnExpense } from './apply.ts';
import type { ExpenseRecord } from './ports.ts';
import type { Group } from '../domain/group.ts';
import type { Story } from './story.ts';
import type { Shelf } from './usage-queue.ts';

/** `place`: nombre del grupo. `currency`: su moneda. `text`: qué hace, contado con palabras. `failed`: por qué no la admite el servidor; vacío si cayó con el alta de su gasto. */
export interface Waiting { group: string; place: string; currency?: string; text: Story; at: number; command: OnExpense & { id: string }; failed: string | null; }
/** Qué ha pasado al enviar una: guardada, hay que repetirlo más tarde, falta entrar en el grupo, o no se admite. */
export type Reply = 'ok' | 'later' | 'closed' | { refused: string };

export const expenseOf = (c: OnExpense): string => (c.type === 'expense.create' ? c.expense.id : c.expense);

/** Los gastos tal como quedarán cuando llegue lo que está pendiente. Lo que ya no se pueda aplicar se salta: lo dirá el servidor. */
export function project(g: Group, all: ReadonlyMap<string, ExpenseRecord>, l: readonly Waiting[]): ReadonlyMap<string, ExpenseRecord> {
  const mine = l.filter((w) => w.group === g.id && w.failed === null); if (!mine.length) return all;
  const m = new Map(all);
  for (const { command: c, at } of mine) {
    const e = m.get(expenseOf(c));
    try { if (c.type !== 'expense.create') { if (e) m.set(e.id, applyToExpense(e, c, g)); } else if (!e) m.set(c.expense.id, createExpense(c, g, at)); } catch { /* ya no se puede */ }
  }
  return m;
}

/** Cada orden tiene su propia clave, y así dos pestañas no se pisan. Las claves van por orden de llegada aunque alguien atrase el reloj. */
export function outbox({ shelf, prefix, now, changed = () => {} }: { shelf: Shelf; prefix: string; now: () => number; /** La lista ya es otra. */ changed?: () => void }) {
  interface Entry { key: string; kept: boolean; w: Waiting; }
  const start = `${prefix}.`, safe = <T>(fn: () => T, otherwise: T): T => { try { return fn(); } catch { return otherwise; } };
  let all: Entry[] = [], n = 0;
  const load = (): Entry[] => safe(() => Array.from({ length: shelf.length }, (_, i) => shelf.key(i)).filter((k): k is string => !!k?.startsWith(start)).sort(), []).flatMap((key) => {
    const w = safe(() => JSON.parse(shelf.getItem(key) ?? 'null') as Waiting | null, null); return w?.command?.id && w.group ? [{ key, kept: true, w }] : [];
  });
  const save = (e: Entry) => safe(() => { shelf.setItem(e.key, JSON.stringify(e.w)); return true; }, false);
  const find = (id: string) => all.find((e) => e.w.command.id === id);
  /** Ella y, si es el alta de un gasto, todo lo que se hizo después con él: sin el alta no tiene sentido. */
  const family = (x: Entry) => (x.w.command.type !== 'expense.create' ? [x] : all.slice(all.indexOf(x)).filter((e) => e.w.group === x.w.group && expenseOf(e.w.command) === expenseOf(x.w.command)));
  const remove = (l: readonly Entry[]) => { all = all.filter((e) => !l.includes(e)); for (const e of l) safe(() => shelf.removeItem(e.key), undefined); changed(); };
  const mark = (l: readonly Entry[], why: (e: Entry) => string | null) => { for (const e of l) { e.w = { ...e.w, failed: why(e) }; if (e.kept) save(e); } changed(); };
  all = load();
  return {
    get list(): readonly Waiting[] { return all.map((e) => e.w); },
    has: (id: string) => !!find(id),
    /** Falso si el dispositivo no la ha podido guardar: entonces vive solo mientras la aplicación siga abierta. */
    add(x: Omit<Waiting, 'at' | 'failed'>): boolean {
      const last = all.at(-1)?.key.slice(start.length, start.length + 15), at = now(), e: Entry = { key: `${start}${String(Math.max(at, Number(last ?? 0))).padStart(15, '0')}-${String(n++).padStart(6, '0')}-${x.command.id}`, kept: true, w: { ...x, at, failed: null } };
      e.kept = save(e); all = [...all, e]; changed(); return e.kept;
    },
    /** Lo que haya apuntado o enviado otra pestaña. */
    reload() { const disk = load(), known = new Set(disk.map((e) => e.key)); all = [...disk, ...all.filter((e) => !e.kept && !known.has(e.key))].sort((a, b) => (a.key < b.key ? -1 : 1)); changed(); },
    /** La envía otra vez, con lo que dependía de ella. */
    retry(id: string) { const e = find(id); if (e) mark(family(e), () => null); },
    drop(id: string) { const e = find(id); if (e) remove(family(e)); },
    clear(group?: string) { remove(all.filter((e) => group === undefined || e.w.group === group)); },
    /**
     * Envía en orden lo que haya, también lo que llegue mientras tanto. Falso si se ha parado porque no hay conexión.
     * Que un grupo pida la contraseña o no admita algo no detiene a los demás.
     */
    async drain(send: (w: Waiting) => Promise<Reply>): Promise<boolean> {
      const closed = new Set<string>();
      for (;;) {
        const e = all.find((x) => x.w.failed === null && !closed.has(x.w.group)); if (!e) return true;
        const r = await send(e.w);
        if (r === 'later') return false;
        if (r === 'closed') closed.add(e.w.group); else if (r === 'ok') remove([e]); else mark(family(e), (x) => (x === e ? r.refused : ''));
      }
    },
  };
}
