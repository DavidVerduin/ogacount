/** Traer un grupo de otra aplicación: se lee, se enseña cómo quedaría y solo entonces se guarda, entero o nada. Si se repite, entra solo lo nuevo. */
import { breakdown, checkExpense, inGroup, MAX_NAME, MAX_NOTE } from '../domain/expense.ts';
import { checkGroup, checkOpen, fold, MAX_MEMBER_NAME, weightsOf, type Group, type Member } from '../domain/group.ts';
import { balances } from '../domain/balance.ts';
import { money } from '../domain/money.ts';
import { diff } from '../domain/patch.ts';
import { rule, RuleError } from '../domain/rule.ts';
import { portion, type Share } from '../domain/split.ts';
import type { AccessControl, Viewer } from './access.ts';
import { defaultWeight } from './apply.ts';
import type { ForeignPreview, Lobby, Result } from './contract.ts';
import { ConflictError, found } from './errors.ts';
import { flip, groupContent, record } from './groups.ts';
import type { Actor, Clock, ExpenseRecord, Foreign, ForeignEntry, ForeignSource, Publisher, Store, Tx } from './ports.ts';

const IMPORT = 'imported', KEEP_MS = 10 * 60_000, KEPT = 5, TRIES = 500;
const UNTITLED = { expense: 'Gasto', income: 'Ingreso', transfer: 'Pago' } as const;
/** Recorta sin partir un emoji por la mitad. */
const clip = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, '')}…`);

/**
 * El mismo reparto, con los mismos importes por persona. Si se hizo por partes se guarda por partes: al corregir el importe, se vuelve a repartir solo.
 * A quién le toca el céntimo suelto lo decide el identificador de la línea, así que se busca uno que se lo dé a quien ya lo tenía. Si no lo hay, quedan importes fijos.
 */
export function sameSplit({ id, amount, shares }: Pick<ForeignEntry, 'id' | 'amount' | 'shares'>): { id: string; shares: Share[] } {
  const want = new Map(shares.map((s) => [s.member, s.amount])), parts = shares.flatMap((s): Share[] => (s.weight ? [{ member: s.member, mode: 'weight', value: s.weight }] : s.amount > 0 ? [{ member: s.member, mode: 'fixed', value: s.amount }] : []));
  for (let i = 0; i < TRIES && parts.some((s) => s.mode === 'weight'); i++) {
    const line = `${id}-${i}`, off = [...portion(amount, parts, line).shares].map(([k, v]) => Math.abs(v - want.get(k)!));
    if (off.every((x) => !x)) return { id: line, shares: parts };
    if (off.some((x) => x > 1)) break; // no es cosa de un céntimo: ningún identificador lo arregla
  }
  return { id: `${id}-0`, shares: shares.filter((s) => s.amount > 0).map((s) => ({ member: s.member, mode: 'fixed', value: s.amount })) };
}

/** El gasto en la moneda en que se pagó, si al convertirlo cada uno queda con el importe que tenía allí. */
function original(out: ExpenseRecord, { id, amount, shares, local }: ForeignEntry): ExpenseRecord | null {
  if (!local || !amount) return null;
  const parts = shares.flatMap((s, i): Share[] => (s.weight ? [{ member: s.member, mode: 'weight', value: s.weight }] : local.shares[i] ? [{ member: s.member, mode: 'fixed', value: local.shares[i]! }] : [])), exchange = { currency: local.currency, from: local.amount, to: amount };
  for (let i = 0; i < TRIES; i++) {
    const e = { ...out, items: [{ id: `${id}-${i}`, name: '', amount: local.amount, shares: parts }], exchange }, sums = breakdown(inGroup(e)).shares; if (shares.every((s) => (sums.get(s.member) ?? 0) === s.amount)) return e;
    if (!parts.some((s) => s.mode === 'weight')) break;
  }
  return null;
}

function translate(e: ForeignEntry, g: Group): ExpenseRecord {
  const title = e.title.trim() || UNTITLED[e.kind], noteOf = (...more: string[]) => clip([...(title.length > MAX_NAME ? [title] : []), ...e.remarks, ...more].join('\n'), MAX_NOTE), note = noteOf(), { id, shares } = sameSplit(e);
  const plain: ExpenseRecord = { id: e.id, kind: e.kind, title: clip(title, MAX_NAME), date: e.date, note, payers: [{ member: e.payer, amount: null }], items: [{ id, name: '', amount: e.amount, shares }], extras: [], deleted: false, weights: weightsOf(g), createdAt: e.at, seq: 0, ...(e.category ? { category: e.category } : {}) };
  const out = original(plain, e) ?? (e.local ? { ...plain, note: noteOf(`Importe original: ${money(e.local.amount, e.local.currency)}`) } : plain);
  try { checkExpense(out, new Set(g.members.map((m) => m.id)), g.currency); rule(!breakdown(inGroup(out)).unassigned, 'las partes no suman el total'); }
  catch (x) { if (x instanceof RuleError) throw new RuleError(`No se puede importar «${out.title}», del ${e.date}: ${x.message}`); throw x; }
  return out;
}

/** El grupo con quienes faltaban. Dos personas no pueden llamarse igual: a la segunda se le añade un número. */
function join(g: Group, f: Foreign): Group {
  const known = new Set(g.members.map((m) => m.id)), names = new Set(g.members.map((m) => fold(m.name))), weight = g.members.length ? defaultWeight(g) : 1, came: Member[] = [];
  for (const m of f.members) {
    if (known.has(m.id)) continue;
    const base = clip(m.name.trim() || 'Sin nombre', MAX_MEMBER_NAME - 5); let name = base;
    for (let n = 2; names.has(fold(name)); n++) name = `${base} (${n})`;
    names.add(fold(name)); came.push({ id: m.id, name, weight, active: m.active });
  }
  const out = { ...g, members: [...g.members, ...came] }; checkGroup(out); return out;
}

/** Lo que entraría: `all` son los gastos que ya hay, también los borrados, que no vuelven. */
interface Plan { before: Group; group: Group; all: readonly ExpenseRecord[]; fresh: ExpenseRecord[]; }
function planOf(f: Foreign, before: Group, all: readonly ExpenseRecord[]): Plan {
  rule(f.currency === before.currency, `El grupo está en ${before.currency} y allí, en ${f.currency}`);
  const group = join(before, f), known = new Set(all.map((e) => e.id));
  return { before, group, all, fresh: f.entries.filter((e) => !known.has(e.id)).map((e) => translate(e, group)) };
}
const edits = ({ before, group }: Plan) => [flip(false), ...diff(groupContent(before), groupContent(group))];

function preview({ before, group, all, fresh }: Plan, title: string, mine: boolean): ForeignPreview {
  const known = new Set(before.members.map((m) => m.id)), sums = balances([...all.filter((e) => !e.deleted), ...fresh], []), days = fresh.map((e) => e.date).sort(), total = (e: ExpenseRecord) => inGroup(e).items[0]!.amount, spent = (kind: string) => fresh.filter((e) => e.kind === kind).reduce((a, e) => a + total(e), 0), transfers = fresh.filter((e) => e.kind === 'transfer').length;
  return {
    title, currency: group.currency as 'EUR', group: mine ? { id: group.id, name: group.name } : null, members: group.members.filter((m) => m.active || sums.get(m.id)).map((m) => ({ id: m.id, name: m.name, balance: sums.get(m.id) ?? 0, fresh: !known.has(m.id) })),
    expenses: fresh.length - transfers, transfers, spent: spent('expense') - spent('income'), from: days[0] ?? null, to: days.at(-1) ?? null,
    latest: [...fresh].sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1)).slice(0, 5).map((e) => ({ id: e.id, title: e.title, date: e.date, amount: total(e), kind: e.kind })),
  };
}

export interface ForeignDeps { store: Store; clock: Clock; publisher: Publisher; source: ForeignSource; access: Pick<AccessControl, 'adopt' | 'startImport'>; }
export type ForeignGroups = ReturnType<typeof foreignService>;
export function foreignService({ store, clock, publisher, source, access }: ForeignDeps) {
  /** Lo leído vale unos minutos: se guarda exactamente lo que se ha enseñado, y no se pregunta dos veces. */
  const kept = new Map<string, { at: number; data: Foreign }>();
  async function read(v: Viewer | null, ref: string, again: boolean): Promise<Foreign> {
    const old = kept.get(ref); if (!again && old && clock.now() - old.at < KEEP_MS) return old.data;
    access.startImport(v); const data = found(await source.read(ref), 'No se encuentra ese grupo. Comprueba que el enlace está entero');
    kept.delete(ref); kept.set(ref, { at: clock.now(), data }); for (const k of kept.keys()) { if (kept.size <= KEPT) break; kept.delete(k); }
    return data;
  }
  const refOf = (link: string): string => { const ref = source.ref(link); rule(ref, 'Ese enlace no es de un grupo de Tricount. Acaba en algo como tricount.com/tAbC123'); return ref; };
  const blank = (f: Foreign, id: string): Group => ({ id, name: clip(f.title.trim() || 'Grupo importado', MAX_NAME), currency: f.currency, createdAt: clock.now(), seq: 0, archived: false, members: [] });
  /** Un grupo suyo que ya viene de ahí. */
  async function mine(tx: Tx, v: Viewer, ref: string): Promise<Group | null> {
    for (const g of await tx.grantsOf(v.subject)) if (g.open && (await tx.source(g.group)) === ref && (await tx.gate(g.group))?.deletedAt === null) return tx.group(g.group);
    return null;
  }
  const origin = async (tx: Tx, group: string) => found(await tx.source(group), 'Este grupo no se ha importado de otra aplicación');

  return {
    /** Qué se traería de ese enlace. Si ya es un grupo suyo, solo lo que falte. */
    async preview(v: Viewer | null, link: string): Promise<ForeignPreview> {
      const ref = refOf(link), f = await read(v, ref, true);
      return store.atomic(async (tx) => { const own = await mine(tx, v!, ref); return preview(own ? planOf(f, own, await tx.expenses(own.id)) : planOf(f, blank(f, ''), []), f.title, !!own); });
    },
    async create(v: Viewer | null, { id, link, me, change }: { id: string; link: string; me: string; change: string }): Promise<Lobby> {
      const ref = refOf(link), f = await read(v, ref, false), plan = planOf(f, blank(f, id), []), name = plan.group.members.find((m) => m.id === me)?.name ?? '';
      return access.adopt(v, plan.group, me, async (tx) => { await tx.saveSource(id, ref); if (plan.fresh.length) await record(tx, clock.now(), plan.group, { id: v!.subject, name, member: me }, { id: change, type: IMPORT }, { group: plan.group, expense: null, edits: [flip(false)], batch: plan.fresh }); });
    },
    /** Lo que hay allí y todavía no aquí. */
    async pending(v: Viewer | null, group: string): Promise<ForeignPreview> {
      const ref = await store.atomic((tx) => origin(tx, group)), f = await read(v, ref, true);
      return store.atomic(async (tx) => preview(planOf(f, (await tx.group(group))!, await tx.expenses(group)), f.title, true));
    },
    async bring(v: Viewer | null, group: string, actor: Actor, id: string): Promise<Result> {
      const f = await read(v, await store.atomic((tx) => origin(tx, group)), false);
      const { fresh, ...result } = await store.atomic(async (tx) => {
        const before = (await tx.group(group))!, done = await tx.change(group, id);
        if (done) { if (done.type !== IMPORT) throw new ConflictError('Ese identificador ya se usó en otro cambio'); return { change: done, group: before, expense: null, fresh: false }; }
        checkOpen(before); const plan = planOf(f, before, await tx.expenses(group)), list = edits(plan); rule(plan.fresh.length || list.length > 1, 'No hay nada nuevo que traer');
        return { ...(await record(tx, clock.now(), before, actor, { id, type: IMPORT }, { group: plan.group, expense: null, edits: list, batch: plan.fresh })), fresh: true };
      });
      if (fresh) publisher.changed(group, result.group.seq);
      return result;
    },
  };
}
