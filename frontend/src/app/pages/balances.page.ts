import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, OnInit, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { balances, settle, sumOf, type Transfer } from '@core/domain/balance';
import { breakdown, isTicket } from '@core/domain/expense';
import { together } from '@core/domain/group';
import { money } from '@core/domain/money';
import type { ExpenseRecord } from '@core/application/ports';
import { newId, type Order } from '../core/api';
import { coinOf } from '../core/amount';
import { Data } from '../core/data';
import { listed, missing } from '../core/describe';
import { Here } from '../core/here';
import { canShare, copy, share } from '../core/share';
import { Toast } from '../core/toast';
import { IDLE, Usage, type Track } from '../core/usage';
import { Tour } from '../tour/tour';
import { Archived } from '../ui/archived';
import { Icon } from '../ui/icon';
import { PaymentForm, type Payment } from '../ui/payment';
import { Sheet } from '../ui/sheet';
import { Standing } from '../ui/standing';
import { Topbar } from '../ui/topbar';

/** Quién debe a quién y cómo quedar en paz. */
@Component({
  selector: 'page-balances', imports: [Archived, RouterLink, Icon, PaymentForm, Sheet, Standing, Topbar], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (data.group(); as g) { <ui-topbar [back]="'/g/' + group()" heading="Saldos"/><main class="page"><ui-archived/>
      @if (open().length) { <section class="panel"><h2>{{ open().length === 1 ? 'Un ticket a medias' : open().length + ' tickets a medias' }}</h2><p>Lo que falta por repartir cuenta, de momento, como de quien pagó.</p><ul>@for (e of open(); track e.id) { <li><a class="to" [routerLink]="['/g', g.id, 'ticket', e.id]"><span class="grow"><b>{{ e.title }}</b><span class="small miss">{{ e.missing }}</span></span><ui-icon name="next"/></a></li> }</ul></section> }
      <section class="panel" aria-live="polite">@if (transfers().length) { <h2>Para quedar en paz</h2><ul data-tour="pagos">@for (t of transfers(); track t.from + t.to) { <li><p class="grow">{{ t.text }} <b class="num">{{ t.cash }}</b></p>@if (!data.closed()) { <button class="btn" type="button" (click)="start(t)" [attr.aria-label]="'Marcar como pagado: ' + t.text + ' ' + t.cash">Marcar como pagado</button> }</li> }</ul>
        <button class="btn" type="button" data-tour="resumen" (click)="send()"><ui-icon [name]="canShare ? 'share' : 'copy'"/>{{ canShare ? 'Enviar resumen' : 'Copiar resumen' }}</button> } @else { <h2>Estáis en paz</h2><p class="muted">Nadie debe nada a nadie.</p> }</section>
      <section class="panel"><h2>Saldo de cada uno</h2><ul data-tour="personas">@for (p of parties(); track p.id) { <li [class.unit]="p.name">@if (p.name) { <p class="to"><b class="grow">{{ p.name }}</b><ui-standing [amount]="p.amount" [currency]="g.currency" [self]="p.self" [many]="true"/></p> }@for (m of p.list; track m.id) { <a class="to" [routerLink]="['/g', g.id, 'saldos', m.id]" (click)="trip.tap('why')"><span class="grow">{{ m.name }}@if (m.id === me()) {&ngsp;<span class="badge">tú</span>}</span><ui-standing [amount]="m.amount" [currency]="g.currency" [self]="m.id === me()"/><ui-icon name="next"/></a> }</li> }</ul><p class="small muted">Toca a alguien para ver de qué gastos sale su saldo.</p></section>
      @if (g.members.length > 1 && !g.archived) { <button class="btn" type="button" data-tour="otro" (click)="start({})">Apuntar otro pago</button> }</main>
    <ui-sheet #sheet [heading]="editing() ? 'Modificar pago' : 'Apuntar un pago'" (closed)="closed()">@if (form(); as f) { <ui-payment [members]="g.members" [start]="f" [old]="!!editing()" [currency]="g.currency" [pending]="pending()" [busy]="busy()" (saved)="save($event)" (removed)="remove()"/> }</ui-sheet> }`,
  styles: `ul{list-style:none;padding:0;display:grid} li{display:flex;flex-wrap:wrap;align-items:center;gap:.3rem .8rem;padding:.45rem 0;border-top:1px solid var(--line)} li:first-child{border:0} li p{flex:100 1 12rem;overflow-wrap:anywhere} li .btn{flex:1 1 auto} .to{flex:1;display:flex;flex-wrap:wrap;align-items:center;gap:.2rem .8rem;min-height:48px;color:var(--text);text-decoration:none;overflow-wrap:anywhere} .to .grow{flex:1 1 7rem} .to ui-icon{color:var(--muted)} .unit{display:grid;grid-template-columns:minmax(0,1fr);gap:0} .unit p.to{flex:none} .unit a{margin-left:.2rem;padding-left:.9rem;border-left:2px solid var(--line)} .miss{display:block;color:var(--warn);font-weight:600}`,
})
export class BalancesPage implements OnInit {
  private readonly usage = inject(Usage); trip: Track<'settle'> = IDLE; private paid = false;
  readonly data = inject(Data); private readonly here = inject(Here); private readonly toast = inject(Toast); private readonly router = inject(Router);
  readonly group = input.required<string>(); /** Pago que se quiere modificar. */ readonly pago = input<string>(); private readonly sheet = viewChild<Sheet>('sheet');
  readonly form = signal<Partial<Payment> | null>(null); readonly editing = signal<ExpenseRecord | null>(null); readonly busy = signal(false); readonly canShare = canShare;
  readonly me = computed(() => this.here.lobby()?.me ?? null); private readonly cash = (c: number) => money(c, this.data.group()!.currency); private readonly name = (id: string) => this.data.members().get(id)?.name ?? 'Alguien'; /** Con quién paga cada uno. */ private readonly unit = (id: string) => together(this.data.group()!.members, id);
  private readonly balance = computed(() => balances(this.data.expenses(), this.data.group()!.members.map((m) => m.id)));
  /** Quien ya no participa sigue saliendo mientras tenga algo pendiente. */
  readonly people = computed(() => this.data.group()!.members.map((m) => ({ ...m, amount: this.balance().get(m.id) ?? 0 })).filter((m) => m.active || m.amount));
  /** Lo mismo, con quienes pagan juntos seguidos y su suma. Sin `name`: va por su cuenta. */
  readonly parties = computed(() => { const l = this.people(), done = new Set<string>(); return l.flatMap((m) => { if (done.has(m.id)) return []; const ids = this.unit(m.id), list = l.filter((x) => ids.includes(x.id)); for (const x of list) done.add(x.id); return [{ id: m.id, name: list.length > 1 ? listed(list.map((x) => x.name)) : '', amount: sumOf(this.balance(), ids), self: ids.includes(this.me() ?? ''), list }]; }); });
  /** Los de quien mira, primero. */
  readonly transfers = computed(() => { const me = this.me() ?? '', us = this.unit(me), pays = (t: Transfer) => us.includes(t.from), gets = (t: Transfer) => us.includes(t.to), mine = (t: Transfer) => Number(pays(t) || gets(t)); return this.due().sort((a, b) => mine(b) - mine(a)).map((t) => { const from = this.unit(t.from), to = this.unit(t.to), many = us.length > 1, by = from.length > 1 ? 'deben' : 'debe'; return { ...t, from: pays(t) ? me : t.from, to: gets(t) ? me : t.to, text: pays(t) ? `${many ? 'Debéis' : 'Debes'} a ${this.names(to)}` : gets(t) ? `${this.names(from)} ${many ? 'os' : 'te'} ${by}` : `${this.names(from)} ${by} a ${this.names(to)}`, cash: this.cash(t.amount) }; }); });
  private readonly names = (ids: readonly string[]) => listed(ids.map(this.name)); private readonly due = computed(() => settle(this.balance(), this.data.group()!.members));
  readonly open = computed(() => this.data.expenses().filter((e) => isTicket(e)).map((e) => ({ id: e.id, title: e.title, missing: missing(breakdown(e), (c) => money(c, coinOf(e, this.data.group()!.currency))).join(' · ') })).filter((e) => e.missing));
  readonly pending = computed(() => { const skip = this.editing()?.id; return settle(balances(this.data.expenses().filter((e) => e.id !== skip), this.data.group()!.members.map((m) => m.id)), this.data.group()!.members); });

  constructor() {
    const ref = inject(DestroyRef); ref.onDestroy(() => this.trip.end()); inject(Tour).at('saldos', ref, () => !this.pago() && !!this.transfers().length && !this.data.closed());
    afterNextRender(() => { const e = this.data.expense(this.pago() ?? ''); if (e?.kind !== 'transfer' || e.deleted || this.data.closed()) return; this.editing.set(e); this.show({ from: e.payers[0]!.member, to: e.items[0]!.shares[0]!.member, amount: e.items[0]!.amount, date: e.date }); });
  }
  /** Modificar un pago que ya estaba no es liquidar: no se mide. */
  ngOnInit() { if (!this.pago()) this.trip = this.usage.start('settle', () => (this.paid ? 'paid' : 'looked')); }
  start(p: Partial<Payment>) { this.trip.tap('pay'); this.show(p); }
  private show(p: Partial<Payment>) { this.form.set('from' in p ? p : { ...p, ...(this.me() ? { from: this.me()! } : {}) }); this.sheet()!.open(); }
  /** Al cerrar se olvida qué pago era: recargar no lo vuelve a abrir. */
  closed() { this.form.set(null); this.editing.set(null); if (this.pago()) void this.router.navigate(['/g', this.group(), 'saldos'], { replaceUrl: true }); }
  async save(p: Payment) {
    const o = this.editing(), item = o?.items[0], shares = [{ member: p.to, mode: 'weight' as const, value: 1 }], payers = [{ member: p.from, amount: null }];
    if (!o) { const id = newId(); this.trip.tap('save'); return this.go({ type: 'expense.create', expense: { id, kind: 'transfer', title: 'Pago', date: p.date, payers, items: [{ id: newId(), name: '', amount: p.amount, shares }] } }, 'Pago apuntado', id); }
    const line = { ...(p.amount !== item!.amount ? { amount: p.amount } : {}), ...(p.to !== item!.shares[0]!.member ? { shares } : {}) }, changes = { ...(p.date !== o.date ? { date: p.date } : {}), ...(p.from !== o.payers[0]!.member ? { payers } : {}), ...(Object.keys(line).length ? { items: [{ id: item!.id, ...line }] } : {}) };
    if (!Object.keys(changes).length) return this.sheet()!.close(); return this.go({ type: 'expense.edit', expense: o.id, changes }, 'Pago modificado');
  }
  remove() { return this.go({ type: 'expense.delete', expense: this.editing()!.id }, 'Pago borrado'); }
  /** `fresh`: es un pago nuevo. */
  private async go(order: Order, text: string, fresh = '') { this.busy.set(true); try { const r = await this.data.say(order, text); if (r) { if (fresh) { this.paid = true; this.trip.saved({ change: r.change?.id, expense: fresh }); } this.sheet()?.close(); } } finally { this.busy.set(false); } }
  async send() {
    this.trip.tap('summary');
    const l = this.due().map((t) => { const from = this.unit(t.from); return `· ${this.names(from)} ${from.length > 1 ? 'deben' : 'debe'} ${this.cash(t.amount)} a ${this.names(this.unit(t.to))}`; }), text = `Para quedar en paz en «${this.data.group()!.name}»:\n${l.join('\n')}\nDe dónde sale: ${location.origin}/g/${this.group()}/saldos`;
    if (this.canShare) await share(text); else await this.toast.try(() => copy(text), 'Resumen copiado');
  }
}
