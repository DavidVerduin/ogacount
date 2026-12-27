import { effect, inject, Injectable, signal } from '@angular/core';
import { Look } from './look';
import { Session } from './session';

const HELP = 'ogacount.ayuda';
/** Preferencias: en la cuenta si la hay, y siempre en el dispositivo. */
@Injectable({ providedIn: 'root' })
export class Prefs {
  private readonly session = inject(Session); private readonly look = inject(Look);
  readonly helped = signal(localStorage.getItem(HELP) === '1');
  constructor() {
    // Al entrar en la cuenta mandan sus preferencias; lo que no tenga, lo toma de este dispositivo.
    effect(() => { const u = this.session.user(); if (!u) return; if (u.prefs.theme) this.look.set(u.prefs.theme); else if (this.look.choice() !== 'auto') this.push({ theme: this.look.choice() }); if (u.prefs.help) this.helped.set(true); });
  }
  setTheme(theme: string) { this.look.set(theme); this.push({ theme }); }
  closeHelp() { this.helped.set(true); localStorage.setItem(HELP, '1'); this.push({ help: true }); }
  /** Si falla no molesta: en este dispositivo ya está aplicado. */
  private push(prefs: { theme?: string; help?: boolean }) { if (this.session.user()) this.session.update({ prefs }).catch(() => {}); }
}
