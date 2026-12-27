import type { Clock } from './ports.ts';
import { TooManyError } from './errors.ts';

/** Límite de intentos por ventana de tiempo, en memoria. */
export function limiter(clock: Clock, max: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  const recent = (key: string) => (hits.get(key) ?? []).filter((t) => t > clock.now() - windowMs);
  return {
    /** Cuenta un intento, o lanza un error si ya hubo demasiados. Se cuenta antes de comprobar: si no, muchos a la vez se saltarían el límite. */
    hit(key: string): void {
      const l = recent(key);
      if (l.length >= max) { const wait = Math.ceil((l[0]! + windowMs - clock.now()) / 60_000); throw new TooManyError(`Demasiados intentos. Prueba dentro de ${wait} min`); }
      if (hits.size > 10_000) for (const k of hits.keys()) if (!recent(k).length) hits.delete(k);
      hits.set(key, [...l, clock.now()]);
    },
    /** El intento era bueno: no cuenta. */
    forgive(key: string): void { const l = recent(key).slice(0, -1); if (l.length) hits.set(key, l); else hits.delete(key); },
  };
}

/** Cuántas veces se puede hacer algo en cada tramo de tiempo. Solo guarda un número por clave: sirve para topes altos, que se consultan en cada petición. */
export function budget(clock: Clock, max: number, windowMs: number): (key: string) => boolean {
  let from = clock.now(), used = new Map<string, number>();
  return (key) => {
    if (clock.now() - from >= windowMs) { from = clock.now(); used = new Map(); }
    const n = (used.get(key) ?? 0) + 1; used.set(key, n);
    return n <= max;
  };
}
