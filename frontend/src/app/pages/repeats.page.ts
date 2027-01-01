import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { money } from '@core/domain/money';
import { everyName, type Repeat } from '@core/domain/repeat';
import { Data } from '../core/data';
import { whoPays } from '../core/describe';
import { Here } from '../core/here';
import { shortDay } from '../core/when';
import { Archived } from '../ui/archived';
import { Icon } from '../ui/icon';
import { Topbar } from '../ui/topbar';

/** Lo que se apunta solo: cada cuánto, cuánto y cuándo toca. */
@Component({
  selector: 'page-repeats', imports: [Archived, RouterLink, Icon, Topbar], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar [back]="'/g/' + group() + '/ajustes'" heading="Lo que se repite"/><main class="page"><ui-archived/>
      @if (live().length) { <ul class="panel">@for (r of live(); track r.id) { <li><a [routerLink]="data.closed() ? null : ['/g', group(), 'repetido', r.id]"><b class="t">{{ r.title }}</b><b class="num r">{{ r.amount }}</b><span class="small muted">{{ r.who }}, {{ r.every }}</span><span class="small muted r">{{ r.next }}</span></a></li> }</ul> }
      @else { <section class="panel"><h2>Nada se repite todavía</h2><p class="muted">El alquiler, internet, el gimnasio… Dilo una vez y se apuntará solo cuando toque.</p></section> }
      @if (!data.closed()) { <a class="btn primary" [routerLink]="['/g', group(), 'gasto', 'nuevo']" [queryParams]="{ repite: 'month' }"><ui-icon name="plus"/>Añadir uno</a> }
      @if (over().length) { <section class="panel"><h2>Terminados</h2><ul>@for (r of over(); track r.id) { <li class="end"><span class="grow"><b class="t">{{ r.title }}</b> <span class="small muted">{{ r.amount }}, {{ r.every }}</span></span>@if (!data.closed()) { <button class="btn" type="button" (click)="data.say({ type: 'repeat.remove', repeat: r.id }, 'Quitado de la lista')">Quitar<span class="sr"> {{ r.title }}</span></button> }</li> }</ul></section> }</main>`,
  styles: `ul{list-style:none;padding:0} ul.panel{padding:.2rem 1.1rem;gap:0} li+li{border-top:1px solid var(--line)} li a{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.1rem .8rem;padding:.7rem 0;color:var(--text);text-decoration:none} .t{overflow-wrap:anywhere} .r{text-align:right} .end{display:flex;flex-wrap:wrap;align-items:center;gap:.4rem .8rem;padding:.5rem 0} .end .grow{flex:1 1 9rem}`,
})
export class RepeatsPage {
  readonly data = inject(Data); private readonly here = inject(Here); readonly group = input.required<string>();
  private readonly all = computed(() => this.data.group()?.repeats ?? []);
  /** Primero lo que antes toca; lo que está en pausa, al final. */
  readonly live = computed(() => this.all().filter((r) => r.next !== null).sort((a, b) => Number(a.paused) - Number(b.paused) || a.next!.localeCompare(b.next!)).map((r) => this.row(r)));
  readonly over = computed(() => this.all().filter((r) => r.next === null).map((r) => this.row(r)));
  private row(r: Repeat) { return { id: r.id, title: r.title, amount: money(r.amount, this.data.group()!.currency), every: everyName(r.every), who: whoPays(r.payers, this.here.lobby()?.me ?? null, (id) => this.data.members().get(id)?.name ?? 'Alguien'), next: r.paused ? 'En pausa' : r.next ? shortDay(r.next) : '' }; }
}
