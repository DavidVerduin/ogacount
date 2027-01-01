import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { toCsv } from '@core/application/csv';
import { balances, settle } from '@core/domain/balance';
import { isTicket } from '@core/domain/expense';
import { together, type Member } from '@core/domain/group';
import { del, get, newId, post } from '../core/api';
import { Data } from '../core/data';
import { listed } from '../core/describe';
import { dropDrafts } from '../core/draft';
import { Queue } from '../core/queue';
import { forgetGroup } from '../core/seen';
import { Visits } from '../core/visits';
import { Here } from '../core/here';
import { Session } from '../core/session';
import { native } from '../core/native';
import { saveFile } from '../core/share';
import { Toast } from '../core/toast';
import { today } from '../core/when';
import { IDS, PLACES, type TourId } from '../tour/steps';
import { Tour } from '../tour/tour';
import { Archived } from '../ui/archived';
import { Icon } from '../ui/icon';
import { Invite } from '../ui/invite';
import { Sheet } from '../ui/sheet';
import { Topbar } from '../ui/topbar';
import { WeightsEditor } from '../ui/weights-editor';

@Component({
  selector: 'page-group-settings', imports: [Archived, FormsModule, RouterLink, Icon, Invite, Sheet, Topbar, WeightsEditor], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (data.group(); as g) { <ui-topbar [back]="'/g/' + group()" heading="Ajustes del grupo"/><main class="page"><ui-archived/>@if (!g.archived) {
    <section class="panel"><h2>Reparto habitual</h2><p class="muted">Cómo se divide un gasto cuando es de todos.</p><ui-weights [members]="g.members" [currency]="g.currency" (save)="data.say({ type: 'group.edit', changes: { members: $event } }, 'Reparto guardado')"/></section>
    <section class="panel"><h2>Personas</h2><ul>@for (m of active(); track m.id) { <li><span class="grow">{{ m.name }}@if (m.id === here.lobby()?.me) {&ngsp;<span class="badge">tú</span>}</span><button class="btn" type="button" [attr.aria-expanded]="editing() === m.id" (click)="edit(m)">Editar<span class="sr"> a {{ m.name }}</span></button>
        @if (editing() === m.id) { <form (ngSubmit)="rename(m)"><label class="field"><span>Nombre</span><input name="n" [(ngModel)]="name" maxlength="40" autocomplete="off" required></label><div class="acts"><button class="btn primary">Guardar</button>@if (m.id !== here.lobby()?.me) { <button class="btn danger" type="button" (click)="leave(m)">Quitar del grupo</button> }</div></form> }</li> }</ul>
      <form class="add" (ngSubmit)="add()"><label class="field"><span>Añadir a alguien</span><input name="o" [(ngModel)]="other" maxlength="40" autocomplete="off"></label><button class="btn"><ui-icon name="plus"/>Añadir</button></form>
      @if (gone().length) { <h3>Ya no participan</h3><p class="small muted">No salen en los gastos nuevos. Los suyos se conservan.</p><ul>@for (m of gone(); track m.id) { <li><span class="grow muted">{{ m.name }}</span><button class="btn" type="button" (click)="back(m)">Volver a añadir<span class="sr"> a {{ m.name }}</span></button></li> }</ul> }</section>
    <section class="panel" data-tour="juntos"><h2>Parejas y familias</h2><p class="muted">Quienes pagan de la misma cuenta se liquidan como uno solo. Cada cual conserva sus gastos.</p>@if (units().length) { <ul>@for (u of units(); track u.ids[0]) { <li><span class="grow">{{ u.name }}</span><button class="btn" type="button" (click)="part(u)">Separar<span class="sr"> a {{ u.name }}</span></button></li> }</ul> }@if (single().length > 1) { <button class="btn" type="button" (click)="chosen.set([]); joining.open()"><ui-icon name="users"/>Unir personas</button> }</section> }
    @if (!g.archived || g.repeats?.length) { <section class="panel" data-tour="repetidos"><h2>Lo que se repite</h2><p class="muted">El alquiler, internet… Se apunta solo cuando toca.</p><a class="btn" [routerLink]="['/g', g.id, 'repetidos']"><ui-icon name="repeat"/>{{ g.repeats?.length ? 'Ver lo que se repite' : 'Añadir un gasto que se repite' }}</a></section> }
    <section class="panel"><h2>Invitar</h2><ui-invite [group]="g.id" [name]="g.name" [version]="lock()"/></section>
    @if (!g.archived) { <form class="panel" (ngSubmit)="data.say({ type: 'group.edit', changes: { name: title } }, 'Nombre guardado')"><h2>Nombre del grupo</h2><label class="field"><span>Nombre</span><input name="t" [(ngModel)]="title" maxlength="80" autocomplete="off" required></label><button class="btn">Guardar nombre</button></form> }
    @if (here.lobby()?.owner) { <form class="panel" (ngSubmit)="renew()"><h2>Cambiar la contraseña</h2><p class="muted">Se inventa una nueva. La anterior deja de servir para entrar.</p><label class="check"><input type="checkbox" name="s" [(ngModel)]="close">Pedirla otra vez a quienes ya están dentro</label><button class="btn">Cambiar contraseña</button></form> }
    <section class="panel"><h2>En este dispositivo</h2><p>Eres <b>{{ data.members().get(here.lobby()?.me ?? '')?.name }}</b>.</p><a class="btn" [routerLink]="['/g', g.id]" [queryParams]="{ cambiar: 1 }"><ui-icon name="users"/>Cambiar quién soy</a>
      @if (!here.lobby()?.owner) { <button class="btn danger" type="button" (click)="forget()">Quitar de mi lista</button><p class="small muted">Para volver harán falta el enlace y la contraseña. A los demás no les afecta.</p> }</section>
    @if (!g.archived && here.lobby()?.imported && user()) { <section class="panel"><h2>Tricount</h2><p class="muted">Este grupo se trajo de allí. Si alguien ha seguido apuntando gastos en Tricount, puedes traer los nuevos.</p><a class="btn" [routerLink]="['/g', g.id, 'tricount']"><ui-icon name="download"/>Buscar gastos nuevos</a></section> }
    <section class="panel"><h2>Descargar</h2><p class="muted">Una hoja de cálculo para mirar los gastos, o una copia completa para guardarla y poder volver a importarla.</p><button class="btn" type="button" data-tour="hoja" (click)="sheetOf()"><ui-icon name="download"/>Hoja de cálculo</button><button class="btn" type="button" (click)="copyOf()"><ui-icon name="download"/>Copia completa</button></section>
    @if (!g.archived || here.lobby()?.owner) { <section class="panel"><h2>Cerrar el grupo</h2>@if (!g.archived) { <p class="muted">Archivado se puede consultar, pero no cambiar. Cualquiera del grupo puede reabrirlo.</p>@if (owing()) { <p class="due">Todavía hay pagos pendientes.</p> }<button class="btn" type="button" data-tour="archivar" (click)="data.say({ type: 'group.edit', changes: { archived: true } }, 'Grupo archivado')"><ui-icon name="archive"/>Archivar grupo</button> }
      @if (here.lobby()?.owner) { <button class="btn danger" type="button" (click)="sure.open()"><ui-icon name="trash"/>Borrar grupo</button> }</section> }
    @if (!g.archived) { <section class="panel" data-tour="tutoriales"><h2>Tutoriales</h2><p class="muted">Uno por pantalla, sobre los botones de verdad. Practicar no guarda nada.</p><div class="tours">@for (t of tours(); track t.id) { <button class="btn" type="button" (click)="tour.repeat(t.id, t.url)">{{ t.name }}</button> }</div></section> }</main>
    <ui-sheet #joining heading="¿Quiénes pagan juntos?"><div>@for (m of single(); track m.id) { <label class="check"><input type="checkbox" [checked]="chosen().includes(m.id)" (change)="choose(m.id)">{{ m.name }}</label> }</div><p class="small muted">Los gastos no cambian, y se pueden separar cuando quieran.</p><button class="btn primary" type="button" [disabled]="chosen().length < 2" (click)="unite(joining)">Unir</button></ui-sheet>
    <ui-sheet #sure heading="¿Borrar el grupo?"><p>«{{ g.name }}» desaparece para todos, con sus gastos.@if (owing()) {&ngsp;<b class="due">Todavía hay pagos pendientes.</b>}</p><p class="muted">Durante 30 días puedes recuperarlo desde tu lista de grupos. Después se borra del todo.</p><button class="btn danger" type="button" [disabled]="busy()" (click)="remove()">Borrar para todos</button><button class="btn" type="button" (click)="sure.close()">No borrar</button></ui-sheet> }`,
  styles: `.tours{display:flex;flex-wrap:wrap;gap:.5rem} .due{color:var(--warn);font-weight:600} ul{list-style:none;padding:0;display:grid} li{display:flex;flex-wrap:wrap;gap:.6rem;align-items:center;padding:.5rem 0;border-top:1px solid var(--line)} li:first-child{border:0} li .grow{flex:1 1 8rem;overflow-wrap:anywhere} li form{flex:1 1 100%;display:grid;gap:.7rem;padding-bottom:.4rem} .acts,.add{display:flex;flex-wrap:wrap;gap:.6rem;align-items:end} .add .field{flex:1 1 11rem}`,
})
export class GroupSettingsPage {
  readonly data = inject(Data); readonly here = inject(Here); readonly user = inject(Session).user; private readonly visits = inject(Visits); private readonly queue = inject(Queue); private readonly toast = inject(Toast); private readonly router = inject(Router);
  readonly group = input.required<string>(); readonly editing = signal(''); readonly lock = signal(0); readonly busy = signal(false);
  readonly active = computed(() => this.data.group()?.members.filter((m) => m.active) ?? []); readonly gone = computed(() => this.data.group()?.members.filter((m) => !m.active) ?? []);
  readonly owing = computed(() => settle(balances(this.data.expenses(), []), this.data.group()?.members).length > 0);
  readonly tour = inject(Tour);
  /** El del ticket, sobre el último que tenga líneas. Si no hay ninguno, no se puede enseñar. */
  readonly tours = computed(() => {
    const g = `/g/${this.group()}`, last = this.data.expenses().filter((e) => isTicket(e) && e.items.length).sort((a, b) => b.createdAt - a.createdAt)[0], url: Record<TourId, string> = { grupo: g, gasto: `${g}/gasto/nuevo`, ticket: last ? `${g}/ticket/${last.id}` : '', saldos: `${g}/saldos`, ajustes: `${g}/ajustes` };
    return IDS.filter((id) => url[id]).map((id) => ({ id, url: url[id], name: PLACES[id] }));
  });
  constructor() { this.tour.at('ajustes', inject(DestroyRef), () => !!this.data.group() && !this.data.closed()); }
  title = this.data.group()?.name ?? ''; name = ''; other = ''; close = false;
  edit(m: Member) { this.name = m.name; this.editing.set(this.editing() === m.id ? '' : m.id); }
  private change(m: Member, x: Partial<Member>, text: string) { return this.data.say({ type: 'group.edit', changes: { members: [{ id: m.id, ...x }] } }, text); }
  async rename(m: Member) { if (await this.change(m, { name: this.name }, 'Nombre guardado')) this.editing.set(''); }
  async leave(m: Member) { if (await this.change(m, { active: false }, `${m.name} ya no participa`)) this.editing.set(''); }
  back(m: Member) { return this.change(m, { active: true }, `${m.name} vuelve a participar`); }
  /** Quienes pagan juntos, y quienes van por su cuenta. */
  readonly units = computed(() => { const l = this.data.group()?.members ?? [], done = new Set<string>(); return l.flatMap((m) => { const ids = together(l, m.id); if (ids.length < 2 || done.has(m.id)) return []; for (const x of ids) done.add(x); return [{ ids, name: listed(ids.map((x) => l.find((y) => y.id === x)!.name)) }]; }); });
  readonly single = computed(() => this.active().filter((m) => together(this.data.group()!.members, m.id).length < 2)); readonly chosen = signal<readonly string[]>([]);
  choose(id: string) { this.chosen.update((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id])); }
  private unit(ids: readonly string[], unit: string | null, text: string) { return this.data.say({ type: 'group.edit', changes: { members: ids.map((id) => ({ id, unit })) } }, text); }
  async unite(sheet: Sheet) { if (await this.unit(this.chosen(), newId(), 'Ahora pagan juntos')) sheet.close(); }
  part(u: { ids: readonly string[] }) { return this.unit(u.ids, null, 'Pagan por separado'); }
  async add() {
    const name = this.other.trim(); if (!name) return;
    const r = await this.data.say({ type: 'member.add', member: { id: newId(), name } }, `${name} ya está en el grupo`); if (!r) return;
    this.other = ''; if (!r.group.members.at(-1)!.weight) this.toast.show(`${name} empieza sin participar: ajusta el reparto habitual`);
  }
  async renew() { if (await this.toast.try(() => post(`/groups/${this.group()}/invitation`, { closeSessions: this.close }), 'Contraseña cambiada')) { this.lock.update((n) => n + 1); this.close = false; } }
  private file(kind: string, end: string) { return `Ogacount - ${this.data.group()!.name} - ${kind}${today()}.${end}`; }
  /** En el navegador, la descarga ya se ve. */
  private async save(...x: Parameters<typeof saveFile>) { if ((await saveFile(...x)) && native) this.toast.show('Guardado'); }
  sheetOf() { return this.toast.try(() => this.save(this.file('', 'csv'), toCsv(this.data.group()!, this.data.expenses()), 'text/csv;charset=utf-8')); }
  copyOf() { return this.toast.try(async () => this.save(this.file('copia ', 'json'), JSON.stringify(await get(`/groups/${this.group()}/export`)), 'application/json')); }
  async remove() {
    const id = this.group(); this.busy.set(true); const ok = await this.toast.try(() => del(`/groups/${id}`)); this.busy.set(false); if (!ok) return;
    this.erase(id); await this.router.navigateByUrl('/'); this.toast.show('Grupo borrado', false, { name: 'Deshacer', run: () => void this.toast.try(async () => { await post(`/groups/${id}/recover`); await this.router.navigate(['/g', id]); }, 'Grupo recuperado') });
  }
  /** Lo que queda de él en el dispositivo. */
  private erase(id: string) { dropDrafts(id); this.queue.clear(id); void forgetGroup(id); }
  async forget() { if (await this.toast.try(() => del(`/groups/${this.group()}/me`), 'Quitado de tu lista')) { this.erase(this.group()); this.visits.forget(this.group()); await this.router.navigateByUrl('/'); } }
}
