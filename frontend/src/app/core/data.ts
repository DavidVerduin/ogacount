import { computed, inject, Injectable, signal } from '@angular/core';
import { applyToExpense } from '@core/application/apply';
import type { ExpenseCommand, Result } from '@core/application/contract';
import type { ExpenseRecord } from '@core/application/ports';
import type { Group } from '@core/domain/group';
import { ApiError, get, newId, post, type LiveOrder, type Order } from './api';
import { Toast } from './toast';

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Datos del grupo abierto. Se piden una vez y después solo lo que haya cambiado. */
@Injectable({ providedIn: 'root' })
export class Data {
  private readonly toast = inject(Toast);
  readonly group = signal<Group | null>(null);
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

  async open(id: string) {
    const now = this.group(), same = now?.id === id, s = await get<{ group: Group; expenses: ExpenseRecord[] }>(`/groups/${id}${same ? `?since=${now!.seq}` : ''}`);
    if (!same) this.all.set(new Map());
    this.take(s.group, s.expenses);
  }
  private take(group: Group, expenses: readonly ExpenseRecord[]) {
    if (this.group()?.id === group.id && this.group()!.seq > group.seq) return; // una respuesta antigua que llega tarde
    this.group.set(group);
    if (expenses.length) this.all.update((m) => new Map([...m, ...expenses.map((e) => [e.id, e] as const)]));
  }
  expense(id: string) { return this.shown().get(id); }

  /** Envía una orden. Si se corta la red se repite con el mismo identificador: nunca se aplica dos veces. */
  private async send(body: object): Promise<Result> {
    const group = this.group()!;
    for (let i = 0; ; i++) {
      try {
        const r = await post<Result>(`/groups/${group.id}/commands`, body);
        // Si otros han cambiado algo entre medias, se pide también lo suyo.
        if (r.group.seq > group.seq + 1) await this.open(group.id); else this.take(r.group, r.expense ? [r.expense] : []);
        return r;
      } catch (e) { if (!(e instanceof ApiError) || e.status || i >= 2) throw e; await pause(500 * 2 ** i); }
    }
  }
  /** De una en una y en el orden en que se dieron. */
  order(order: Order): Promise<Result> {
    const body = { id: newId(), ...order }, r = this.queue.then(() => this.send(body));
    this.queue = r.catch(() => {}); return r;
  }
  /** Como `order`, pero se ve al momento. Si falla, vuelve a como estaba. */
  now(order: LiveOrder): Promise<Result> {
    const c = { id: newId(), ...order } as ExpenseCommand; this.sending.update((l) => [...l, c]);
    return this.order(c).finally(() => this.sending.update((l) => l.filter((x) => x !== c)));
  }
  /** Un toque: se ve al momento y solo avisa si falla. */
  tap(order: LiveOrder) { return this.toast.try(() => this.now(order)); }
  /** Envía una orden, avisa y ofrece deshacerla. */
  async say(order: Order, text: string): Promise<Result | undefined> {
    const live = order as LiveOrder, r = await this.toast.try(() => (typeof live.expense === 'string' ? this.now(live) : this.order(order))), change = r?.change;
    if (change) this.toast.show(text, false, { name: 'Deshacer', run: () => void this.toast.try(() => this.order({ type: 'change.undo', change: change.id }), 'Deshecho') });
    return r;
  }
}
