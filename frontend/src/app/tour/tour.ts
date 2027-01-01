import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { online } from '../core/api';
import { Prefs } from '../core/prefs';
import { Session } from '../core/session';
import { IDS, Step, TourId, TOURS } from './steps';

const shown = (s: string) => [...document.querySelectorAll(s)].some((e) => e.getClientRects().length);

/** Qué tutorial está en marcha. Lo ya visto se recuerda en la cuenta si la hay, y siempre en el dispositivo. */
@Injectable({ providedIn: 'root' })
export class Tour {
  private readonly prefs = inject(Prefs); private readonly session = inject(Session); private readonly router = inject(Router);
  readonly id = signal<TourId | null>(null); readonly steps = signal<Step[]>([]); readonly i = signal(0);
  private readonly here = signal<{ id: TourId; ready: () => boolean } | null>(null); private again: TourId | null = null; private busy = false;
  private readonly on = computed(() => !!this.here()?.ready());
  /** El de la pantalla abierta, si toca ofrecerlo. Con conexión: sin ella no se sabe si ya se vio en otro dispositivo. */
  private readonly fresh = computed(() => { const h = this.here(); return h && this.on() && this.session.known() && online() && !this.prefs.tours().includes(h.id) ? h.id : null; });
  constructor() {
    const touched = () => { this.busy = true; }; for (const e of ['pointerdown', 'keydown']) addEventListener(e, touched, { capture: true, passive: true });
    effect(() => { if (this.on()) this.busy = false; }); // lo que hizo hasta llegar aquí, como entrar en el grupo, no cuenta
    // Espera a que la pantalla esté montada, y no interrumpe a quien ya ha empezado a hacer algo: se ofrecerá la próxima vez.
    effect((clean) => { const id = this.fresh(); if (!id) return; const t = setTimeout(() => { if (!this.busy && !this.id() && !document.querySelector('dialog[open]')) this.open(id, 0); }, 500); clean(() => clearTimeout(t)); });
  }
  /** Lo llama cada pantalla al abrirse. `ready`: si ahora mismo tiene algo que enseñar. */
  at(id: TourId, ref: DestroyRef, ready: () => boolean = () => true) {
    const h = { id, ready }; this.here.set(h); this.busy = false; ref.onDestroy(() => { if (untracked(this.here) !== h) return; this.here.set(null); this.id.set(null); }); // sin contestar, se volverá a ofrecer
    if (this.again === id) setTimeout(() => { if (this.here() === h) this.open(id, 1); }, 500); this.again = null;
  }
  /** Lo ha pedido la persona: sin pregunta previa. `url`: la pantalla que enseña. */
  repeat(id: TourId, url: string) { if (this.here()?.id === id) this.open(id, 1); else { this.again = id; void this.router.navigateByUrl(url); } }
  private open(id: TourId, i: number) { this.steps.set(TOURS[id].filter((s) => !s.at || shown(s.at))); this.i.set(i); this.id.set(id); if (i) this.prefs.seen([id]); }
  begin() { this.prefs.seen([this.id()!]); this.i.set(1); }
  close(all = false) { const id = this.id(); this.id.set(null); if (id) this.prefs.seen(all ? IDS : [id]); }
}
