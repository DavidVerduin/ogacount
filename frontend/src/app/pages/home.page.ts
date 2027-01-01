import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { project } from '@core/application/outbox';
import { balances, sumOf } from '@core/domain/balance';
import { together } from '@core/domain/group';
import { accessOf, online, post } from '../core/api';
import { native } from '../core/native';
import { Queue } from '../core/queue';
import { groupKey, latest, recall, type Snapshot } from '../core/seen';
import { Session } from '../core/session';
import { Toast } from '../core/toast';
import { Icon } from '../ui/icon';
import { OpenLink } from '../ui/open-link';
import { Standing } from '../ui/standing';
import { Topbar } from '../ui/topbar';

interface Row { id: string; name: string; currency: string; me: string | null; archived: boolean; people: number; balance: number; /** El saldo es el de quienes pagan juntos. */ joint: boolean; }
interface Debt { name: string; groups: { id: string; name: string; currency: string; amount: number }[]; }
interface Gone { id: string; name: string; until: number; }
@Component({
  selector: 'page-home', imports: [NgTemplateOutlet, RouterLink, Icon, OpenLink, Topbar, Standing], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ng-template #rows let-l><ul class="list">@for (g of l; track g.id) { <li><a class="panel" [routerLink]="['/g', g.id]"><span class="grow"><b class="name">{{ g.name }}</b><span class="small muted">{{ g.people }} {{ g.people === 1 ? 'persona' : 'personas' }}</span></span><span class="end">@if (g.me) { <ui-standing [amount]="g.balance" [currency]="g.currency" [many]="g.joint"/> } @else { <span class="small muted">Falta decir quién eres</span> }<ui-icon name="next"/></span></a></li> }</ul></ng-template>@if (groups(); as l) {
    @if (l.length || s.user() || queue.count()) {
      <ui-topbar heading="Mis grupos">@if (!s.user()) { <a class="btn ghost" routerLink="/entrar">Entrar</a> }<a class="btn ghost icon" routerLink="/ajustes" aria-label="Ajustes"><ui-icon name="settings"/></a></ui-topbar>
      <main class="page">
        @if (now().length) { <ng-container [ngTemplateOutlet]="rows" [ngTemplateOutletContext]="{ $implicit: now() }"/> }
        @if (!l.length) { <section class="panel"><h2>Aún no estás en ningún grupo</h2><p class="muted">Crea uno, o abre el enlace que te hayan pasado y se quedará guardado aquí.</p></section> }
        @if (s.user()) { <a class="btn primary" routerLink="/nuevo"><ui-icon name="plus"/>Crear un grupo</a> }
        @else { <p class="small muted">Tus grupos se guardan solo en este dispositivo. <a routerLink="/entrar" [queryParams]="{ nueva: 1 }">Crea una cuenta</a> para tenerlos en todos y crear los tuyos.</p> }
        @if (native) { <button class="btn" type="button" (click)="paste.open()">Abrir un enlace</button> }
        @if (people().length) { <section class="panel"><h2>Con cada persona</h2><p class="small muted">Lo de todos los grupos que compartís. Solo se junta a quien tiene cuenta.</p><div>@for (p of people(); track $index) { <details><summary><b class="name grow">{{ p.name }}</b><span class="both">@for (t of p.totals; track t.currency) { <ui-standing [amount]="t.amount" [currency]="t.currency" [one]="true"/> }</span></summary><ul class="each">@for (g of p.groups; track g.id) { <li><a [routerLink]="['/g', g.id, 'saldos']"><span class="grow name">{{ g.name }}</span><ui-standing [amount]="g.amount" [currency]="g.currency" [one]="true"/></a></li> }</ul></details> }</div></section> }
        @if (old().length) { <details><summary>Archivados ({{ old().length }})</summary><ng-container [ngTemplateOutlet]="rows" [ngTemplateOutletContext]="{ $implicit: old() }"/></details> }
        @if (gone().length) { <section class="panel"><h2>Borrados</h2><p class="small muted">Nadie puede verlos. Pasado el plazo, se borran del todo.</p><ul class="gone">@for (g of gone(); track g.id) { <li><span class="grow"><b class="name">{{ g.name }}</b><span class="small muted">{{ left(g) }}</span></span><button class="btn" type="button" [disabled]="busy()" (click)="recover(g)">Recuperar<span class="sr"> {{ g.name }}</span></button></li> }</ul></section> }
      </main>
    } @else {
      <main class="hero"><img src="favicon.svg" alt="" width="72" height="72"><h1>Ogacount</h1><p class="lead">Gastos compartidos: cada uno se apunta a lo suyo.</p>
        <a class="btn primary" routerLink="/entrar">Entrar con mi cuenta</a>@if (native) { <button class="btn" type="button" (click)="paste.open()">Tengo un enlace</button><p class="muted">Con el enlace de un grupo no hace falta tener cuenta.</p> } @else { <p class="muted">¿Te han pasado un enlace? Ábrelo: no hace falta tener cuenta.</p> }<a class="btn ghost" routerLink="/ajustes"><ui-icon name="settings"/>Colores</a></main>
    } } @else if (error()) { <main class="hero"><h1>No se ha podido abrir</h1><p role="alert">{{ error() }}</p><button class="btn primary" type="button" (click)="load()">Volver a intentarlo</button></main> }<ui-open-link #paste/>`,
  styles: `.panel summary{color:var(--text);flex-wrap:wrap;padding:.4rem 0} .panel details+details{border-top:1px solid var(--line)} .both{display:grid;justify-items:end} .each{list-style:none;padding:0 0 .6rem 1.4rem} .each a{display:flex;flex-wrap:wrap;align-items:center;gap:0 .9rem;min-height:48px;color:var(--text);text-decoration:none} .each .name{font-size:1rem} .gone{list-style:none;padding:0;display:grid;gap:.6rem} .gone li{display:flex;flex-wrap:wrap;align-items:center;gap:.4rem .9rem} .end{display:flex;align-items:center;gap:.4rem} summary{min-height:48px;display:flex;align-items:center;gap:.4rem;font-weight:600;color:var(--muted);cursor:pointer} summary::before{content:'';width:.5em;height:.5em;border:solid currentColor;border-width:0 2px 2px 0;transform:rotate(-45deg);margin:0 .3rem} [open]>summary::before{transform:rotate(45deg)} .list{list-style:none;padding:0;display:grid;gap:.8rem} a.panel{display:flex;flex-wrap:wrap;align-items:center;gap:.4rem .9rem;color:var(--text);text-decoration:none} .grow{display:grid;flex:1 1 9rem} .name{font-size:1.1rem;overflow-wrap:anywhere}
    .hero{min-height:100dvh;display:grid;grid-template-columns:minmax(0,1fr);gap:1rem;align-content:center;justify-items:center;text-align:center;padding:2rem 1rem} .hero h1{font-size:min(2.6rem,13vw)} .lead{font-size:1.15rem;max-width:22rem} .hero .muted{max-width:22rem}`,
})
export class HomePage {
  readonly native = native;
  readonly s = inject(Session); private readonly toast = inject(Toast); readonly queue = inject(Queue); readonly error = signal(''); readonly groups = signal<Row[] | null>(null); readonly gone = signal<readonly Gone[]>([]); readonly busy = signal(false);
  private readonly debts = signal<readonly Debt[]>([]); /** Con quien queda algo pendiente, y cuánto en cada moneda. */ readonly people = computed(() => this.debts().filter((p) => p.groups.some((g) => g.amount)).map((p) => { const sums = new Map<string, number>(); for (const g of p.groups) sums.set(g.currency, (sums.get(g.currency) ?? 0) + g.amount); const l = [...sums].map(([currency, amount]) => ({ currency, amount })), open = l.filter((t) => t.amount); return { ...p, totals: open.length ? open : l.slice(0, 1) }; }));
  /** Los archivados van aparte y plegados. */ readonly now = computed(() => this.groups()!.filter((g) => !g.archived)); readonly old = computed(() => this.groups()!.filter((g) => g.archived));
  constructor() { effect(() => { online(); this.queue.waiting(); untracked(() => void this.load()); }); }
  async load() {
    try { await this.s.load(); if (native && !accessOf()) { this.groups.set([]); return; } const r = await latest<{ groups: Row[]; deleted: Gone[] }>('lista', '/groups'), l = await Promise.all(r.groups.map((g) => this.current(g))); this.gone.set(r.deleted); this.groups.set(l); this.error.set(''); if (l.filter((g) => g.me).length > 1) this.debts.set((await latest<{ people: Debt[] }>('personas', '/people').catch(() => ({ people: [] }))).people); else this.debts.set([]); }
    catch (e: any) { this.error.set(e.message); if (this.groups()) this.toast.show(e.message, true); }
  }
  /** El saldo cuenta también lo que aún no se ha enviado. */
  private async current(g: Row): Promise<Row> {
    if (!g.me || (online() && !this.queue.of(g.id).length)) return g; const s = await recall<Snapshot>(groupKey(g.id)); if (!s) return g;
    const us = together(s.group.members, g.me); return { ...g, joint: us.length > 1, balance: sumOf(balances([...project(s.group, new Map(s.expenses.map((e) => [e.id, e])), this.queue.all()).values()].filter((e) => !e.deleted), []), us) };
  }
  left(g: Gone) { const n = Math.max(1, Math.ceil((g.until - Date.now()) / 864e5)); return n === 1 ? 'Queda 1 día' : `Quedan ${n} días`; }
  async recover(g: Gone) { this.busy.set(true); await this.toast.try(async () => { await post(`/groups/${g.id}/recover`); await this.load(); }, 'Grupo recuperado'); this.busy.set(false); }
}
