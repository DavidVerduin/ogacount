/** Adaptador en memoria. Pasa la misma batería que SQLite: los tests del núcleo valen para el servidor real. */
import type { Change, ExpenseRecord, Gate, Grant, Hook, Key, Session, Store, StoredTrip, Tx, UsageLog, UsageTotal, User } from '../application/ports.ts';
import type { Shelf } from '../application/usage-queue.ts';
import { tapsOf } from '../application/usage.ts';
import type { Group } from '../domain/group.ts';

interface Data { groups: Record<string, Group>; expenses: Record<string, Record<string, ExpenseRecord>>; changes: Record<string, Change[]>; users: User[]; sessions: Session[]; keys: Key[]; hooks: Hook[]; grants: Grant[]; gates: Gate[]; sources: Record<string, string>; settings: Record<string, unknown>; }
/** Sustituye el elemento con la misma clave, en su sitio, o lo añade al final. */
const put = <T>(l: T[], x: T, key: (x: T) => string) => { const i = l.findIndex((y) => key(y) === key(x)); if (i < 0) l.push(copy(x)); else l[i] = copy(x); };
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null)) as T;

export function memoryStore(): Store {
  let data: Data = { groups: {}, expenses: {}, changes: {}, users: [], sessions: [], keys: [], hooks: [], grants: [], gates: [], sources: {}, settings: {} }, queue: Promise<unknown> = Promise.resolve();
  const view = (d: Data): Tx => ({
    group: async (id) => copy(d.groups[id] ?? null),
    saveGroup: async (g) => { d.groups[g.id] = copy(g); },
    due: async (today) => Object.values(d.groups).filter((g) => !g.archived && g.repeats?.some((r) => !r.paused && r.next !== null && r.next <= today)).map((g) => g.id),
    expense: async (g, id) => copy(d.expenses[g]?.[id] ?? null),
    expenses: async (g, since = 0) => copy(Object.values(d.expenses[g] ?? {}).filter((e) => e.seq > since).sort((a, b) => a.seq - b.seq)),
    saveExpense: async (g, e) => { (d.expenses[g] ??= {})[e.id] = copy(e); },
    change: async (g, id) => copy(d.changes[g]?.find((c) => c.id === id) ?? null),
    changes: async (g, q) => copy((d.changes[g] ?? []).filter((c) => c.seq < (q.before ?? Infinity) && (!q.expense || c.expense === q.expense || c.batch?.includes(q.expense))).reverse().slice(0, q.limit)),
    addChange: async (g, c) => { (d.changes[g] ??= []).push(copy(c)); },
    user: async (id) => copy(d.users.find((u) => u.id === id) ?? null),
    userByName: async (n) => copy(d.users.find((u) => u.username === n) ?? null),
    users: async () => copy(d.users),
    saveUser: async (u) => put(d.users, u, (x) => x.id),
    session: async (t) => copy(d.sessions.find((s) => s.digest === t) ?? null),
    saveSession: async (s) => put(d.sessions, s, (x) => x.digest),
    deleteSession: async (t) => { d.sessions = d.sessions.filter((s) => s.digest !== t); },
    deleteSessionsOf: async (u) => { d.sessions = d.sessions.filter((s) => s.user !== u); },
    purgeSessions: async (now) => { d.sessions = d.sessions.filter((s) => s.expiresAt > now); d.grants = d.grants.filter((g) => !g.subject.startsWith('s:') || d.sessions.some((s) => `s:${s.id}` === g.subject)); },
    key: async (t) => copy(d.keys.find((k) => k.digest === t) ?? null),
    keysOf: async (u) => copy(d.keys.filter((k) => k.user === u)),
    saveKey: async (k) => put(d.keys, k, (x) => x.id),
    deleteKey: async (id) => { d.keys = d.keys.filter((k) => k.id !== id); },
    hooks: async () => copy(d.hooks),
    saveHook: async (h) => put(d.hooks, h, (x) => x.id),
    deleteHook: async (id) => { d.hooks = d.hooks.filter((h) => h.id !== id); },
    grant: async (s, g) => copy(d.grants.find((x) => x.subject === s && x.group === g) ?? null),
    grantsOf: async (s) => copy(d.grants.filter((x) => x.subject === s)),
    grantsIn: async (g) => copy(d.grants.filter((x) => x.group === g)),
    saveGrant: async (g) => put(d.grants, g, (x) => `${x.subject} ${x.group}`),
    deleteGrant: async (s, g) => { d.grants = d.grants.filter((x) => x.subject !== s || x.group !== g); },
    gate: async (g) => copy(d.gates.find((x) => x.group === g) ?? null),
    saveGate: async (g) => put(d.gates, g, (x) => x.group),
    source: async (g) => d.sources[g] ?? null,
    saveSource: async (g, ref) => { d.sources[g] = ref; },
    gone: async (before) => d.gates.filter((g) => g.deletedAt !== null && g.deletedAt < before).map((g) => g.group),
    dropGroup: async (id) => { delete d.groups[id]; delete d.expenses[id]; delete d.changes[id]; delete d.sources[id]; d.grants = d.grants.filter((g) => g.group !== id); d.gates = d.gates.filter((g) => g.group !== id); for (const h of d.hooks) delete h.sent[id]; },
    setting: async (k) => copy(d.settings[k] ?? null),
    saveSetting: async (k, v) => { d.settings[k] = copy(v); },
  });
  return {
    atomic(fn) {
      const next = queue.then(async () => { const draft = copy(data), r = await fn(view(draft)); data = draft; return r; });
      queue = next.catch(() => {});
      return next;
    },
  };
}

export function memoryUsage(): UsageLog {
  let kept: StoredTrip[] = []; const daily = new Map<string, UsageTotal>(), order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  return {
    count: async () => kept.length,
    async save(trips, sequels) {
      let n = 0;
      for (const t of trips) { const old = kept.find((x) => x.id === t.id); if (old && (old.type !== t.type || old.ms >= t.ms)) continue; put(kept, { ...t, ...(old ? { day: old.day, theme: old.theme, device: old.device, version: old.version, online: old.online } : {}), after: old?.after ?? null } as StoredTrip, (x) => x.id); n++; }
      for (const s of sequels) { const old = kept.find((x) => x.id === s.id); if (old && !old.after) { old.after = s.after; n++; } }
      return n;
    },
    async fold(day) {
      const out = kept.filter((t) => t.day < day); kept = kept.filter((t) => t.day >= day);
      for (const t of out) { const k = [t.day, t.type, t.device, t.input, t.version, t.result].join(' '), x = daily.get(k) ?? { day: t.day, type: t.type, device: t.device, input: t.input, version: t.version, result: t.result, n: 0, ms: 0, taps: 0, fixed: 0 }; daily.set(k, { ...x, n: x.n + 1, ms: x.ms + t.ms, taps: x.taps + tapsOf(t), fixed: x.fixed + Number(!!t.after) }); }
      return out.length;
    },
    trips: async (from) => copy(kept.filter((t) => t.day >= from).sort((a, b) => order(a.day + a.id, b.day + b.id))),
    totals: async () => [...daily].sort(([a], [b]) => order(a, b)).map(([, v]) => ({ ...v })),
  };
}

/** El almacén de un navegador. Lo que hay en `m` sobrevive a cerrar la aplicación. */
export const shelf = (m = new Map<string, string>()): Shelf & { m: Map<string, string> } => ({ m, get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) });
