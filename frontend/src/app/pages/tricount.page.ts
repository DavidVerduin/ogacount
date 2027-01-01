import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import type { ForeignPreview, Lobby, Result } from '@core/application/contract';
import { fold } from '@core/domain/group';
import { money } from '@core/domain/money';
import { get, newId, post } from '../core/api';
import { Data } from '../core/data';
import { Session } from '../core/session';
import { Toast } from '../core/toast';
import { shortDay } from '../core/when';
import { Icon } from '../ui/icon';
import { Standing } from '../ui/standing';
import { Topbar } from '../ui/topbar';

const count = (n: number, one: string, many: string) => `${n.toLocaleString('es-ES')} ${n === 1 ? one : many}`;
/** Traer un grupo de Tricount, o lo que haya de nuevo en uno que ya se trajo. Primero se ve cómo quedaría; hasta que no se acepta no se guarda nada. */
@Component({
  selector: 'page-tricount', imports: [FormsModule, RouterLink, Icon, Standing, Topbar], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar [back]="group() ? '/g/' + group() + '/ajustes' : '/nuevo'" heading="Traer de Tricount"/><main class="page">
    @if (!group()) { <form class="panel" (ngSubmit)="look()"><h2>El enlace del grupo</h2><p class="muted">En Tricount, abre el grupo, pulsa «Compartir» y copia el enlace.</p>
      <label class="field"><span>Enlace</span><input name="l" [(ngModel)]="link" (ngModelChange)="change()" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="1000" placeholder="https://tricount.com/t…" required></label>
      @if (!see()) { <button class="btn primary" [disabled]="busy()">{{ busy() ? 'Leyendo el grupo…' : 'Ver qué hay' }}</button> }</form> }
    @if (error()) { <p class="error" role="alert">{{ error() }}</p>@if (group()) { <button class="btn" type="button" [disabled]="busy()" (click)="look()">Probar otra vez</button> } } @else if (group() && !see()) { <p class="muted" role="status">Mirando si hay algo nuevo…</p> }
    @if (see(); as p) {
      @if (!group() && p.group) { <section class="panel" aria-live="polite"><h2>Este grupo ya lo tienes</h2><p>Lo trajiste como «{{ p.group.name }}». {{ total() ? 'Allí hay ' + what() + ' que aquí no están.' : 'No hay nada nuevo.' }}</p>@if (total()) { <a class="btn primary" [routerLink]="['/g', p.group.id, 'tricount']">Ver lo nuevo</a> }<a class="btn" [routerLink]="['/g', p.group.id]">Abrir el grupo</a></section> }
      @else if (group() && !total() && !came().length) { <section class="panel"><h2>No hay nada nuevo</h2><p class="muted">Todo lo que hay en Tricount ya está aquí. Lo que borraste no vuelve: se recupera desde el historial.</p><a class="btn" [routerLink]="['/g', group()]">Volver al grupo</a></section> }
      @else {
        <section class="panel" aria-live="polite"><h2>{{ group() ? 'Lo nuevo' : p.title }}</h2><p>{{ what() || 'Ningún gasto' }}@if (p.from) {, {{ p.from === p.to ? 'del ' + day(p.from) : 'del ' + day(p.from) + ' al ' + day(p.to!) }}}.</p>
          @if (group() && came().length) { <p>{{ came().length === 1 ? 'Persona nueva' : 'Personas nuevas' }}: {{ came().join(', ') }}.</p> }
          @if (p.latest.length) { <h3>{{ total() > p.latest.length ? 'Los últimos' : 'Cuáles' }}</h3><ul>@for (e of p.latest; track e.id) { <li><span class="grow">{{ e.title }}<span class="small muted">{{ day(e.date) }}</span></span><b class="num">{{ cash(e.amount) }}</b></li> }</ul> }</section>
        <section class="panel"><h2>Así quedan los saldos</h2><p class="small muted">{{ group() ? 'Con lo que ya hay en el grupo y lo nuevo.' : 'Compáralos con los de Tricount: tienen que ser los mismos.' }}</p><ul>@for (m of p.members; track m.id) { <li><span class="grow">{{ m.name }}</span><ui-standing [amount]="m.balance" [currency]="p.currency" [self]="false"/></li> }</ul></section>
        <form class="panel" (ngSubmit)="save()">@if (!group()) { <fieldset><legend><h2>¿Quién eres tú?</h2></legend>@for (m of p.members; track m.id) { <label class="check"><input type="radio" name="me" [value]="m.id" [ngModel]="me()" (ngModelChange)="me.set($event)" required>{{ m.name }}</label> }</fieldset> }
          <button class="btn primary" [disabled]="busy() || (!group() && !me())">{{ busy() ? 'Guardando…' : total() ? 'Traer ' + what() : group() ? 'Añadir' : 'Crear el grupo' }}</button><p class="small muted">En Tricount no cambia nada. Aquí queda como un solo cambio, y se puede deshacer entero desde el historial.</p></form> } }</main>`,
  styles: `ul{list-style:none;padding:0;display:grid} li{display:flex;flex-wrap:wrap;align-items:center;gap:.3rem .8rem;min-height:48px;padding:.4rem 0;border-top:1px solid var(--line)} li:first-child{border:0} .grow{display:grid;flex:1 1 8rem;overflow-wrap:anywhere} h2,p{overflow-wrap:anywhere} fieldset{border:0;padding:0;min-width:0;display:grid;gap:.3rem} legend{padding:0 0 .3rem} .check input{width:22px;height:22px}`,
})
export class TricountPage {
  private readonly data = inject(Data); private readonly toast = inject(Toast); private readonly router = inject(Router); private readonly user = inject(Session).user;
  /** Con grupo, se busca lo nuevo del suyo. */ readonly group = input<string>(); /** Un enlace que ya viene puesto. */ readonly enlace = input<string>();
  readonly see = signal<ForeignPreview | null>(null); readonly error = signal(''); readonly busy = signal(false); readonly me = signal(''); link = '';
  readonly total = computed(() => (this.see()?.expenses ?? 0) + (this.see()?.transfers ?? 0)); readonly came = computed(() => this.see()?.members.filter((m) => m.fresh).map((m) => m.name) ?? []);
  readonly what = computed(() => { const p = this.see(); return p ? [p.expenses && count(p.expenses, 'gasto', 'gastos'), p.transfers && count(p.transfers, 'pago', 'pagos')].filter(Boolean).join(' y ') : ''; });
  readonly day = shortDay; /** Los mismos al reintentar: un envío repetido no crea otro grupo ni otra importación. */ private ids = { group: newId(), change: newId() }; private asked = 0;
  constructor() { effect(() => { const g = this.group(), l = this.enlace(); untracked(() => { this.see.set(null); this.error.set(''); this.ids = { group: newId(), change: newId() }; if (l) this.link = l; if (g || l) void this.look(); }); }); }
  cash(c: number) { return money(c, this.see()!.currency); }
  /** Con otro enlace, lo que se ve ya no vale. */
  change() { this.asked++; this.see.set(null); this.error.set(''); this.busy.set(false); }
  async look() {
    const n = ++this.asked, g = this.group(); this.busy.set(true); this.error.set('');
    try { const p = await (g ? get<ForeignPreview>(`/groups/${g}/foreign`) : post<ForeignPreview>('/foreign', { link: this.link })); if (n !== this.asked) return; this.see.set(p); this.me.set(p.members.find((m) => fold(m.name) === fold(this.user()?.displayName ?? ''))?.id ?? ''); }
    catch (e: any) { if (n === this.asked) this.error.set(e.message); } finally { if (n === this.asked) this.busy.set(false); }
  }
  async save() {
    const g = this.group(), text = this.total() ? `${this.what()} de Tricount` : 'Listo'; this.busy.set(true);
    await this.toast.try(async () => {
      if (!g) { const l = await post<Lobby>('/foreign/groups', { id: this.ids.group, link: this.link, me: this.me(), change: this.ids.change }); await this.router.navigate(['/g', l.id], { replaceUrl: true }); this.toast.show(text); return; }
      const { change } = await post<Result>(`/groups/${g}/foreign`, { id: this.ids.change }); await this.data.catchUp(g); await this.router.navigate(['/g', g], { replaceUrl: true }); this.toast.show(text, false, { name: 'Deshacer', run: () => void this.data.undo(change!) });
    });
    this.busy.set(false);
  }
}
