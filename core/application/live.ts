/** Avisos en vivo: a quien mira un grupo se le dice que hay algo nuevo y quién más está en el mismo gasto. Vive en memoria: tras un reinicio, cada uno vuelve a conectarse. */
import type { Publisher } from './ports.ts';

/** `changed`: el grupo va por el cambio `seq`. Los datos se piden aparte, y así nadie recibe por aquí nada que no pueda leer. */
export type LiveEvent = { type: 'changed'; seq: number } | { type: 'watching'; members: string[] } | { type: 'ping' };
/** Alguien que mira. `expense`: el gasto que tiene abierto. */
export interface Watcher { member: string | null; expense: string | null; send(e: LiveEvent): void; }
export interface Live extends Publisher {
  /** Empieza a mirar un grupo. Devuelve cómo dejar de hacerlo. */
  watch(group: string, w: Watcher): () => void;
}

export function liveService(): Live {
  const groups = new Map<string, Set<Watcher>>();
  /** A quienes tienen abierto un gasto, quiénes son. Una persona con dos dispositivos cuenta una vez. */
  const tell = (all: ReadonlySet<Watcher>, expense: string | null) => {
    if (!expense) return;
    const l = [...all].filter((w) => w.expense === expense), members = [...new Set(l.flatMap((w) => w.member ?? []))];
    for (const w of l) w.send({ type: 'watching', members });
  };
  return {
    changed: (group, seq) => { for (const w of groups.get(group) ?? []) w.send({ type: 'changed', seq }); },
    watch(group, w) {
      const all = groups.get(group) ?? new Set<Watcher>();
      groups.set(group, all.add(w)); tell(all, w.expense);
      return () => { if (!all.delete(w)) return; if (!all.size) groups.delete(group); tell(all, w.expense); };
    },
  };
}
