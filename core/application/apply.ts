/** Qué hace cada orden sobre un grupo o un gasto. Sin guardar nada: la interfaz lo usa también para enseñar el resultado al momento. */
import { shift, shiftMonths } from '../domain/dates.ts';
import { checkExpense, itemize, restate, simplify, splitUnits } from '../domain/expense.ts';
import { joinWeight, weightsFor, weightsOf, type Group } from '../domain/group.ts';
import { diff, type Edit } from '../domain/patch.ts';
import { firstAt, upcoming, type Repeat, type Rule } from '../domain/repeat.ts';
import { rule } from '../domain/rule.ts';
import { everyone, type Share } from '../domain/split.ts';
import type { CommandOf, ExpenseCommand, GroupCommand } from './contract.ts';
import { ConflictError, found } from './errors.ts';
import type { ExpenseRecord } from './ports.ts';

/** Lo que el historial compara. Lo demás (número de cambio, fecha de alta…) no lo decide nadie. */
export const expenseContent = ({ kind, title, date, note, category, exchange, payers, items, extras, deleted }: ExpenseRecord) => ({ kind, title, date, note, category: category ?? null, exchange: exchange ?? null, payers, items, extras, deleted });
/** Un gasto antes de existir. */
export const BLANK = { kind: 'expense', title: '', date: '', note: '', category: null, exchange: null, payers: [], items: [], extras: [], deleted: true };

const NO_REPEAT = 'Ese gasto ya no se repite', NO_ITEM = 'Esa línea ya no existe', NO_MEMBER = 'Esa persona no está en el grupo';
/** Cambia el elemento de la lista con ese `id`. */
function edit<T extends { id: string }>(l: readonly T[], id: string, fn: (x: T) => T, missing: string): T[] {
  found(l.find((x) => x.id === id), missing);
  return l.map((x) => (x.id === id ? fn(x) : x));
}
/** Solo los campos que vienen. */
const given = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/** Cuándo toca cada gasto que se repite, después de un cambio en el grupo. Al reabrir un grupo archivado, lo que tocaba entre tanto no se recupera. */
export function schedule(before: Group, after: Omit<Group, 'repeats'> & { repeats?: readonly Rule[] | undefined }, today: string): Group {
  const { repeats, ...rest } = after; if (!repeats) return rest;
  const old = new Map(before.archived && !after.archived ? [] : before.repeats?.map((r) => [r.id, r]));
  return { ...rest, repeats: repeats.map((r) => ({ ...r, next: upcoming(r, old.get(r.id), today) })) };
}
function setRepeat(g: Group, c: CommandOf<'repeat.set'>, today: string): Group {
  const { note = '', until = null, shares = null, ...rest } = c.repeat, all = g.repeats ?? [], old = all.find((r) => r.id === rest.id), r: Rule = { ...rest, note, until, shares, paused: old?.paused ?? false };
  if (old && !c.replaces) return schedule(g, { ...g, repeats: all.map((x) => (x === old ? r : x)) }, today);
  rule(!old, 'Ese identificador ya se usó'); rule(r.from >= shiftMonths(today, -12), 'Puede empezar hace un año como mucho');
  const ends = c.replaces && found(all.find((x) => x.id === c.replaces), NO_REPEAT), next = schedule(g, { ...g, repeats: all.map((x) => (x === ends ? { ...x, until: shift(r.from, -1) } : x)) }, today);
  return { ...next, repeats: [...next.repeats!, { ...r, next: firstAt(r, r.from) }] }; // desde el primer día, aunque ya haya pasado
}

export function applyToGroup(g: Group, c: GroupCommand, today: string): Group {
  if (c.type === 'repeat.set') return setRepeat(g, c, today);
  if (c.type === 'repeat.remove') { found(g.repeats?.find((r) => r.id === c.repeat), NO_REPEAT); return { ...g, repeats: g.repeats!.filter((r) => r.id !== c.repeat) }; }
  if (c.type === 'repeat.pause') return schedule(g, { ...g, repeats: edit<Repeat>(g.repeats ?? [], c.repeat, (r) => ({ ...r, paused: c.paused }), NO_REPEAT) }, today);
  if (c.type === 'member.add') return { ...g, members: [...g.members, { id: c.member.id, name: c.member.name, weight: c.member.weight ?? defaultWeight(g), active: true }] };
  const { name = g.name, archived = g.archived, members = [] } = c.changes;
  return schedule(g, { ...g, name, archived, members: members.reduce((l, m) => edit(l, m.id, (x) => ({ ...x, ...given(m) }), NO_MEMBER), g.members) }, today);
}
/** Quien llega nuevo pesa como los demás si todos pesan igual; si no, hay que decidirlo en los ajustes y empieza en cero. */
export function defaultWeight(g: Group): number {
  const [first = 1, ...rest] = weightsOf(g).map((w) => w.weight);
  return rest.every((w) => w === first) ? first || 1 : 0;
}

export function createExpense(c: CommandOf<'expense.create'>, g: Group, at: number): ExpenseRecord {
  const { id, title, date, payers, kind = 'expense', note = '', items, extras = [], exchange, category } = c.expense, weights = weightsOf(g), all = () => everyone(weights.map((w) => [w.member, w.weight] as const));
  return { id, kind, title, date, note, payers, items: items.map((i) => ({ ...i, shares: i.shares ?? all() })), extras, deleted: false, weights, createdAt: at, seq: 0, ...(exchange ? { exchange } : {}), ...(category ? { category } : {}) };
}

export function applyToExpense(e: ExpenseRecord, c: ExpenseCommand, g: Group): ExpenseRecord {
  if (c.type === 'expense.restore') return { ...e, deleted: false };
  if (c.type === 'expense.delete') return { ...e, deleted: true };
  rule(!e.deleted, 'Ese gasto está borrado');
  const weights = weightsFor(g, e.weights), all = () => everyone(weights);
  const onItem = (id: string, fn: (l: Share[]) => Share[]) => ({ ...e, items: edit(e.items, id, (i) => ({ ...i, shares: fn(i.shares) }), NO_ITEM) });
  switch (c.type) {
    case 'expense.edit': {
      const { items = [], exchange, ...rest } = c.changes, now = exchange === undefined ? e : restate(e, g.currency, exchange);
      return { ...now, ...given(rest), items: items.reduce((l, i) => edit(l, i.id, (x) => ({ ...x, ...given(i) }), NO_ITEM), now.items) };
    }
    case 'expense.everyone': {
      const ids = c.items ?? e.items.filter((i) => !i.shares.length).map((i) => i.id);
      return { ...e, items: ids.reduce((l, id) => edit(l, id, (i) => ({ ...i, shares: all() }), NO_ITEM), e.items) };
    }
    case 'expense.itemize': return { ...e, ...itemize(e) };
    case 'expense.simplify': return { ...e, ...simplify(e, c.item) };
    case 'item.add': return { ...e, items: [...e.items, ...c.items.map((i) => ({ ...i, shares: i.shares ?? all() }))] };
    case 'item.remove': found(e.items.find((i) => i.id === c.item), NO_ITEM); return { ...e, items: e.items.filter((i) => i.id !== c.item) };
    case 'item.split': found(e.items.find((i) => i.id === c.item), NO_ITEM); return { ...e, items: e.items.flatMap((i) => (i.id === c.item ? splitUnits(i, c.ids) : [i])) };
    case 'item.join': return onItem(c.item, (l) => {
      rule(weights.has(c.member), NO_MEMBER);
      const now = l.find((s) => s.member === c.member);
      if (now && !c.mode) return l;
      const value = c.value ?? (c.mode === 'fixed' ? 0 : joinWeight(weights, c.member));
      rule(value, 'Indica el importe fijo');
      const next: Share = { member: c.member, mode: c.mode ?? 'weight', value };
      return now ? l.map((s) => (s === now ? next : s)) : [...l, next];
    });
    case 'item.leave': return onItem(c.item, (l) => l.filter((s) => s.member !== c.member));
    case 'extra.set': return { ...e, extras: e.extras.some((x) => x.id === c.extra.id) ? e.extras.map((x) => (x.id === c.extra.id ? c.extra : x)) : [...e.extras, c.extra] };
    case 'extra.remove': return { ...e, extras: e.extras.filter((x) => x.id !== c.extra) };
  }
}

/** Una orden que crea un gasto o lo cambia. */
export type OnExpense = CommandOf<'expense.create'> | ExpenseCommand;
/** Cómo queda el gasto y qué cambia en él, ya comprobado. Lo decide así el servidor y, sin conexión, también el dispositivo. */
export function decideExpense(g: Group, e: ExpenseRecord | null | undefined, c: OnExpense, at: number): { expense: ExpenseRecord; edits: Edit[] } {
  const fresh = c.type === 'expense.create'; if (fresh && e) throw new ConflictError('Ese gasto ya existe');
  const expense = fresh ? createExpense(c, g, at) : applyToExpense(found(e, 'Ese gasto no existe'), c, g); checkExpense(expense, new Set(g.members.map((m) => m.id)), g.currency);
  return { expense, edits: diff(fresh ? BLANK : expenseContent(e!), expenseContent(expense)) };
}
