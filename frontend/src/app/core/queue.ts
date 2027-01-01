import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import type { Result } from '@core/application/contract';
import { outbox, type Reply, type Waiting } from '@core/application/outbox';
import type { Change } from '@core/application/ports';
import { ApiError, get, online } from './api';
import { shelf } from './shelf';
import { Toast } from './toast';

/** Quien da una orden espera esto como mucho. Después sigue a lo suyo, y la orden también. */
const PATIENCE = 3000, TRIES = 3, LIMIT = 15_000;
/** El servidor no está, o pide calma: se repite. Con cualquier otro código, repetir no cambiaría nada. */
const LATER = new Set([0, 408, 429, 502, 503, 504]);
const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
interface Asker { kept: boolean; tries: number; ok(r: Result | null): void; no(e: unknown): void; }

/** Lo apuntado que aún no está en el servidor. Se guarda en el dispositivo y se envía en orden en cuanto hay conexión, aunque entre medias se cierre la aplicación. */
@Injectable({ providedIn: 'root' })
export class Queue {
  private readonly toast = inject(Toast);
  private readonly box = outbox({ shelf, prefix: 'ogacount.cola', now: Date.now, changed: () => this.all?.set(this.box.list) });
  readonly all = signal<readonly Waiting[]>(this.box.list);
  /** Quienes aún esperan respuesta: su orden está en camino y no hace falta contarla. */ private readonly askers = new Map<string, Asker>(); private readonly asked = signal<ReadonlySet<string>>(new Set());
  readonly waiting = computed(() => this.all().filter((w) => w.failed === null && !this.asked().has(w.command.id)));
  readonly refused = computed(() => this.all().filter((w) => w.failed));
  readonly count = computed(() => this.waiting().length + this.refused().length);
  /** Grupos que vuelven a pedir la contraseña. */ readonly closed = signal<ReadonlySet<string>>(new Set());
  /** El panel con lo pendiente está abierto. */ readonly shown = signal(false);
  /** Cambios que llegaron cuando ya nadie los esperaba, por si se quieren deshacer. */ readonly late = new Map<string, Change>();
  /** Cómo se envía una orden. Lo pone quien tiene los datos. */ deliver!: (group: string, command: Waiting['command'], limit: number) => Promise<Result>;
  private chain: Promise<unknown> = Promise.resolve(); private busy?: Promise<void> | undefined; private sending = ''; private sent = 0; private timer = 0; private tries = 0; private ping = 0; private pings = 0;

  constructor() {
    const again = () => { this.tries = this.pings = 0; if (this.all().length) void this.flush(); if (!online()) this.probe(0); };
    addEventListener('online', again); document.addEventListener('visibilitychange', () => { if (!document.hidden) again(); });
    // Lo que está enviando otra pestaña no está pendiente: se le da tiempo.
    addEventListener('storage', (e) => { if (e.key?.startsWith('ogacount.cola.')) setTimeout(() => this.box.reload(), e.newValue ? PATIENCE : 0); });
    effect(() => { const on = online(); untracked(() => { clearTimeout(this.ping); this.pings = 0; if (!on) this.probe(); else if (this.all().length) { this.tries = 0; void this.flush(); } }); });
  }
  of(group: string) { return this.all().filter((w) => w.group === group && w.failed === null); }
  /** De una en una: así llegan en el orden en que se dieron. */
  private turn<T>(fn: () => Promise<T>): Promise<T> { const r = this.chain.then(fn); this.chain = r.catch(() => {}); return r; }

  /** Apunta la orden y la envía. `null`: queda pendiente. */
  give(w: Omit<Waiting, 'at' | 'failed'>): Promise<Result | null> {
    const id = w.command.id, mark = () => this.asked.set(new Set(this.askers.keys()));
    return new Promise((ok, no) => {
      let timer = 0; const end = <A>(fn: (x: A) => void) => (x: A) => { if (!this.askers.delete(id)) return; clearTimeout(timer); mark(); fn(x); };
      const a: Asker = { kept: false, tries: 0, ok: end(ok), no: end(no) }; this.askers.set(id, a); mark(); a.kept = this.box.add(w);
      if (a.kept) timer = window.setTimeout(() => a.ok(null), online() ? PATIENCE : 0); void this.flush();
    });
  }
  /** Lo que solo se puede hacer con conexión. Espera a que salga lo anterior. */
  direct(group: string, fn: () => Promise<Result>): Promise<Result> {
    return this.turn(async () => {
      if (this.of(group).length && (!(await this.box.drain((w) => this.send(w))) || this.of(group).length)) throw new ApiError(0, 'Sin conexión con el servidor');
      for (let i = 1; ; i++) try { return await fn(); } catch (e) { if (!(e instanceof ApiError) || e.status || i >= TRIES) throw e; await pause(250 * 2 ** i); }
    });
  }
  flush(): Promise<void> {
    return (this.busy ??= this.turn(async () => {
      clearTimeout(this.timer); this.closed.set(new Set()); this.sent = 0; const done = await this.box.drain((w) => this.send(w));
      if (!done) this.timer = window.setTimeout(() => void this.flush(), Math.min(30_000, 500 * 2 ** this.tries++)); else this.tries = 0;
      if (this.sent && !this.waiting().length) this.toast.show(this.sent === 1 ? 'Enviado el cambio que estaba pendiente' : `Enviados los ${this.sent} cambios que estaban pendientes`);
      this.busy = undefined; if (done && this.all().some((w) => w.failed === null && !this.closed().has(w.group))) void this.flush(); // ha llegado otra justo al terminar
    }));
  }
  /** Lo que está en camino, sin esperar de más. */
  settled() { return Promise.race([this.busy, pause(PATIENCE)]); }
  private async send(w: Waiting): Promise<Reply> {
    const id = w.command.id; this.sending = id;
    try {
      const r = await this.deliver(w.group, w.command, LIMIT), a = this.askers.get(id); if (a) a.ok(r); else { this.sent++; if (r.change) this.late.set(id, r.change); }
      return 'ok';
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 500, a = this.askers.get(id);
      if (LATER.has(status)) { if (!a || a.kept || ++a.tries < TRIES) return 'later'; a.no(e); return 'ok'; } // sin sitio en el dispositivo no puede quedarse esperando
      if (a) { a.no(e); return 'ok'; } // quien la dio está delante y ve por qué
      if (status === 401) { this.closed.update((s) => new Set([...s, w.group])); return 'closed'; }
      this.toast.show('Un cambio pendiente no se ha podido guardar', true, { name: 'Ver', run: () => this.shown.set(true) }); return { refused: (e as Error).message };
    } finally { this.sending = ''; }
  }
  /** Sin nada que enviar, se pregunta de vez en cuando si el servidor ha vuelto. */
  private probe(wait = Math.min(15_000, 1000 * 2 ** this.pings++)) { clearTimeout(this.ping); this.ping = window.setTimeout(async () => { if (!document.hidden) await get('/health', 5000).catch(() => {}); if (!online()) this.probe(); }, wait); }

  retry(id: string) { this.box.retry(id); this.tries = 0; return this.flush(); }
  /** Falso si ya ha salido: entonces hay que deshacerla en el servidor. */
  async drop(id: string): Promise<boolean> { if (this.sending === id) await this.busy; if (!this.box.has(id)) return false; this.box.drop(id); return true; }
  clear(group?: string) { this.box.clear(group); }
}
