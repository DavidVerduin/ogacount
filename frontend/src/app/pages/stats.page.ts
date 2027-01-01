import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { CATEGORIES } from '@core/domain/category';
import { isTicket } from '@core/domain/expense';
import { money } from '@core/domain/money';
import { stats } from '@core/domain/stats';
import { Data } from '../core/data';
import { Here } from '../core/here';
import { dayName, monthName } from '../core/when';
import { Topbar } from '../ui/topbar';

const PAGE = 20, YEAR = 12;
/** En qué se va el dinero: por categorías, por meses y por personas. Lo que se mira va en la dirección, y al volver de un gasto sigue igual. */
@Component({
  selector: 'page-stats', imports: [RouterLink, Topbar], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar [back]="'/g/' + group()" heading="En qué se va"/><main class="page">@if (sum().months.length || persona()) {
      <div class="picks"><label><span class="sr">Cuándo</span><select class="input" (change)="see({ mes: $any($event.target).value })"><option value="" [selected]="!mes()">Siempre</option>@for (m of when(); track m) { <option [value]="m" [selected]="m === mes()">{{ month(m).replace(' de ', ' ') }}</option> }</select></label>
        <label><span class="sr">De quién</span><select class="input" (change)="see({ persona: $any($event.target).value })"><option value="" [selected]="!persona()">Todo el grupo</option>@for (p of who(); track p.id) { <option [value]="p.id" [selected]="p.id === persona()">{{ p.name }}</option> }</select></label></div>
      <section class="panel"><h2><span class="small muted">{{ caption() }}</span><output class="num total">{{ cash(sum().total) }}</output></h2>
        @if (rows().length) { <ul>@for (c of rows(); track c.key) { <li><button class="line" type="button" [attr.aria-expanded]="c.key === ver()" (click)="see({ ver: c.key === ver() ? '' : c.key })"><span class="t">{{ c.name }}</span><span class="small muted">{{ c.part }}</span><b class="num">{{ c.amount }}</b><span class="bar" aria-hidden="true"><i [style.width.%]="c.width"></i></span></button>
          @if (c.key === ver()) { <ul class="in">@for (e of c.list.slice(0, limit()); track e.id) { <li><a [routerLink]="e.link"><span class="t">{{ e.title }}</span><b class="num">{{ e.amount }}</b><span class="small muted">{{ e.day }}</span></a></li> }</ul>@if (c.list.length > limit()) { <button class="btn more" type="button" (click)="limit.set(limit() + 100)">Ver más</button> } }</li> }</ul> }
        @else { <p class="muted">Aquí no hay ningún gasto.</p> }
        @if (sum().unassigned && !persona()) { <p class="small muted">{{ cash(sum().unassigned) }} todavía no son de nadie: falta repartirlos.</p> }</section>
      @if (months().length > 1) { <section class="panel"><h2>Por meses</h2><ul>@for (m of months().slice(0, years()); track m.key) { <li><button class="line" type="button" [class.off]="mes() && m.key !== mes()" [attr.aria-pressed]="m.key === mes()" (click)="jump(m.key)"><span class="t">{{ month(m.key) }}</span><b class="num">{{ m.amount }}</b><span class="bar" aria-hidden="true"><i [style.width.%]="m.width"></i></span></button></li> }</ul>@if (months().length > years()) { <button class="btn" type="button" (click)="years.set(months().length)">Ver todos los meses</button> }</section> }
      @if (people().length) { <section class="panel"><h2>Cada uno</h2><ul>@for (p of people(); track p.id) { <li class="one"><b class="t">{{ p.name }}</b><span><span class="muted">{{ p.self ? 'Gastaste' : 'Gastó' }}</span>&ngsp;<b class="num">{{ p.share }}</b></span><span class="small muted">{{ p.self ? 'Pagaste' : 'Pagó' }}&ngsp;<span class="num">{{ p.paid }}</span></span></li> }</ul></section> } }
    @else { <section class="panel"><h2>Aún no hay gastos</h2><p class="muted">En cuanto apuntéis alguno, aquí se verá en qué se va el dinero.</p></section> }</main>`,
  styles: `.picks{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(9rem,100%),1fr));gap:.6rem} h2 .small{display:block;font-family:var(--body);font-weight:500;letter-spacing:0} .total{font-size:clamp(1.9rem,9vw,2.4rem);overflow-wrap:anywhere} ul{list-style:none;padding:0} .panel>ul>li+li{border-top:1px solid var(--line)}
    .line{display:grid;grid-template-columns:minmax(0,1fr) auto auto;align-items:baseline;gap:.35rem .8rem;width:100%;min-height:60px;padding:.7rem 0;border:0;background:none;text-align:left;font-weight:600} .t{overflow-wrap:anywhere} .line .num{text-align:right;min-width:5.5rem} .line .t:has(+b){grid-column:span 2} .bar{grid-column:1/-1;height:8px;border-radius:0 4px 4px 0;background:var(--raised);overflow:hidden} .bar i{display:block;height:100%;border-radius:0 4px 4px 0;background:var(--accent)} .off i{background:color-mix(in srgb,var(--accent) 35%,var(--raised))}
    .in{padding:0 0 .6rem .9rem;border-left:2px solid var(--accent);margin-bottom:.8rem} .in a{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:0 .8rem;min-height:48px;align-content:center;padding:.35rem 0;color:var(--text);text-decoration:none} .in a .small{grid-column:1/-1} .more{margin-bottom:.8rem} .one{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.1rem .8rem;padding:.7rem 0} .one .small{grid-column:2;text-align:right} .one>span{text-align:right}
    @media(max-width:22em){.line,.one{grid-template-columns:minmax(0,1fr)} .line .num,.one>span,.one .small{text-align:left;grid-column:1} .line .t:has(+b){grid-column:1}}`,
})
export class StatsPage {
  private readonly data = inject(Data); private readonly here = inject(Here); private readonly router = inject(Router);
  readonly group = input.required<string>(); /** «2026-12». */ readonly mes = input<string>(); readonly persona = input<string>(); /** La categoría desplegada. */ readonly ver = input<string>();
  readonly limit = signal(PAGE); readonly years = signal(YEAR); readonly month = monthName;
  private readonly me = computed(() => this.here.lobby()?.me ?? null); private readonly name = (id: string) => this.data.members().get(id)?.name ?? 'Alguien'; readonly cash = (c: number) => money(c, this.data.group()!.currency);
  readonly sum = computed(() => stats(this.data.expenses(), { month: this.mes() || null, member: this.persona() || null }));
  /** Los meses que se pueden elegir, aunque en alguno esa persona no gastara nada. */ readonly when = computed(() => stats(this.data.expenses()).months.map((m) => m.key));
  readonly who = computed(() => this.data.group()!.members.map((m) => ({ id: m.id, name: m.id === this.me() ? 'Mi parte' : `La parte de ${m.name}` })).sort((a, b) => Number(b.id === this.me()) - Number(a.id === this.me())));
  readonly caption = computed(() => `${!this.persona() ? 'Gasto del grupo' : this.persona() === this.me() ? 'Tu parte' : `La parte de ${this.name(this.persona()!)}`}${this.mes() ? ` · ${monthName(this.mes()!)}` : ''}`);
  readonly rows = computed(() => {
    const { categories, total } = this.sum(), all = new Map(this.data.expenses().map((e) => [e.id, e])), top = Math.max(1, ...categories.map((c) => c.amount)), whole = total > 0 && categories.every((c) => c.amount >= 0);
    return categories.map((c) => ({
      key: c.key, name: CATEGORIES[c.key], amount: this.cash(c.amount), width: (100 * Math.max(0, c.amount)) / top, part: !whole || !c.amount ? '' : c.amount * 200 < total ? '<1 %' : `${Math.round((100 * c.amount) / total)} %`,
      list: [...c.expenses].sort((a, b) => b.amount - a.amount).map((x) => { const e = all.get(x.id)!; return { id: x.id, title: e.title, day: dayName(e.date), amount: this.cash(x.amount), link: ['/g', this.group(), isTicket(e) ? 'ticket' : 'gasto', e.id] }; }),
    }));
  });
  readonly months = computed(() => { const l = this.sum().months, top = Math.max(1, ...l.map((m) => m.amount)); return l.map((m) => ({ key: m.key, amount: this.cash(m.amount), width: (100 * Math.max(0, m.amount)) / top })); });
  readonly people = computed(() => [...this.sum().people].sort((a, b) => b.share - a.share).map((p) => ({ id: p.member, self: p.member === this.me(), name: p.member === this.me() ? 'Tú' : this.name(p.member), share: this.cash(p.share), paid: this.cash(p.paid) })));
  constructor() { effect(() => { this.ver(); this.limit.set(PAGE); }); }
  see(queryParams: { mes?: string; persona?: string; ver?: string }) { void this.router.navigate([], { queryParams: Object.fromEntries(Object.entries(queryParams).map(([k, v]) => [k, v || null])), queryParamsHandling: 'merge', replaceUrl: true }); }
  /** Lo que cambia está arriba. */
  jump(month: string) { this.see({ mes: month === this.mes() ? '' : month }); scrollTo({ top: 0 }); }
}
