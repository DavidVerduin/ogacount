import { effect, inject, Injectable, signal, untracked } from '@angular/core';
import type { Account } from '@core/application/contract';
import { Look } from './look';
import { Session } from './session';

type Choice = Account['prefs'];
const HELP = 'ogacount.ayuda', NO_USAGE = 'ogacount.sin-uso', PENDING = 'ogacount.pendiente';
/** Preferencias: en la cuenta si la hay, y siempre en el dispositivo. */
@Injectable({ providedIn: 'root' })
export class Prefs {
  private readonly session = inject(Session); private readonly look = inject(Look);
  readonly helped = signal(localStorage.getItem(HELP) === '1'); /** Se puede medir cómo se usa la aplicación. */ readonly usage = signal(localStorage.getItem(NO_USAGE) !== '1'); private last = '';
  constructor() { effect(() => { const u = this.session.user(), known = this.session.known(); untracked(() => (u ? this.follow(u) : known && this.forget())); }); }
  /** Mandan las de la cuenta, salvo lo elegido aquí que aún no le ha llegado. Lo que no tenga, lo toma de este dispositivo. */
  private follow(u: Account) {
    const mine = this.pending(), all = { ...u.prefs, ...mine }; if (all.help) this.helped.set(true);
    const lack: Choice = {}; if (all.theme) this.look.set(all.theme); else if (this.look.choice() !== 'auto') lack.theme = this.look.choice();
    if (all.usage !== undefined) this.measure(all.usage); else if (!this.usage()) lack.usage = false;
    if (Object.keys(lack).length) { this.push(lack); return; }
    if (mine && this.last !== u.id) this.push({}); this.last = u.id;
  }
  setTheme(theme: string) { this.look.set(theme); this.push({ theme }); }
  setUsage(on: boolean) { this.measure(on); this.push({ usage: on }); }
  private measure(on: boolean) { this.usage.set(on); if (on) localStorage.removeItem(NO_USAGE); else localStorage.setItem(NO_USAGE, '1'); }
  closeHelp() { this.helped.set(true); localStorage.setItem(HELP, '1'); this.push({ help: true }); }
  /** Se apunta como pendiente hasta que la cuenta lo confirma: salir enseguida o no tener red no lo pierde. */
  private push(more: Choice) {
    if (this.session.known() && !this.session.user()) return;
    const prefs = { ...this.pending(), ...more }, text = JSON.stringify(prefs); localStorage.setItem(PENDING, text); if (!this.session.user()) return;
    this.session.update({ prefs }).then(() => { if (localStorage.getItem(PENDING) === text) this.forget(); }, () => {});
  }
  private pending(): Choice | null { try { return JSON.parse(localStorage.getItem(PENDING) ?? 'null'); } catch { return null; } }
  private forget() { localStorage.removeItem(PENDING); this.last = ''; }
}
