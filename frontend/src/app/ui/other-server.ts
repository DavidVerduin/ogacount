import { ChangeDetectionStrategy, Component, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { accessOf } from '../core/api';
import { Links, short, type Other } from '../core/links';
import { Queue } from '../core/queue';
import { Sheet } from './sheet';

/** Se ha abierto un enlace de otro servidor. Nunca se cambia sin preguntar: se perdería lo que no se haya enviado, y el enlace puede ser de cualquiera. */
@Component({
  selector: 'ui-other-server', imports: [Sheet], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-sheet #sheet [heading]="links.other()?.reached ? 'Ese grupo está en otro servidor' : 'No se llega a ese servidor'" (closed)="closed()">@if (links.other(); as o) {
    @if (o.reached) { <p>La aplicación habla con un solo servidor a la vez. Ahora, con <b>{{ mine() }}</b>, y el enlace es de <b>{{ short(o.server) }}</b>.</p><p>Si cambias, sales de tu cuenta en este móvil.@if (queue.count(); as n) { <b class="error"> {{ n === 1 ? 'Un cambio sin enviar se perderá.' : n + ' cambios sin enviar se perderán.' }}</b> }</p>
      <button class="btn primary" type="button" (click)="sheet.close()">Seguir donde estoy</button><button class="btn danger" type="button" [disabled]="busy()" (click)="move(o)">Cambiar de servidor</button> }
    @else { <p>El enlace es de <b>{{ short(o.server) }}</b>, y desde aquí no contesta. Si es otra dirección de tu servidor, <b>{{ mine() }}</b>, el grupo se puede abrir igual.</p>
      <button class="btn primary" type="button" (click)="here(o)">Abrirlo en mi servidor</button><button class="btn" type="button" (click)="sheet.close()">Ahora no</button> } }</ui-sheet>`,
  styles: `p{overflow-wrap:anywhere}`,
})
export class OtherServer {
  readonly links = inject(Links); readonly queue = inject(Queue); private readonly router = inject(Router); readonly short = short; readonly busy = signal(false); private readonly sheet = viewChild.required<Sheet>('sheet');
  private shown: Other | null = null;
  constructor() { effect(() => { const o = this.links.other(); if (o) untracked(() => { this.shown = o; this.sheet().open(); }); }); }
  /** Salvo que entre tanto haya llegado otro enlace. */
  closed() { if (this.links.other() === this.shown) this.links.other.set(null); }
  mine() { return short(accessOf()?.server ?? ''); }
  here(o: Other) { this.sheet().close(); return this.router.navigateByUrl(o.path); }
  async move(o: Other) { this.busy.set(true); await this.links.move(o); }
}
