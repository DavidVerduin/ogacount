import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { hookList, keyList } from '@core/application/contract';
import type { Infer } from '@core/application/shape';
import { del, get, post } from '../core/api';
import { copy } from '../core/share';
import { Toast } from '../core/toast';
import { dayOf, timeOf } from '../core/when';
import { Icon } from '../ui/icon';
import { Sheet } from '../ui/sheet';
import { Topbar } from '../ui/topbar';

/** Otras aplicaciones que usan esta cuenta: con qué llaves entran y a cuáles se avisa. */
@Component({
  selector: 'page-apps', imports: [FormsModule, Icon, Sheet, Topbar], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar back="/cuenta" heading="Otras aplicaciones"/><main class="page">
    <section class="panel"><h2>Llaves</h2><p class="muted">Con una llave, otra aplicación entra en tus grupos como si fueras tú, sin saber tu contraseña.</p>
      @if (keys().length) { <ul>@for (k of keys(); track k.id) { <li><span class="grow"><b>{{ k.name }}</b><span class="small muted">{{ k.what }}</span></span><button class="btn" type="button" (click)="chosen.set(k); revoke.open()">Anular<span class="sr"> {{ k.name }}</span></button></li> }</ul> }
      <button class="btn primary" type="button" (click)="create.open()"><ui-icon name="plus"/>Crear una llave</button></section>
    @if (hooks().length) { <section class="panel"><h2>Avisos</h2><p class="muted">Cuando cambia un gasto de estos grupos, se le cuenta a la otra aplicación, con tu parte.</p>
      <ul>@for (h of hooks(); track h.id) { <li><span class="grow"><b>{{ h.name }}</b><span class="small muted">{{ h.groups }}</span>@if (h.retry) { <span class="small due">No contesta. Se vuelve a probar a las {{ h.retry }}</span> }</span><button class="btn" type="button" (click)="silence(h.id)">Dejar de avisar<span class="sr"> a {{ h.name }}</span></button></li> }</ul></section> }</main>
    <ui-sheet #create heading="Llave nueva" (closed)="made.set('')">
      @if (made(); as k) { <p>Cópiala ahora en la otra aplicación: no se vuelve a enseñar.</p><p class="key">{{ k }}</p><button class="btn primary" type="button" (click)="clip()"><ui-icon name="copy"/>Copiar</button><button class="btn" type="button" (click)="create.close()">Ya la tengo</button> }
      @else { <form (ngSubmit)="make()"><label class="field"><span>Para qué es</span><input name="n" [(ngModel)]="name" maxlength="40" autocomplete="off" placeholder="Mi hoja de gastos" required></label><label class="check"><input type="checkbox" name="w" [(ngModel)]="write">También puede apuntar, cambiar y borrar gastos</label>
        <p class="small muted">Nunca podrá cambiar tu contraseña, crear o borrar grupos ni crear otras llaves.</p><button class="btn primary" [disabled]="busy()">Crear</button></form> }</ui-sheet>
    <ui-sheet #revoke heading="¿Anular la llave?"><p>La aplicación que use «{{ chosen()?.name }}» dejará de entrar ahora mismo.</p><button class="btn danger" type="button" (click)="revoke.close(); drop()">Anular</button><button class="btn" type="button" (click)="revoke.close()">No anular</button></ui-sheet>`,
  styles: `ul{list-style:none;padding:0} li{display:flex;flex-wrap:wrap;align-items:center;gap:.4rem .8rem;padding:.6rem 0} li+li{border-top:1px solid var(--line)} .grow{flex:1 1 11rem;display:grid;gap:.1rem;min-width:0;overflow-wrap:anywhere} form{display:grid;gap:.9rem} .key{overflow-wrap:anywhere;user-select:all;font-weight:700;font-size:1.05rem}`,
})
export class AppsPage {
  private readonly toast = inject(Toast); private readonly rows = signal<Infer<typeof keyList>['keys']>([]); private readonly calls = signal<Infer<typeof hookList>['hooks']>([]); private readonly names = signal(new Map<string, string>());
  readonly made = signal(''); readonly busy = signal(false); readonly chosen = signal<{ id: string; name: string } | null>(null); name = ''; write = false;
  readonly keys = computed(() => this.rows().map((k) => ({ id: k.id, name: k.name, what: `${k.write ? 'Lee y escribe' : 'Solo lee'}. ${k.usedAt === null ? 'Sin usar todavía' : `Última vez: ${dayOf(k.usedAt).toLowerCase()}`}` })));
  readonly hooks = computed(() => this.calls().map((h) => ({ id: h.id, name: h.name, groups: h.groups.flatMap((g) => this.names().get(g) ?? []).join(', '), retry: h.retryAt === null ? '' : timeOf(h.retryAt) })));
  constructor() { void this.toast.try(() => this.load()); }
  private async load() {
    const [k, h, g] = await Promise.all([get<Infer<typeof keyList>>('/keys'), get<Infer<typeof hookList>>('/hooks'), get<{ groups: { id: string; name: string }[] }>('/groups')]);
    this.names.set(new Map(g.groups.map((x) => [x.id, x.name]))); this.rows.set(k.keys); this.calls.set(h.hooks);
  }
  async make() {
    if (!this.name.trim() || this.busy()) return; this.busy.set(true);
    await this.toast.try(async () => { this.made.set((await post<{ key: string }>('/keys', { name: this.name.trim(), write: this.write })).key); this.name = ''; this.write = false; await this.load(); }); this.busy.set(false);
  }
  clip() { return this.toast.try(() => copy(this.made()), 'Llave copiada'); }
  drop() { return this.toast.try(async () => { await del(`/keys/${this.chosen()!.id}`); await this.load(); }, 'Llave anulada'); }
  silence(id: string) { return this.toast.try(async () => { await del(`/hooks/${id}`); await this.load(); }, 'Ya no se le avisa'); }
}
