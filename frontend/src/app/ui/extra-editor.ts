import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output, signal } from '@angular/core';
import { extraName, type Extra } from '@core/domain/expense';
import { decimalsOf, money, type Cents } from '@core/domain/money';
import { everyone } from '@core/domain/split';
import { plain, readAmount } from '../core/amount';
import { newId } from '../core/api';

/** Propina, impuesto o descuento de todo el ticket, en importe o en porcentaje. */
@Component({
  selector: 'ui-extra', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<form (submit)="$event.preventDefault(); save()"><fieldset><legend class="sr">Qué es</legend>@for (k of kinds; track k) { <label class="opt"><input type="radio" name="tipo" [checked]="kind() === k" (change)="kind.set(k)">{{ name(k) }}</label> }</fieldset>
    <label class="field"><span>Importe o porcentaje</span><input [value]="text()" (input)="text.set($any($event.target).value)" inputmode="text" autocomplete="off" maxlength="12" [placeholder]="example()"></label>
    @if (percent()) { <p class="small muted" role="status">Son {{ cash(cents() ?? 0) }}</p> }
    <fieldset><legend>Cómo se reparte</legend><label class="opt"><input type="radio" name="como" [checked]="byUse()" (change)="byUse.set(true)">Según lo que toma cada uno</label><label class="opt"><input type="radio" name="como" [checked]="!byUse()" (change)="byUse.set(false)">Entre todos</label></fieldset>
    @if (error()) { <p class="error" role="alert">{{ error() }}</p> }<button class="btn primary">Listo</button>@if (extra(); as x) { <button class="btn danger" type="button" (click)="removed.emit(x.id)">Quitar</button> }</form>`,
  styles: `form{display:grid;grid-template-columns:minmax(0,1fr);gap:.9rem} fieldset{border:0;padding:0;min-width:0;display:grid;gap:.5rem;grid-template-columns:repeat(auto-fit,minmax(min(8.5rem,100%),1fr))} legend{padding:0;margin-bottom:.4rem;font-size:.9rem;color:var(--muted)} .opt{display:flex;align-items:center;gap:.6rem;min-height:48px;padding:.4rem .8rem;border:1px solid var(--line);border-radius:12px;font-weight:600} .opt:has(:checked){border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent)} .opt input{width:20px;height:20px;accent-color:var(--accent);flex:none}`,
})
export class ExtraEditor {
  readonly extra = input<Extra | null>(null); /** Suma de las líneas, para los porcentajes. */ readonly base = input.required<Cents>(); readonly weights = input.required<ReadonlyMap<string, number>>(); readonly currency = input('EUR'); private readonly decimals = computed(() => decimalsOf(this.currency()));
  readonly saved = output<Extra>(); readonly removed = output<string>(); readonly kinds: Extra['kind'][] = ['tip', 'tax', 'discount']; readonly name = extraName; readonly error = signal('');
  readonly kind = linkedSignal<Extra['kind']>(() => this.extra()?.kind ?? 'tip'); readonly text = linkedSignal(() => { const x = this.extra(); return x ? plain(x.amount, this.decimals()) : ''; }); readonly byUse = linkedSignal(() => !this.extra()?.shares);
  readonly percent = computed(() => this.text().trim().endsWith('%')); readonly cents = computed(() => { const n = readAmount(this.text().replace('%', ''), this.percent() ? 2 : this.decimals()); return n === null || !this.percent() ? n : Math.round((this.base() * n) / 10_000); }); readonly example = computed(() => `${plain(4 * 10 ** Math.max(2, this.decimals()), this.decimals())} o 10 %`);
  readonly cash = (c: Cents) => money(c, this.currency());
  save() {
    const amount = this.cents(), x = this.extra(); if (!amount || amount < 0) return this.error.set('Escribe un importe, o un porcentaje como 10 %');
    this.error.set(''); this.saved.emit({ id: x?.id ?? newId(), kind: this.kind(), amount, shares: this.byUse() ? null : x?.shares ?? everyone(this.weights()) });
  }
}
