import { ChangeDetectionStrategy, Component, ElementRef, inject, output } from '@angular/core';
import { Icon } from './icon';

/** Teclado de importes. También escucha el teclado físico, salvo cuando se escribe en otro campo o hay un panel abierto. */
@Component({
  selector: 'ui-keypad', imports: [Icon], changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown)': 'physical($event)', role: 'group', 'aria-label': 'Teclado de importes' },
  template: `@for (k of keys; track k) { <button type="button" [class.op]="'÷×−+'.includes(k)" (click)="key.emit(k)" [attr.aria-label]="names[k]">@if (k === 'borrar') { <ui-icon name="erase"/> } @else { {{ k }} }</button> }`,
  styles: `:host{display:grid;grid-template-columns:repeat(4,1fr);gap:6px} button{min-height:clamp(46px,7.2dvh,62px);border:0;border-radius:14px;background:var(--raised);font:600 1.35rem var(--display);color:var(--text);display:grid;place-items:center} button:active{background:var(--line)} .op{color:var(--accent);background:none}`,
})
export class Keypad {
  readonly key = output<string>(); readonly enter = output<void>();
  readonly keys = ['7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '−', ',', '0', 'borrar', '+'];
  readonly names: Record<string, string | null> = { '÷': 'Dividir', '×': 'Multiplicar', '−': 'Restar', '+': 'Sumar', ',': 'Coma', borrar: 'Borrar cifra' };
  private readonly host: HTMLElement = inject(ElementRef).nativeElement;
  physical(e: KeyboardEvent): void {
    if (this.host.closest('[inert]') || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || (e.target as HTMLElement).closest?.('input,select,textarea')) return;
    const k = ({ '.': ',', '*': '×', '/': '÷', '-': '−', Backspace: 'borrar', Delete: 'vaciar' } as Record<string, string>)[e.key] ?? e.key;
    if (e.key === 'Enter') { if (!(e.target as HTMLElement).closest?.('button,a,tour-view')) { e.preventDefault(); this.enter.emit(); } return; }
    if (/^\d$/.test(k) || this.keys.includes(k) || k === 'vaciar') { e.preventDefault(); this.key.emit(k); }
  }
}
