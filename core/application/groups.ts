/** Casos de uso de un grupo. Son la única entrada: la API web, un bot o una importación pasan por aquí. */
import { balances, settle, statement } from '../domain/balance.ts';
import { checkExpense } from '../domain/expense.ts';
import { checkGroup, checkOpen, type Group } from '../domain/group.ts';
import { diff, revert, type Edit } from '../domain/patch.ts';
import { rule } from '../domain/rule.ts';
import { applyToExpense, applyToGroup, createExpense } from './apply.ts';
import { pack, type Backup } from './backup.ts';
import * as shape from './contract.ts';
import type { Command, CommandOf, NewGroup, Result } from './contract.ts';
import { ConflictError, found } from './errors.ts';
import type { Actor, Change, Clock, ExpenseRecord, Publisher, Store, Tx } from './ports.ts';

const NO_GROUP = 'Ese grupo no existe', NO_EXPENSE = 'Ese gasto no existe';
/** Lo que el historial compara. Lo demás (número de cambio, fecha de alta…) no lo decide nadie. */
export const groupContent = ({ name, archived, members }: Group) => ({ name, archived, members });
export const expenseContent = ({ kind, title, date, note, payers, items, extras, deleted }: ExpenseRecord) => ({ kind, title, date, note, payers, items, extras, deleted });
/** Un gasto antes de existir. */
export const BLANK = { kind: 'expense', title: '', date: '', note: '', payers: [], items: [], extras: [], deleted: true };

/** El único dato que cambia en todos los gastos de un `batch`. */
export const flip = (deleted: boolean): Edit => ({ path: ['deleted'], before: !deleted, after: deleted });

/** Un grupo nuevo, ya comprobado. Lo guarda quien lo crea, junto con su contraseña. */
export function buildGroup(input: Omit<NewGroup, 'me'>, at: number): Group {
  const group: Group = { id: input.id, name: input.name, currency: input.currency ?? 'EUR', createdAt: at, seq: 0, archived: false, members: input.members.map((m) => ({ id: m.id, name: m.name, weight: m.weight ?? 1, active: true })) };
  checkGroup(group);
  return group;
}
const live = (l: ExpenseRecord[]) => l.filter((e) => !e.deleted);
/** Saldos de un grupo. */
export const balancesOf = async (tx: Tx, g: Group) => balances(live(await tx.expenses(g.id)), g.members.map((m) => m.id));
/** Qué cambia una orden. `batch`: varios gastos a la vez. */
export interface Outcome { group: Group; expense: ExpenseRecord | null; edits: Edit[]; undoes?: string; batch?: ExpenseRecord[]; }
/** Guarda el resultado de una orden con su renglón en el historial. */
export async function record(tx: Tx, at: number, before: Group, actor: Actor, c: { id: string; type: string }, r: Outcome): Promise<Result> {
  const seq = before.seq + 1, group = { ...r.group, seq }, expense = r.expense && { ...r.expense, seq };
  const change: Change = { id: c.id, seq, at, actor, type: c.type, expense: expense?.id ?? null, title: expense?.title ?? group.name, edits: r.edits, undoes: r.undoes ?? null, ...(r.batch ? { batch: r.batch.map((e) => e.id) } : {}) };
  await tx.saveGroup(group); for (const e of r.batch ?? (r.expense ? [r.expense] : [])) await tx.saveExpense(group.id, { ...e, seq });
  await tx.addChange(group.id, change);
  return { change, group, expense };
}
export interface GroupDeps { store: Store; clock: Clock; publisher: Publisher; }
export type Groups = ReturnType<typeof groupService>;

export function groupService({ store, clock, publisher }: GroupDeps) {
  const checked = (e: ExpenseRecord, g: Group) => { checkExpense(e, new Set(g.members.map((m) => m.id)), g.currency); return e; };

  async function decide(tx: Tx, group: Group, c: Command): Promise<Outcome> {
    switch (c.type) {
      case 'group.edit': case 'member.add': { const next = applyToGroup(group, c); checkGroup(next); return { group: next, expense: null, edits: diff(groupContent(group), groupContent(next)) }; }
      case 'expense.create': {
        if (await tx.expense(group.id, c.expense.id)) throw new ConflictError('Ese gasto ya existe');
        const expense = checked(createExpense(c, group, clock.now()), group);
        return { group, expense, edits: diff(BLANK, expenseContent(expense)) };
      }
      case 'change.undo': return undo(tx, group, c);
      default: {
        const before = found(await tx.expense(group.id, c.expense), NO_EXPENSE), expense = checked(applyToExpense(before, c, group), group);
        return { group, expense, edits: diff(expenseContent(before), expenseContent(expense)) };
      }
    }
  }
  async function undo(tx: Tx, group: Group, c: CommandOf<'change.undo'>): Promise<Outcome> {
    const target = found(await tx.change(group.id, c.change), 'Ese cambio no existe');
    const back = <T extends object>(now: T, edits: readonly Edit[]) => {
      const { state, clashes } = revert(now, edits);
      if (clashes.length && !c.force) throw new ConflictError('Alguien lo ha cambiado después', clashes);
      const changed = diff(now, state); rule(changed.length, 'Ese cambio ya está deshecho');
      return { state, changed };
    };
    if (target.batch) return undoBatch(tx, group, target, target.batch);
    if (!target.expense) {
      const { state, changed } = back(groupContent(group), target.edits), next = { ...group, ...state };
      checkGroup(next);
      const ids = new Set(next.members.map((m) => m.id)), used = (e: ExpenseRecord) => [...e.payers, ...e.items.flatMap((i) => i.shares), ...e.extras.flatMap((x) => x.shares ?? [])];
      if (next.members.length < group.members.length) rule((await tx.expenses(group.id)).every((e) => used(e).every((x) => ids.has(x.member))), 'Esa persona ya tiene gastos: puedes quitarla del grupo en los ajustes');
      return { group: shape.group.parse(next, ''), expense: null, edits: changed, undoes: target.id };
    }
    const now = found(await tx.expense(group.id, target.expense), NO_EXPENSE);
    // Deshacer un alta es borrar el gasto, no vaciarlo: así se puede recuperar entero.
    const erased = target.edits.filter((e) => e.path[0] === 'deleted');
    rule(erased.length || !now.deleted, 'Ese gasto está borrado');
    const { state, changed } = back(expenseContent(now), erased.length ? erased : target.edits);
    return { group, expense: checked(shape.expense.parse({ ...now, ...state }, ''), group), edits: changed, undoes: target.id };
  }

  /** Una importación se deshace entera: sus gastos se borran, aunque alguien los haya corregido, y quien llegó con ella deja de participar. Deshacer eso lo devuelve todo como estaba. */
  async function undoBatch(tx: Tx, group: Group, target: Change, ids: readonly string[]): Promise<Outcome> {
    const deleted = target.edits[0]!.before as boolean, came = new Set(target.edits.slice(1).map((e) => e.path[1])), batch: ExpenseRecord[] = [];
    for (const id of ids) { const e = await tx.expense(group.id, id); if (e && e.deleted !== deleted) batch.push({ ...e, deleted }); }
    const next = { ...group, members: group.members.map((m) => (came.has(m.id) ? { ...m, active: !deleted } : m)) }, edits = diff(groupContent(group), groupContent(next));
    rule(batch.length || edits.length, 'Ese cambio ya está deshecho'); checkGroup(next);
    return { group: next, expense: null, batch, edits: [flip(deleted), ...edits], undoes: target.id };
  }

  return {
    /** El grupo y los gastos que han cambiado después de `since`, con los borrados: quien ya tiene el resto solo recibe lo nuevo. */
    read: (id: string, since = 0) => store.atomic(async (tx) => ({ group: found(await tx.group(id), NO_GROUP), expenses: await tx.expenses(id, since) })),

    /** Aplica una orden. Repetirla con el mismo `id` devuelve lo que ya se hizo, sin hacerlo otra vez. */
    async execute(id: string, actor: Actor, c: Command): Promise<Result> {
      const { fresh, ...result } = await store.atomic(async (tx): Promise<Result & { fresh: boolean }> => {
        const before = found(await tx.group(id), NO_GROUP), done = await tx.change(id, c.id);
        if (done) {
          if (done.type !== c.type) throw new ConflictError('Ese identificador ya se usó en otro cambio');
          return { change: done, group: before, expense: done.expense ? await tx.expense(id, done.expense) : null, fresh: false };
        }
        const r = await decide(tx, before, c); if (before.archived) checkOpen(r.group);
        if (!r.edits.length) return { change: null, group: before, expense: r.expense, fresh: false };
        return { ...(await record(tx, clock.now(), before, actor, c, r)), fresh: true };
      });
      if (fresh) publisher.changed(id, result.group.seq);
      return result;
    },
    history: (id: string, q: { before?: number | undefined; expense?: string | undefined; limit?: number | undefined } = {}) => store.atomic(async (tx) => {
      found(await tx.group(id), NO_GROUP);
      const limit = q.limit ?? 30, l = await tx.changes(id, { before: q.before, expense: q.expense, limit: limit + 1 });
      return { changes: l.slice(0, limit), more: l.length > limit };
    }),
    /** Todo lo del grupo, para guardarlo o llevárselo. */
    backup: (id: string): Promise<Backup> => store.atomic(async (tx) => pack({ group: found(await tx.group(id), NO_GROUP), expenses: await tx.expenses(id), changes: (await tx.changes(id, { limit: 1e9 })).reverse() }, clock.now())),
    balances: (id: string) => store.atomic(async (tx) => {
      const g = found(await tx.group(id), NO_GROUP), b = await balancesOf(tx, g);
      return { balances: [...b].map(([member, amount]) => ({ member, amount })), transfers: settle(b) };
    }),
    /** «¿Por qué debo esto?»: los gastos que forman el saldo de alguien, del más reciente al más antiguo. */
    statement: (id: string, member: string) => store.atomic(async (tx) => {
      const g = found(await tx.group(id), NO_GROUP); found(g.members.find((m) => m.id === member), 'Esa persona no está en el grupo');
      const l = live(await tx.expenses(id)).sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1)), lines = statement(l, member);
      return { member, balance: lines.reduce((a, x) => a + x.net, 0), lines };
    }),
  };
}
