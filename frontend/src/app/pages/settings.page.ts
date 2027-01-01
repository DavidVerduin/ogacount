import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { accessOf } from '../core/api';
import { Look } from '../core/look';
import { APK, native } from '../core/native';
import { Prefs } from '../core/prefs';
import { Release } from '../core/release';
import { Session } from '../core/session';
import { THEMES } from '../core/themes';
import { Icon } from '../ui/icon';
import { Topbar } from '../ui/topbar';

@Component({
  selector: 'page-settings', imports: [Topbar, Icon, RouterLink], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar back="/" heading="Ajustes"/><main class="page">
    <section class="panel"><fieldset><legend><h2>Colores</h2></legend><div class="themes">
      <label><input type="radio" name="tema" class="sr" [checked]="look.choice() === 'auto'" (change)="prefs.setTheme('auto')"><span class="sw split" aria-hidden="true"><i [style.background]="themes[0].vars['bg']"></i><i [style.background]="themes[3].vars['bg']"></i></span>Automático</label>
      @for (t of themes; track t.id) { <label><input type="radio" name="tema" class="sr" [checked]="look.choice() === t.id" (change)="prefs.setTheme(t.id)"><span class="sw" aria-hidden="true" [style.background]="t.vars['bg']"><i [style.background]="t.vars['surface']"></i><i [style.background]="t.vars['accent']"></i><i [style.background]="t.vars['out']"></i></span>{{ t.name }}</label> }
    </div></fieldset><p class="small muted">«Automático» sigue al modo claro u oscuro del sistema. {{ s.user() ? 'Se guarda en tu cuenta y cambia en todos tus dispositivos.' : 'Se guarda en este dispositivo.' }}</p></section>
    <section class="panel"><h2>Medición de uso</h2><label class="check"><input type="checkbox" [checked]="prefs.usage()" (change)="prefs.setUsage($any($event.target).checked)">Ayudar a mejorar la aplicación</label><p class="small muted">Cuenta qué botones se tocan, cuánto se tarda y dónde se abandona. Nunca importes, nombres ni notas, ni quién eres. No sale de este servidor y el detalle se borra a los 180 días.</p></section>
    <section class="panel"><h2>{{ native ? 'Esta aplicación' : 'Aplicación para Android' }}</h2>@if (native) { @if (accessOf(); as a) { <p class="server">Servidor: {{ a.server }}</p> }<p class="muted">@if (release.code(); as v) { Versión 1.0.{{ v }}. }@if (release.fresh(); as v) { Hay una nueva, la 1.0.{{ v }}: se instala encima y conserva todo. }</p>@if (release.fresh()) { <a class="btn primary" [href]="APK" target="_blank" rel="noopener">Descargar la nueva</a> } }
      @else { <p class="muted">Se abre sin conexión y lo que apuntes fuera de casa se envía al volver. <a [href]="APK">Descargar Ogacount para Android</a></p> }</section>
    <section class="panel links">@for (l of links(); track l.url) { <a [routerLink]="l.url"><ui-icon [name]="l.icon"/><span class="grow">{{ l.name }}</span><ui-icon name="next"/></a> }</section></main>`,
  styles: `.server{overflow-wrap:anywhere} fieldset{border:0;padding:0;min-width:0} legend{padding:0;margin-bottom:.8rem} .themes{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(5.6rem,100%),1fr));gap:.5rem} .themes label{position:relative;display:grid;gap:.45rem;justify-items:center;align-content:center;padding:.6rem .2rem;border:2px solid var(--line);border-radius:16px;font-weight:600;font-size:.84rem;min-height:92px;cursor:pointer} .themes label:has(:checked){border-color:var(--accent);background:var(--raised)} .themes label:has(:focus-visible){outline:3px solid var(--accent);outline-offset:2px}
    .sw{width:54px;height:40px;border-radius:12px;border:1px solid var(--line);display:flex;align-items:center;justify-content:center;gap:4px;overflow:hidden} .sw i{width:12px;height:12px;border-radius:50%} .split{gap:0} .split i{width:50%;height:100%;border-radius:0}
    .links{gap:0;padding:.4rem 1.1rem} .links a{display:flex;gap:.9rem;align-items:center;min-height:56px;color:var(--text);text-decoration:none;font-weight:600} .links a+a{border-top:1px solid var(--line)}`,
})
export class SettingsPage {
  readonly look = inject(Look); readonly prefs = inject(Prefs); readonly s = inject(Session); readonly themes = THEMES; readonly APK = APK; readonly native = native; readonly release = inject(Release); readonly accessOf = accessOf;
  readonly links = computed(() => { const u = this.s.user(); return [u ? { url: '/cuenta', name: 'Mi cuenta', icon: 'user' } : { url: '/entrar', name: 'Entrar o crear una cuenta', icon: 'user' }, ...(u?.role === 'admin' ? [{ url: '/admin', name: 'Administración', icon: 'admin' }] : [])]; });
  constructor() { this.s.load().catch(() => {}); }
}
