import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { extraName, type Breakdown, type Expense } from '@core/domain/expense';
import type { Member } from '@core/domain/group';
import { money } from '@core/domain/money';

/** Cuánto le toca a cada uno y de qué líneas sale. */
@Component({
  selector: 'ui-totals', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@for (p of people(); track p.id) { <details [open]="p.id === me()"><summary><span class="grow">{{ p.name }}</span>@if (p.home) { <span class="num muted">{{ p.total }}</span><b class="num">{{ p.home }}</b> } @else { <b class="num">{{ p.total }}</b> }</summary><ul>@for (l of p.lines; track l.id) { <li><span class="grow">{{ l.name }}</span><span class="num">{{ l.amount }}</span></li> }</ul></details> } @empty { <p class="muted">Nadie se ha apuntado todavía.</p> }`,
  styles: `details{border-top:1px solid var(--line)} details:first-child{border:0} summary{display:flex;align-items:center;gap:.6rem;min-height:52px;font-weight:600;cursor:pointer;overflow-wrap:anywhere} summary::before{content:'›';color:var(--muted);font-size:1.3rem;transition:transform .15s} details[open] summary::before{transform:rotate(90deg)} summary::-webkit-details-marker{display:none} ul{list-style:none;padding:0 0 .7rem 1.2rem;display:grid;gap:.3rem;color:var(--muted)} li{display:flex;gap:.8rem;overflow-wrap:anywhere}`,
})
export class Totals {
  readonly expense = input.required<Expense>(); readonly result = input.required<Breakdown>(); readonly members = input.required<readonly Member[]>(); readonly me = input<string | null>(null); readonly currency = input('EUR'); /** Lo mismo en la moneda del grupo, si el gasto va en otra. */ readonly also = input<Breakdown | null>(null); readonly home = input('EUR');
  readonly people = computed(() => {
    const b = this.result(), e = this.expense(), cash = (c: number) => money(c, this.currency()), parts = [...e.items.map((i) => ({ id: i.id, name: i.name, p: b.items.get(i.id)! })), ...e.extras.map((x) => ({ id: x.id, name: extraName(x.kind), p: b.extras.get(x.id)! }))];
    return this.members().filter((m) => b.shares.has(m.id)).map((m) => ({ id: m.id, name: m.name, total: cash(b.shares.get(m.id)!), home: this.also() && money(this.also()!.shares.get(m.id) ?? 0, this.home()), lines: parts.filter((x) => x.p.shares.has(m.id)).map((x) => ({ id: x.id, name: x.name, amount: cash(x.p.shares.get(m.id)!) })) }));
  });
}
