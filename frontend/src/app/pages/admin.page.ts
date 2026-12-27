import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { get, patch, put } from '../core/api';
import { Session } from '../core/session';
import { Toast } from '../core/toast';
import { Topbar } from '../ui/topbar';

interface Row { id: string; username: string; displayName: string; role: string; disabled: boolean; }
@Component({
  selector: 'page-admin', imports: [FormsModule, Topbar], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar back="/cuenta" heading="Administración"/><main class="page">@if (data(); as d) {
    <section class="panel"><h2>Registro</h2><label class="check"><input type="checkbox" [checked]="d.registrationOpen" (change)="registration($any($event.target).checked)">Cualquiera puede crear una cuenta</label><p class="small muted">Cerrado, solo puede crearla quien ya haya entrado en un grupo.</p></section>
    <section class="panel"><h2>Cuentas ({{ d.users.length }})</h2><ul>@for (u of d.users; track u.id) { <li><div class="grow"><b>{{ u.displayName }}</b>&ngsp;@if (u.role === 'admin') { <span class="badge">administra</span>&ngsp;} @if (u.disabled) { <span class="badge">desactivada</span> }<div class="small muted">{{ u.username }}</div></div>
      @if (u.id !== s.user()?.id) { <button class="btn" type="button" [attr.aria-expanded]="editing() === u.id" (click)="editing.set(editing() === u.id ? '' : u.id); password = ''">Nueva contraseña</button><button class="btn" type="button" [class.danger]="!u.disabled" (click)="toggle(u)">{{ u.disabled ? 'Activar' : 'Desactivar' }}<span class="sr"> a {{ u.displayName }}</span></button>
        @if (editing() === u.id) { <form (ngSubmit)="reset(u)"><label class="field"><span>Contraseña nueva para {{ u.displayName }} (mínimo 10 caracteres)</span><input name="p" [(ngModel)]="password" autocomplete="off" minlength="10" required></label><button class="btn primary" [disabled]="password.length < 10">Guardar</button></form> } }</li> }</ul></section> } @else if (error()) { <section class="panel"><p role="alert">{{ error() }}</p></section> }</main>`,
  styles: `ul{list-style:none;padding:0;display:grid;gap:.8rem} li{display:flex;flex-wrap:wrap;gap:.6rem;align-items:center;border-top:1px solid var(--line);padding-top:.8rem} li .grow{flex:1 1 180px;overflow-wrap:anywhere} form{flex:1 1 100%;display:grid;gap:.6rem}`,
})
export class AdminPage {
  readonly s = inject(Session); private readonly toast = inject(Toast); readonly data = signal<{ registrationOpen: boolean; users: Row[] } | null>(null); readonly editing = signal(''); readonly error = signal(''); password = '';
  constructor() { this.load(); }
  async load() { try { this.data.set(await get('/admin')); } catch (e: any) { this.error.set(e.message); } }
  async registration(registrationOpen: boolean) { await this.toast.try(() => put('/admin/registration', { registrationOpen }), registrationOpen ? 'Registro abierto' : 'Registro cerrado'); this.load(); }
  async toggle(u: Row) { await this.toast.try(() => patch(`/admin/users/${u.id}`, { disabled: !u.disabled }), u.disabled ? 'Cuenta activada' : 'Cuenta desactivada'); this.load(); }
  async reset(u: Row) { if (await this.toast.try(() => patch(`/admin/users/${u.id}`, { password: this.password }), 'Contraseña cambiada. Sus sesiones se han cerrado')) this.editing.set(''); }
}
