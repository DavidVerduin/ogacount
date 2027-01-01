import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output, signal } from '@angular/core';
import { together, type Member } from '@core/domain/group';
import { decimalsOf, money } from '@core/domain/money';
import type { Transfer } from '@core/domain/balance';
import { plain, readAmount } from '../core/amount';
import { today } from '../core/when';
import { Overwrite } from './overwrite';

export type Payment = Transfer & { date: string };
/** Alguien le ha pagado a otro. El importe se puede cambiar: un pago a medias deja pendiente la diferencia. */
@Component({
  selector: 'ui-payment', imports: [Overwrite], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<form (submit)="$event.preventDefault(); send()"><div class="two"><label class="field"><span>Quién paga</span><select (change)="from.set($any($event.target).value)">@for (m of members(); track m.id) { <option [value]="m.id" [selected]="m.id === from()">{{ m.name }}</option> }</select></label><label class="field"><span>A quién</span><select (change)="to.set($any($event.target).value)">@for (m of members(); track m.id) { <option [value]="m.id" [selected]="m.id === to()">{{ m.name }}</option> }</select></label></div>
    <div class="two"><label class="field"><span>Importe</span><input class="num" [value]="amount()" (input)="amount.set($any($event.target).value)" uiOverwrite inputmode="decimal" autocomplete="off" maxlength="12"></label><label class="field"><span>Fecha</span><input type="date" [value]="date()" (change)="date.set($any($event.target).value || date())"></label></div>
    <p class="small muted" aria-live="polite">{{ after() }}</p>@if (error()) { <p class="error" role="alert">{{ error() }}</p> }
    <button class="btn primary" [disabled]="busy()">{{ old() ? 'Guardar cambios' : 'Apuntar pago' }}</button>@if (old()) { <button class="btn danger" type="button" [disabled]="busy()" (click)="removed.emit()">Borrar pago</button> }</form>`,
  styles: `form{display:grid;grid-template-columns:minmax(0,1fr);gap:.9rem} .two{display:flex;flex-wrap:wrap;gap:.6rem} .two .field{flex:1 1 9rem;min-width:0} p:empty{display:none}`,
})
export class PaymentForm {
  readonly members = input.required<readonly Member[]>(); /** Lo que se propone, o el pago que se modifica. */ readonly start = input.required<Partial<Payment>>(); readonly old = input(false); readonly currency = input('EUR'); private readonly decimals = computed(() => decimalsOf(this.currency())); /** Pagos que faltan, sin contar este. */ readonly pending = input<readonly Transfer[]>([]); readonly busy = input(false);
  readonly saved = output<Payment>(); readonly removed = output<void>(); readonly error = signal('');
  readonly from = linkedSignal(() => this.start().from ?? this.members()[0]?.id ?? ''); readonly to = linkedSignal(() => this.start().to ?? this.members().find((m) => m.id !== this.from())?.id ?? ''); readonly amount = linkedSignal(() => (this.start().amount ? plain(this.start().amount!, this.decimals()) : '')); readonly date = linkedSignal(() => this.start().date ?? today());
  /** Qué queda después, si es uno de los pagos sugeridos. */
  readonly after = computed(() => {
    const same = (a: string, b: string) => together(this.members(), a).includes(b), due = this.pending().find((t) => same(t.from, this.from()) && same(t.to, this.to()))?.amount, paid = readAmount(this.amount(), this.decimals()); if (!due || !paid) return '';
    return paid === due ? 'Con esto queda pagado del todo.' : paid < due ? `Quedarán ${money(due - paid, this.currency())} por pagar.` : `Son ${money(paid - due, this.currency())} más de lo que falta.`;
  });
  send() {
    const amount = readAmount(this.amount(), this.decimals()); this.error.set(!amount ? 'Escribe cuánto ha pagado' : this.from() === this.to() ? 'Elige a dos personas distintas' : '');
    if (!this.error()) this.saved.emit({ from: this.from(), to: this.to(), amount: amount!, date: this.date() });
  }
}
