import { effect, inject, Injectable, untracked } from '@angular/core';
import { recorder, THEME_IDS, type Control, type Input, type Journey, type Outcome, type Sequel, type Trip, type UsageReport } from '@core/application/usage';
import { usageQueue } from '@core/application/usage-queue';
import { newId, request } from './api';
import { Look } from './look';
import { Prefs } from './prefs';
import { today } from './when';

declare const APP_VERSION: string | undefined;
/** Día en que se construyó la aplicación: sirve para comparar antes y después de un cambio. */
const VERSION = typeof APP_VERSION === 'string' ? APP_VERSION : 'desarrollo';
/** Margen para dar por hecho que deshacer o corregir se debe a un error al apuntar. */ const SOON_MS = 10 * 60_000;
/** Un recorrido en marcha. */
export interface Track<J extends Journey> {
  tap(c: Control<J>): void; field(c: Control<J>, empty?: boolean): void; error(c: Control<J>): void;
  /** Lo que se ha guardado: si se deshace o se corrige enseguida, se anota. */ saved(x: { change: string | undefined; expense: string }): void;
  /** No cuenta: era una práctica. */ drop(): void;
  /** Sin `result`, como diga `closing`. Terminarlo otra vez no hace nada. */ end(result?: Outcome<J>): void;
}
const nothing = () => {};
/** El de quien no quiere que se mida. */
export const IDLE: Track<any> = { tap: nothing, field: nothing, error: nothing, saved: nothing, drop: nothing, end: nothing };
interface Open { id: string; type: Journey; trip: () => Trip; pause(): void; resume(): void; undo(): void; sequel?: Sequel; }

/**
 * Medición de uso: por dónde se pasa y cuánto se tarda. Solo controles y tiempos, nunca contenido.
 * Nada de lo que hace puede fallar hacia fuera ni hacer esperar a quien usa la aplicación.
 */
@Injectable({ providedIn: 'root' })
export class Usage {
  private readonly prefs = inject(Prefs); private readonly look = inject(Look); private readonly open = new Set<Open>();
  private readonly queue = usageQueue({ shelf: localStorage, prefix: 'ogacount.uso', now: Date.now, send: (r) => this.send(r) });
  private used: Record<Input, number> = { touch: 0, mouse: 0, keyboard: 0 }; private done: { id: string; change: string | undefined; expense: string; at: number }[] = [];

  constructor() {
    document.addEventListener('pointerdown', (e) => { this.used[e.pointerType === 'mouse' ? 'mouse' : 'touch']++; }, { capture: true, passive: true });
    // Escribir en un campo no cuenta como manejarla con el teclado: en un móvil también se hace.
    document.addEventListener('keydown', (e) => { if (e.key === 'Tab' || !(e.target as HTMLElement).closest?.('input,select,textarea')) this.used.keyboard++; }, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => (document.hidden ? this.away() : this.open.forEach((o) => o.resume())));
    addEventListener('online', () => void this.queue.flush());
    effect(() => { const on = this.prefs.usage(); untracked(() => { if (on) { this.queue.collect(); void this.queue.flush(); } else { this.open.clear(); this.done = []; this.queue.clear(); } }); });
  }
  /** `closing`: cómo quedaría si acabara en este momento. */
  start<J extends Journey>(type: J, closing: (touched: boolean) => Outcome<J>): Track<J> {
    if (!untracked(this.prefs.usage)) return IDLE;
    const id = newId(), theme = THEME_IDS.find((t) => t === untracked(this.look.choice)) ?? 'auto', rec = recorder(type, { id, day: today(), device: device(), theme, version: VERSION, online: navigator.onLine }, () => performance.now());
    this.used = { touch: 0, mouse: 0, keyboard: 0 }; const now = (result = untracked(() => closing(rec.touched))) => rec.end(result, this.input());
    const o: Open = { id, type, trip: () => now(), pause: rec.pause, resume: rec.resume, undo: () => (rec.tap as (c: string) => void)('undo') }; this.open.add(o); this.queue.keep(o.trip());
    return {
      tap: rec.tap, field: rec.field, error: rec.error,
      saved: (x) => { if (this.open.has(o)) this.done = [...this.done.slice(-20), { id, ...x, at: Date.now() }]; },
      drop: () => { if (this.open.delete(o)) this.queue.forget(id); },
      end: (result) => { if (!this.open.delete(o)) return; this.queue.push(now(result)); if (o.sequel) this.queue.follow(o.sequel); void this.queue.flush(); },
    };
  }
  /** Se ha deshecho un cambio. */
  undone(change: string) { if (!this.after((d) => d.change === change, 'undone')) for (const o of this.open) if (o.type === 'ticket') o.undo(); }
  /** Se ha modificado un gasto ya guardado. */
  corrected(expense: string) { this.after((d) => d.expense === expense, 'corrected'); }
  private after(which: (d: Usage['done'][number]) => boolean, after: Sequel['after']) {
    const d = this.done.find((x) => which(x) && Date.now() - x.at < SOON_MS); if (!d) return false;
    // Si su recorrido sigue abierto, irá detrás de él: antes, el servidor no sabría a cuál se refiere.
    const s = { id: d.id, after }, o = [...this.open].find((x) => x.id === d.id); this.done = this.done.filter((x) => x !== d); if (o) o.sequel ??= s; else { this.queue.follow(s); void this.queue.flush(); } return true;
  }
  /** En segundo plano puede que ya no se vuelva: se envía cómo va. Si se vuelve y acaba, la versión completa sustituye a esta. */
  private away() {
    const trips = [...this.open].map((o) => { o.pause(); const t = o.trip(); this.queue.keep(t); return t; }); if (trips.length) this.send({ trips, sequels: [] }).catch(nothing);
  }
  private input(): Input { const u = this.used, top = Math.max(u.touch, u.mouse, u.keyboard); return !top ? (coarse() ? 'touch' : 'mouse') : u.touch === top ? 'touch' : u.mouse === top ? 'mouse' : 'keyboard'; }
  private async send(r: UsageReport) {
    const { status } = await request('POST', '/usage', r, { keepalive: true, limit: 20_000 });
    return status < 300 || status === 400; // 400: no lo admitirá nunca, no tiene sentido insistir
  }
}
const coarse = () => matchMedia('(pointer: coarse)').matches;
const device = () => (!coarse() ? 'desktop' : Math.min(screen.width, screen.height) < 600 ? 'phone' : 'tablet');
