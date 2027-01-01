import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output } from '@angular/core';
import { decimalsOf, money } from '@core/domain/money';
import { parseLine, type ParsedLine } from '@core/domain/receipt';

/** Pegar o escribir un ticket entero: un renglón por línea. Enseña qué ha entendido antes de añadir nada. */
@Component({
  selector: 'ui-paste', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<label class="field"><span>Un renglón por línea, con su importe al final</span><textarea rows="7" [value]="text()" (input)="text.set($any($event.target).value)" placeholder="3 cañas 7,50&#10;Croquetas 9,00&#10;Vino 18,00"></textarea></label>
    <p role="status" class="small">@if (good().length) { {{ good().length }} {{ good().length === 1 ? 'línea' : 'líneas' }}, {{ sum() }}. }@if (bad().length) { <span class="error">Sin importe o sin nombre: {{ bad().join(' · ') }}</span> }</p>
    <button class="btn primary" type="button" [disabled]="!good().length" (click)="lines.emit(good())">Añadir {{ good().length || '' }} {{ good().length === 1 ? 'línea' : 'líneas' }}</button>`,
  styles: `:host{display:grid;grid-template-columns:minmax(0,1fr);gap:.9rem} textarea{resize:vertical;line-height:1.7}`,
})
export class PasteLines {
  readonly start = input(''); readonly currency = input('EUR'); readonly lines = output<ParsedLine[]>(); readonly text = linkedSignal(() => this.start());
  private readonly rows = computed(() => this.text().split('\n').map((t) => t.trim()).filter(Boolean).map((t) => ({ t, line: parseLine(t, decimalsOf(this.currency())) })));
  readonly good = computed(() => this.rows().flatMap((r) => (r.line ? [r.line] : []))); readonly bad = computed(() => this.rows().filter((r) => !r.line).map((r) => r.t)); readonly sum = computed(() => money(this.good().reduce((a, l) => a + l.amount, 0), this.currency()));
}
