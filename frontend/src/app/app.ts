import { ApplicationRef, ChangeDetectionStrategy, Component, effect, ElementRef, inject, viewChild } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Live } from './core/live';
import { Prefs } from './core/prefs';
import { Session } from './core/session';
import { Toast } from './core/toast';
import { Visits } from './core/visits';
import { ClashSheet } from './ui/clash';
import { PendingSheet } from './ui/pending';

@Component({
  selector: 'app-root', imports: [RouterOutlet, ClashSheet, PendingSheet], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<router-outlet (activate)="connect()"/><ui-clash/><ui-pending/>
    <div #box popover="manual" class="toasts" aria-live="polite">@for (t of toast.items(); track t.id) { <div class="t" [class.bad]="t.bad"><span>{{ t.text }}</span>@if (t.action; as a) { <button type="button" (click)="toast.close(t.id); a.run()">{{ a.name }}</button> }</div> }</div>`,
  styles: `.toasts{position:fixed;inset:auto auto calc(.5rem + var(--dock,calc(1rem + env(safe-area-inset-bottom)))) 50%;transform:translateX(-50%);margin:0;padding:0;border:0;background:none;color:inherit;gap:.5rem;width:max-content;max-width:calc(100vw - 2rem);pointer-events:none;overflow:visible} .toasts:popover-open{display:grid}
    .t{pointer-events:auto;display:flex;align-items:center;gap:1rem;background:var(--text);color:var(--bg);border-radius:14px;padding:.7rem 1.1rem;font-weight:600;box-shadow:0 8px 30px rgb(0 0 0/.3)} .t button{flex:none;border:0;background:none;color:inherit;font-weight:700;text-decoration:underline;text-underline-offset:3px;min-height:44px;min-width:44px} .t.bad{background:var(--out);color:var(--surface)}`,
})
export class App {
  readonly toast = inject(Toast); private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');
  private readonly app = inject(ApplicationRef);
  /** Conecta los campos de la página en cuanto existen. Si no, se ven un instante antes y lo escrito en ese hueco se borraría. */
  connect() { queueMicrotask(() => this.app.tick()); }
  constructor() {
    inject(Prefs); inject(Live); inject(Visits); inject(Session).load().catch(() => {}); // en cualquier página: de la cuenta salen el tema y la ayuda
    // Popover: se vuelve a abrir con cada aviso para quedar por encima de los diálogos modales.
    effect(() => { const n = this.toast.items().length, el = this.box().nativeElement; if (el.matches(':popover-open')) el.hidePopover(); if (n) el.showPopover(); });
  }
}
