/**
 * Cola de la medición en el dispositivo, aparte de la de los datos. Nunca lanza errores: si algo falla, se pierde una medición, no un gasto.
 * Cada elemento tiene su propia clave, y así dos pestañas no se pisan.
 */
import { MAX_SENT, sequel, trip, type Sequel, type Trip, type UsageReport } from './usage.ts';

const STALE_MS = 30 * 60_000;
/** Donde se guarda: en un navegador, su almacén local. */
export interface Shelf { readonly length: number; key(i: number): string | null; getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void; }
/** `send` devuelve falso si hay que repetirlo más tarde. */
export interface QueueDeps { shelf: Shelf; prefix: string; now: () => number; send: (r: UsageReport) => Promise<boolean>; max?: number; }

export function usageQueue({ shelf, prefix, now, send, max = 200 }: QueueDeps) {
  const ready = `${prefix}.listo.`, draft = `${prefix}.borrador.`; let n = 0, busy = false;
  const safe = <T>(fn: () => T, otherwise: T): T => { try { return fn(); } catch { return otherwise; } };
  const keys = (start: string) => safe(() => Array.from({ length: shelf.length }, (_, i) => shelf.key(i)).filter((k): k is string => !!k?.startsWith(start)).sort(), []);
  const read = (k: string): any => safe(() => JSON.parse(shelf.getItem(k) ?? 'null'), null), drop = (k: string) => safe(() => shelf.removeItem(k), undefined);
  const add = (x: { trip: Trip } | { sequel: Sequel }) => {
    const l = keys(ready); for (const k of l.slice(0, Math.max(0, l.length - max + 1))) drop(k); // lleno: fuera lo más antiguo
    safe(() => shelf.setItem(`${ready}${String(now()).padStart(15, '0')}-${String(n++).padStart(6, '0')}-${('trip' in x ? x.trip : x.sequel).id}`, JSON.stringify(x)), undefined);
  };
  /** Lo guardado puede ser de una versión anterior: lo que ya no valga se descarta sin enviarlo. */
  const valid = <T>(shape: { parse(v: unknown, at: string): T }, l: any[], field: string): T[] => l.flatMap((x) => (x?.[field] ? safe(() => [shape.parse(x[field], '')], []) : []));
  return {
    /** Guarda el recorrido en curso, por si la aplicación se cierra. */
    keep: (t: Trip) => safe(() => shelf.setItem(draft + t.id, JSON.stringify({ at: now(), trip: t })), undefined),
    /** Como si no hubiera empezado. */
    forget: (id: string) => drop(draft + id),
    push(t: Trip) { drop(draft + t.id); add({ trip: t }); },
    follow: (s: Sequel) => add({ sequel: s }),
    /** Los que quedaron a medias hace rato se dan por terminados como estaban. */
    collect() { for (const k of keys(draft)) { const d = read(k); if (d && now() - d.at < STALE_MS) continue; drop(k); if (d?.trip) add({ trip: d.trip }); } },
    async flush(): Promise<void> {
      if (busy) return; busy = true;
      try {
        for (let l = keys(ready); l.length; l = keys(ready)) {
          const part = l.slice(0, MAX_SENT), all = part.map(read), report = { trips: valid(trip, all, 'trip'), sequels: valid(sequel, all, 'sequel') };
          if ((report.trips.length || report.sequels.length) && !(await send(report))) return;
          part.forEach(drop); if (keys(ready)[0] === part[0]) return; // no se deja borrar: no insistir sin fin
        }
      } catch { /* se repetirá más tarde */ } finally { busy = false; }
    },
    clear() { for (const k of [...keys(ready), ...keys(draft)]) drop(k); },
    get size() { return keys(ready).length; },
  };
}
