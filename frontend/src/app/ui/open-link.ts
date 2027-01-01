import { ChangeDetectionStrategy, Component, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Links } from '../core/links';
import { Sheet } from './sheet';

/** Pegar un enlace, en la aplicación de Android: allí no hay barra de direcciones. */
@Component({
  selector: 'ui-open-link', imports: [FormsModule, Sheet], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-sheet #sheet heading="Abrir un enlace"><form (ngSubmit)="go()"><label class="field"><span>El enlace de un grupo, o el mensaje entero</span><textarea name="l" rows="3" [(ngModel)]="text" autocapitalize="off" autocomplete="off" spellcheck="false" maxlength="2000" required></textarea></label>
    @if (error()) { <p class="error" role="alert">{{ error() }}</p> }<button class="btn primary" [disabled]="busy()">{{ busy() ? 'Buscando el servidor…' : 'Abrir' }}</button><p class="small muted">También puedes compartirlo con Ogacount desde la aplicación en la que te ha llegado. Vale también el de un grupo de Tricount.</p></form></ui-sheet>`,
  styles: `form{display:grid;gap:.9rem} textarea{resize:none}`,
})
export class OpenLink {
  private readonly links = inject(Links); private readonly sheet = viewChild.required<Sheet>('sheet'); readonly error = signal(''); readonly busy = signal(false); text = '';
  open() { this.error.set(''); this.sheet().open(); }
  async go() {
    this.busy.set(true); this.error.set('');
    try { await this.links.open(this.text); this.text = ''; this.sheet().close(); } catch (e: any) { this.error.set(e.message); } finally { this.busy.set(false); }
  }
}
