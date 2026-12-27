/** Adaptador en memoria. Pasa la misma batería que SQLite: los tests del núcleo valen para el servidor real. */
import type { Change, ExpenseRecord, Store, Tx } from '../application/ports.ts';
import type { Group } from '../domain/group.ts';

interface Data { groups: Record<string, Group>; expenses: Record<string, Record<string, ExpenseRecord>>; changes: Record<string, Change[]>; }
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null)) as T;

export function memoryStore(): Store {
  let data: Data = { groups: {}, expenses: {}, changes: {} }, queue: Promise<unknown> = Promise.resolve();
  const view = (d: Data): Tx => ({
    group: async (id) => copy(d.groups[id] ?? null),
    saveGroup: async (g) => { d.groups[g.id] = copy(g); },
    expense: async (g, id) => copy(d.expenses[g]?.[id] ?? null),
    expenses: async (g, since = 0) => copy(Object.values(d.expenses[g] ?? {}).filter((e) => e.seq > since).sort((a, b) => a.seq - b.seq)),
    saveExpense: async (g, e) => { (d.expenses[g] ??= {})[e.id] = copy(e); },
    change: async (g, id) => copy(d.changes[g]?.find((c) => c.id === id) ?? null),
    changes: async (g, q) => copy((d.changes[g] ?? []).filter((c) => c.seq < (q.before ?? Infinity) && (!q.expense || c.expense === q.expense)).reverse().slice(0, q.limit)),
    addChange: async (g, c) => { (d.changes[g] ??= []).push(copy(c)); },
  });
  return {
    atomic(fn) {
      const next = queue.then(async () => { const draft = copy(data), r = await fn(view(draft)); data = draft; return r; });
      queue = next.catch(() => {});
      return next;
    },
  };
}
