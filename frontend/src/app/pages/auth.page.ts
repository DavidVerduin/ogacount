import { ChangeDetectionStrategy, Component, inject, input, linkedSignal, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { weakness } from '@core/application/password';
import { accessOf } from '../core/api';
import { native } from '../core/native';
import { Session } from '../core/session';

@Component({
  selector: 'page-auth', imports: [FormsModule], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<main><img src="favicon.svg" alt="" width="64" height="64"><h1>{{ signup() ? 'Crear cuenta' : 'Entrar' }}</h1>
    <form class="panel" (ngSubmit)="send()">
      @if (native) { <label class="field"><span>Dirección de tu servidor</span><input name="s" [(ngModel)]="server" inputmode="url" autocapitalize="none" autocomplete="url" spellcheck="false" aria-describedby="dir" required></label><p class="small muted" id="dir">La misma con la que abres Ogacount en el navegador.</p> }
      @if (signup() && !native && !s.canRegister()) { <p>El registro está cerrado. Puedes crear tu cuenta después de entrar en un grupo con su enlace, o pedírsela a quien administra.</p> }
      @else {
        @if (signup()) { <p class="muted">Conservarás los grupos en los que ya has entrado y los verás en todos tus dispositivos.</p> }
        <label class="field"><span>Usuario{{ signup() ? ' (letras sin acento, números, punto y guion)' : '' }}</span><input name="u" [(ngModel)]="username" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
        @if (signup()) { <label class="field"><span>Tu nombre</span><input name="d" [(ngModel)]="displayName" autocomplete="nickname" maxlength="40"></label> }
        <label class="field"><span>Contraseña{{ signup() ? ' (mínimo 10 caracteres)' : '' }}</span><input name="p" type="password" [(ngModel)]="password" [autocomplete]="signup() ? 'new-password' : 'current-password'" required></label>
        @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
        <button class="btn primary" [disabled]="busy()">{{ signup() ? 'Crear cuenta' : 'Entrar' }}</button>
      }
      <button class="btn ghost" type="button" (click)="signup.set(!signup()); error.set('')">{{ signup() ? 'Ya tengo cuenta' : 'No tengo cuenta' }}</button>
    </form></main>`,
  styles: `main{min-height:100dvh;display:grid;gap:1rem;align-content:center;justify-content:center;justify-items:center;grid-template-columns:min(400px,calc(100vw - 2rem));padding:2rem 0} form{width:100%}`,
})
export class AuthPage {
  readonly s = inject(Session); private readonly router = inject(Router);
  readonly volver = input<string>(); readonly nueva = input<string>();
  readonly signup = linkedSignal(() => !!this.nueva()); readonly error = signal(''); readonly busy = signal(false);
  readonly native = native; server = accessOf()?.server ?? ''; username = ''; displayName = ''; password = '';
  constructor() { this.s.load().then(() => { if (this.s.user()) this.go(); }).catch(() => {}); }
  private go() { const v = this.volver(); this.router.navigateByUrl(v && /^\/(?![/\\])/.test(v) ? v : '/'); }
  async send() {
    if (this.signup() && !/^[\w.-]{3,30}$/.test(this.username.trim())) { this.error.set('El usuario debe tener entre 3 y 30 letras sin acento, números, puntos o guiones'); return; }
    const why = this.signup() ? weakness(this.password, this.username.trim(), this.displayName.trim()) : null; if (why) { this.error.set(why); return; }
    this.busy.set(true); this.error.set('');
    try {
      const username = this.username.trim();
      if (this.signup()) await this.s.register({ username, displayName: this.displayName.trim() || username, password: this.password }, this.server); else await this.s.login(username, this.password, this.server);
      this.go();
    } catch (e: any) { this.error.set(e.message); } finally { this.busy.set(false); }
  }
}
