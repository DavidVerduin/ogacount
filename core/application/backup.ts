/** Copia de un grupo: se lleva todo y se puede volver a importar, aquí o en otro servidor. */
import { checkExpense } from '../domain/expense.ts';
import { checkGroup, type Group } from '../domain/group.ts';
import { diff, revert, same } from '../domain/patch.ts';
import { rule, RuleError } from '../domain/rule.ts';
import * as c from './contract.ts';
import { BLANK, expenseContent } from './apply.ts';
import { flip, groupContent } from './groups.ts';
import type { Change, ExpenseRecord } from './ports.ts';
import { ShapeError } from './shape.ts';
import { isGuest } from './story.ts';

export type Backup = c.Backup;
export interface Contents { group: Group; expenses: ExpenseRecord[]; changes: Change[]; }

/** De quien hizo cada cambio se guarda su nombre y si tenía cuenta, no cuál. */
const nameless = (x: Change): Change => ({ ...x, actor: { ...x.actor, id: isGuest(x.actor) ? 's:' : 'u:' } });
/** Sin el identificador del grupo, que forma parte de su enlace. */
export function pack({ group: { id: _, ...group }, expenses, changes }: Contents, at: number): Backup {
  return { format: 'ogacount', version: 1, exportedAt: at, group: group as Backup['group'], expenses, changes: changes.map(nameless) };
}

/** El fichero viene de fuera: se comprueba con las mismas reglas que lo que se apunta a mano. */
export function unpack(file: Backup, id: string): Contents {
  const seqs = [...file.expenses, ...file.changes].map((x) => x.seq), group: Group = { ...file.group, id, seq: seqs.reduce((a, b) => Math.max(a, b), file.group.seq) };
  checkGroup(group); const members = new Set(group.members.map((m) => m.id)), ids = new Set<string>();
  for (const e of file.expenses) {
    rule(!ids.has(e.id), `«${e.title}» está repetido`); ids.add(e.id);
    try { checkExpense(e, members, group.currency); } catch (x) { if (x instanceof RuleError) throw new RuleError(`«${e.title}»: ${x.message}`); throw x; }
    rule(e.weights.every((w) => members.has(w.member)), `«${e.title}»: hay alguien que no está en el grupo`);
  }
  // En pausa: si el grupo sigue abierto donde estaba, cada gasto se apuntaría en los dos sitios.
  return { group: { ...group, ...(group.repeats ? { repeats: group.repeats.map((r) => ({ ...r, paused: true })) } : {}) }, expenses: file.expenses, changes: history(file, group) };
}

/** Cuánto se trabaja como mucho para comprobar un historial, en caracteres recorridos: alrededor de un segundo. Un historial normal de 10.000 cambios cabe. */
export const MAX_WORK = 10_000_000;
/**
 * El historial se recorre hacia atrás desde lo que hay hoy, y cada paso tiene que dar algo válido. Las diferencias se vuelven a calcular:
 * de las que trae el fichero no se guarda ninguna. En cuanto algo no cuadra se descarta lo anterior; los gastos no se pierden por eso.
 * Cada paso recorre el gasto entero: un fichero preparado para eso tendría ocupado el servidor varios minutos. Pasado `MAX_WORK`, lo anterior también se descarta.
 */
function history(file: Backup, group: Group): Change[] {
  const all = new Map(file.expenses.map((e) => [e.id, e])), now = new Map<string | null, object>([[null, groupContent(group)], ...file.expenses.map((e) => [e.id, expenseContent(e)] as const)]), out: Change[] = [], seen = new Set<string | number>(); let work = 0;
  const valid = (of: string | null, state: object) => { if (of === null) checkGroup(c.group.parse({ ...group, ...state, repeats: (state as Group).repeats?.map((r) => ({ ...r, next: null })) }, '')); else if (!same(state, BLANK)) c.expense.parse({ ...all.get(of), ...state }, ''); };
  /** Varios gastos que entraron o salieron a la vez. O cuadra con todos, o no vale. */
  function rewind(x: Change, ids: readonly string[]): Change | null {
    const [head, ...rest] = x.edits, people = now.get(null), deleted = head?.after, list = [...new Set(ids)].map((id) => [id, now.get(id) as { deleted?: unknown } | undefined] as const);
    if (x.expense !== null || !people || head?.path.join() !== 'deleted' || typeof deleted !== 'boolean' || (deleted && !x.undoes) || list.some(([, e]) => e?.deleted !== deleted)) return null;
    try {
      const { state: before, clashes } = revert(people, rest); valid(null, before); if (clashes.length) return null;
      now.set(null, before); for (const [id, e] of list) now.set(id, x.undoes ? { ...e, deleted: !deleted } : BLANK);
      return { ...nameless(x), batch: list.map(([id]) => id), edits: [flip(deleted), ...diff(before, people)] };
    } catch (e) { if (e instanceof RuleError || e instanceof ShapeError) return null; throw e; }
  }
  for (const x of [...file.changes].sort((a, b) => b.seq - a.seq)) {
    if (x.batch) { if ((work += x.batch.length * 100) > MAX_WORK) break; const y = seen.has(x.id) || seen.has(x.seq) ? null : rewind(x, x.batch); if (y) { out.push(y); seen.add(x.id).add(x.seq); } else for (const id of [null, ...x.batch]) now.delete(id); continue; }
    const state = now.get(x.expense); if (!state || seen.has(x.id) || seen.has(x.seq)) { now.delete(x.expense); continue; }
    if ((work += JSON.stringify(state).length) > MAX_WORK) break;
    try {
      const { state: before, clashes } = revert(state, x.edits); valid(x.expense, before); const edits = diff(before, state); if (clashes.length || !edits.length) { now.delete(x.expense); continue; }
      out.push({ ...nameless(x), edits }); seen.add(x.id).add(x.seq); now.set(x.expense, before);
    } catch (e) { if (!(e instanceof RuleError || e instanceof ShapeError)) throw e; now.delete(x.expense); }
  }
  return out.reverse();
}
