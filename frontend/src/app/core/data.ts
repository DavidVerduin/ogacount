import { computed, inject, Injectable, signal } from '@angular/core';
import type { Result } from '@core/application/contract';
import type { ExpenseRecord } from '@core/application/ports';
import type { Group } from '@core/domain/group';
import { ApiError, get, newId, post, type Order } from './api';
import { Toast } from './toast';

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Datos del grupo abierto. Se piden una vez y después solo lo que haya cambiado. */
@Injectable({ providedIn: 'root' })
export class Data {
  private readonly toast = inject(Toast);
  readonly group = signal<Group | null>(null);
  private readonly all = signal<ReadonlyMap<string, ExpenseRecord>>(new Map());
  readonly expenses = computed(() => [...this.all().values()].filter((e) => !e.deleted));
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
  expense(id: string) { return this.all().get(id); }

  /** Envía una orden. Si se corta la red se repite con el mismo identificador: nunca se aplica dos veces. */
  async order(order: Order): Promise<Result> {
    const group = this.group()!, body = { id: newId(), ...order };
    for (let i = 0; ; i++) {
      try {
        const r = await post<Result>(`/groups/${group.id}/commands`, body);
        // Si otros han cambiado algo entre medias, se pide también lo suyo.
        if (r.group.seq > group.seq + 1) await this.open(group.id); else this.take(r.group, r.expense ? [r.expense] : []);
        return r;
      } catch (e) { if (!(e instanceof ApiError) || e.status || i >= 2) throw e; await pause(500 * 2 ** i); }
    }
  }
  /** Envía una orden, avisa y ofrece deshacerla. */
  async say(order: Order, text: string): Promise<Result | undefined> {
    const r = await this.toast.try(() => this.order(order)), change = r?.change;
    if (change) this.toast.show(text, false, { name: 'Deshacer', run: () => void this.toast.try(() => this.order({ type: 'change.undo', change: change.id }), 'Deshecho') });
    return r;
  }
}
