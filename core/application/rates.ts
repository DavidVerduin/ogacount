/** A cuánto está una moneda un día. Solo es una ayuda: lo que vale es lo que se guarda en cada gasto, y siempre se puede escribir a mano. */
import { fromQuote, type Exchange } from '../domain/exchange.ts';
import { isDate } from '../domain/dates.ts';
import { rule } from '../domain/rule.ts';
import { OutsideError } from './errors.ts';
import { limiter } from './limiter.ts';
import type { Calendar, Clock, RateSource, RateTable } from './ports.ts';

const KEPT = 60, AGAIN_MS = 3600_000;
export interface RateDeps { source: RateSource; clock: Clock; calendar: Calendar; /** Cuántos días distintos se consultan fuera cada hora, entre todos. */ perHour?: number; }
export type Rates = ReturnType<typeof rateService>;
export function rateService({ source, clock, calendar, perHour = 60 }: RateDeps) {
  const kept = new Map<string, { at: number; table: RateTable }>(), asked = limiter(clock, perHour, 3600_000);
  /** La tabla de un día pasado no cambia; la de hoy, durante el día. */
  async function table(day: string, today: string): Promise<RateTable> {
    const old = kept.get(day); if (old && (day < today || clock.now() - old.at < AGAIN_MS)) return old.table;
    asked.hit('rates'); const fresh = await source.on(day);
    kept.delete(day); kept.set(day, { at: clock.now(), table: fresh }); for (const k of kept.keys()) { if (kept.size <= KEPT) break; kept.delete(k); }
    return fresh;
  }
  return {
    /** Una fecha que aún no ha llegado vale como hoy. */
    async on(currency: string, home: string, date: string): Promise<{ exchange: Exchange; date: string }> {
      rule(isDate(date), 'La fecha no es válida'); rule(currency !== home, 'El gasto ya está en la moneda del grupo');
      const today = calendar.today(), day = date < today ? date : today, { rates } = await table(day, today), a = rates[currency], b = rates[home];
      if (!a || !b) throw new OutsideError('No se sabe a cuánto estaba ese día. Escríbelo a mano');
      return { exchange: a >= b ? fromQuote({ one: home, other: currency, value: a / b }, home) : fromQuote({ one: currency, other: home, value: b / a }, home), date: day };
    },
  };
}
