import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, Injector, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { appLink, linkIn } from '@core/application/address';
import { Data } from '../core/data';
import { Here } from '../core/here';
import { native } from '../core/native';
import { Session } from '../core/session';
import { Toast } from '../core/toast';
import { IDLE, Usage, type Track } from '../core/usage';
import { Visits } from '../core/visits';
import { Tour } from '../tour/tour';
import { Archived } from '../ui/archived';
import { Icon } from '../ui/icon';
import { ExpenseList } from '../ui/expense-list';
import { Invite } from '../ui/invite';
import { Topbar } from '../ui/topbar';

type Step = 'puerta' | 'quien' | 'dentro';
/** Un grupo. Quien llega con el enlace pone la contraseña, dice quién es y ya está dentro. */
@Component({
  selector: 'page-group', imports: [Archived, FormsModule, RouterLink, ExpenseList, Icon, Invite, Topbar], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@switch (step()) {
    @case ('puerta') { <main class="door"><img src="favicon.svg" alt="" width="64" height="64"><h1 tabindex="-1">Entrar en el grupo</h1>
      <form class="panel" (ngSubmit)="enter()"><label class="field"><span>Contraseña que te han pasado con el enlace</span><input name="p" [(ngModel)]="password" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="cuatro palabras" required></label>
        @if (error()) { <p class="error" role="alert">{{ error() }}</p> }<button class="btn primary" [disabled]="busy()">Entrar</button></form>
      @if (!s.user()) { <p class="small muted">No hace falta tener cuenta. Si ya tienes, <a routerLink="/entrar" [queryParams]="{ volver: '/g/' + group() }" (click)="trip.tap('account')">entra con ella</a>.</p> }@if (app(); as url) { <p class="small muted">¿Tienes la aplicación de Ogacount en este móvil? <a [href]="url">Ábrelo en ella</a>.</p> }</main> }
    @case ('quien') { <main class="door"><h1 tabindex="-1">¿Quién eres en «{{ here.lobby()!.name }}»?</h1>
      <div class="panel"><ul>@for (m of here.lobby()!.members; track m.id) { <li><button class="btn" type="button" [class.primary]="m.id === here.lobby()!.me" [disabled]="busy()" (click)="pick(m)"><span class="grow">{{ m.name }}</span>@if (m.taken) { <span class="badge">ya elegido</span> }</button>
          @if (doubt() === m.id) { <div class="doubt" role="alert"><p>Alguien ha elegido ya a {{ m.name }}. Si eres tú desde otro dispositivo, sigue.</p><button class="btn primary" type="button" (click)="choose(m.id)">Soy {{ m.name }}</button><button class="btn" type="button" (click)="doubt.set('')">Elegir otro nombre</button></div> }</li> }</ul>
        @if (adding()) { <form (ngSubmit)="join()"><label class="field"><span>Tu nombre</span><input name="n" [(ngModel)]="name" maxlength="40" autocomplete="nickname" required></label><button class="btn primary" [disabled]="busy()">Añadirme</button></form> }
        @else { <button class="btn ghost" type="button" (click)="adding.set(true)">No estoy en la lista</button> }
        @if (error()) { <p class="error" role="alert">{{ error() }}</p> }</div></main> }
    @case ('dentro') { <ui-topbar back="/" [heading]="data.group()!.name"><a class="btn ghost icon hist" [routerLink]="['/g', group(), 'historial']" [queryParams]="news() ? { desde: news()!.since } : null" (click)="visits.seen()" [attr.aria-label]="'Historial' + (news() ? ': ' + newsText() : '')"><ui-icon name="history"/>@if (news(); as n) { <span class="dot" aria-hidden="true">{{ n.count > 99 || n.more ? '99+' : n.count }}</span> }</a><a class="btn ghost icon" [routerLink]="['/g', group(), 'ajustes']" aria-label="Ajustes del grupo"><ui-icon name="settings"/></a></ui-topbar><main class="page"><ui-archived/>@if (data.closed()) {} @else if (alone() && data.expenses().length) { <p class="small muted">Nadie más ha entrado todavía. <a [routerLink]="['/g', group(), 'ajustes']">Invitar</a></p> } @else if (alone()) { <section class="panel"><h2>Invita a los demás</h2><ui-invite [group]="group()" [name]="data.group()!.name"/></section> }<ui-expenses/></main> }
    @default { @if (error()) { <main class="door"><h1 tabindex="-1">No se ha podido abrir</h1><p role="alert">{{ error() }}</p><button class="btn primary" type="button" (click)="open(group())">Volver a intentarlo</button><a class="btn ghost" routerLink="/">Ir a mis grupos</a></main> } }
  }`,
  styles: `.hist{position:relative} .dot{position:absolute;top:2px;right:0;min-width:1.25rem;padding:0 .3rem;border-radius:99px;background:var(--accent);color:var(--accent-ink);font-size:.75rem;font-weight:700;line-height:1.25rem;text-align:center} .door{min-height:100dvh;display:grid;gap:1rem;align-content:center;justify-content:center;justify-items:center;grid-template-columns:min(420px,calc(100vw - 2rem));padding:2rem 0} .door .panel{width:100%} h1{text-align:center;overflow-wrap:anywhere} h1:focus{outline:none} ul{list-style:none;padding:0;display:grid;gap:.6rem} li .btn{width:100%} li>.btn{text-align:left;min-height:56px;font-size:1.05rem;overflow-wrap:anywhere} form:not(.panel),.doubt{display:grid;gap:.7rem} .doubt{padding:.8rem 0 .4rem}`,
})
export class GroupPage {
  readonly here = inject(Here); readonly s = inject(Session); private readonly host = inject<ElementRef<HTMLElement>>(ElementRef); private readonly injector = inject(Injector);
  readonly data = inject(Data); private readonly router = inject(Router); readonly visits = inject(Visits); private readonly toast = inject(Toast); private told = 0; private readonly usage = inject(Usage); /** Entrar por primera vez, si toca. */ trip: Track<'enter'> = IDLE;
  readonly news = computed(() => { const n = this.visits.news(); return n?.group === this.group() ? n : null; }); readonly newsText = computed(() => { const n = this.news(); return n ? `${n.more ? 'más de ' : ''}${n.count} ${n.count === 1 ? 'cambio' : 'cambios'} desde tu última visita` : ''; });
  readonly group = input.required<string>(); /** A dónde iba antes de tener que entrar. */ readonly volver = input<string>(); /** Quiere decir que es otra persona. */ readonly cambiar = input<string>();
  /** Nadie más ha entrado todavía: lo siguiente es invitar. */
  readonly alone = computed(() => !this.here.lobby()?.members.some((m) => m.taken));
  readonly step = signal<Step | ''>(''); readonly error = signal(''); readonly busy = signal(false); readonly adding = signal(false); /** Participante ya elegido por otro que se quiere elegir. */ readonly doubt = signal('');
  /** El mismo enlace, para la aplicación de Android. */ private readonly safe = inject(DomSanitizer); readonly app = computed(() => { const web = (path: string) => location.origin + path, to = this.volver(); return !native && /Android/.test(navigator.userAgent) ? this.safe.bypassSecurityTrustUrl(appLink(web(to && linkIn(web(to)) ? to : `/g/${this.group()}`))) : null; });
  password = ''; name = '';
  private readonly me = () => { const l = this.here.lobby(); return !!l && l.members.some((m) => m.id === l.me); };
  constructor() {
    const ref = inject(DestroyRef); ref.onDestroy(() => this.trip.end()); inject(Tour).at('grupo', ref, () => this.step() === 'dentro' && !this.data.closed());
    // Se dice una vez, abajo y sin mover nada. El número sigue en el icono hasta que se mira.
    effect(() => { const n = this.news(); if (n && this.step() === 'dentro' && this.told !== n.since + n.count) untracked(() => { this.told = n.since + n.count; const t = this.newsText(); this.toast.show(t[0]!.toUpperCase() + t.slice(1), false, { name: 'Ver', run: () => { this.visits.seen(); void this.router.navigate(['/g', n.group, 'historial'], { queryParams: { desde: n.since } }); } }); }); });
    effect(() => { const g = this.group(), other = !!this.cambiar(); untracked(() => this.open(g, other)); });
    // Al cambiar de paso, el foco va al título: con lector de pantalla se oye dónde se está.
    effect(() => { if (this.step()) afterNextRender({ read: () => this.host.nativeElement.querySelector<HTMLElement>('h1[tabindex]')?.focus() }, { injector: this.injector }); });
  }
  open(group: string, other = false) { return this.go(async () => { this.step.set(''); await this.s.load(); await this.here.load(group); }, other); }
  private async go(fn: () => Promise<unknown>, other = false) {
    this.busy.set(true); this.error.set('');
    try {
      await fn(); this.doubt.set('');
      if (this.trip === IDLE && !other && !this.me()) this.trip = this.usage.start('enter', () => 'abandoned');
      if (!this.here.lobby()) return this.step.set('puerta');
      if (!this.me() || other) return this.step.set('quien');
      await this.data.enter(this.group()); this.trip.end('entered');
      const to = this.volver(); if (to?.startsWith(`/g/${this.group()}/`)) { await this.router.navigateByUrl(to, { replaceUrl: true }); return; }
      if (this.cambiar()) { await this.router.navigate(['/g', this.group()], { replaceUrl: true }); return; }
      this.step.set('dentro');
    } catch (e: any) { if (this.step() === 'puerta') this.trip.error('password'); this.error.set(e.message); } finally { this.busy.set(false); }
  }
  enter() { this.trip.tap('password'); return this.go(() => this.here.enter(this.group(), this.password)); }
  pick(m: { id: string; taken: boolean }) { this.trip.tap('pick'); if (m.taken && m.id !== this.here.lobby()!.me) this.doubt.set(m.id); else this.choose(m.id); }
  choose(id: string) { return this.go(() => this.here.choose(id)); }
  join() { this.trip.tap('add'); return this.go(() => this.here.join(this.name.trim())); }
}
