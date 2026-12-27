import { ChangeDetectionStrategy, Component, computed, input, model, signal } from '@angular/core';
import type { Member } from '@core/domain/group';
import { joinWeight } from '@core/domain/group';
import { money, type Cents } from '@core/domain/money';
import { RuleError } from '@core/domain/rule';
import { checkShares, everyone, type Portion, type Share } from '@core/domain/split';
import { plain, readAmount } from '../core/amount';
import { Icon } from './icon';

/** Entre quién se reparte. Cada uno va en proporción a su coeficiente; al escribir un importe, el suyo queda fijo. */
@Component({
  selector: 'ui-shares', imports: [Icon], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="acts"><button class="btn" type="button" (click)="shares.set(all())">Todos</button><button class="btn" type="button" (click)="shares.set([])">Ninguno</button></div>
    <ul>@for (m of members(); track m.id) { <li><label class="who"><input type="checkbox" [checked]="has(m.id)" (change)="toggle(m.id)"><span>{{ m.name }}</span></label>
      @if (of(m.id)?.mode === 'fixed') { <button class="btn ghost" type="button" (click)="free(m.id)">fijo<ui-icon name="close"/><span class="sr">: volver a proporcional a {{ m.name }}</span></button> }
      <input class="input num" inputmode="decimal" autocomplete="off" placeholder="0,00" maxlength="11" [value]="text(m.id)" (input)="type(m.id, $any($event.target).value)" (focus)="$any($event.target).select()" (blur)="typing.set(null)" [attr.aria-label]="'Importe de ' + m.name" [attr.aria-invalid]="bad(m.id)"></li> }</ul>
    <p class="small muted">Escribe un importe para dejarlo fijo. El resto se divide entre los demás.</p>
    <p class="error" role="status">{{ warning() }}</p>`,
  styles: `:host{display:grid;grid-template-columns:minmax(0,1fr);gap:.8rem} .acts{display:flex;flex-wrap:wrap;gap:.6rem} .acts .btn{flex:1 1 7rem} ul{list-style:none;padding:0;display:grid} li{display:flex;flex-wrap:wrap;align-items:center;gap:.3rem .5rem;padding:.35rem 0;border-top:1px solid var(--line)} li:first-child{border:0} .who{display:flex;align-items:center;gap:.7rem;min-height:48px;flex:1 1 8rem;min-width:0;overflow-wrap:anywhere} .who span{min-width:0} .who input{width:24px;height:24px;accent-color:var(--accent);flex:none} .input{width:7rem;text-align:right} .input[aria-invalid=true]{border-color:var(--out)} .btn.ghost{padding:.2rem .5rem;font-size:.88rem} .error:empty{display:none}`,
})
export class SharesEditor {
  readonly members = input.required<readonly Member[]>(); /** Coeficientes que valen para este gasto. */ readonly weights = input.required<ReadonlyMap<string, number>>();
  /** El reparto ya calculado. */ readonly portion = input.required<Portion>(); readonly total = input.required<Cents>(); readonly currency = input('EUR'); readonly shares = model.required<Share[]>();
  /** Campo en el que se escribe: se deja como está hasta salir de él. */ readonly typing = signal<{ id: string; text: string } | null>(null);
  readonly all = computed(() => everyone(this.weights()));
  readonly warning = computed(() => {
    const left = this.portion().unassigned, f = (c: Cents) => money(c, this.currency()); if (!this.shares().length) return 'Elige al menos a una persona';
    try { checkShares(this.shares(), this.total(), new Set(this.members().map((m) => m.id)), 'Reparto', f); } catch (e) { if (e instanceof RuleError) return e.message; throw e; }
    return left ? `Quedan ${f(left)} sin repartir: corren a cargo de quien pagó` : '';
  });
  of(id: string) { return this.shares().find((s) => s.member === id); }
  has(id: string) { return !!this.of(id); }
  bad(id: string) { const t = this.typing(); return t?.id === id && readAmount(t.text) === null ? 'true' : null; }
  text(id: string) { const t = this.typing(); return t?.id === id ? t.text : this.has(id) ? plain(this.portion().shares.get(id) ?? 0) : ''; }
  private put(id: string, s: Share | null) { this.shares.update((l) => (!s ? l.filter((x) => x.member !== id) : l.some((x) => x.member === id) ? l.map((x) => (x.member === id ? s : x)) : [...l, s])); }
  private weight(id: string): Share { return { member: id, mode: 'weight', value: joinWeight(this.weights(), id) }; }
  toggle(id: string) { this.put(id, this.has(id) ? null : this.weight(id)); }
  free(id: string) { this.put(id, this.weight(id)); }
  type(id: string, text: string) {
    this.typing.set({ id, text }); const v = readAmount(text); if (v === null) return;
    this.put(id, v ? { member: id, mode: 'fixed', value: v } : text.trim() ? null : this.weight(id)); // un cero es no participar; vacío, volver a proporcional
  }
}
