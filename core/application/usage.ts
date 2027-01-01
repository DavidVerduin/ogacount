/**
 * Medición de uso: por dónde se pasa y cuánto se tarda en cada recorrido.
 * Solo se admite lo que está en estas listas. Nunca importes, nombres, notas, ni quién es o con quién comparte.
 */
import type { Viewer } from './access.ts';
import { limiter } from './limiter.ts';
import type { Clock, UsageLog } from './ports.ts';
import { flag, integer, list, object, oneOf, tagged, text, type Infer } from './shape.ts';

/** Qué se puede tocar en cada recorrido y cómo puede acabar. */
export const JOURNEYS = {
  /** Apuntar un gasto nuevo. */
  expense: { controls: ['digit', 'operation', 'erase', 'title', 'payer', 'shares', 'date', 'note', 'category', 'currency', 'repeat', 'itemize', 'save'], results: ['saved', 'itemized', 'cancelled', 'abandoned'] },
  /** Repartir un ticket: al salir está todo repartido, queda algo o solo se ha mirado. */
  ticket: { controls: ['line', 'paste', 'join', 'leave', 'everyone', 'options', 'extra', 'share', 'totals', 'simplify', 'undo'], results: ['settled', 'pending', 'looked'] },
  /** Entrar en un grupo con el enlace. */
  enter: { controls: ['password', 'pick', 'add', 'account'], results: ['entered', 'abandoned'] },
  /** Ver los saldos y apuntar un pago. */
  settle: { controls: ['pay', 'save', 'why', 'summary'], results: ['paid', 'looked'] },
} as const;
export type Journey = keyof typeof JOURNEYS;
export type Control<J extends Journey> = (typeof JOURNEYS)[J]['controls'][number];
export type Outcome<J extends Journey> = (typeof JOURNEYS)[J]['results'][number];
/** Tocar, rellenar, volver a cambiar, vaciar, o que la aplicación diga que algo no vale. */
export const ACTIONS = ['tap', 'fill', 'fix', 'clear', 'error'] as const;
export const DEVICES = ['phone', 'tablet', 'desktop'] as const, INPUTS = ['touch', 'mouse', 'keyboard'] as const;
export const THEME_IDS = ['menta', 'coral', 'lavanda', 'noche', 'bosque', 'ciruela'] as const, AFTER = ['undone', 'corrected'] as const;
export type Input = (typeof INPUTS)[number];
export const MAX_STEPS = 60, MAX_MS = 6 * 3600_000, MAX_SENT = 20;
/** Días que se conserva el detalle. Después quedan totales. */
export const KEEP_DAYS = 180;
/** El envío no exige haber entrado: sin un tope, un extraño podría llenar el disco. */
const MAX_KEPT = 50_000, PER_HOUR = 120;

const uid = text({ max: 22, pattern: /^[\w-]{22}$/ });
const body = <const C extends string, const R extends string>({ controls, results }: { controls: readonly C[]; results: readonly R[] }) => ({
  result: oneOf(...results),
  /** `t`: milisegundos desde el principio. `n`: veces seguidas. */
  steps: list(object({ c: oneOf(...controls), a: oneOf(...ACTIONS), t: integer(0, MAX_MS), n: integer(1, 1000) }), MAX_STEPS),
});
export const trip = tagged({
  id: uid, day: text({ max: 10, pattern: /^\d{4}-\d{2}-\d{2}$/ }), device: oneOf(...DEVICES), input: oneOf(...INPUTS), theme: oneOf('auto', ...THEME_IDS),
  version: text({ max: 10, pattern: /^(\d{4}\.\d{2}\.\d{2}|desarrollo)$/ }), online: flag, ms: integer(0, MAX_MS),
}, { expense: body(JOURNEYS.expense), ticket: body(JOURNEYS.ticket), enter: body(JOURNEYS.enter), settle: body(JOURNEYS.settle) });
/** Lo que pasó poco después con algo ya guardado. */
export const sequel = object({ id: uid, after: oneOf(...AFTER) });
export const usageReport = object({ trips: list(trip, MAX_SENT), sequels: list(sequel, MAX_SENT) });
export type Trip = Infer<typeof trip>;
export type Sequel = Infer<typeof sequel>;
export type UsageReport = Infer<typeof usageReport>;
/** Toques de un recorrido, sin contar los avisos de error. */
export const tapsOf = (t: Trip): number => t.steps.reduce((a: number, s: { a: string; n: number }) => a + (s.a === 'error' ? 0 : s.n), 0);
/** Lo que se sabe al empezar. */
export type Head = Pick<Trip, 'id' | 'day' | 'device' | 'theme' | 'version' | 'online'>;

/** Graba un recorrido. El tiempo se detiene mientras la aplicación está en segundo plano. */
export function recorder<J extends Journey>(type: J, head: Head, now: () => number) {
  const steps: { c: Control<J>; a: (typeof ACTIONS)[number]; t: number; n: number }[] = [], touched = new Set<Control<J>>();
  let before = 0, since: number | null = now();
  const elapsed = () => Math.min(MAX_MS, Math.max(0, Math.round(before + (since === null ? 0 : now() - since))));
  const add = (c: Control<J>, a: (typeof ACTIONS)[number]) => {
    const last = steps.at(-1);
    if (last?.c === c && last.a === a) last.n = Math.min(1000, last.n + 1); else if (steps.length < MAX_STEPS) steps.push({ c, a, t: elapsed(), n: 1 });
  };
  return {
    tap: (c: Control<J>) => add(c, 'tap'),
    error: (c: Control<J>) => add(c, 'error'),
    /** Un campo ha cambiado. Volver a cambiarlo cuenta como corrección. */
    field(c: Control<J>, empty = false) { add(c, empty ? 'clear' : touched.has(c) ? 'fix' : 'fill'); touched.add(c); },
    pause() { if (since !== null) { before += now() - since; since = null; } },
    resume() { since ??= now(); },
    get touched() { return steps.length > 0; },
    /** Cómo queda si acabara ahora. */
    end: (result: Outcome<J>, input: Input): Trip => ({ type, ...head, input, ms: elapsed(), result, steps: steps.map((s) => ({ ...s })) }) as unknown as Trip,
  };
}

export interface UsageDeps { log: UsageLog; clock: Clock; perHour?: number; maxKept?: number; }
export type UsageControl = ReturnType<typeof usageService>;
export function usageService({ log, clock, perHour = PER_HOUR, maxKept = MAX_KEPT }: UsageDeps) {
  const sends = limiter(clock, perHour, 3600_000), day = (shift = 0) => new Date(clock.now() + shift * 864e5).toISOString().slice(0, 10);
  return {
    /** Repetir un envío no duplica nada. Quien aún no ha entrado en ningún sitio solo puede contar cómo intenta entrar. */
    async record(origin: string, viewer: Viewer | null, { trips, sequels }: UsageReport): Promise<{ stored: number }> {
      sends.hit(origin); if (viewer?.user?.prefs.usage === false || (await log.count()) >= maxKept) return { stored: 0 };
      const first = day(-KEEP_DAYS), last = day(1), ok = trips.filter((t) => viewer || t.type === 'enter').map((t) => (t.day < first || t.day > last ? { ...t, day: day() } : t));
      return { stored: await log.save(ok, viewer ? sequels : []) };
    },
    /** Pasa a totales por día lo que supera el plazo, y borra el detalle. Devuelve cuántos. */
    purge: () => log.fold(day(-KEEP_DAYS)),
  };
}
