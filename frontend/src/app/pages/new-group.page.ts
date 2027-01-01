import { ChangeDetectionStrategy, Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { CURRENCIES } from '@core/domain/group';
import { ApiError, newId, post } from '../core/api';
import { Session } from '../core/session';
import { Toast } from '../core/toast';
import { Icon } from '../ui/icon';
import { Topbar } from '../ui/topbar';

const names = new Intl.DisplayNames('es', { type: 'currency' });
@Component({
  selector: 'page-new-group', imports: [FormsModule, RouterLink, Icon, Topbar], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-topbar back="/" heading="Grupo nuevo"/><main class="page"><form (ngSubmit)="create()">
    <section class="panel"><label class="field"><span>Nombre del grupo</span><input name="g" [(ngModel)]="name" maxlength="80" placeholder="Viaje, piso, cena…" autocomplete="off" required></label>
      <label class="field"><span>Moneda</span><select name="c" [(ngModel)]="currency">@for (c of currencies; track c[0]) { <option [value]="c[0]">{{ c[1] }}</option> }</select></label></section>
    <section class="panel"><h2>Quiénes sois</h2><label class="field"><span>Tu nombre</span><input name="m" [(ngModel)]="me" maxlength="40" autocomplete="nickname" required></label>
      @if (people().length) { <ul>@for (p of people(); track p) { <li><span class="grow">{{ p }}</span><button class="btn ghost icon" type="button" (click)="remove(p)" [attr.aria-label]="'Quitar a ' + p"><ui-icon name="close"/></button></li> }</ul> }
      <div class="add"><label class="field"><span>Añadir a alguien</span><input #other name="o" [(ngModel)]="next" (ngModelChange)="error.set('')" maxlength="40" autocomplete="off" enterkeyhint="next" (keydown.enter)="$event.preventDefault(); add()"></label><button class="btn" type="button" (click)="add()"><ui-icon name="plus"/>Añadir</button></div>
      <p class="small muted">Así, al entrar, cada uno elige su nombre. También pueden añadirse ellos.</p></section>
    @if (error()) { <p class="error" role="alert">{{ error() }}</p> }<button class="btn primary" [disabled]="busy()">Crear grupo</button></form>
    <section class="panel"><h2>¿Lo tienes en Tricount?</h2><p class="muted">Con el enlace del grupo se traen todos sus gastos, con lo que puso cada uno.</p><a class="btn" routerLink="/nuevo/tricount"><ui-icon name="download"/>Traer de Tricount</a></section>
    <section class="panel"><h2>¿Tienes una copia?</h2><p class="muted">El grupo se crea con todos sus gastos y su historial. La copia se descarga en los ajustes de cada grupo.</p>
      <label class="btn"><ui-icon name="upload"/>{{ busy() ? 'Un momento…' : 'Elegir el fichero' }}<input type="file" accept=".json,application/json" [disabled]="busy()" (change)="bring($any($event.target))"></label>@if (wrong()) { <p class="error" role="alert">{{ wrong() }}</p> }</section></main>`,
  styles: `form{display:grid;gap:1rem} ul{list-style:none;padding:0;display:grid} li{display:flex;align-items:center;min-height:48px;border-bottom:1px solid var(--line);overflow-wrap:anywhere} .add{display:flex;flex-wrap:wrap;gap:.6rem;align-items:end} .add .field{flex:1 1 11rem} label.btn{position:relative} [type=file]{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer}`,
})
export class NewGroupPage {
  private readonly router = inject(Router); private readonly toast = inject(Toast); private readonly other = viewChild.required<ElementRef<HTMLInputElement>>('other'); private readonly id = newId();
  readonly currencies = CURRENCIES.map((c) => [c, `${names.of(c)} (${c})`]); readonly people = signal<string[]>([]); readonly error = signal(''); readonly wrong = signal(''); readonly busy = signal(false);
  name = ''; currency = 'EUR'; next = ''; me = inject(Session).user()?.displayName ?? '';
  add() {
    const n = this.next.trim(); this.error.set(''); if (!n) return;
    if ([this.me, ...this.people()].some((p) => p.trim().toLowerCase() === n.toLowerCase())) { this.error.set(`Ya has puesto a ${n}`); return; }
    const el = this.other().nativeElement; this.people.update((l) => [...l, n]); this.next = el.value = ''; el.focus(); // vacío ya mismo: el siguiente nombre puede empezar antes de que se redibuje
  }
  remove(p: string) { this.people.update((l) => l.filter((x) => x !== p)); this.other().nativeElement.focus(); }
  /** Se vacía enseguida: elegir otra vez el mismo fichero vuelve a intentarlo. */
  async bring(box: HTMLInputElement) {
    const f = box.files?.[0]; if (!f) return; this.busy.set(true); this.wrong.set('');
    try { const file = JSON.parse(await f.text()); box.value = ''; await post('/groups/import', { id: this.id, file }); await this.router.navigate(['/g', this.id], { replaceUrl: true }); if (file.group.repeats?.length) this.toast.show('Lo que se repite ha llegado en pausa: reanúdalo en los ajustes del grupo', false); }
    catch (e: any) { box.value = ''; this.wrong.set(e instanceof ApiError && e.status !== 400 ? e.message : 'Este fichero no es una copia completa de Ogacount, o está dañado'); } finally { this.busy.set(false); }
  }
  async create() {
    this.add(); if (this.error()) return; // lo que se quedó escrito sin pulsar «Añadir» también cuenta
    const members = [this.me.trim(), ...this.people()].map((name) => ({ id: newId(), name })); this.busy.set(true);
    try { await post('/groups', { id: this.id, name: this.name, currency: this.currency, members, me: members[0]!.id }); await this.router.navigate(['/g', this.id], { replaceUrl: true }); } catch (e: any) { this.error.set(e.message); } finally { this.busy.set(false); }
  }
}
