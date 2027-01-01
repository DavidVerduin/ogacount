import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, input, OnInit, signal, untracked, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { applyToExpense, applyToGroup, createExpense } from '@core/application/apply';
import type { ExpenseRecord } from '@core/application/ports';
import { CATEGORIES, CATEGORY_IDS, categorizer, type Category } from '@core/domain/category';
import { evaluate, hasOperation, press, toExpr } from '@core/domain/calc';
import { quoteText } from '@core/domain/exchange';
import { breakdown, checkExpense, inGroup, isTicket, restate, totalOf } from '@core/domain/expense';
import { shift } from '@core/domain/dates';
import { checkGroup, weightsFor, weightsOf } from '@core/domain/group';
import { decimalsOf, money } from '@core/domain/money';
import { everyName, firstAt, occurrence, upcoming, type Every, type Repeat, type Rule } from '@core/domain/repeat';
import { RuleError } from '@core/domain/rule';
import { everyone } from '@core/domain/split';
import { coinOf, readAmount } from '../core/amount';
import { newId, type Order } from '../core/api';
import { Data } from '../core/data';
import { cadence, whoPaid, whoPays } from '../core/describe';
import { draftOf, readDraft, recast, writeDraft, type Draft } from '../core/draft';
import { Here } from '../core/here';
import { IDLE, Usage, type Track } from '../core/usage';
import { shortDay, today } from '../core/when';
import { Tour } from '../tour/tour';
import { Archived } from '../ui/archived';
import { CurrencyEditor, known, unknown } from '../ui/currency-editor';
import { Icon } from '../ui/icon';
import { Keypad } from '../ui/keypad';
import { paidBy, PayersEditor } from '../ui/payers-editor';
import { SharesEditor } from '../ui/shares-editor';
import { Sheet } from '../ui/sheet';
import { Topbar } from '../ui/topbar';

type Changes = Extract<Order, { type: 'expense.edit' }>['changes'];
const EVERY = ['week', 'month', 'year'] as const, capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);
const key = (l: readonly object[]) => JSON.stringify(l.map((x) => JSON.stringify(Object.entries(x).sort())).sort());

/** Apuntar o modificar un gasto, o uno que se repite. Con el importe y el nombre basta: pagas tú, hoy y entre todos. */
@Component({
  selector: 'page-expense', imports: [Archived, CurrencyEditor, RouterLink, Icon, Keypad, PayersEditor, SharesEditor, Sheet, Topbar], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (draft(); as d) { <ui-topbar [back]="home().join('/')" [heading]="data.closed() ? 'Gasto' : rule() ? 'Gasto que se repite' : old() ? 'Modificar gasto' : 'Gasto nuevo'">@if (rule()) { <button class="btn ghost icon" type="button" (click)="stop()" aria-label="Dejar de repetir"><ui-icon name="trash"/></button> }@if (!data.closed() && old(); as o) { <a class="btn ghost icon" [routerLink]="['/g', group(), 'gasto', 'nuevo']" [queryParams]="{ copia: o.id }" aria-label="Duplicar"><ui-icon name="copy"/></a><button class="btn ghost icon" type="button" (click)="remove()" aria-label="Borrar"><ui-icon name="trash"/></button> }</ui-topbar>
    <main data-toasts="top"><form (submit)="$event.preventDefault(); save()"><ui-archived/><fieldset class="all" [disabled]="data.closed()">
      @if (restored()) { <p class="note" role="status"><span class="grow">Sigues donde lo dejaste.</span><button class="btn ghost" type="button" (click)="reset()">Empezar de cero</button></p> }
      <div class="sum"><output class="amount num" [class.empty]="!d.amount" aria-live="polite" aria-label="Importe"><span>{{ d.amount || '0' }}</span>@if (op()) { <small>= {{ total() === null ? 'no válido' : cash(total()!) }}</small> } @else { <small [class.sr]="!fixed()">{{ symbol(currency()) }}</small> }</output>
        @if (!fixed()) { <button class="btn ghost coin" type="button" (click)="money()"><span class="sr">Moneda: </span>{{ symbol(currency()) }}<ui-icon name="down"/></button>@if (swap(); as c) { <button class="btn swap" type="button" (click)="trip.tap('currency'); coin(c)"><span class="sr">Apuntarlo en </span>{{ symbol(c) }}</button> } }
        @if (d.exchange) { <p class="small rate" role="status">{{ inHome() || (coins.looking() ? 'Buscando el cambio…' : 'Falta a cuánto está el cambio') }}</p> }</div>
      <input #title class="input" [value]="d.title" (input)="set({ title: $any($event.target).value })" (change)="trip.field('title', !$any($event.target).value)" maxlength="80" placeholder="¿Qué has pagado?" aria-label="Nombre" autocomplete="off" enterkeyhint="done">
      <div class="opts"><button class="btn" type="button" (click)="trip.tap('payer'); paying.open()"><span class="sr">Quién ha pagado: </span><span class="ell">{{ payer() }}</span><ui-icon name="down"/></button><label><span class="sr">{{ d.every ? 'Desde el día' : 'Fecha' }}</span><input class="input" type="date" [value]="d.date" (change)="setDate($any($event.target))"></label></div>
      @if (ticket()) { <a class="btn" [routerLink]="home()">Ver las {{ record().items.length }} líneas</a> } @else { <button class="btn split" type="button" (click)="trip.tap('shares'); sharing.open()"><span class="sr">Cómo se reparte: </span><span class="ell grow">{{ split() }}</span><b class="num">{{ mine() }}</b><ui-icon name="down"/></button>
        @if (!data.closed()) { <div class="opts">@if (!old() && !d.exchange) { <label data-tour="repite"><span class="sr">Cada cuánto se repite</span><select class="input" (change)="repeats($any($event.target).value)">@for (o of choices(); track o[0]) { <option [value]="o[0]" [selected]="o[0] === (d.every ?? '')">{{ o[1] }}</option> }</select></label> } @else if (source(); as r) { <a class="btn" [routerLink]="['/g', group(), 'repetido', r.id]"><ui-icon name="repeat"/><span class="ell"><span class="sr">Se repite </span>{{ everyOf(r) }}</span></a> }
          @if (d.every) { <p class="when small" role="status">{{ when() }}</p> } @else { <button class="btn ghost" type="button" data-tour="lineas" (click)="toTicket()" [disabled]="busy()">Repartir por líneas</button> }</div> } }
      @if (preview().length) { <p class="who small" aria-label="Cómo queda">@for (p of preview(); track p.name) { <span>{{ p.name }} <b class="num">{{ p.amount }}</b></span> }</p> }
      <div class="opts">@if (!data.closed() || d.note) { <input class="input" [value]="d.note" (input)="set({ note: $any($event.target).value })" (change)="trip.field('note', !$any($event.target).value)" maxlength="500" placeholder="Añadir nota" aria-label="Nota" autocomplete="off" enterkeyhint="done"> }
        @if (!rule() && !d.every) { <label data-tour="categoria"><span class="sr">Categoría</span><select class="input" (change)="sort($any($event.target).value)">@if (!category()) { <option value="" selected disabled>Categoría</option> }@for (c of categories; track c[0]) { <option [value]="c[0]" [selected]="c[0] === category()">{{ c[1] }}</option> }</select></label> }</div>
      @if (tried() && problem()) { <p class="error" role="alert">{{ problem() }}</p> }
      @if (!data.closed()) { @if (!ticket()) { <ui-keypad (key)="press($event)" (enter)="save()"/> }<button class="btn primary save" [disabled]="busy()">{{ old() || rule() ? 'Guardar cambios' : 'Guardar' }}</button> }</fieldset>@if (rule(); as r) { <button class="btn ghost" type="button" (click)="pause(r)">{{ r.paused ? 'Reanudar' : 'Pausar' }}</button> }@if (old(); as o) { <a class="btn ghost" [routerLink]="['/g', group(), 'historial']" [queryParams]="{ gasto: o.id }">Ver historial</a> }</form></main>
    <ui-sheet #paying heading="¿Quién ha pagado?" (closed)="paid()"><ui-payers [members]="people()" [me]="me()" [total]="total() ?? 0" [currency]="currency()" [payers]="d.payers" (payersChange)="set({ payers: $event })" (done)="paying.close()"/></ui-sheet>
    <ui-sheet #sharing heading="¿Entre quién?"><ui-shares [members]="people()" [weights]="weights()" [portion]="portion()" [total]="total() ?? 0" [currency]="currency()" [shares]="d.shares" (sharesChange)="set({ shares: $event })"/><button class="btn primary" type="button" (click)="sharing.close()">Listo</button></ui-sheet>
    <ui-sheet #coinage heading="Moneda"><ui-currency #coins [group]="group()" [home]="home$()" [date]="d.date" [total]="total() ?? 0" [recent]="recent()" [exchange]="d.exchange ?? null" [typed]="!!d.typed" (picked)="coin($event)" (changed)="set($event)"/><button class="btn primary" type="button" (click)="coinage.close()">Listo</button></ui-sheet>
    <ui-sheet #mismatch heading="Los pagos no cuadran"><p>{{ gap() }}</p><button class="btn primary" type="button" (click)="mismatch.close(); paying.open()">Revisar quién ha pagado</button><button class="btn" type="button" (click)="usePaid(); mismatch.close(); save()">El gasto es de {{ cash(paidSum()) }}</button></ui-sheet> }`,
  styles: `main{max-width:560px;margin:0 auto;padding:.2rem 1rem calc(1rem + var(--bottom))} form{display:grid;grid-template-columns:minmax(0,1fr);gap:.6rem} .amount{display:flex;flex-wrap:wrap;gap:0 .5rem;justify-content:center;align-items:baseline;font-size:clamp(2.4rem,12vw,3.4rem);min-height:1.4em;overflow-wrap:anywhere;text-align:center} .amount small{font-size:.5em} .amount.empty{color:var(--muted)} .sum{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:0 .3rem} .sum .amount{min-width:0} .coin{font-size:1.4rem;padding:.2rem .5rem} .swap{min-width:48px;padding:.2rem .9rem;border-radius:99px} .rate{flex:1 0 100%;text-align:center;color:var(--muted)}
    .opts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(9rem,100%),1fr));gap:.6rem} .opts .btn{width:100%;min-width:0} .split{text-align:left} .opts ui-icon,.split ui-icon{color:var(--muted)} .split .num{white-space:nowrap} .when{align-self:center;color:var(--muted);padding:0 .2rem} .who{display:flex;flex-wrap:wrap;gap:.1rem 1rem;color:var(--muted);padding:0 .2rem} .note{display:flex;flex-wrap:wrap;align-items:center;background:var(--raised);box-shadow:var(--edge);border-radius:14px;padding-left:1rem} .save{min-height:52px} fieldset:disabled :is(.btn,.input){background:none;border-style:dashed} fieldset:disabled ui-icon{display:none}
    @media(min-width:960px){main{max-width:480px}}`,
})
export class ExpensePage implements OnInit {
  readonly data = inject(Data); private readonly router = inject(Router); private readonly here = inject(Here); private readonly usage = inject(Usage); private readonly tour = inject(Tour); private readonly ref = inject(DestroyRef); trip: Track<'expense'> = IDLE;
  readonly group = input.required<string>(); readonly expense = input<string>(); /** Gasto que se duplica. */ readonly copia = input<string>(); /** Lo que se repite y se va a cambiar. */ readonly repeat = input<string>(); /** Cada cuánto se propone que se repita. */ readonly repite = input<string>();
  private readonly titleBox = viewChild<ElementRef<HTMLInputElement>>('title'); private readonly mismatch = viewChild<Sheet>('mismatch'); private readonly coinage = viewChild<Sheet>('coinage');
  readonly draft = signal<Draft | null>(null); readonly old = signal<ExpenseRecord | null>(null); readonly rule = signal<Repeat | null>(null); readonly restored = signal(false); readonly tried = signal(false); readonly busy = signal(false);
  private start!: Draft; private readonly id = newId(); private readonly item = newId(); /** La primera cifra sustituye al importe que había, como en una calculadora. */ private fresh = false; private done = false; /** Lo que había antes de practicar en el tutorial. */ private before: Draft | null = null;

  readonly me = computed(() => this.here.lobby()?.me ?? null); /** La del grupo. */ readonly home$ = computed(() => this.data.group()!.currency); /** La del gasto. */ readonly currency = computed(() => coinOf(this.draft(), this.home$())); readonly decimals = computed(() => decimalsOf(this.currency()));
  readonly cash = (c: number) => money(c, this.currency()); readonly symbol = (c: string) => money(0, c).replace(/[\d.,\s\u202f]/g, ''); readonly cashHome = (c: number) => money(c, this.home$());
  /** La moneda no se cambia: el grupo está archivado, o es algo que se repite. */ readonly fixed = computed(() => this.data.closed() || !!this.rule() || !!this.draft()!.every);
  /** Otras monedas del grupo, de la última que se usó a la primera. */ readonly recent = computed(() => [...new Set(this.data.expenses().filter((e) => e.exchange).sort((a, b) => b.createdAt - a.createdAt).map((e) => e.exchange!.currency))]);
  /** De viaje casi todo va en la misma: se cambia con un toque. */ readonly swap = computed(() => (this.old() ? undefined : this.draft()!.exchange ? this.home$() : this.recent()[0]));
  readonly ticket = computed(() => { const o = this.old(); return !!o && isTicket(o); });
  /** De dónde se viene y a dónde se vuelve. */ readonly home = computed(() => ['/g', this.group(), ...(this.repeat() ? ['repetidos'] : this.ticket() ? ['ticket', this.expense()!] : [])]);
  readonly op = computed(() => hasOperation(this.draft()!.amount)); readonly total = computed(() => (this.ticket() ? totalOf(this.base()!) : evaluate(this.draft()!.amount, this.decimals())));
  /** El gasto guardado, en la moneda elegida ahora. */ readonly base = computed(() => { const o = this.old(), x = this.draft()!.exchange ?? null; return !o || key([x ?? {}]) === key([o.exchange ?? {}]) ? o : restate(o, this.home$(), x); });
  readonly weights = computed(() => { const g = this.data.group()!, o = this.old(); return weightsFor(g, o?.weights ?? weightsOf(g)); });
  /** Quienes participan ahora y quienes ya estaban en este gasto. */
  readonly people = computed(() => { const o = this.old(), there = new Set(o ? [...o.payers.map((p) => p.member), ...o.items.flatMap((i) => i.shares.map((s) => s.member))] : []); return this.data.group()!.members.filter((m) => m.active || there.has(m.id)); });
  /** El gasto tal como quedaría. Lo calculan las mismas funciones que usa el servidor al guardar. */
  readonly record = computed<ExpenseRecord>(() => { const o = this.old(), g = this.data.group()!; return o ? applyToExpense(o, { id: '', ...this.edit(o) }, g) : createExpense({ id: '', ...this.creation() }, g, 0); });
  readonly result = computed(() => breakdown(this.record())); /** Lo mismo, en la moneda del grupo. Sin saber el cambio no se puede decir. */ readonly settled = computed(() => { const e = this.record(); return !e.exchange ? this.result() : known(e.exchange) ? breakdown(inGroup(e)) : null; });
  readonly inHome = computed(() => { const x = this.draft()!.exchange, r = this.settled(); return x && r ? `${r.total ? `Son ${this.cashHome(r.total)} · ` : ''}${quoteText(x, this.home$())}` : ''; }); readonly portion = computed(() => this.result().items.get(this.record().items[0]?.id ?? '') ?? { shares: new Map<string, number>(), unassigned: 0 });
  readonly choices = computed(() => [...(this.rule() ? [] : [['', 'No se repite']]), ...EVERY.map((e) => [e, capital(everyName(e))])]);
  readonly categories = CATEGORY_IDS.map((c) => [c, CATEGORIES[c]] as const); private readonly guess = computed(() => categorizer(this.data.expenses())); /** La elegida o la que sugiere el nombre. Sin nombre aún no hay ninguna. */ readonly category = computed(() => { const d = this.draft()!; return d.category ?? (d.title.trim() ? this.guess()({ title: d.title }) : null); });
  /** De dónde salió este gasto, si sigue repitiéndose. */ readonly source = computed(() => { const id = this.old()?.repeat; return this.data.group()!.repeats?.find((r) => r.id === id && r.next !== null); }); readonly everyOf = (r: Repeat) => capital(everyName(r.every));
  /** Lo que se va a enviar. Si se cambia algo a partir de otra de las veces que tocaba, la de antes sigue igual hasta ese día. */
  readonly plan = computed((): Extract<Order, { type: 'repeat.set' }> => {
    const d = this.draft()!, r = this.rule(), every = d.every || 'month', shares = key(d.shares) === key(everyone(this.weights())) ? null : d.shares, x = { title: d.title.trim(), note: d.note.trim(), every, payers: this.payers(), amount: this.total() ?? 0, shares };
    if (!r) return { type: 'repeat.set', repeat: { id: this.id, from: d.date, ...x } };
    const split = !r.paused && every === r.every && d.date > r.next! && firstAt({ ...r, until: null }, d.date) === d.date && this.changed({ ...d, date: this.start.date });
    return split ? { type: 'repeat.set', repeat: { id: this.id, from: d.date, until: r.until, ...x }, replaces: r.id } : { type: 'repeat.set', repeat: { id: r.id, from: d.date === r.next ? r.from : d.date, until: r.until, ...x } };
  });
  /** Qué pasará, con palabras. */
  readonly when = computed(() => {
    const { repeat: x, replaces } = this.plan(), r = this.rule(), days = cadence(x.every, x.from); if (r?.paused) return `${days}. Está en pausa`;
    if (replaces) return `${days}. Hasta entonces, como estaba`;
    if (r) { const next = upcoming({ ...x, paused: r.paused } as Rule, r, today()); return `${days}. Próximo: ${next ? shortDay(next) : 'ninguno'}`; }
    let n = 0; for (let at: string | null = x.from; at && at <= today() && n < 60; at = firstAt(x as Rule, shift(at, 1))) n++;
    return n > 1 ? `${days}. Ahora se apuntan ${n}` : days;
  });
  readonly name = (id: string) => this.data.members().get(id)?.name ?? 'Alguien';
  readonly payer = computed(() => (this.draft()!.every ? whoPays(this.record().payers, this.me(), this.name) : whoPaid(this.record(), this.me(), this.name)));
  readonly split = computed(() => {
    const l = this.draft()!.shares, all = everyone(this.weights());
    return key(l) === key(all) ? 'Entre todos' : !l.length ? 'Entre nadie' : l.length === 1 ? `Solo ${l[0]!.member === this.me() ? 'tú' : this.name(l[0]!.member)}` : l.some((s) => s.mode === 'fixed') ? 'Reparto a medida' : `Entre ${l.length} de ${this.people().length}`;
  });
  readonly mine = computed(() => { const v = (this.settled() ?? this.result()).shares.get(this.me() ?? ''); return !this.total() ? '' : v ? `Te tocan ${this.settled() ? this.cashHome(v) : this.cash(v)}` : 'No participas'; });
  /** En grupos grandes, el detalle está en el panel. */
  readonly preview = computed(() => { const s = this.settled()?.shares, l = this.people().filter((m) => s?.get(m.id)); return l.length > 1 && l.length <= 6 ? l.map((m) => ({ name: m.name, amount: this.cashHome(s!.get(m.id)!) })) : []; });
  readonly paidSum = computed(() => paidBy(this.draft()!.payers, this.decimals()));
  readonly gap = computed(() => { const t = this.total() ?? 0, p = this.paidSum(); return `Entre todos suman ${this.cash(p)} y el gasto es de ${this.cash(t)}: ${p < t ? 'faltan' : 'sobran'} ${this.cash(Math.abs(t - p))}.`; });
  readonly problem = computed(() => {
    const d = this.draft()!; if (this.total() === null) return 'El importe no es válido'; if (!this.total() && !this.ticket()) return 'Escribe el importe'; if (!d.title.trim()) return 'Ponle un nombre al gasto';
    if (d.payers.some((p) => readAmount(p.amount, this.decimals()) === null)) return 'Revisa lo que ha pagado cada uno'; if (!d.shares.length && !this.ticket()) return 'Elige entre quién se reparte';
    if (d.every) try { checkGroup(applyToGroup(this.data.group()!, { id: '', ...this.plan() }, today())); return ''; } catch (e) { return (e as Error).message; }
    try { checkExpense(this.record(), new Set(this.data.group()!.members.map((m) => m.id)), this.home$()); return ''; } catch (e) { if (e instanceof RuleError) return e.message; throw e; }
  });
  constructor() { effect(() => { const d = this.draft(); if (d) untracked(() => this.keep(d)); }); this.ref.onDestroy(() => this.trip.end('cancelled'));
    effect(() => { const on = this.tour.id() === 'gasto'; untracked(() => { if (on) { this.before = this.draft(); this.trip.drop(); this.trip = IDLE; } else if (this.before) { this.draft.set(this.before); this.before = null; this.measure(); } }); });
  }

  ngOnInit() {
    const rule = this.repeat() ? this.data.group()!.repeats?.find((r) => r.id === this.repeat() && r.next !== null) : undefined; if (this.repeat() && (!rule || this.data.closed())) { void this.router.navigate(this.home(), { replaceUrl: true }); return; }
    this.rule.set(rule ?? null); const id = this.expense(), o = id ? this.data.expense(id) : undefined;
    if (id && (!o || o.deleted)) { void this.router.navigate(['/g', this.group()], { replaceUrl: true }); return; }
    if (o?.kind === 'transfer') { void this.router.navigate(['/g', this.group(), 'saldos'], { queryParams: { pago: id }, replaceUrl: true }); return; }
    this.old.set(o ?? null); const copy = this.copia() ? this.data.expense(this.copia()!) : undefined; this.start = rule ? { ...draftOf({ ...occurrence(rule, rule.next!, weightsOf(this.data.group()!)), deleted: false, weights: [], createdAt: 0, seq: 0 }, this.home$()), every: rule.every } : o ? draftOf(o, this.home$()) : copy ? { ...draftOf(copy, this.home$()), date: today(), typed: false } : this.blank();
    const saved = copy ? null : readDraft(this.group(), this.slot(), o?.seq ?? 0); this.restored.set(!!saved); this.fresh = !!(o || copy || rule) && !saved; this.draft.set(saved ?? this.start);
    if (!o && !copy && !rule) { this.measure(); this.tour.at('gasto', this.ref, () => !saved && !this.data.closed()); }
  }
  private measure() { this.trip = this.usage.start('expense', () => 'abandoned'); }
  private blank(): Draft { const g = this.data.group()!; return { title: '', date: today(), note: '', amount: '', payers: [{ member: this.me() ?? g.members[0]!.id, amount: '' }], shares: everyone(weightsOf(g).map((w) => [w.member, w.weight] as const)), every: EVERY.find((e) => e === this.repite()) ?? '', exchange: null, typed: false, category: null }; }
  private slot() { return this.repeat() ?? this.expense() ?? 'nuevo'; }
  private changed(d: Draft) { return JSON.stringify(d) !== JSON.stringify(this.start); }
  /** Se guarda en el dispositivo a cada cambio: cerrar o recargar no pierde nada. */
  private keep(d: Draft) { if (!this.done && !this.before) writeDraft(this.group(), this.slot(), this.old()?.seq ?? 0, this.changed(d) ? d : null); }
  set(x: Partial<Draft>) { this.draft.update((d) => ({ ...d!, ...x })); }
  reset() { this.start = this.old() || this.rule() ? this.start : this.blank(); this.draft.set(this.start); this.restored.set(false); this.tried.set(false); this.fresh = !!(this.old() || this.rule()); }
  sort(category: Category) { this.trip.tap('category'); this.set({ category }); }
  repeats(every: Every | '') { this.trip.tap('repeat'); this.set({ every }); }
  money() { this.trip.tap('currency'); this.coinage()!.open(); }
  /** Otra moneda. Los números se quedan como están; el cambio se busca. */
  coin(code: string) { const d = this.draft()!, { exchange: was, typed } = this.start, back = code === was?.currency; if (code !== this.currency()) this.set({ ...recast(d, this.decimals(), decimalsOf(code)), exchange: back ? was : code === this.home$() ? null : unknown(code), typed: back && !!typed }); }
  setDate(box: HTMLInputElement) { this.trip.field('date', !box.value); if (box.value) this.set({ date: box.value }); else box.value = this.draft()!.date; }
  press(k: string) { this.trip.tap(/^[\d,]$/.test(k) ? 'digit' : k === 'borrar' || k === 'vaciar' ? 'erase' : 'operation'); this.set({ amount: press(this.fresh && /^[\d,]$/.test(k) ? '' : this.draft()!.amount, k, this.decimals()) }); this.fresh = false; }

  private payers(): ExpenseRecord['payers'] {
    const l = this.draft()!.payers.map((p) => ({ member: p.member, amount: readAmount(p.amount, this.decimals()) || null })), given = l.filter((p) => p.amount);
    return given.length > 1 || (given[0] && given[0].amount !== this.total()) ? given : [{ member: (given[0] ?? l[0]!).member, amount: null }];
  }
  private creation(): Extract<Order, { type: 'expense.create' }> { const d = this.draft()!; return { type: 'expense.create', expense: { id: this.id, title: d.title.trim(), date: d.date, note: d.note.trim(), payers: this.payers(), items: [{ id: this.item, name: '', amount: this.total() ?? 0, shares: d.shares }], ...this.exchange(), ...(d.category ? { category: d.category } : {}) } }; }
  private exchange() { const exchange = this.draft()!.exchange; return exchange ? { exchange } : {}; }
  /** Solo lo que ha cambiado: así no se pisa lo que otro haya tocado a la vez. */
  private edit(o: ExpenseRecord): Extract<Order, { type: 'expense.edit' }> {
    const d = this.draft()!, c: Changes = {}, payers = this.payers(), was = this.base()!, i = was.items[0]; if (was !== o) c.exchange = d.exchange ?? null; if (d.title.trim() !== o.title) c.title = d.title.trim(); if (d.date !== o.date) c.date = d.date; if (d.note.trim() !== o.note) c.note = d.note.trim(); if ((d.category ?? null) !== (o.category ?? null)) c.category = d.category ?? null;
    if (key(payers) !== key(was.payers)) c.payers = payers;
    if (!this.ticket() && i) { const amount = this.total() ?? 0, x = { ...(amount !== i.amount ? { amount } : {}), ...(key(d.shares) !== key(i.shares) ? { shares: d.shares } : {}) }; if (Object.keys(x).length) c.items = [{ id: i.id, ...x }]; }
    return { type: 'expense.edit', expense: o.id, changes: c };
  }
  /** Si aún no hay importe, el total es lo que han puesto entre todos. */
  paid() { if (!this.draft()!.amount && this.paidSum()) this.usePaid(); }
  usePaid() { this.set({ amount: toExpr(this.paidSum(), this.decimals()) }); }
  async save() {
    if (this.busy()) return; this.tried.set(true); this.trip.tap('save');
    if (this.problem()) { this.trip.error('save'); if (this.total() && !this.draft()!.title.trim()) this.titleBox()!.nativeElement.focus(); else if (!known(this.draft()!.exchange)) this.coinage()!.open(); return; }
    const p = this.record().payers; if (!this.ticket() && p.some((x) => x.amount !== null) && this.paidSum() !== this.total()) { this.trip.error('save'); this.mismatch()!.open(); return; }
    if (this.draft()!.every) return this.saveRule();
    const o = this.old(), order = o ? this.edit(o) : this.creation(); if (o && !Object.keys(this.edit(o).changes).length) return this.leave();
    this.busy.set(true); try { const r = await this.data.say(order, o ? 'Cambios guardados' : 'Gasto guardado'); if (r) { if (o) this.usage.corrected(o.id); this.trip.saved({ change: r.change?.id, expense: this.id }); this.trip.end('saved'); await this.leave(); } } finally { this.busy.set(false); }
  }
  private async saveRule() {
    const plan = this.plan(), r = this.rule(), { every, from } = plan.repeat; if (r && !this.changed(this.draft()!)) return this.leave(); this.busy.set(true);
    try { if (await this.data.repeat(plan, r ? 'Cambios guardados' : from > today() ? `Se apuntará solo desde el ${shortDay(from)}` : `Guardado. Se apuntará solo ${everyName(every)}`)) { this.trip.end('saved'); await this.leave(); } } finally { this.busy.set(false); }
  }
  /** Lo que ya se ha apuntado se queda. */
  async stop() { if (await this.data.say({ type: 'repeat.remove', repeat: this.rule()!.id }, 'Ya no se repite')) await this.leave(); }
  async pause(r: Repeat) { if (await this.data.say({ type: 'repeat.pause', repeat: r.id, paused: !r.paused }, r.paused ? 'Reanudado' : 'En pausa')) await this.leave(); }
  /** Lo escrito se conserva: quién pagó y cuánto. Así el ticket dice cuánto falta por anotar. */
  async toTicket() {
    const o = this.old(), d = this.draft()!, id = o?.id ?? this.id; if (this.busy()) return; this.trip.tap('itemize'); this.busy.set(true);
    try {
      const amount = this.total() || null, payers = this.payers().map((p) => ({ ...p, amount: p.amount ?? amount })), changes = o ? this.edit(o) : null;
      if (changes && Object.keys(changes.changes).length && !(await this.data.say(changes, 'Cambios guardados'))) return;
      const order: Order = o ? { type: 'expense.itemize', expense: id } : { type: 'expense.create', expense: { id, title: d.title.trim() || 'Ticket', date: d.date, note: d.note.trim(), payers, items: [], ...this.exchange() } };
      if (await this.data.say(order, o ? 'Ahora es un ticket' : 'Ticket creado')) { this.trip.end('itemized'); await this.leave(['/g', this.group(), 'ticket', id]); }
    } finally { this.busy.set(false); }
  }
  async remove() { if (await this.data.say({ type: 'expense.delete', expense: this.old()!.id }, 'Gasto borrado')) await this.leave(['/g', this.group()]); }
  private leave(to = this.home()) { this.done = true; writeDraft(this.group(), this.slot(), 0, null); return this.router.navigate(to, { replaceUrl: true }).then(() => {}); }
}
