import { ChangeDetectionStrategy, Component, computed, effect, inject, input, linkedSignal, output, signal, untracked } from '@angular/core';
import { convert, fromQuote, quoteOf, type Exchange } from '@core/domain/exchange';
import { decimalsOf, type Cents } from '@core/domain/money';
import { currencyList, plain, readAmount } from '../core/amount';
import { get } from '../core/api';
import { Data } from '../core/data';
import { shortDay } from '../core/when';
import { Overwrite } from './overwrite';

/** Sin cambio todavía. */
export const unknown = (currency: string): Exchange => ({ currency, from: 0, to: 0 });
export const known = (x: Exchange | null | undefined): boolean => !x || x.from > 0;
const WAIT = 12_000;
/** En qué moneda se pagó y a cuánto estaba. El cambio es el del día, y se puede corregir con lo que cobró el banco. */
@Component({
  selector: 'ui-currency', imports: [Overwrite], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<label class="field"><span>Se pagó en</span><select (change)="picked.emit($any($event.target).value)">@for (c of list(); track c.code) { <option [value]="c.code" [selected]="c.code === coin()">{{ c.name }}</option> }</select></label>
    @if (coin() !== home()) { <div class="two"><label class="field"><span>1 {{ one() }} en {{ other() }}</span><input class="num" [value]="rate()" (input)="typeRate($any($event.target).value)" (blur)="typing.set(null)" uiOverwrite inputmode="decimal" autocomplete="off" maxlength="14" [attr.aria-invalid]="bad('rate')"></label>
        @if (total() > 0) { <label class="field"><span>En total, en {{ home() }}</span><input class="num" [value]="whole()" (input)="typeWhole($any($event.target).value)" (blur)="typing.set(null)" uiOverwrite inputmode="decimal" autocomplete="off" maxlength="12" [attr.aria-invalid]="bad('whole')"></label> }</div>
      <p class="small muted" role="status">{{ note() }}</p>@if (typed()) { <button class="btn ghost" type="button" (click)="changed.emit({ exchange: exchange() ?? null, typed: false })">Usar el cambio del día</button> } }`,
  styles: `:host{display:grid;grid-template-columns:minmax(0,1fr);gap:.9rem} .two{display:flex;flex-wrap:wrap;gap:.6rem} .two .field{flex:1 1 9rem;min-width:0} .two .num{text-align:right} [aria-invalid=true]{border-color:var(--out)}`,
})
export class CurrencyEditor {
  private readonly data = inject(Data); readonly group = input.required<string>(); readonly home = input.required<string>(); readonly date = input.required<string>(); /** El importe, en la moneda en que se pagó. */ readonly total = input.required<Cents>(); /** Las que ya se han usado en el grupo. */ readonly recent = input<readonly string[]>([]);
  readonly exchange = input<Exchange | null>(); /** El cambio está puesto a mano o ya estaba guardado: no se busca otro. */ readonly typed = input(false);
  /** Se ha elegido otra moneda. */ readonly picked = output<string>(); readonly changed = output<{ exchange: Exchange | null; typed: boolean }>();
  readonly coin = computed(() => this.exchange()?.currency ?? this.home()); readonly list = computed(() => currencyList([...new Set([this.home(), ...this.recent()])]));
  /** Se está preguntando. */ readonly looking = signal(false); private readonly said = signal(''); private asked = 0;
  /** El campo en el que se escribe se deja como está hasta salir de él. */ readonly typing = signal<{ field: 'rate' | 'whole'; text: string; bad: boolean } | null>(null);
  /** De qué moneda se dice una unidad. No se le da la vuelta mientras se escribe. */
  readonly one = linkedSignal({ source: this.coin, computation: () => { const x = untracked(this.exchange); return x && known(x) ? quoteOf(x, this.home()).one : this.home(); } }); readonly other = computed(() => (this.one() === this.home() ? this.coin() : this.home()));
  readonly rate = computed(() => {
    const t = this.typing(), x = this.exchange(); if (t?.field === 'rate') return t.text; if (!x || !known(x)) return '';
    const q = quoteOf(x, this.home()), v = q.one === this.one() ? q.value : 1 / q.value; return v.toLocaleString('es-ES', { useGrouping: false, maximumFractionDigits: v < 1 ? 6 : 4 });
  });
  readonly whole = computed(() => { const t = this.typing(), x = this.exchange(); return t?.field === 'whole' ? t.text : x && known(x) ? plain(convert(this.total(), x), decimalsOf(this.home())) : ''; });
  readonly note = computed(() => (this.typed() ? 'Se guarda con el gasto: los saldos no cambian aunque cambie la moneda.' : this.looking() ? 'Buscando el cambio del día…' : this.said()));
  constructor() { effect(() => { const coin = this.coin(), date = this.date(), stay = this.typed() || coin === this.home(); untracked(() => { if (stay) { this.asked++; this.looking.set(false); } else void this.find(coin, date); }); }); }

  private async find(coin: string, date: string) {
    const n = ++this.asked; this.looking.set(true); let exchange: Exchange | undefined, said: string;
    try { const r = await get<{ exchange: Exchange; date: string }>(`/groups/${this.group()}/rate?currency=${coin}&date=${date}`, WAIT); exchange = r.exchange; said = `Es el del ${shortDay(r.date)}. Si sabes lo que te cobró el banco, ponlo.`; }
    catch (e) {
      const last = this.data.expenses().filter((x) => x.exchange?.currency === coin).sort((a, b) => (a.date < b.date ? 1 : -1))[0]; exchange = known(this.exchange()) ? undefined : last?.exchange ?? undefined;
      said = exchange ? `Ahora no se puede consultar: es el que usasteis el ${shortDay(last!.date)}.` : known(this.exchange()) ? 'Ahora no se puede consultar el del día.' : `${(e as Error).message.replace(/\. .*/, '')}. Escribe aquí el cambio.`;
    }
    if (n !== this.asked) return; this.looking.set(false); this.said.set(said); if (!exchange) return; this.one.set(quoteOf(exchange, this.home()).one); this.changed.emit({ exchange, typed: false });
  }
  bad(field: 'rate' | 'whole') { const t = this.typing(); return t?.field === field && t.bad ? 'true' : null; }
  typeRate(text: string) {
    const t = text.trim().replace(',', '.'), value = /^\d{1,9}(\.\d{0,6})?$/.test(t) ? Number(t) : 0; this.typing.set({ field: 'rate', text, bad: !value });
    if (value) this.changed.emit({ exchange: fromQuote({ one: this.one(), other: this.other(), value }, this.home()), typed: true });
  }
  typeWhole(text: string) { const to = readAmount(text, decimalsOf(this.home())); this.typing.set({ field: 'whole', text, bad: !to }); if (to) this.changed.emit({ exchange: { currency: this.coin(), from: this.total(), to }, typed: true }); }
}
