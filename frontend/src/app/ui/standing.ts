import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { money } from '@core/domain/money';

/** Un saldo dicho con palabras. El color acompaña, nunca es la única señal. */
@Component({
  selector: 'ui-standing', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (amount()) { <span>{{ one() ? (amount() > 0 ? 'Te debe' : 'Le debes') : amount() > 0 ? (self() ? 'Te deben' : 'Le deben') : self() ? 'Debes' : 'Debe' }}</span> <b class="num" [class.in]="amount() > 0" [class.out]="amount() < 0">{{ text() }}</b> } @else { <span>En paz</span> }`,
  styles: `:host{display:inline-flex;flex-wrap:wrap;gap:0 .35rem;align-items:baseline} .in{color:var(--in)} .out{color:var(--out)}`,
})
export class Standing { readonly amount = input.required<number>(); readonly currency = input('EUR'); /** Se habla a quien mira. */ readonly self = input(true); /** Es lo que hay con una sola persona. */ readonly one = input(false); readonly text = computed(() => money(Math.abs(this.amount()), this.currency())); }
