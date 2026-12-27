import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { get } from '../core/api';
import { copy, share } from '../core/share';
import { Toast } from '../core/toast';
import { Icon } from './icon';

/** Invitar: un mensaje ya escrito, con el enlace y la contraseña por separado. */
@Component({
  selector: 'ui-invite', imports: [Icon], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (password(); as p) { <dl><dt>Enlace</dt><dd>{{ link() }}</dd><dt>Contraseña</dt><dd class="pw">{{ p }}</dd></dl>
    <div class="acts">@if (canShare) { <button class="btn primary" type="button" (click)="send()"><ui-icon name="share"/>Compartir</button> }<button class="btn" [class.primary]="!canShare" type="button" (click)="clip()"><ui-icon name="copy"/>Copiar invitación</button></div>
    <p class="small muted">Quien la reciba entra sin crear una cuenta.</p> }`,
  styles: `:host{display:grid;gap:.9rem} dl{display:grid;gap:.1rem;margin:0} dt{font-size:.88rem;color:var(--muted)} dd{margin:0 0 .5rem;overflow-wrap:anywhere;user-select:all} .pw{font-weight:700;font-size:1.15rem} .acts{display:flex;flex-wrap:wrap;gap:.6rem} .acts .btn{flex:1 1 11rem}`,
})
export class Invite {
  private readonly toast = inject(Toast); readonly group = input.required<string>(); readonly name = input.required<string>(); /** Si cambia, se vuelve a pedir la contraseña. */ readonly version = input(0);
  readonly password = signal(''); readonly canShare = typeof navigator.share === 'function';
  readonly link = computed(() => `${location.origin}/g/${this.group()}`);
  readonly text = computed(() => `Entra en «${this.name()}» para compartir gastos:\n${this.link()}\nContraseña: ${this.password()}`);
  ngOnChanges() { void this.toast.try(async () => this.password.set((await get<{ password: string }>(`/groups/${this.group()}/invitation`)).password)); }
  send() { return share(this.text()); }
  clip() { return this.toast.try(() => copy(this.text()), 'Invitación copiada'); }
}
