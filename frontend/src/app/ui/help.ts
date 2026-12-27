import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Prefs } from '../core/prefs';

/** Ayuda breve la primera vez. No tapa nada, se cierra con un toque y no vuelve a salir. */
@Component({
  selector: 'ui-help', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (!prefs.helped()) { <section class="panel" aria-labelledby="ayuda"><h2 id="ayuda">Cómo funciona</h2><ol><li><b>Apunta</b> lo que pagues: con el importe y un nombre basta.</li><li><b>En un ticket,</b> toca lo que has tomado tú.</li><li><b>Mira los saldos</b> para saber quién paga a quién.</li></ol><p class="small muted">Todo se puede deshacer.</p><button class="btn" type="button" (click)="prefs.closeHelp()">Entendido</button></section> }`,
  styles: `ol{padding-left:1.3rem;display:grid;gap:.4rem} li::marker{color:var(--accent);font-weight:700}`,
})
export class Help { readonly prefs = inject(Prefs); }
