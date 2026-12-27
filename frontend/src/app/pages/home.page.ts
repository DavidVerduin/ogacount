import { ChangeDetectionStrategy, Component } from '@angular/core';
import { money } from '@core/domain/money';

@Component({
  selector: 'page-home', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<main class="page"><img src="favicon.svg" alt="" width="72" height="72"><h1>Ogacount</h1><p class="muted">Gastos compartidos: cada uno se apunta a lo suyo.</p><p class="small muted">En construcción. Debes <span class="num">{{ zero }}</span>.</p></main>`,
  styles: `main{min-height:100dvh;align-content:center;justify-items:center;text-align:center;padding-block:2rem}`,
})
export class HomePage { readonly zero = money(0); }
