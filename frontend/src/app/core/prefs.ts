import { effect, inject, Injectable, signal, untracked } from '@angular/core';
import type { Account } from '@core/application/contract';
import { Look } from './look';
import { Session } from './session';

type Choice = Account['prefs'];
const TOURS = 'ogacount.tutoriales', NO_USAGE = 'ogacount.sin-uso', PENDING = 'ogacount.pendiente';
function seenHere(): string[] { try { const l = JSON.parse(localStorage.getItem(TOURS) ?? '[]'); return Array.isArray(l) ? l.filter((x) => typeof x === 'string') : []; } catch { return []; } }
/** Preferencias: en la cuenta si la hay, y siempre en el dispositivo. */
@Injectable({ providedIn: 'root' })
export class Prefs {
  private readonly session = inject(Session); private readonly look = inject(Look);
  /** Tutoriales ya vistos. */ readonly tours = signal<readonly string[]>(seenHere()); /** Se puede medir cómo se usa la aplicación. */ readonly usage = signal(localStorage.getItem(NO_USAGE) !== '1'); private last = '';
  constructor() { effect(() => { const u = this.session.user(), known = this.session.known(); untracked(() => (u ? this.follow(u) : known && this.forget())); }); }
  /** Mandan las de la cuenta, salvo lo elegido aquí que aún no le ha llegado. Lo que no tenga, lo toma de este dispositivo. */
  private follow(u: Account) {
    const mine = this.pending(), all = { ...u.prefs, ...mine };
    const lack: Choice = {}; if (all.theme) this.look.set(all.theme); else if (this.look.choice() !== 'auto') lack.theme = this.look.choice();
    this.tours.set([...new Set([...(all.tours ?? []), ...this.tours()])]); if (this.tours().length > (all.tours?.length ?? 0)) lack.tours = [...this.tours()];
    if (all.usage !== undefined) this.measure(all.usage); else if (!this.usage()) lack.usage = false;
    if (Object.keys(lack).length) { this.push(lack); return; }
    if (mine && this.last !== u.id) this.push({}); this.last = u.id;
  }
  setTheme(theme: string) { this.look.set(theme); this.push({ theme }); }
  setUsage(on: boolean) { this.measure(on); this.push({ usage: on }); }
  private measure(on: boolean) { this.usage.set(on); if (on) localStorage.removeItem(NO_USAGE); else localStorage.setItem(NO_USAGE, '1'); }
  seen(ids: readonly string[]) { const old = this.tours(), tours = [...new Set([...old, ...ids])]; if (tours.length === old.length) return; this.tours.set(tours); localStorage.setItem(TOURS, JSON.stringify(tours)); this.push({ tours }); }
  /** Se apunta como pendiente hasta que la cuenta lo confirma: salir enseguida o no tener red no lo pierde. */
  private push(more: Choice) {
    if (this.session.known() && !this.session.user()) return;
    const prefs = { ...this.pending(), ...more }, text = JSON.stringify(prefs); localStorage.setItem(PENDING, text); if (!this.session.user()) return;
    this.session.update({ prefs }).then(() => { if (localStorage.getItem(PENDING) === text) this.forget(); }, () => {});
  }
  private pending(): Choice | null { try { return JSON.parse(localStorage.getItem(PENDING) ?? 'null'); } catch { return null; } }
  private forget() { localStorage.removeItem(PENDING); this.last = ''; }
}
