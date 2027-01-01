import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, input, OnInit, signal, untracked, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { applyToExpense } from '@core/application/apply';
import type { ExpenseCommand } from '@core/application/contract';
import type { ExpenseRecord } from '@core/application/ports';
import { breakdown, extraName, inGroup, isTicket, type Extra, type Item } from '@core/domain/expense';
import { joinWeight, weightsFor } from '@core/domain/group';
import { decimalsOf, money } from '@core/domain/money';
import { lineName, parseLine, type ParsedLine } from '@core/domain/receipt';
import { coinOf, plain } from '../core/amount';
import { get, newId, origin, type LiveOrder } from '../core/api';
import { Data } from '../core/data';
import { missing, whoPaid } from '../core/describe';
import { Here } from '../core/here';
import { Live } from '../core/live';
import { canShare, copy, share } from '../core/share';
import { Toast } from '../core/toast';
import { IDLE, Usage, type Track } from '../core/usage';
import { dayName } from '../core/when';
import { ExtraEditor } from '../ui/extra-editor';
import { Tour } from '../tour/tour';
import { Archived } from '../ui/archived';
import { Icon } from '../ui/icon';
import { LineEditor } from '../ui/line-editor';
import { PasteLines } from '../ui/paste-lines';
import { Sheet } from '../ui/sheet';
import { Topbar } from '../ui/topbar';
import { Totals } from '../ui/totals';
import { Dock } from '../ui/dock';

/** Un ticket. Tocar una línea es apuntarse o quitarse; todo lo demás está a un toque más. */
@Component({
  selector: 'page-ticket', imports: [Archived, Dock, RouterLink, ExtraEditor, Icon, LineEditor, PasteLines, Sheet, Topbar, Totals], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (ticket(); as e) { <ui-topbar [back]="'/g/' + group()" [heading]="e.title"><button class="btn ghost icon" type="button" (click)="invite()" aria-label="Compartir el ticket"><ui-icon name="share"/></button><a class="btn ghost icon" [routerLink]="['/g', group(), 'gasto', e.id]" aria-label="Nombre, fecha y quién pagó"><ui-icon name="edit"/></a></ui-topbar>
    <main class="page"><ui-archived/><section class="head"><p><b class="num big">{{ cash(goal()) }}</b>&ngsp;<span class="muted">@if (abroad(); as r) { {{ cashHome(r.total) }} · }{{ who() }} · {{ day() }}</span></p>
        <div class="track" aria-hidden="true"><i [style.width.%]="progress()"></i></div><p role="status" [class.miss]="gaps().length">{{ gaps().length ? gaps().join(' · ') : e.items.length ? 'Todo repartido' : 'Añade las líneas del ticket' }}</p><p class="small muted seen">{{ seen() }}</p></section>
      @if (rows().length || e.extras.length) { <ul class="panel lines" aria-label="Líneas del ticket">@for (r of rows(); track r.item.id) { <li [class.fresh]="live.recent().has(r.item.id)"><button class="line" type="button" [attr.aria-pressed]="r.mine" [disabled]="data.closed()" (click)="toggle(r.item)"><span class="tick" aria-hidden="true">@if (r.mine) { <ui-icon name="check"/> }</span><span class="grow"><b>{{ r.item.name }}</b><span class="small" [class.miss]="!r.item.shares.length" [class.muted]="r.item.shares.length">{{ r.people }}</span></span><span class="r"><b class="num">{{ r.amount }}</b><span class="small muted">{{ r.part }}</span></span></button>@if (!data.closed()) { <button class="btn ghost icon" type="button" (click)="open(r.item)" [attr.aria-label]="'Opciones de ' + r.item.name"><ui-icon name="next"/></button> }</li> }
        @for (x of extras(); track x.extra.id) { <li><span class="line still"><span class="tick" aria-hidden="true"></span><span class="grow"><b>{{ x.name }}</b><span class="small muted">{{ x.how }}</span></span><span class="r"><b class="num">{{ x.amount }}</b><span class="small muted">{{ x.part }}</span></span></span>@if (!data.closed()) { <button class="btn ghost icon" type="button" (click)="openExtra(x.extra)" [attr.aria-label]="'Opciones de ' + x.name"><ui-icon name="next"/></button> }</li> }</ul> }
      @if (!data.closed()) { @if (empty(); as n) { <button class="btn" type="button" (click)="everyone(n)"><ui-icon name="users"/>Entre todos: {{ n === 1 ? 'la línea sin nadie' : 'las ' + n + ' sin nadie' }}</button> }
      <form class="panel" (submit)="$event.preventDefault(); add()" aria-label="Añadir una línea"><div class="new"><input #what class="input" [value]="name()" (input)="name.set($any($event.target).value)" (keydown.enter)="next($event)" (paste)="pasted($event)" maxlength="120" placeholder="3 cañas" aria-label="Qué es" autocomplete="off" enterkeyhint="next"><input #price class="input num" [value]="amount()" (input)="amount.set($any($event.target).value)" maxlength="12" [placeholder]="plain(750 * 10 ** (decimals() ? decimals() - 2 : 0), decimals())" aria-label="Importe de la línea" inputmode="decimal" autocomplete="off" enterkeyhint="done"><button class="btn primary icon" aria-label="Añadir línea"><ui-icon name="plus"/></button></div>
        @if (error()) { <p class="error" role="alert">{{ error() }}</p> }@if (lack() > 0 && e.items.length) { <button class="btn ghost" type="button" (click)="rest()">Añadir lo que falta: {{ cash(lack()) }}</button> }</form>
      <div class="acts"><button class="btn" type="button" (click)="paste('')">Pegar ticket</button><button class="btn" type="button" data-tour="propina" (click)="openExtra(null)">Propina o descuento</button>@if (e.items.length) { <button class="btn ghost" type="button" (click)="simplify()">Dejarlo en un solo importe</button> }</div> }<a class="btn ghost" [routerLink]="['/g', group(), 'historial']" [queryParams]="{ gasto: e.id }">Ver historial</a></main>
    <footer uiDock><div><output aria-live="polite">Te tocan <b class="num">{{ mine() }}</b>@if (abroad(); as r) {&ngsp;<span class="muted">{{ cash(result().shares.get(me() ?? '') ?? 0) }}</span>}</output><button class="btn" type="button" (click)="trip.tap('totals'); totals.open()">Ver a todos</button></div></footer>
    <ui-sheet #totals heading="Lo de cada uno"><ui-totals [expense]="e" [result]="result()" [members]="members()" [me]="me()" [currency]="currency()" [also]="abroad()" [home]="home()"/></ui-sheet>
    <ui-sheet #sheet [heading]="line()?.name ?? ''" (closed)="line.set(null)">@if (line(); as i) { <ui-line [item]="i" [expense]="e.id" [members]="people()" [weights]="weights()" [currency]="currency()" (orders)="sheet.close(); send($event)" (cutting)="sheet.close(); data.say($event, 'Separado en unidades')" (removing)="sheet.close(); data.say($event, 'Línea borrada')"/> }</ui-sheet>
    <ui-sheet #more heading="Propina, impuesto o descuento" (closed)="extraOpen.set(false)">@if (extraOpen()) { <ui-extra [extra]="extra()" [base]="base()" [weights]="weights()" [currency]="currency()" (saved)="more.close(); data.tap({ type: 'extra.set', expense: e.id, extra: $event })" (removed)="more.close(); data.say({ type: 'extra.remove', expense: e.id, extra: $event }, 'Quitado')"/> }</ui-sheet>
    <ui-sheet #bulk heading="Pegar ticket"><ui-paste [start]="clip()" [currency]="currency()" (lines)="bulk.close(); addAll($event)"/></ui-sheet> }`,
  styles: `.page{padding-bottom:8rem} .seen{min-height:1.3rem} .fresh{animation:fresh 1.6s ease-out} @keyframes fresh{from{background:var(--raised)}} .head{display:grid;gap:.5rem} .big{font-size:1.9rem} .miss{color:var(--warn);font-weight:600} .track{height:10px;border-radius:99px;background:var(--line);overflow:hidden} .track i{display:block;height:100%;border-radius:99px;background:var(--accent);transition:width .2s}
    .lines{list-style:none;padding:.2rem .4rem .2rem .2rem;gap:0} li{display:flex;align-items:center} li+li{border-top:1px solid var(--line)} .line{flex:1;min-width:0;display:flex;align-items:center;gap:.8rem;min-height:64px;padding:.6rem .4rem .6rem .8rem;border:0;background:none;text-align:left;border-radius:14px} button.line:active{background:var(--raised)} .line .grow,.line .r{display:grid;overflow-wrap:anywhere} .line .r{text-align:right;flex:none;max-width:45%} .tick{width:28px;height:28px;border-radius:50%;border:2px solid var(--line);display:grid;place-items:center;flex:none;font-size:.85rem} [aria-pressed=true] .tick{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)} .still .tick{visibility:hidden}
    .new{display:flex;flex-wrap:wrap;gap:.6rem} .new .input{flex:3 1 8rem;width:auto;min-width:0} .new .num{flex:1 1 5rem;text-align:right} .new .btn{color:var(--accent-ink)} .acts{display:flex;flex-wrap:wrap;gap:.6rem} .acts .btn{flex:1 1 auto}
    footer{position:fixed;inset:auto 0 0;background:var(--surface);border-top:1px solid var(--line);padding:.6rem 1rem calc(.6rem + var(--bottom))} footer div{max-width:688px;margin:0 auto;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.3rem 1rem} footer output{font-size:1.1rem} footer b{font-size:1.35rem}`,
})
export class TicketPage implements OnInit {
  private readonly usage = inject(Usage); private readonly tour = inject(Tour); private readonly ref = inject(DestroyRef); trip: Track<'ticket'> = IDLE;
  /** Lo que se toca practicando en el tutorial: se ve cómo quedaría, pero no se envía. */ private readonly trial = signal<LiveOrder[]>([]); private practice = false;
  readonly data = inject(Data); readonly live = inject(Live); private readonly here = inject(Here); private readonly router = inject(Router); private readonly toast = inject(Toast);
  readonly group = input.required<string>(); readonly expense = input.required<string>();
  private readonly what = viewChild<ElementRef<HTMLInputElement>>('what'); private readonly price = viewChild<ElementRef<HTMLInputElement>>('price'); private readonly sheet = viewChild<Sheet>('sheet'); private readonly more = viewChild<Sheet>('more'); private readonly bulk = viewChild<Sheet>('bulk');
  readonly me = computed(() => this.here.lobby()?.me ?? null); readonly home = computed(() => this.data.group()!.currency); /** La del ticket: en ella van las líneas. */ readonly currency = computed(() => coinOf(this.ticket(), this.home())); readonly decimals = computed(() => decimalsOf(this.currency())); readonly plain = plain; readonly cash = (c: number) => money(c, this.currency()); readonly cashHome = (c: number) => money(c, this.home());
  readonly ticket = computed(() => { const e = this.data.expense(this.expense()); return e && !e.deleted && isTicket(e) ? this.tried(e) : null; });
  readonly result = computed(() => breakdown(this.ticket()!)); /** Si se pagó en otra moneda, lo mismo en la del grupo. */ readonly abroad = computed(() => { const e = this.ticket()!; return e.exchange ? breakdown(inGroup(e)) : null; }); readonly weights = computed(() => weightsFor(this.data.group()!, this.ticket()!.weights)); readonly members = computed(() => this.data.group()!.members);
  /** Quienes participan ahora y quienes ya estaban apuntados a la línea abierta. */ readonly people = computed(() => this.members().filter((m) => m.active || this.line()?.shares.some((s) => s.member === m.id)));
  private readonly name$ = (id: string) => this.data.members().get(id)?.name ?? 'Alguien';
  readonly who = computed(() => whoPaid(this.ticket()!, this.me(), this.name$)); readonly day = computed(() => dayName(this.ticket()!.date).toLowerCase()); readonly mine = computed(() => this.cashHome((this.abroad() ?? this.result()).shares.get(this.me() ?? '') ?? 0));
  /** Lo pagado o, si las líneas suman más, lo que suman. */ readonly goal = computed(() => Math.max(this.result().paid, this.result().total)); readonly lack = computed(() => this.result().paid - this.result().total); readonly gaps = computed(() => missing(this.result(), this.cash));
  readonly progress = computed(() => { const b = this.result(), g = this.goal(); return g > 0 ? Math.max(0, Math.min(100, ((b.total - b.unassigned) / g) * 100)) : 0; }); readonly base = computed(() => this.ticket()!.items.reduce((a, i) => a + i.amount, 0)); readonly empty = computed(() => this.ticket()!.items.filter((i) => !i.shares.length).length);
  /** Quién más lo tiene abierto. Su hueco está siempre: al llegar alguien, las líneas no se mueven bajo el dedo. */
  readonly seen = computed(() => { const l = this.live.others().map(this.name$); return l.length ? `${new Intl.ListFormat('es').format(l.length > 3 ? [...l.slice(0, 2), `${l.length - 2} más`] : l)} también lo ${l.length > 1 ? 'están' : 'está'} mirando` : ''; });
  readonly rows = computed(() => { const b = this.result(), me = this.me() ?? ''; return this.ticket()!.items.map((item) => { const p = b.items.get(item.id)!, mine = p.shares.has(me); return { item, mine, amount: this.cash(item.amount), part: mine && item.shares.length > 1 ? `tú ${this.cash(p.shares.get(me)!)}` : '', people: this.names(item) + (item.shares.length && p.unassigned ? ` · ${this.cash(p.unassigned)} sin asignar` : '') }; }); });
  readonly extras = computed(() => { const b = this.result(), me = this.me() ?? ''; return this.ticket()!.extras.map((extra) => { const v = b.extras.get(extra.id)!.shares.get(me); return { extra, name: extraName(extra.kind), amount: this.cash(extra.kind === 'discount' ? -extra.amount : extra.amount), how: extra.shares ? 'entre todos' : 'según lo que toma cada uno', part: v ? `tú ${this.cash(v)}` : '' }; }); });
  readonly line = signal<Item | null>(null); readonly extra = signal<Extra | null>(null); readonly extraOpen = signal(false); readonly clip = signal(''); readonly name = signal(''); readonly amount = signal(''); readonly error = signal('');
  constructor() { this.ref.onDestroy(() => this.trip.end()); effect(() => { const on = this.tour.id() === 'ticket'; untracked(() => { if (on) { this.practice = true; this.trip.drop(); this.trip = IDLE; } else if (this.practice) { this.practice = false; this.trial.set([]); this.measure(); } }); }); effect(() => { if (this.ticket()) return; const e = this.data.expense(this.expense()); untracked(() => { if (e?.deleted) this.toast.show(`«${e.title}» está borrado`); void this.router.navigate(e && !e.deleted ? ['/g', this.group(), 'gasto', e.id] : ['/g', this.group()], { replaceUrl: true }); }); }); }

  ngOnInit() { const lines = !!this.ticket()?.items.length; this.measure(); this.tour.at('ticket', this.ref, () => lines && !this.data.closed()); }
  private tried(e: ExpenseRecord) { try { return this.trial().reduce((x, o) => applyToExpense(x, { id: '', ...o } as ExpenseCommand, this.data.group()!), e); } catch { return e; } } // otra persona puede haber borrado la línea
  private measure() { if (this.ticket()) this.trip = this.usage.start('ticket', (touched) => (!touched ? 'looked' : !this.ticket() || (this.ticket()!.items.length && !this.gaps().length) ? 'settled' : 'pending')); }

  /** «tú y Luis», «Todos», «Ana, tú y 3 más». Con importe fijo, se dice. */
  private names(i: Item): string {
    if (!i.shares.length) return 'nadie todavía'; const active = this.members().filter((m) => m.active), fixed = i.shares.some((s) => s.mode === 'fixed');
    if (!fixed && active.length > 2 && active.every((m) => i.shares.some((s) => s.member === m.id))) return 'todos';
    const l = this.members().flatMap((m) => i.shares.filter((s) => s.member === m.id)).map((s) => (s.member === this.me() ? 'tú' : this.name$(s.member)) + (s.mode === 'fixed' ? ` (${this.cash(s.value)})` : '')), head = l.length > 4 ? l.slice(0, 3) : l.slice(0, -1);
    return l.length === 1 ? l[0]! : `${head.join(', ')} y ${l.length > 4 ? `${l.length - 3} más` : l.at(-1)}`;
  }
  toggle(i: Item) {
    const member = this.me()!, s = i.shares.find((x) => x.member === member), at = { expense: this.expense(), item: i.id, member }; if (this.tour.id()) return this.trial.update((l) => [...l, { type: s ? 'item.leave' : 'item.join', ...at }]); this.trip.tap(s ? 'leave' : 'join'); if (!s) return this.data.tap({ type: 'item.join', ...at });
    // Si tenía algo puesto a mano, quitarse lo pierde: se ofrece deshacer.
    const order: LiveOrder = { type: 'item.leave', ...at }; return s.mode === 'fixed' || s.value !== joinWeight(this.weights(), member) ? this.data.say(order, `Ya no estás en ${i.name}`) : this.data.tap(order);
  }
  open(i: Item) { this.trip.tap('options'); this.line.set(i); this.sheet()!.open(); }
  openExtra(x: Extra | null) { this.trip.tap('extra'); this.extra.set(x); this.extraOpen.set(true); this.more()!.open(); }
  paste(text: string) { this.trip.tap('paste'); this.clip.set(text); this.bulk()!.open(); }
  async send(l: LiveOrder[]) { await this.toast.try(() => Promise.all(l.map((o) => this.data.order(o)))); }
  everyone(n: number) { this.trip.tap('everyone'); return this.data.say({ type: 'expense.everyone', expense: this.expense() }, n === 1 ? 'Línea repartida entre todos' : `${n} líneas repartidas entre todos`); }
  /** Intro en el nombre: si ya lleva el importe se añade; si no, pasa al importe. */
  next(e: Event) { if (!this.amount().trim() && parseLine(this.name(), this.decimals())) return; e.preventDefault(); if (this.amount().trim()) this.add(); else this.price()!.nativeElement.focus(); }
  pasted(e: ClipboardEvent) { const t = e.clipboardData?.getData('text') ?? ''; if (!t.trim().includes('\n')) return; e.preventDefault(); this.paste(t.trim()); }
  add() {
    this.trip.tap('line');
    const l = parseLine(this.amount().trim() ? `${this.name()} ${this.amount().trim().replace(/,$/, '')}` : this.name(), this.decimals()); if (!l) { this.trip.error('line'); this.error.set('Escribe qué es y cuánto cuesta, como «3 cañas» y 7,50'); return; }
    const what = this.what()!.nativeElement; this.error.set(''); this.name.set(''); this.amount.set('');
    what.value = this.price()!.nativeElement.value = ''; what.focus(); // ya mismo: quien escribe rápido empieza la siguiente antes de que se redibuje
    void this.data.tap({ type: 'item.add', expense: this.expense(), items: [this.fresh(l)] });
  }
  private fresh(l: ParsedLine) { return { id: newId(), name: lineName(l), amount: l.amount, shares: [] }; }
  addAll(l: ParsedLine[]) { return this.data.say({ type: 'item.add', expense: this.expense(), items: l.map((x) => this.fresh(x)) }, l.length === 1 ? 'Línea añadida' : `${l.length} líneas añadidas`); }
  rest() { this.amount.set(plain(this.lack(), this.decimals())); this.name.set('Resto'); this.add(); }
  simplify() { this.trip.tap('simplify'); return this.data.say({ type: 'expense.simplify', expense: this.expense(), item: newId() }, 'Ahora es un solo importe'); }
  /** Quien lo recibe llega a este ticket: contraseña, quién es y a tocar. */
  async invite() {
    this.trip.tap('share');
    await this.toast.try(async () => {
      const { password } = await get<{ password: string }>(`/groups/${this.group()}/invitation`), text = `Apúntate a lo tuyo en «${this.ticket()!.title}»:\n${origin()}/g/${this.group()}/ticket/${this.expense()}\nContraseña: ${password}`;
      if (canShare) await share(text); else { await copy(text); this.toast.show('Mensaje copiado: pégalo donde quieras'); }
    });
  }
}
