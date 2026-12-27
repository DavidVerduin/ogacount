import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output } from '@angular/core';
import type { Member } from '@core/domain/group';
import { money } from '@core/domain/money';
import { allocate, everyone, portion } from '@core/domain/split';
import { Overwrite } from './overwrite';

type Mode = 'igual' | 'porcentaje' | 'partes';
const FULL = 10_000; // los porcentajes se guardan en centésimas: 33,33 % es 3333
const show = (n: number) => String(n / 100).replace('.', ',');
const guess = (l: readonly Member[]): Mode => (l.every((m) => m.weight === l[0]!.weight) ? 'igual' : l.reduce((a, m) => a + m.weight, 0) === FULL ? 'porcentaje' : 'partes');

/** Coeficientes del grupo, como porcentaje o como partes. Enseña al momento cómo quedarían 100. */
@Component({
  selector: 'ui-weights', imports: [Overwrite], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<form (submit)="$event.preventDefault(); send()">
    <fieldset><legend class="sr">Cómo se reparte</legend>@for (m of modes; track m[0]) { <label class="opt"><input type="radio" name="modo" [value]="m[0]" [checked]="mode() === m[0]" (change)="change(m[0])">{{ m[1] }}</label> }</fieldset>
    @if (mode() !== 'igual') { <ul>@for (p of people(); track p.id) { <li><label><span class="grow">{{ p.name }}</span><input class="input num" [value]="values()[p.id]" (input)="type(p.id, $any($event.target).value)" uiOverwrite [attr.inputmode]="mode() === 'partes' ? 'numeric' : 'decimal'" autocomplete="off" maxlength="6">@if (mode() === 'porcentaje') { <span aria-hidden="true">%</span><span class="sr">por ciento</span> }</label></li> }</ul> }
    <div class="example" aria-live="polite">@if (error(); as e) { <p class="error">{{ e }}</p> } @else { <p class="small muted">Un gasto de {{ hundred() }} quedaría así:</p><p class="res">@for (r of preview(); track r.name) { <span>{{ r.name }} <b class="num">{{ r.amount }}</b></span> }</p> }</div>
    <p class="small muted">Se aplica a los gastos nuevos. Los que ya están apuntados no cambian.</p><button class="btn primary" [disabled]="!!error() || !changed()">Guardar reparto</button></form>`,
  styles: `form{display:grid;gap:.9rem} fieldset{border:0;padding:0;min-width:0;display:grid;gap:.5rem;grid-template-columns:repeat(auto-fit,minmax(min(11rem,100%),1fr))} .opt{display:flex;align-items:center;gap:.6rem;min-height:48px;padding:.4rem .8rem;border:1px solid var(--line);border-radius:12px;font-weight:600} .opt:has(:checked){border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent)} .opt input{width:20px;height:20px;accent-color:var(--accent);flex:none}
    ul{list-style:none;padding:0;display:grid;gap:.5rem} li label{display:flex;flex-wrap:wrap;align-items:center;gap:.3rem .6rem} li .grow{overflow-wrap:anywhere;flex:1 1 6rem} li .input{width:6.5rem;text-align:right} .example{background:var(--raised);border-radius:14px;padding:.8rem 1rem;display:grid;gap:.3rem} .res{display:flex;flex-wrap:wrap;gap:.2rem 1.2rem}`,
})
export class WeightsEditor {
  readonly members = input.required<readonly Member[]>(); readonly currency = input('EUR'); readonly save = output<{ id: string; weight: number }[]>();
  readonly modes: [Mode, string][] = [['igual', 'A partes iguales'], ['porcentaje', 'Por porcentaje'], ['partes', 'Por partes']];
  /** Solo cambia si cambian ellos: un gasto que apunte otro no debe borrar lo que se está escribiendo. */
  readonly people = computed(() => this.members().filter((m) => m.active), { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) });
  readonly mode = linkedSignal<Mode>(() => guess(this.people()));
  readonly values = linkedSignal<Record<string, string>>(() => this.fill(this.mode(), this.people()));
  /** Lo escrito, como peso. `null`: no se entiende. */
  readonly weights = computed(() => this.people().map((p): [string, number | null] => [p.id, this.read(this.values()[p.id] ?? '')]));
  readonly error = computed(() => {
    const l = this.weights(), sum = l.reduce((a, [, w]) => a + (w ?? 0), 0);
    if (l.some(([, w]) => w === null)) return this.mode() === 'partes' ? 'Escribe números enteros' : 'Escribe porcentajes entre 0 y 100';
    if (this.mode() === 'porcentaje' && sum !== FULL) return `Suman ${show(sum)} %: ${sum < FULL ? 'faltan' : 'sobran'} ${show(Math.abs(FULL - sum))} %`;
    return sum ? '' : 'Alguien tiene que participar';
  });
  readonly hundred = computed(() => money(FULL, this.currency()));
  readonly preview = computed(() => { const s = portion(FULL, everyone(this.weights().map(([id, w]) => [id, w ?? 0] as const)), 'ejemplo').shares; return this.people().map((p) => ({ name: p.name, amount: money(s.get(p.id) ?? 0, this.currency()) })); });
  readonly changed = computed(() => this.weights().some(([id, w]) => w !== this.people().find((p) => p.id === id)!.weight));

  private read(v: string): number | null {
    const s = v.trim().replace('.', ',');
    if (this.mode() === 'igual') return 1;
    if (this.mode() === 'partes') return /^\d{1,4}$/.test(s) ? Number(s) : null;
    const m = /^(\d{1,3})(?:,(\d{1,2}))?$/.exec(s), n = m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0')) : FULL + 1;
    return n <= FULL ? n : null;
  }
  private fill(mode: Mode, l: readonly Member[]): Record<string, string> {
    if (mode === 'partes') { const small = l.every((m) => m.weight < 100); return Object.fromEntries(l.map((m) => [m.id, small ? String(m.weight) : '1'])); }
    const pct = allocate(FULL, l.some((m) => m.weight) ? l.map((m) => [m.id, m.weight] as const) : l.map((m) => [m.id, 1] as const), 'ejemplo');
    return Object.fromEntries(l.map((m) => [m.id, show(pct.get(m.id) ?? 0)]));
  }
  change(m: Mode) { this.mode.set(m); }
  type(id: string, v: string) {
    const next = { ...this.values(), [id]: v }, l = this.people(), n = this.read(v);
    // Entre dos, uno decide el otro.
    if (this.mode() === 'porcentaje' && l.length === 2 && n !== null) next[l.find((p) => p.id !== id)!.id] = show(FULL - n);
    this.values.set(next);
  }
  send() { if (!this.error() && this.changed()) this.save.emit(this.weights().map(([id, w]) => ({ id, weight: w! }))); }
}
