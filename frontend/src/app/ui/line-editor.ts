import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output, signal } from '@angular/core';
import type { Item } from '@core/domain/expense';
import type { Member } from '@core/domain/group';
import { decimalsOf } from '@core/domain/money';
import { unitsOf } from '@core/domain/receipt';
import { everyone, portion, type Share } from '@core/domain/split';
import { plain, readAmount } from '../core/amount';
import { newId, type LiveOrder } from '../core/api';
import { Overwrite } from './overwrite';
import { SharesEditor } from './shares-editor';

const same = (a?: Share, b?: Share) => a?.mode === b?.mode && a?.value === b?.value;
/** Todo lo de una línea: nombre, importe, quién se apunta y cómo, separar en unidades y borrar. */
@Component({
  selector: 'ui-line', imports: [SharesEditor, Overwrite], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="two"><label class="field"><span>Nombre</span><input [value]="name()" (input)="name.set($any($event.target).value)" maxlength="80" autocomplete="off"></label><label class="field"><span>Importe</span><input class="num" [value]="amount()" (input)="amount.set($any($event.target).value)" uiOverwrite inputmode="decimal" autocomplete="off" maxlength="12"></label></div>
    <ui-shares [members]="members()" [weights]="weights()" [portion]="split()" [total]="cents() ?? 0" [currency]="currency()" [optional]="true" [(shares)]="shares"/>
    @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
    <button class="btn primary" type="button" (click)="save()">Listo</button>
    <div class="units"><label for="partir">Separar en</label><input id="partir" class="input num" type="number" min="2" max="50" inputmode="numeric" [value]="units()" (input)="units.set(+$any($event.target).value)"><button class="btn" type="button" (click)="cut()">Separar en unidades</button></div>
    <button class="btn danger" type="button" (click)="remove()">Borrar línea</button>`,
  styles: `:host{display:grid;grid-template-columns:minmax(0,1fr);gap:.9rem} .two{display:flex;flex-wrap:wrap;gap:.6rem} .two .field{flex:3 1 9rem;min-width:0} .two .field+.field{flex:1 1 6rem} .two .num{text-align:right} .units{display:flex;flex-wrap:wrap;align-items:center;gap:.6rem;border-top:1px solid var(--line);padding-top:.9rem} .units .input{width:4.5rem} .units .btn{flex:1 1 9rem}`,
})
export class LineEditor {
  /** La línea tal como estaba al abrir: se envía solo lo que se cambie aquí. */ readonly item = input.required<Item>(); readonly expense = input.required<string>();
  readonly members = input.required<readonly Member[]>(); readonly weights = input.required<ReadonlyMap<string, number>>(); readonly currency = input('EUR'); private readonly decimals = computed(() => decimalsOf(this.currency())); readonly orders = output<LiveOrder[]>(); readonly cutting = output<LiveOrder>(); readonly removing = output<LiveOrder>();
  readonly name = linkedSignal(() => this.item().name); readonly amount = linkedSignal(() => plain(this.item().amount, this.decimals())); readonly shares = linkedSignal(() => this.item().shares); readonly units = linkedSignal(() => Math.max(2, unitsOf(this.item().name).units)); readonly error = signal('');
  /** Un descuento de un producto va en negativo. */
  readonly cents = computed(() => { const t = this.amount().trim().replace('−', '-'), n = readAmount(t.replace(/^-/, ''), this.decimals()); return n === null ? null : t.startsWith('-') ? -n : n; });
  readonly split = computed(() => portion(this.cents() ?? 0, this.shares(), this.item().id));

  save() {
    const i = this.item(), cents = this.cents(), name = this.name().trim(), expense = this.expense(); this.error.set('');
    if (!name) return this.error.set('Ponle un nombre a la línea'); if (!cents) return this.error.set('Escribe el importe de la línea');
    const fixed = this.shares().reduce((a, s) => a + (s.mode === 'fixed' ? s.value : 0), 0); if (fixed > Math.max(0, cents)) return; // el editor ya dice qué pasa
    const edit = { ...(name !== i.name ? { name } : {}), ...(cents !== i.amount ? { amount: cents } : {}) }, edits: LiveOrder[] = Object.keys(edit).length ? [{ type: 'expense.edit', expense, changes: { items: [{ id: i.id, ...edit }] } }] : [];
    // Si sube el importe, va antes que los apuntados; si baja, después. Así los fijos caben en todo momento.
    this.orders.emit(cents >= i.amount ? [...edits, ...this.people()] : [...this.people(), ...edits]);
  }
  /** Persona a persona, y no la lista entera: si otro se apunta mientras tanto, no se le quita. */
  private people(): LiveOrder[] {
    const i = this.item(), expense = this.expense(), was = new Map(i.shares.map((s) => [s.member, s])), now = new Map(this.shares().map((s) => [s.member, s])), all = new Map(everyone(this.weights()).map((s) => [s.member, s])), equal = (a: typeof was, b: typeof was) => a.size === b.size && [...a].every(([k, s]) => same(s, b.get(k)));
    if (equal(was, now)) return []; if (equal(now, all)) return [{ type: 'expense.everyone', expense, items: [i.id] }];
    const rise = (s: Share) => (s.mode === 'fixed' ? s.value - (was.get(s.member)?.mode === 'fixed' ? was.get(s.member)!.value : 0) : -Infinity);
    return [...[...was.keys()].filter((m) => !now.has(m)).map((member): LiveOrder => ({ type: 'item.leave', expense, item: i.id, member })), ...[...now.values()].filter((s) => !same(s, was.get(s.member))).sort((a, b) => rise(a) - rise(b)).map((s): LiveOrder => ({ type: 'item.join', expense, item: i.id, member: s.member, mode: s.mode, value: s.value }))];
  }
  cut() { const n = this.units(); if (!Number.isInteger(n) || n < 2 || n > 50) return this.error.set('Se puede separar en 2 a 50 unidades'); this.cutting.emit({ type: 'item.split', expense: this.expense(), item: this.item().id, ids: Array.from({ length: n }, () => newId()) }); }
  remove() { this.removing.emit({ type: 'item.remove', expense: this.expense(), item: this.item().id }); }
}
