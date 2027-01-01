import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { weakness } from '@core/application/password';
import { Queue } from '../core/queue';
import { Session } from '../core/session';
import { Toast } from '../core/toast';
import { Icon } from '../ui/icon';
import { Sheet } from '../ui/sheet';
import { Topbar } from '../ui/topbar';

@Component({
  selector: 'page-account', imports: [FormsModule, RouterLink, Sheet, Topbar, Icon], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar back="/" heading="Mi cuenta"/><main class="page">
    @if (s.user()?.role === 'admin') { <a class="btn" routerLink="/admin"><ui-icon name="admin"/>Administración</a> }
    <form class="panel" (ngSubmit)="save()"><h2>Perfil</h2><p class="muted">Usuario: {{ s.user()?.username }}</p><label class="field"><span>Tu nombre</span><input name="d" [(ngModel)]="name" maxlength="40" autocomplete="nickname" required></label><button class="btn primary">Guardar nombre</button></form>
    <form class="panel" (ngSubmit)="change()"><h2>Contraseña</h2><label class="field"><span>Contraseña actual</span><input name="c" type="password" [(ngModel)]="current" autocomplete="current-password" required></label>
      <label class="field"><span>Contraseña nueva (mínimo 10 caracteres)</span><input name="n" type="password" [(ngModel)]="next" autocomplete="new-password" required></label>@if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      <p class="small muted">Al cambiarla se cierran tus sesiones en otros dispositivos.</p><button class="btn">Cambiar contraseña</button></form>
    <a class="btn" routerLink="/cuenta/aplicaciones"><ui-icon name="key"/>Otras aplicaciones</a>
    <button class="btn danger" type="button" (click)="queue.count() ? sure.open() : out()"><ui-icon name="out"/>Cerrar sesión</button></main>
    <ui-sheet #sure heading="Hay cambios sin enviar"><p>{{ queue.count() === 1 ? 'Un cambio solo está en este dispositivo y se perderá.' : queue.count() + ' cambios solo están en este dispositivo y se perderán.' }}</p><button class="btn primary" type="button" (click)="sure.close()">No cerrar la sesión</button><button class="btn danger" type="button" (click)="sure.close(); out()">Cerrarla y perderlos</button></ui-sheet>`,
})
export class AccountPage {
  readonly s = inject(Session); readonly queue = inject(Queue); private readonly toast = inject(Toast); private readonly router = inject(Router); readonly error = signal('');
  name = this.s.user()?.displayName ?? ''; current = ''; next = '';
  save() { return this.toast.try(() => this.s.update({ displayName: this.name.trim() }), 'Nombre guardado'); }
  async change() {
    const u = this.s.user(); this.error.set(weakness(this.next, u?.username ?? '', u?.displayName ?? '') ?? ''); if (this.error()) return;
    try { await this.s.update({ password: this.next, currentPassword: this.current }); this.current = this.next = ''; this.toast.show('Contraseña cambiada'); } catch (e: any) { this.error.set(e.message); }
  }
  out() { return this.toast.try(async () => { await this.s.logout(); this.queue.clear(); await this.router.navigateByUrl('/'); }); }
}
