import { afterNextRender, ChangeDetectionStrategy, Component, effect, ElementRef, inject, Injector, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Here } from '../core/here';
import { Session } from '../core/session';
import { Icon } from '../ui/icon';
import { Topbar } from '../ui/topbar';

type Step = 'puerta' | 'quien' | 'dentro';
/** Un grupo. Quien llega con el enlace pone la contraseña, dice quién es y ya está dentro. */
@Component({
  selector: 'page-group', imports: [FormsModule, RouterLink, Icon, Topbar], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@switch (step()) {
    @case ('puerta') { <main class="door"><img src="favicon.svg" alt="" width="64" height="64"><h1 tabindex="-1">Entrar en el grupo</h1>
      <form class="panel" (ngSubmit)="enter()"><label class="field"><span>Contraseña que te han pasado con el enlace</span><input name="p" [(ngModel)]="password" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="cuatro palabras" required></label>
        @if (error()) { <p class="error" role="alert">{{ error() }}</p> }<button class="btn primary" [disabled]="busy()">Entrar</button></form>
      @if (!s.user()) { <p class="small muted">No hace falta tener cuenta. Si ya tienes, <a routerLink="/entrar" [queryParams]="{ volver: '/g/' + group() }">entra con ella</a>.</p> }</main> }
    @case ('quien') { <main class="door"><h1 tabindex="-1">¿Quién eres en «{{ here.lobby()!.name }}»?</h1>
      <div class="panel"><ul>@for (m of here.lobby()!.members; track m.id) { <li><button class="btn" type="button" [class.primary]="m.id === here.lobby()!.me" [disabled]="busy()" (click)="pick(m)"><span class="grow">{{ m.name }}</span>@if (m.taken) { <span class="badge">ya elegido</span> }</button>
          @if (doubt() === m.id) { <div class="doubt" role="alert"><p>Alguien ha elegido ya a {{ m.name }}. Si eres tú desde otro dispositivo, sigue.</p><button class="btn primary" type="button" (click)="choose(m.id)">Soy {{ m.name }}</button><button class="btn" type="button" (click)="doubt.set('')">Elegir otro nombre</button></div> }</li> }</ul>
        @if (adding()) { <form (ngSubmit)="join()"><label class="field"><span>Tu nombre</span><input name="n" [(ngModel)]="name" maxlength="40" autocomplete="nickname" required></label><button class="btn primary" [disabled]="busy()">Añadirme</button></form> }
        @else { <button class="btn ghost" type="button" (click)="adding.set(true)">No estoy en la lista</button> }
        @if (error()) { <p class="error" role="alert">{{ error() }}</p> }</div></main> }
    @case ('dentro') { <ui-topbar back="/" [heading]="here.lobby()!.name"/><main class="page"><section class="panel"><p>Eres <b>{{ me() }}</b>.</p><button class="btn" type="button" (click)="step.set('quien')"><ui-icon name="users"/>No soy {{ me() }}</button></section>
      <p class="muted">Aquí se verán los gastos del grupo.</p></main> }
    @default { @if (error()) { <main class="door"><h1 tabindex="-1">No se ha podido abrir</h1><p role="alert">{{ error() }}</p><button class="btn primary" type="button" (click)="open(group())">Volver a intentarlo</button></main> } }
  }`,
  styles: `.door{min-height:100dvh;display:grid;gap:1rem;align-content:center;justify-content:center;justify-items:center;grid-template-columns:min(420px,calc(100vw - 2rem));padding:2rem 0} .door .panel{width:100%} h1{text-align:center;overflow-wrap:anywhere} h1:focus{outline:none} ul{list-style:none;padding:0;display:grid;gap:.6rem} li .btn{width:100%} li>.btn{text-align:left;min-height:56px;font-size:1.05rem;overflow-wrap:anywhere} form:not(.panel),.doubt{display:grid;gap:.7rem} .doubt{padding:.8rem 0 .4rem}`,
})
export class GroupPage {
  readonly here = inject(Here); readonly s = inject(Session); private readonly host = inject<ElementRef<HTMLElement>>(ElementRef); private readonly injector = inject(Injector);
  readonly group = input.required<string>();
  readonly step = signal<Step | ''>(''); readonly error = signal(''); readonly busy = signal(false); readonly adding = signal(false); /** Participante ya elegido por otro que se quiere elegir. */ readonly doubt = signal('');
  password = ''; name = '';
  readonly me = () => { const l = this.here.lobby()!; return l.members.find((m) => m.id === l.me)?.name; };
  constructor() {
    effect(() => { this.open(this.group()); });
    // Al cambiar de paso, el foco va al título: con lector de pantalla se oye dónde se está.
    effect(() => { if (this.step()) afterNextRender({ read: () => this.host.nativeElement.querySelector<HTMLElement>('h1[tabindex]')?.focus() }, { injector: this.injector }); });
  }
  open(group: string) { return this.go(async () => { this.step.set(''); await this.s.load(); await this.here.load(group); }); }
  private async go(fn: () => Promise<unknown>) {
    this.busy.set(true); this.error.set('');
    try { await fn(); const l = this.here.lobby(); this.doubt.set(''); this.step.set(!l ? 'puerta' : this.me() ? 'dentro' : 'quien'); } catch (e: any) { this.error.set(e.message); } finally { this.busy.set(false); }
  }
  enter() { return this.go(() => this.here.enter(this.group(), this.password)); }
  pick(m: { id: string; taken: boolean }) { if (m.taken && m.id !== this.here.lobby()!.me) this.doubt.set(m.id); else this.choose(m.id); }
  choose(id: string) { return this.go(() => this.here.choose(id)); }
  join() { return this.go(() => this.here.join(this.name.trim())); }
}
