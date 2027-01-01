import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { money } from '@core/domain/money';

/** Un saldo dicho con palabras. El color acompaña, nunca es la única señal. */
@Component({
  selector: 'ui-standing', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (amount()) { <span>{{ words() }}</span> <b class="num" [class.in]="amount() > 0" [class.out]="amount() < 0">{{ text() }}</b> } @else { <span>En paz</span> }`,
  styles: `:host{display:inline-flex;flex-wrap:wrap;gap:0 .35rem;align-items:baseline} .in{color:var(--in)} .out{color:var(--out)}`,
})
export class Standing { readonly amount = input.required<number>(); readonly currency = input('EUR'); /** Se habla a quien mira. */ readonly self = input(true); /** Es lo que hay con una sola persona. */ readonly one = input(false); /** Son varios, que pagan juntos. */ readonly many = input(false);
  readonly words = computed(() => { const up = this.amount() > 0; return this.one() ? (up ? 'Te debe' : 'Le debes') : this.many() ? (this.self() ? (up ? 'Os deben' : 'Debéis') : up ? 'Les deben' : 'Deben') : this.self() ? (up ? 'Te deben' : 'Debes') : up ? 'Le deben' : 'Debe'; }); readonly text = computed(() => money(Math.abs(this.amount()), this.currency())); }
