import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { online } from '../core/api';
import { Queue } from '../core/queue';
import { Icon } from './icon';

@Component({
  selector: 'ui-topbar', imports: [RouterLink, Icon], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<header [class.wide]="wide()" [class.stuck]="note()">@if (back(); as b) { <a class="btn ghost icon" [routerLink]="b" aria-label="Volver"><ui-icon name="back"/></a> }<h1 class="ell grow">{{ heading() }}</h1>@if (note(); as n) { <button class="btn ghost wait" type="button" [class.bad]="queue.refused().length" (click)="queue.shown.set(true)" [attr.aria-label]="n"><ui-icon [name]="online() ? 'pending' : 'offline'"/>@if (queue.count(); as c) { <b class="num">{{ c }}</b> }</button> }<ng-content/></header>`,
  styles: `header{display:flex;align-items:center;gap:.4rem;max-width:720px;margin:0 auto;padding:calc(.6rem + env(safe-area-inset-top)) 1rem .4rem;min-height:64px} h1{font-size:1.4rem} .stuck{position:sticky;top:0;z-index:2;background:var(--bg)} .wait{flex:none;min-width:48px;padding:0 .4rem;gap:.3rem;color:var(--warn)} .wait.bad{color:var(--out)} @media(min-width:960px){.wide{max-width:1120px}}`,
})
export class Topbar {
  readonly heading = input.required<string>(); readonly back = input<string>(); readonly wide = input(false); readonly queue = inject(Queue); readonly online = online;
  /** Lo que hay que saber de la conexión. Vacío si todo está en el servidor. La barra se queda entonces a la vista, sin mover lo demás. */
  readonly note = computed(() => { const n = this.queue.waiting().length, bad = this.queue.refused().length; return [online() ? '' : 'Sin conexión', n ? `${n} ${n === 1 ? 'cambio' : 'cambios'} por enviar` : '', bad ? `${bad} sin guardar` : ''].filter(Boolean).join('. '); });
}
