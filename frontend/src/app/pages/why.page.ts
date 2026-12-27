import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { account, statement } from '@core/domain/balance';
import { isTicket } from '@core/domain/expense';
import { money } from '@core/domain/money';
import { Data } from '../core/data';
import { signed, whoPaid } from '../core/describe';
import { Here } from '../core/here';
import { dayName } from '../core/when';
import { Standing } from '../ui/standing';
import { Topbar } from '../ui/topbar';

const PAGE = 100;
/** «¿Por qué debo esto?»: la cuenta entera, y todos los gastos y pagos que la forman. */
@Component({
  selector: 'page-why', imports: [RouterLink, Standing, Topbar], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (person(); as p) { <ui-topbar [back]="'/g/' + group() + '/saldos'" [heading]="self() ? 'Tu saldo' : 'Saldo de ' + p.name"/><main class="page">
      <section class="panel"><h2 class="total"><ui-standing [amount]="sum().balance" [currency]="currency()" [self]="self()"/></h2><dl aria-label="De dónde sale">@for (r of rows(); track r[0]) { <div><dt>{{ r[0] }}</dt><dd class="num">{{ r[1] }}</dd></div> }<div class="end"><dt>Saldo</dt><dd class="num">{{ sign(sum().balance) }}</dd></div></dl></section>
      @if (lines().length) { <section class="panel"><h2>{{ lines().length === 1 ? 'Un apunte' : lines().length + ' apuntes' }}</h2><ul>@for (l of lines().slice(0, limit()); track l.id) { <li><a [routerLink]="l.link" [queryParams]="l.query"><b class="t">{{ l.title }}</b><b class="num r" [class.in]="l.net > 0" [class.out]="l.net < 0">{{ sign(l.net) }}</b><span class="small muted">{{ l.detail }}</span></a></li> }</ul>@if (lines().length > limit()) { <button class="btn" type="button" (click)="more()">Ver más</button> }</section> }
      @else { <p class="muted">Todavía no participa en ningún gasto.</p> }</main> }
    @else { <ui-topbar [back]="'/g/' + group() + '/saldos'" heading="Saldo"/><main class="page"><p>Esa persona no está en el grupo.</p></main> }`,
  styles: `.total{font-size:1.4rem} dl{display:grid;margin:0} dl div{display:flex;flex-wrap:wrap;justify-content:space-between;gap:0 1rem;padding:.3rem 0} dd{margin:0} .end{border-top:1px solid var(--line);margin-top:.3rem;padding-top:.6rem;font-weight:700} ul{list-style:none;padding:0} li+li{border-top:1px solid var(--line)} li a{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.1rem .8rem;padding:.7rem 0;color:var(--text);text-decoration:none} .t{overflow-wrap:anywhere} .r{text-align:right} li .small{grid-column:1/-1} .in{color:var(--in)} .out{color:var(--out)}`,
})
export class WhyPage {
  private readonly data = inject(Data); private readonly here = inject(Here); readonly group = input.required<string>(); readonly member = input.required<string>(); readonly limit = signal(PAGE);
  readonly person = computed(() => this.data.members().get(this.member())); readonly currency = computed(() => this.data.group()!.currency); private readonly me = computed(() => this.here.lobby()?.me ?? null); readonly self = computed(() => this.me() === this.member());
  private readonly cash = (c: number) => money(c, this.currency()); readonly sign = (c: number) => signed(c, this.cash); readonly sum = computed(() => account(this.data.expenses(), this.member()));
  /** Solo lo que no es cero: casi siempre son dos renglones. */
  readonly rows = computed(() => {
    const a = this.sum(), s = this.self(), l: [string, number][] = [[s ? 'Pagaste en gastos' : 'Pagó en gastos', a.paid], [s ? 'Te tocaba' : 'Le tocaba', -a.share], ['Pagado y aún sin repartir', -a.pending], [s ? 'Has pagado a otros' : 'Ha pagado a otros', a.sent], [s ? 'Te han pagado' : 'Le han pagado', -a.received]];
    return l.filter(([, v]) => v).map(([k, v]) => [k, this.sign(v)] as const);
  });
  /** Lo último, primero. */
  readonly lines = computed(() => {
    const s = this.self(), all = new Map(this.data.expenses().map((e) => [e.id, e])), name = (id: string) => this.data.members().get(id)?.name ?? 'Alguien';
    return statement([...all.values()].sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1)), this.member()).map((x) => {
      const e = all.get(x.expense)!, pay = e.kind === 'transfer', paid = x.credit + x.pending, parts = [dayName(e.date), ...(pay ? [] : [paid ? `${s ? 'pagaste' : 'pagó'} ${this.cash(paid)}` : '', x.share ? `${s ? 'te tocaban' : 'le tocaban'} ${this.cash(x.share)}` : '', x.pending ? `${this.cash(x.pending)} sin repartir` : ''])];
      return { id: e.id, title: pay ? whoPaid(e, this.me(), name) : e.title, net: x.net, detail: parts.filter(Boolean).join(' · '), link: pay ? ['/g', this.group(), 'saldos'] : ['/g', this.group(), isTicket(e) ? 'ticket' : 'gasto', e.id], query: pay ? { pago: e.id } : null };
    });
  });
  more() { this.limit.update((n) => n + PAGE); }
}
