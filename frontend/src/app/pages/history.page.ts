import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Change } from '@core/application/ports';
import { atTheTime, isGuest, tell, undone } from '@core/application/story';
import { isTicket } from '@core/domain/expense';
import { ApiError, get, online } from '../core/api';
import { Data } from '../core/data';
import { Here } from '../core/here';
import { Toast } from '../core/toast';
import { dayOf, timeOf } from '../core/when';
import { Archived } from '../ui/archived';
import { Topbar } from '../ui/topbar';

const FEW = 6;
/** Quién cambió qué, con lo de antes y lo de ahora. Todo se puede deshacer. */
@Component({
  selector: 'page-history', imports: [Archived, RouterLink, Topbar], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar [back]="back()" heading="Historial"/><main class="page"><ui-archived/>
      @if (gasto()) { <p>Cambios de «{{ of()?.title }}». <a [routerLink]="['/g', group(), 'historial']">Ver los de todo el grupo</a></p> }
      @for (d of days(); track d.name) { <section><h2>{{ d.name }}</h2><ul class="panel">@for (c of d.list; track c.id) { <li><div class="grow"><p>@if (c.link) { <a [routerLink]="c.link" [queryParams]="c.query"><b>{{ c.head }}</b></a> } @else { <b>{{ c.head }}</b> }@if (c.fresh) {&ngsp;<span class="badge">nuevo</span>}</p>
            @if (c.details.length) { <ul class="small">@for (t of c.details.slice(0, open().has(c.id) ? undefined : few); track $index) { <li>{{ t }}</li> }</ul>@if (c.details.length > few && !open().has(c.id)) { <button class="btn ghost" type="button" (click)="expand(c.id)">Ver {{ c.details.length - few }} más</button> } }
            <p class="small muted">{{ c.who }}@if (c.guest) {&ngsp;<span class="badge">sin cuenta</span>}&ngsp;· {{ c.time }}</p></div>
          @if (c.undone) { <span class="small muted">Deshecho</span> } @else if (!data.closed()) { <button class="btn" type="button" (click)="data.undo(c.change)" [disabled]="busy()" [attr.aria-label]="'Deshacer: ' + c.head + ', ' + c.who + ', ' + c.time">Deshacer</button> }</li> }</ul></section> }
      @empty { @if (loaded()) { <p class="muted">Todavía no ha cambiado nada.</p> } @else if (!online()) { <p class="muted">El historial está en el servidor: se verá aquí en cuanto vuelva la conexión.</p> } }
      @if (more()) { <button class="btn" type="button" [disabled]="busy()" (click)="older()">Ver más</button> }</main>`,
  styles: `section{display:grid;grid-template-columns:minmax(0,1fr);gap:.5rem} section h2{font-size:1rem;color:var(--muted)} h2::first-letter{text-transform:uppercase} ul{list-style:none;padding:0} .panel{padding:.2rem 1.1rem;gap:0} .panel>li{display:flex;flex-wrap:wrap;align-items:center;gap:.4rem .8rem;padding:.8rem 0} .panel>li+li{border-top:1px solid var(--line)} .grow{flex:100 1 13rem;display:grid;gap:.25rem;overflow-wrap:anywhere} .grow a{color:var(--text)} .grow ul{display:grid;gap:.1rem} .ghost{justify-self:start;padding:.2rem 0}`,
})
export class HistoryPage {
  readonly data = inject(Data); private readonly here = inject(Here); private readonly toast = inject(Toast); readonly few = FEW; readonly online = online;
  readonly group = input.required<string>(); /** Solo los de un gasto. */ readonly gasto = input<string>(); /** Último cambio que se había visto. */ readonly desde = input<string>();
  readonly list = signal<readonly Change[]>([]); readonly more = signal(false); readonly loaded = signal(false); readonly busy = signal(false); readonly open = signal<ReadonlySet<string>>(new Set()); private asked = 0; private shown = '';
  readonly of = computed(() => (this.gasto() ? this.data.expense(this.gasto()!) : undefined)); readonly back = computed(() => { const e = this.of(); return `/g/${this.group()}` + (e && !e.deleted && e.kind !== 'transfer' ? `/${isTicket(e) ? 'ticket' : 'gasto'}/${e.id}` : ''); });
  readonly days = computed(() => {
    const out: { name: string; list: ReturnType<HistoryPage['row']>[] }[] = [], gone = undone(this.list());
    for (const [i, c] of this.list().entries()) { const name = dayOf(c.at); if (out.at(-1)?.name !== name) out.push({ name, list: [] }); out.at(-1)!.list.push(this.row(c, gone.has(c.id), this.list().slice(0, i))); }
    return out;
  });
  constructor() {
    effect(() => { this.data.group()?.seq; online(); const what = `${this.group()} ${this.gasto() ?? ''}`; untracked(() => { if (what !== this.shown) { this.shown = what; this.list.set([]); this.more.set(false); this.loaded.set(false); } void this.newer(); }); });
  }

  private row(c: Change, gone: boolean, later: readonly Change[]) {
    const e = c.expense ? this.data.expense(c.expense) : undefined, me = c.actor.member !== null && c.actor.member === this.here.lobby()?.me, pay = e?.kind === 'transfer';
    return { id: c.id, change: c, ...tell(c, { ...this.data.cast(c.expense), expense: e ? atTheTime(e, c, later) : null }), who: me ? 'Tú' : c.actor.name, guest: !me && isGuest(c.actor), time: timeOf(c.at), undone: gone, fresh: !!this.desde() && c.seq > Number(this.desde()) && !me, link: !e || e.deleted ? null : ['/g', this.group(), ...(pay ? ['saldos'] : [isTicket(e) ? 'ticket' : 'gasto', e.id])], query: pay ? { pago: e.id } : null };
  }
  private ask(before?: number) { return get<{ changes: Change[]; more: boolean }>(`/groups/${this.group()}/history?limit=30${this.gasto() ? `&expense=${this.gasto()}` : ''}${before ? `&before=${before}` : ''}`); }
  /** Lo último. Si entre medias hay más de una página, se empieza de nuevo: así no quedan huecos. */
  private async newer() {
    const n = ++this.asked, r = await this.ask().catch((e) => { if (!(e instanceof ApiError) || e.status) this.toast.show(e.message, true); return null; }); if (!r || n !== this.asked) return;
    const now = new Set(r.changes.map((c) => c.id)), old = this.list();
    if (old.some((c) => now.has(c.id))) this.list.set([...r.changes, ...old.filter((c) => !now.has(c.id))]); else { this.list.set(r.changes); this.more.set(r.more); }
    this.loaded.set(true);
  }
  /** Los anteriores al último de la lista, si al llegar sigue siendo el último. */
  async older() {
    const last = this.list().at(-1)!; this.busy.set(true); const r = await this.toast.try(() => this.ask(last.seq)); this.busy.set(false);
    if (r && this.list().at(-1)?.id === last.id) { this.list.update((l) => [...l, ...r.changes]); this.more.set(r.more); }
  }
  expand(id: string) { this.open.update((s) => new Set([...s, id])); }
}
