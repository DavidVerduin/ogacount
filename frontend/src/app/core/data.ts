import { computed, inject, Injectable, signal } from '@angular/core';
import { applyToExpense } from '@core/application/apply';
import type { ExpenseCommand, Result } from '@core/application/contract';
import type { Change, ExpenseRecord } from '@core/application/ports';
import type { Cast } from '@core/application/story';
import { checkOpen, type Group } from '@core/domain/group';
import type { Clash } from '@core/domain/patch';
import { ApiError, get, newId, post, type LiveOrder, type Order } from './api';
import { Toast } from './toast';
import { Usage } from './usage';
import { dayName } from './when';

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Datos del grupo abierto. Se piden una vez y después solo lo que haya cambiado. */
@Injectable({ providedIn: 'root' })
export class Data {
  private readonly toast = inject(Toast); private readonly usage = inject(Usage);
  readonly group = signal<Group | null>(null);
  /** Al deshacer algo que otra persona cambió después, lo que hay que decidir. */ readonly clash = signal<{ change: Change; clashes: readonly Clash[] } | null>(null);
  private readonly all = signal<ReadonlyMap<string, ExpenseRecord>>(new Map());
  /** Órdenes en camino que ya se enseñan aplicadas. */
  private readonly sending = signal<readonly ExpenseCommand[]>([]); private queue: Promise<unknown> = Promise.resolve();
  /** Lo que hay en el servidor con lo que está en camino. Lo aplica la misma función que usará él. */
  private readonly shown = computed(() => {
    const g = this.group(), l = this.sending(); if (!g || !l.length) return this.all();
    const m = new Map(this.all());
    for (const c of l) { const e = m.get(c.expense); if (e) try { m.set(e.id, applyToExpense(e, c, g)); } catch { /* ya no se puede: lo dirá el servidor */ } }
    return m;
  });
  readonly expenses = computed(() => [...this.shown().values()].filter((e) => !e.deleted));
  readonly members = computed(() => new Map(this.group()?.members.map((m) => [m.id, m])));

  /** Archivado: se mira y no se toca. */ readonly closed = computed(() => !!this.group()?.archived);

  /** El último grupo que se ha pedido abrir. */ private wanted = '';
  async open(id: string) {
    this.wanted = id; const now = this.group(), same = now?.id === id, s = await get<{ group: Group; expenses: ExpenseRecord[] }>(`/groups/${id}${same ? `?since=${now!.seq}` : ''}`);
    if (this.wanted === id) this.take(s.group, s.expenses, !same); // si no, mientras llegaba se ha abierto otro
  }
  /** Pide lo que falte si el grupo va por delante. Antes espera a lo que esté en camino: suele ser lo propio, que ya trae su respuesta. */
  async catchUp(id: string, seq = Infinity) { await this.queue; if (this.wanted === id && (this.group()?.seq ?? -1) < seq) await this.open(id); }
  /** `whole`: son todos, y no solo los que han cambiado. */
  private take(group: Group, expenses: readonly ExpenseRecord[], whole = false) {
    if (this.group()?.id === group.id && this.group()!.seq > group.seq) return; // una respuesta antigua que llega tarde
    this.group.set(group);
    if (expenses.length || whole) this.all.update((m) => new Map([...(whole ? [] : m), ...expenses.map((e) => [e.id, e] as const)]));
  }
  /** Hay una orden propia en camino que toca esa línea. */
  busy(expense: string, item: string) { return this.sending().some((c) => c.expense === expense && (!('item' in c) || c.item === item)); }
  expense(id: string) { return this.shown().get(id); }

  /** Envía una orden. Si se corta la red se repite con el mismo identificador: nunca se aplica dos veces. */
  private async send(group: string, body: object): Promise<Result> {
    for (let i = 0; ; i++) {
      try {
        const r = await post<Result>(`/groups/${group}/commands`, body), now = this.group(); if (this.wanted !== group || !now) return r;
        // Si es justo el cambio siguiente, no hace falta nada más. Si no, otros han cambiado algo entre medias, o ha cambiado varios gastos a la vez, y se pide.
        if (now.id === group && r.change?.seq === now.seq + 1 && !r.change.batch && r.group.seq === r.change.seq) this.take(r.group, r.expense ? [r.expense] : []); else if (now.id !== group || r.group.seq > now.seq) await this.open(group);
        return r;
      } catch (e) { if (!(e instanceof ApiError) || e.status || i >= 2) throw e; await pause(500 * 2 ** i); }
    }
  }
  /** De una en una y en el orden en que se dieron. */
  order(order: Order): Promise<Result> {
    const body = { id: newId(), ...order }, group = this.group()!.id, r = this.queue.then(() => this.send(group, body)); // al grupo en el que se dio, aunque después se abra otro
    this.queue = r.catch(() => {}); return r;
  }
  /** Como `order`, pero se ve al momento. Si falla, vuelve a como estaba. */
  now(order: LiveOrder): Promise<Result> {
    try { checkOpen(this.group()!); } catch (e) { return Promise.reject(e); }
    const c = { id: newId(), ...order } as ExpenseCommand; this.sending.update((l) => [...l, c]);
    return this.order(c).finally(() => this.sending.update((l) => l.filter((x) => x !== c)));
  }
  /** Un toque: se ve al momento y solo avisa si falla. */
  tap(order: LiveOrder) { return this.toast.try(() => this.now(order)); }
  /** Envía una orden, avisa y ofrece deshacerla. */
  async say(order: Order, text: string): Promise<Result | undefined> {
    const live = order as LiveOrder, r = await this.toast.try(() => (typeof live.expense === 'string' ? this.now(live) : this.order(order))), change = r?.change;
    if (change) this.toast.show(text, false, { name: 'Deshacer', run: () => void this.undo(change) });
    return r;
  }
  /** Deshace un cambio. Si alguien tocó lo mismo después, no lo pisa: lo enseña para elegir. `force`: ya se ha elegido. */
  async undo(change: Change, force = false) {
    await this.toast.try(async () => {
      try { await this.order({ type: 'change.undo', change: change.id, ...(force ? { force } : {}) }); this.usage.undone(change.id); this.toast.show('Deshecho'); }
      catch (e) { if (!(e instanceof ApiError) || !e.clashes.length) throw e; this.clash.set({ change, clashes: e.clashes }); }
    });
  }
  /** Los nombres con los que contar un cambio de ese gasto. */
  cast(expense: string | null): Cast { const g = this.group()!; return { members: g.members, currency: g.currency, expense: (expense && this.expense(expense)) || null, day: (d) => dayName(d).toLowerCase() }; }
}
