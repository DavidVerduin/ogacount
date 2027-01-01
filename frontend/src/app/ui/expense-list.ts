import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { balances, sumOf } from '@core/domain/balance';
import { breakdown, inGroup, isTicket } from '@core/domain/expense';
import { fold, together } from '@core/domain/group';
import { decimalsOf, money } from '@core/domain/money';
import type { ExpenseRecord } from '@core/application/ports';
import { coinOf, plain } from '../core/amount';
import { Data } from '../core/data';
import { missing, whoPaid } from '../core/describe';
import { Here } from '../core/here';
import { dayName } from '../core/when';
import { Icon } from './icon';
import { Standing } from './standing';
import { Dock } from './dock';

const PAGE = 60;
/** Los gastos del grupo, por días y con lo que le toca a quien mira. */
@Component({
  selector: 'ui-expenses', imports: [Dock, RouterLink, Icon, Standing], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (all().length) { <a class="panel sum" [routerLink]="['/g', group().id, 'saldos']"><ui-standing class="grow" [amount]="balance()" [currency]="currency()" [many]="us().length > 1"/><span class="go">Ver saldos<ui-icon name="next"/></span></a>
      <div class="tools"><label class="search"><ui-icon name="search"/><span class="sr">Buscar gastos</span><input class="input" type="search" [value]="query()" (input)="find($any($event.target).value)" placeholder="Buscar" autocomplete="off" enterkeyhint="search"></label><a class="btn ghost icon" [routerLink]="['/g', group().id, 'estadisticas']" aria-label="En qué se va"><ui-icon name="chart"/></a></div>
      <p class="sr" role="status">{{ query().trim() ? found().length + (found().length === 1 ? ' gasto' : ' gastos') : '' }}</p>
      @for (d of days(); track d.date) { <section><h2>{{ d.name }}</h2><ul class="panel">@for (e of d.list; track e.id) { <li><a [routerLink]="e.link" [queryParams]="e.query"><b class="t">{{ e.title }}</b><b class="num r">{{ e.total }}</b><span class="small muted">{{ e.who }}@if (e.repeat) {&ngsp;<ui-icon name="repeat"/><span class="sr">, se repite</span>}</span><span class="small muted r">{{ e.mine }}</span>@if (e.missing) { <span class="small miss">{{ e.missing }}</span> }</a></li> }</ul></section> }
      @empty { <p class="muted">No hay ningún gasto con «{{ query() }}».</p> }
      @if (found().length > limit()) { <button class="btn" type="button" (click)="more()">Ver más gastos</button> } }
    @else { <section class="panel"><h2>Aún no hay gastos</h2>@if (!data.closed()) { <p class="muted">Apunta el primero: con el importe y un nombre basta.</p> }</section> }
    @if (!data.closed()) { <a uiDock class="btn primary add" [routerLink]="['/g', group().id, 'gasto', 'nuevo']"><ui-icon name="plus"/>Añadir gasto</a> }`,
  styles: `:host{display:grid;grid-template-columns:minmax(0,1fr);gap:1rem} .sum{display:flex;flex-wrap:wrap;align-items:center;gap:.2rem 1rem;color:var(--text);text-decoration:none;font-size:1.25rem} .go{display:flex;align-items:center;gap:.2rem;font-size:1rem;font-weight:600;color:var(--accent)} .tools{display:flex;gap:.3rem;align-items:center} .search{position:relative;display:block;flex:1;min-width:0} .search ui-icon{position:absolute;left:.8rem;top:50%;transform:translateY(-50%);color:var(--muted)} .search .input{padding-left:2.7rem;border-radius:99px} section{display:grid;grid-template-columns:minmax(0,1fr);gap:.5rem} section h2{font-size:1rem;color:var(--muted)} h2::first-letter{text-transform:uppercase}
    ul{list-style:none;padding:.2rem 1.1rem;gap:0} li+li{border-top:1px solid var(--line)} li a{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.1rem .8rem;padding:.7rem 0;color:var(--text);text-decoration:none} .t{overflow-wrap:anywhere} li ui-icon{width:1em;height:1em;vertical-align:-.12em} .r{text-align:right} .miss{grid-column:1/-1;color:var(--warn);font-weight:600} .add{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(1rem + var(--bottom));width:min(420px,calc(100vw - 2rem));min-height:54px;box-shadow:var(--shadow)} .add:active{transform:translateX(-50%) scale(.98)}`,
})
export class ExpenseList {
  readonly data = inject(Data); private readonly here = inject(Here);
  readonly query = signal(''); readonly limit = signal(PAGE); readonly group = computed(() => this.data.group()!); readonly currency = computed(() => this.group().currency); private readonly me = computed(() => this.here.lobby()?.me ?? null);
  private readonly name = (id: string) => this.data.members().get(id)?.name ?? 'Alguien';
  /** Lo último, primero. */
  readonly all = computed(() => [...this.data.expenses()].sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1)));
  /** Yo y quienes pagan conmigo. */ readonly us = computed(() => together(this.group().members, this.me() ?? '')); readonly balance = computed(() => sumOf(balances(this.data.expenses(), []), this.us()));
  /** Por nombre, nota, líneas, personas o importe, sin mirar tildes ni mayúsculas. */
  readonly found = computed(() => {
    const words = fold(this.query()).split(/\s+/).filter(Boolean); if (!words.length) return this.all();
    return this.all().filter((e) => { const text = fold([e.title, e.note, ...e.items.map((i) => i.name), ...e.payers.map((p) => this.name(p.member)), plain(breakdown(inGroup(e)).total, decimalsOf(this.currency())), ...(e.exchange ? [plain(breakdown(e).total, decimalsOf(e.exchange.currency)), e.exchange.currency] : [])].join(' ')); return words.every((w) => text.includes(w.replace('.', ','))); });
  });
  readonly days = computed(() => {
    const out: { date: string; name: string; list: ReturnType<ExpenseList['row']>[] }[] = [];
    for (const e of this.found().slice(0, this.limit())) { if (out.at(-1)?.date !== e.date) out.push({ date: e.date, name: dayName(e.date), list: [] }); out.at(-1)!.list.push(this.row(e)); }
    return out;
  });
  private row(e: ExpenseRecord) { const own = breakdown(e), b = e.exchange ? breakdown(inGroup(e)) : own, v = b.shares.get(this.me() ?? ''), cash = (c: number) => money(c, this.currency()), coin = (c: number) => money(c, coinOf(e, this.currency())); const ticket = isTicket(e), pay = e.kind === 'transfer', who = whoPaid(e, this.me(), this.name), g = this.group().id; return { id: e.id, repeat: e.repeat, link: pay ? ['/g', g, 'saldos'] : ['/g', g, ticket ? 'ticket' : 'gasto', e.id], query: pay ? { pago: e.id } : null, missing: ticket ? missing(own, coin).join(' · ') : '', title: pay ? who : e.title, total: cash(b.total), who: pay ? e.title : e.exchange ? `${who} · ${coin(own.total)}` : who, mine: pay ? '' : v ? `Tu parte ${cash(v)}` : 'No participas' }; }
  find(q: string) { this.query.set(q); this.limit.set(PAGE); }
  more() { this.limit.update((n) => n + PAGE); }
}
