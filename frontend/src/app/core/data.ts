import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { decideExpense, type OnExpense } from '@core/application/apply';
import type { Command, Result } from '@core/application/contract';
import { expenseOf, project } from '@core/application/outbox';
import type { Change, ExpenseRecord } from '@core/application/ports';
import { tell, type Cast } from '@core/application/story';
import { checkOpen, type Group } from '@core/domain/group';
import type { Clash } from '@core/domain/patch';
import { ApiError, get, newId, online, post, type Order } from './api';
import { Queue } from './queue';
import { groupKey, recall, remember, SOON, type Snapshot } from './seen';
import { Toast } from './toast';
import { Usage } from './usage';
import { dayName, shortDay } from './when';

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms)), onExpense = (c: Command): c is Command & OnExpense => !['group.edit', 'member.add', 'repeat.set', 'repeat.pause', 'repeat.remove', 'change.undo'].includes(c.type);
/** `waiting`: no ha salido todavía, está en la cola con este identificador. */
export type Sent = Result & { waiting?: string };
/** Datos del grupo abierto. Se piden una vez y después solo lo que haya cambiado. Lo último que se vio queda en el dispositivo. */
@Injectable({ providedIn: 'root' })
export class Data {
  private readonly toast = inject(Toast); private readonly queue = inject(Queue); private readonly usage = inject(Usage);
  readonly group = signal<Group | null>(null);
  /** Al deshacer algo que otra persona cambió después, lo que hay que decidir. */ readonly clash = signal<{ change: Change; clashes: readonly Clash[] } | null>(null);
  private readonly all = signal<ReadonlyMap<string, ExpenseRecord>>(new Map());
  /** Lo que hay en el servidor con lo que aún no le ha llegado. Lo aplica la misma función que usará él. */
  private readonly shown = computed(() => { const g = this.group(); return g ? project(g, this.all(), this.queue.all()) : this.all(); });
  readonly expenses = computed(() => [...this.shown().values()].filter((e) => !e.deleted));
  readonly members = computed(() => new Map(this.group()?.members.map((m) => [m.id, m])));

  /** Archivado: se mira y no se toca. */ readonly closed = computed(() => !!this.group()?.archived);

  /** El último grupo que se ha pedido abrir. */ private wanted = ''; /** Lo último por guardar en el dispositivo. */ private keeping: Snapshot | undefined; private writing = false; private readonly renewing = new Set<string>();
  constructor() {
    this.queue.deliver = (group, c, limit) => this.deliver(group, c, limit);
    effect(() => { const group = this.group(), all = this.all(); if (group) untracked(() => this.keep({ group, expenses: [...all.values()] })); });
  }
  /** De una vez en una vez, y siempre lo último. */
  private async keep(s: Snapshot) { this.keeping = s; if (this.writing) return; this.writing = true; while (this.keeping) { const x = this.keeping; this.keeping = undefined; await remember(groupKey(x.group.id), x); } this.writing = false; }
  /** `limit`: cuánto se espera al servidor. */
  async open(id: string, limit?: number) {
    this.wanted = id; const now = this.group(), same = now?.id === id, s = await get<Snapshot>(`/groups/${id}${same ? `?since=${now!.seq}` : ''}`, limit);
    if (this.wanted === id) this.take(s.group, s.expenses, !same); // si no, mientras llegaba se ha abierto otro
  }
  /** Para entrar en una página del grupo: si el servidor no contesta, sirve lo último que se vio. Al volver la conexión se pone al día solo. */
  async enter(id: string) {
    this.wanted = id; const here = this.group()?.id === id, old = here ? undefined : await recall<Snapshot>(groupKey(id)), known = here || !!old;
    try { if (known && !online()) throw new ApiError(0, ''); await this.open(id, known ? SOON : undefined); if (this.queue.of(id).length) void this.queue.flush(); }
    catch (e) { if (!known || !(e instanceof ApiError) || e.status) throw e; if (old && this.wanted === id) this.take(old.group, old.expenses, true); }
  }
  /** Ha cambiado un grupo que no está abierto: se pone al día lo guardado, por si después se abre sin conexión. */
  private async renew(id: string) {
    if (this.renewing.has(id)) return; this.renewing.add(id); await pause(300); this.renewing.delete(id);
    const old = await recall<Snapshot>(groupKey(id)), s = old && (await get<Snapshot>(`/groups/${id}?since=${old.group.seq}`).catch(() => null));
    if (s && this.wanted !== id) await remember(groupKey(id), { group: s.group, expenses: [...new Map([...old.expenses, ...s.expenses].map((e) => [e.id, e])).values()] });
  }
  /** Pide lo que falte si el grupo va por delante. Antes espera a lo que esté en camino: suele ser lo propio, que ya trae su respuesta. */
  async catchUp(id: string, seq = Infinity) { await this.queue.settled(); if (this.wanted === id && (this.group()?.seq ?? -1) < seq) await this.open(id); }
  /** `whole`: son todos, y no solo los que han cambiado. */
  private take(group: Group, expenses: readonly ExpenseRecord[], whole = false) {
    if (this.group()?.id === group.id && this.group()!.seq > group.seq) return; // una respuesta antigua que llega tarde
    this.group.set(group);
    if (expenses.length || whole) this.all.update((m) => new Map([...(whole ? [] : m), ...expenses.map((e) => [e.id, e] as const)]));
  }
  /** Hay una orden propia en camino que toca esa línea. */
  busy(expense: string, item: string) { return this.queue.all().some(({ command: c, failed }) => failed === null && expenseOf(c) === expense && (!('item' in c) || c.item === item)); }
  expense(id: string) { return this.shown().get(id); }

  /** La envía una vez. Repetirla es cosa de la cola: con el mismo identificador, nunca se aplica dos veces. */
  private async deliver(group: string, c: Command, limit?: number): Promise<Result> {
    const r = await post<Result>(`/groups/${group}/commands`, c, limit), now = this.group(); if (this.wanted !== group || !now) { void this.renew(group); return r; }
    // Si es justo el cambio siguiente, no hace falta nada más. Si no, otros han cambiado algo entre medias, o ha cambiado varios gastos a la vez, y se pide.
    if (now.id === group && r.change?.seq === now.seq + 1 && !r.change.batch && r.group.seq === r.change.seq) this.take(r.group, r.expense ? [r.expense] : []); else if (now.id !== group || r.group.seq > now.seq) await this.open(group, limit);
    return r;
  }
  /** Da una orden al grupo abierto. Las de los gastos se ven al momento y, sin conexión, esperan en la cola; si no se admiten, todo vuelve a como estaba. */
  async order(order: Order): Promise<Sent> {
    const c = { id: newId(), ...order } as Command, group = this.group()!; if (!onExpense(c)) return this.queue.direct(group.id, () => this.deliver(group.id, c)); // al grupo en el que se dio, aunque después se abra otro
    checkOpen(group); const now = this.shown().get(expenseOf(c)), { expense, edits } = decideExpense(group, now, c, Date.now());
    const text = tell({ id: c.id, seq: 0, at: 0, actor: { id: '', name: '', member: null }, type: c.type, expense: expense.id, title: expense.title, edits, undoes: null }, { members: group.members, currency: group.currency, expense, day: shortDay });
    return (await this.queue.give({ group: group.id, place: group.name, currency: group.currency, text, command: c })) ?? { change: null, group, expense, waiting: c.id };
  }
  /** Un toque: se ve al momento y solo avisa si falla. */
  tap(order: Order) { return this.toast.try(() => this.order(order)); }
  /** Envía una orden, avisa y ofrece deshacerla. */
  async say(order: Order, text: string): Promise<Sent | undefined> {
    const r = await this.toast.try(() => this.order(order)), change = r?.change, id = r?.waiting;
    if (id) this.toast.show(`${text}. Se enviará al volver la conexión`, false, { name: 'Deshacer', run: () => void this.withdraw(id) });
    else if (change) this.toast.show(text, false, { name: 'Deshacer', run: () => void this.undo(change) });
    return r;
  }
  /** Crea o cambia algo que se repite. Lo que ya tocaba se apunta al momento, y deshacerlo también lo quita. */
  async repeat(order: Extract<Order, { type: 'repeat.set' }>, text: string): Promise<boolean> {
    const group = this.group()!.id, r = await this.toast.try(() => this.order(order)), change = r?.change; if (!r) return false; await this.catchUp(group).catch(() => {}); // si falla, llegará con los avisos en vivo
    if (change) this.toast.show(text, false, { name: 'Deshacer', run: async () => { await this.undo(change); if (!this.clash()) for (const e of this.expenses()) if (e.repeat === order.repeat.id && e.seq > change.seq) await this.tap({ type: 'expense.delete', expense: e.id }); } });
    return true;
  }
  /** Retira algo que estaba pendiente. Si entre tanto ha llegado, lo deshace. */
  private async withdraw(id: string) { if (await this.queue.drop(id)) this.toast.show('Deshecho'); else { const c = this.queue.late.get(id); if (c) await this.undo(c); } }
  /** Deshace un cambio. Si alguien tocó lo mismo después, no lo pisa: lo enseña para elegir. `force`: ya se ha elegido. */
  async undo(change: Change, force = false) {
    await this.toast.try(async () => {
      try { await this.order({ type: 'change.undo', change: change.id, ...(force ? { force } : {}) }); this.usage.undone(change.id); this.toast.show('Deshecho'); }
      catch (e) { if (!(e instanceof ApiError) || !e.clashes.length) throw e; this.clash.set({ change, clashes: e.clashes }); }
    });
  }
  /** Los nombres con los que contar un cambio de ese gasto. */
  cast(expense: string | null): Cast { const g = this.group()!; return { members: g.members, repeats: g.repeats, currency: g.currency, expense: (expense && this.expense(expense)) || null, day: (d) => dayName(d).toLowerCase() }; }
}
