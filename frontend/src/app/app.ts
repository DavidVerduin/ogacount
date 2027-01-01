import { ApplicationRef, ChangeDetectionStrategy, Component, effect, ElementRef, inject, viewChild } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { Links } from './core/links';
import { Live } from './core/live';
import { Prefs } from './core/prefs';
import { Release } from './core/release';
import { Session } from './core/session';
import { Toast } from './core/toast';
import { Visits } from './core/visits';
import { Tour } from './tour/tour';
import { TourView } from './tour/tour-view';
import { ClashSheet } from './ui/clash';
import { OtherServer } from './ui/other-server';
import { PendingSheet } from './ui/pending';

@Component({
  selector: 'app-root', imports: [RouterOutlet, ClashSheet, OtherServer, PendingSheet, TourView], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<router-outlet (activate)="connect()"/><ui-clash/><ui-pending/><ui-other-server/><tour-view/>
    <div #box popover="manual" class="toasts" aria-live="polite">@for (t of toast.items(); track t.id) { <div class="t" [class.bad]="t.bad"><span>{{ t.text }}</span>@if (t.action; as a) { <button type="button" (click)="toast.close(t.id); a.run()">{{ a.name }}</button> }</div> }</div>`,
  styles: `.toasts{position:fixed;inset:auto auto calc(.5rem + var(--dock,calc(1rem + var(--bottom)))) 50%;transform:translateX(-50%);margin:0;padding:0;border:0;background:none;color:inherit;gap:.5rem;width:max-content;max-width:calc(100vw - 2rem);pointer-events:none;overflow:visible} .toasts:popover-open{display:grid}
    .t{pointer-events:auto;display:flex;align-items:center;gap:1rem;background:var(--text);color:var(--bg);border-radius:14px;padding:.7rem 1.1rem;font-weight:600;box-shadow:0 8px 30px rgb(0 0 0/.3)} .t button{flex:none;border:0;background:none;color:inherit;font-weight:700;text-decoration:underline;text-underline-offset:3px;min-height:44px;min-width:44px} .t.bad{background:var(--out);color:var(--surface)}`,
})
export class App {
  readonly toast = inject(Toast); private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');
  private readonly app = inject(ApplicationRef); private readonly router = inject(Router); private readonly tour = inject(Tour);
  /** Conecta los campos de la página en cuanto existen. Si no, se ven un instante antes y lo escrito en ese hueco se borraría. */
  connect() { queueMicrotask(() => this.app.tick()); }
  constructor() {
    inject(Prefs); inject(Live); inject(Visits); inject(Session).load().catch(() => {}); // en cualquier página: de la cuenta salen el tema y la ayuda
    inject(Links).start(); void inject(Release).start();
    // El botón «atrás» de Android pregunta aquí: cierra lo último que se abrió, hace lo mismo que la flecha «Volver» o deja la aplicación en segundo plano.
    Object.assign(window, { ogaBack: () => { if (this.tour.id()) { this.tour.close(); return 'hecho'; } const d = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].at(-1); if (d) { if (d.dispatchEvent(new Event('cancel', { cancelable: true }))) d.close(); return 'hecho'; } return this.up(); } });
    // Popover: se vuelve a abrir con cada aviso para quedar por encima de los diálogos modales.
    effect(() => { const n = this.toast.items().length, el = this.box().nativeElement; if (el.matches(':popover-open')) el.hidePopover(); if (n) el.showPopover(); });
  }
  /** A donde lleva la flecha. Si es la pantalla de antes, por el historial, que conserva por dónde se iba; si no (tras guardar, la de antes es la misma), se pulsa. */
  private up(tries = 0): 'hecho' | 'atras' | 'fuera' {
    const path = location.pathname, going = this.router.currentNavigation(); if (path === '/' && (!going || this.router.serializeUrl(going.extractedUrl) === '/')) return 'fuera';
    // A medio abrir otra pantalla, la flecha no está o es la de la anterior: se espera y se vuelve desde la nueva.
    if (tries < 40 && (going || this.router.url.split(/[?#]/)[0] !== path || !document.querySelector('main'))) { setTimeout(() => { if (this.up(tries + 1) === 'atras') history.back(); }, 50); return 'hecho'; }
    const a = document.querySelector<HTMLAnchorElement>('ui-topbar a[aria-label=Volver]'), n = window.navigation, last = n?.entries()[(n.currentEntry?.index ?? 0) - 1]?.url;
    if (!a || (last && new URL(last).pathname === a.pathname)) return 'atras'; a.click(); return 'hecho';
  }
}
