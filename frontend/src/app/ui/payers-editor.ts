import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, model, output, signal } from '@angular/core';
import type { Member } from '@core/domain/group';
import { decimalsOf, money, type Cents } from '@core/domain/money';
import { plain, readAmount } from '../core/amount';
import { Icon } from './icon';
import { Overwrite } from './overwrite';

export interface PayerText { member: string; amount: string; }
/** Suma de lo que pusieron. */
export const paidBy = (l: readonly PayerText[], decimals: number): Cents => l.reduce((a, p) => a + (readAmount(p.amount, decimals) ?? 0), 0);

/** Quién ha pagado: una persona con un toque, o varias con lo que puso cada una. */
@Component({
  selector: 'ui-payers', imports: [Icon, Overwrite], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (!several()) { <ul>@for (m of members(); track m.id) { <li><button class="btn" type="button" [attr.aria-pressed]="payers()[0]?.member === m.id" (click)="pick(m.id)"><span class="grow">{{ m.id === me() ? m.name + ' (tú)' : m.name }}</span>@if (payers()[0]?.member === m.id) { <ui-icon name="check"/> }</button></li> }</ul><button class="btn ghost" type="button" (click)="many()">Han pagado varios</button> }
    @else { <ul>@for (m of members(); track m.id) { <li class="many"><span class="grow">{{ m.name }}</span>@if (left() > 0 && !text(m.id)) { <button class="btn ghost" type="button" (click)="type(m.id, plain(left(), decimals()))">el resto<span class="sr"> lo pagó {{ m.name }}</span></button> }<input class="input num" inputmode="decimal" autocomplete="off" [placeholder]="plain(0, decimals())" maxlength="11" [value]="text(m.id)" (input)="type(m.id, $any($event.target).value)" uiOverwrite [attr.aria-label]="'Lo que pagó ' + m.name" [attr.aria-invalid]="bad(m.id)"></li> }</ul>
      <p role="status" [class.error]="left() !== 0">{{ status() }}</p><button class="btn primary" type="button" (click)="done.emit()">Listo</button><button class="btn ghost" type="button" (click)="single()">Ha pagado una sola persona</button> }`,
  styles: `:host{display:grid;grid-template-columns:minmax(0,1fr);gap:.8rem} ul{list-style:none;padding:0;display:grid;gap:.5rem} li .btn:not(.ghost){width:100%;text-align:left;overflow-wrap:anywhere} [aria-pressed=true]{border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent)} .many{display:flex;flex-wrap:wrap;align-items:center;gap:.3rem .5rem;overflow-wrap:anywhere} .many .grow{flex:1 1 7rem} .many .input{width:7rem;text-align:right} .input[aria-invalid=true]{border-color:var(--out)}`,
})
export class PayersEditor {
  readonly members = input.required<readonly Member[]>(); readonly me = input<string | null>(null); readonly total = input.required<Cents>(); readonly currency = input('EUR'); readonly decimals = computed(() => decimalsOf(this.currency()));
  readonly payers = model.required<PayerText[]>(); readonly done = output<void>(); readonly plain = plain;
  private readonly wrong = signal<ReadonlySet<string>>(new Set());
  readonly several = linkedSignal(() => this.payers().length > 1 || !!this.payers()[0]?.amount);
  /** Lo que falta para llegar al total. Negativo: sobra. */ readonly left = computed(() => this.total() - paidBy(this.payers(), this.decimals()));
  readonly status = computed(() => { const f = (c: Cents) => money(c, this.currency()), sum = `Suman ${f(paidBy(this.payers(), this.decimals()))}`, l = this.left(); return !this.total() || !l ? sum : `${sum}: ${l > 0 ? 'faltan' : 'sobran'} ${f(Math.abs(l))}`; });
  text(id: string) { return this.payers().find((p) => p.member === id)?.amount ?? ''; }
  bad(id: string) { return this.wrong().has(id) ? 'true' : null; }
  pick(member: string) { this.payers.set([{ member, amount: '' }]); this.done.emit(); }
  many() { this.several.set(true); }
  single() { this.payers.update((l) => [{ member: l[0]?.member ?? this.members()[0]!.id, amount: '' }]); this.several.set(false); }
  type(id: string, amount: string) {
    this.wrong.update((w) => { const n = new Set(w); if (readAmount(amount, this.decimals()) === null) n.add(id); else n.delete(id); return n; });
    const was = this.several(), first = this.payers()[0]?.member ?? id;
    this.payers.update((l) => { const next = [...l.filter((p) => p.member !== id && p.amount), ...(amount ? [{ member: id, amount }] : [])]; return next.length ? next : [{ member: first, amount: '' }]; }); this.several.set(was);
  }
}
