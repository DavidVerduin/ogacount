import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Data } from '../core/data';
import { Icon } from './icon';

/** Dice que el grupo está archivado y deja reabrirlo. Fuera de eso no ocupa nada. */
@Component({
  selector: 'ui-archived', imports: [Icon], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (data.closed()) { <p><ui-icon name="archive"/><span class="grow">Grupo archivado: solo se puede consultar.</span><button class="btn" type="button" (click)="data.say({ type: 'group.edit', changes: { archived: false } }, 'Grupo abierto de nuevo')">Reabrir</button></p> }`,
  styles: `:host{display:block} :host:empty{display:none} p{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem .8rem;background:var(--raised);box-shadow:var(--edge);border-radius:14px;padding:.6rem .6rem .6rem 1rem} .grow{flex:1 1 11rem}`,
})
export class Archived { readonly data = inject(Data); }
