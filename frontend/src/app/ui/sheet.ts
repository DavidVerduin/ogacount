import { ChangeDetectionStrategy, Component, ElementRef, input, output, viewChild } from '@angular/core';
import { Icon } from './icon';

/** Panel sobre la página: sube desde abajo en el móvil y va centrado en el ordenador. Se cierra con Escape, tocando fuera o con el botón. */
@Component({
  selector: 'ui-sheet', imports: [Icon], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<dialog #d (close)="d.open || closed.emit()" (click)="outside($event)" [attr.aria-label]="heading()"><div class="box"><header><h2 class="grow">{{ heading() }}</h2><button class="btn ghost icon" type="button" (click)="d.close()" aria-label="Cerrar"><ui-icon name="close"/></button></header><ng-content/></div></dialog>`,
  styles: `dialog{border:0;padding:0;color:var(--text);background:var(--surface);width:100%;max-width:560px;max-height:88dvh;margin:auto auto 0;border-radius:var(--r) var(--r) 0 0;overflow-y:auto;overscroll-behavior:contain} dialog::backdrop{background:rgb(0 0 0/.45)} .box{display:grid;grid-template-columns:minmax(0,1fr);gap:.9rem;padding:.6rem 1.1rem calc(1.2rem + var(--bottom))} header{display:flex;align-items:center;position:sticky;top:0;background:var(--surface);z-index:1}
    @media(min-width:720px){dialog{margin:auto;border-radius:var(--r)}}`,
})
export class Sheet {
  readonly heading = input.required<string>(); readonly closed = output<void>(); private readonly d = viewChild.required<ElementRef<HTMLDialogElement>>('d');
  /** El navegador avisa de que se ha cerrado algo más tarde: si para entonces se ha vuelto a abrir, ya no cuenta. */
  open() { this.d().nativeElement.showModal(); }
  /** Sin devolver nada: Angular cancela la acción del navegador si un manejador devuelve `false`, y las casillas del panel no responderían. */
  outside(e: Event): void { if (e.target === this.d().nativeElement) this.close(); }
  close() { this.d().nativeElement.close(); }
}
