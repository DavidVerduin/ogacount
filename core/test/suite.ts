/** Batería que debe pasar cualquier adaptador que guarde datos. La usan `core/` con el de memoria y `backend/` con SQLite. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Command, Result } from '../application/contract.ts';
import { ConflictError, NotFoundError } from '../application/errors.ts';
import { groupService } from '../application/groups.ts';
import type { Actor, Change, ExpenseRecord, Store } from '../application/ports.ts';
import { RuleError } from '../domain/rule.ts';

export const GROUP = 'grupo-de-prueba-0000001', ANA: Actor = { id: 'ana', name: 'Ana', member: 'ana' }, LUIS: Actor = { id: 'luis', name: 'Luis', member: 'luis' };
type Body = Command extends infer C ? (C extends { id: string } ? Omit<C, 'id'> & { id?: string } : never) : never;
const pause = () => new Promise<void>((r) => { setTimeout(r, 5); });

/** Aplicación lista para usar con un grupo de Ana, Luis y Marta, y atajos para escribir tests cortos. */
export async function scene(store: Store, weights: [number, number, number] = [1, 1, 1]) {
  let now = 1000, n = 0; const seen: [string, number][] = [];
  const app = groupService({ store, clock: { now: () => ++now }, publisher: { changed: (g, seq) => { seen.push([g, seq]); } } });
  await app.create(ANA, { id: GROUP, name: 'Piso', members: ['ana', 'luis', 'marta'].map((id, i) => ({ id, name: id[0]!.toUpperCase() + id.slice(1), weight: weights[i]! })) });
  const run = (c: Body, actor = ANA): Promise<Result> => app.execute(GROUP, actor, { id: `c${++n}`, ...c } as Command);
  const dinner = (id = 'cena') => run({ type: 'expense.create', expense: { id, title: 'Cena', date: '2026-12-27', payers: [{ member: 'ana', amount: null }], items: [{ id: `${id}-vino`, name: 'Vino', amount: 1800, shares: [] }, { id: `${id}-carne`, name: 'Carne', amount: 1300, shares: [] }] } });
  const expense = async (id = 'cena') => (await app.read(GROUP)).expenses.find((e) => e.id === id)!;
  const who = async (item: string, id = 'cena') => (await expense(id)).items.find((i) => i.id === item)!.shares.map((s) => s.member);
  return { app, run, dinner, expense, who, seen };
}

export function storeSuite(name: string, open: () => Store): void {
  const it = (what: string, fn: () => Promise<void>) => test(`${name}: ${what}`, fn);
  const group = (id: string, seq = 0) => ({ id, name: 'Piso', currency: 'EUR', createdAt: 1, seq, members: [{ id: 'ana', name: 'Ana', weight: 1, active: true }] });
  const expense = (id: string, seq: number, title = 'Cena'): ExpenseRecord => ({ id, kind: 'expense', title, date: '2026-12-27', note: 'ñ «€» 🍷', payers: [], items: [], extras: [], deleted: false, weights: [], createdAt: 1, seq });
  const change = (seq: number, e: string | null = null): Change => ({ id: `c${seq}`, seq, at: seq, actor: ANA, type: 'x', expense: e, title: 'Cena', edits: [{ path: ['title'], before: null, after: { a: [1, null] } }], undoes: null });

  it('guarda, devuelve copias y separa los grupos', async () => {
    const s = open(), g = group('a');
    await s.atomic(async (tx) => { await tx.saveGroup(g); await tx.saveGroup(group('b')); await tx.saveExpense('a', expense('e1', 1)); await tx.saveExpense('b', expense('e1', 1, 'Otra')); await tx.addChange('a', change(1, 'e1')); });
    await s.atomic(async (tx) => {
      const x = await tx.group('a'); assert.deepEqual(x, g); x!.members.length = 0; assert.deepEqual(await tx.group('a'), g);
      assert.deepEqual(await tx.expense('a', 'e1'), expense('e1', 1)); assert.equal((await tx.expense('b', 'e1'))!.title, 'Otra'); assert.deepEqual(await tx.change('a', 'c1'), change(1, 'e1'));
      assert.equal(await tx.group('z'), null); assert.equal(await tx.expense('a', 'z'), null); assert.equal(await tx.change('b', 'c1'), null); assert.deepEqual(await tx.expenses('z'), []); assert.deepEqual(await tx.changes('b', { limit: 5 }), []);
    });
  });
  it('pide solo lo nuevo y pagina el historial', async () => {
    const s = open();
    await s.atomic(async (tx) => { await tx.saveGroup(group('a', 5)); for (const [id, seq] of [['e3', 3], ['e1', 1], ['e2', 2]] as const) await tx.saveExpense('a', expense(id, seq)); await tx.saveExpense('a', expense('e1', 5)); for (let i = 1; i <= 5; i++) await tx.addChange('a', change(i, i % 2 ? 'e1' : null)); });
    await s.atomic(async (tx) => {
      assert.deepEqual((await tx.expenses('a')).map((e) => e.id), ['e2', 'e3', 'e1']); assert.deepEqual((await tx.expenses('a', 3)).map((e) => e.id), ['e1']); assert.deepEqual(await tx.expenses('a', 5), []);
      const seqs = async (q: { before?: number; expense?: string; limit: number }) => (await tx.changes('a', q)).map((c) => c.seq);
      assert.deepEqual(await seqs({ limit: 2 }), [5, 4]); assert.deepEqual(await seqs({ before: 4, limit: 9 }), [3, 2, 1]); assert.deepEqual(await seqs({ expense: 'e1', limit: 9 }), [5, 3, 1]); assert.deepEqual(await seqs({ expense: 'e1', before: 5, limit: 1 }), [3]);
    });
  });
  it('un fallo no deja nada a medias y nadie ve una operación sin terminar', async () => {
    const s = open(); await s.atomic((tx) => tx.saveGroup(group('a')));
    const bad = s.atomic(async (tx) => { await tx.saveGroup(group('a', 9)); await tx.saveExpense('a', expense('e', 9)); await pause(); throw new Error('corte'); });
    const during = s.atomic(async (tx) => [(await tx.group('a'))!.seq, (await tx.expenses('a')).length]);
    await assert.rejects(bad, /corte/); assert.deepEqual(await during, [0, 0]);
    const add = () => s.atomic(async (tx) => { const g = (await tx.group('a'))!; await pause(); await tx.saveGroup({ ...g, seq: g.seq + 1 }); });
    await Promise.all([add(), add(), add()]); assert.equal((await s.atomic((tx) => tx.group('a')))!.seq, 3);
  });

  it('enviar dos veces la misma orden no la aplica dos veces', async () => {
    const t = await scene(open()); await t.dinner(); const send = () => t.run({ id: 'x1', type: 'item.add', expense: 'cena', items: [{ id: 'pan', name: 'Pan', amount: 200, shares: [] }] });
    const [a, b] = await Promise.all([send(), send()]); assert.deepEqual(a, b);
    assert.equal((await t.expense()).items.length, 3); assert.equal((await t.app.history(GROUP)).changes.length, 2); assert.deepEqual(t.seen, [[GROUP, 1], [GROUP, 2]], 'un solo aviso por cambio');
    await assert.rejects(t.run({ id: 'x1', type: 'expense.delete', expense: 'cena' }), ConflictError);
  });
  it('dos órdenes a la vez sobre líneas distintas, o sobre la misma, se conservan', async () => {
    const t = await scene(open()); await t.dinner();
    await Promise.all([t.run({ type: 'item.join', expense: 'cena', item: 'cena-vino', member: 'ana' }), t.run({ type: 'item.join', expense: 'cena', item: 'cena-carne', member: 'luis' }, LUIS), t.run({ type: 'item.join', expense: 'cena', item: 'cena-vino', member: 'luis' }, LUIS), t.run({ type: 'expense.edit', expense: 'cena', changes: { title: 'Cena de Navidad' } })]);
    assert.deepEqual(await t.who('cena-vino'), ['ana', 'luis']); assert.deepEqual(await t.who('cena-carne'), ['luis']); assert.equal((await t.expense()).title, 'Cena de Navidad');
  });
  it('una orden inválida no deja nada a medias', async () => {
    const t = await scene(open()); await t.dinner(); const before = await t.app.read(GROUP);
    await assert.rejects(t.run({ type: 'expense.edit', expense: 'cena', changes: { title: 'Otra', items: [{ id: 'cena-vino', amount: 5 }, { id: 'nada', amount: 5 }] } }), NotFoundError);
    await assert.rejects(t.run({ type: 'item.join', expense: 'cena', item: 'cena-vino', member: 'ana', mode: 'fixed', value: 9999 }), RuleError);
    await assert.rejects(t.run({ type: 'expense.delete', expense: 'nada' }), NotFoundError); await assert.rejects(t.app.execute('otro-grupo-que-no-existe', ANA, { id: 'z', type: 'expense.delete', expense: 'cena' }), NotFoundError);
    assert.deepEqual(await t.app.read(GROUP), before); assert.equal((await t.app.history(GROUP)).changes.length, 1);
  });
  it('el historial dice quién, cuándo, antes y después', async () => {
    const t = await scene(open()); await t.dinner(); await t.run({ type: 'expense.edit', expense: 'cena', changes: { title: 'Comida', items: [{ id: 'cena-vino', amount: 2000 }] } }, LUIS);
    const [last] = (await t.app.history(GROUP)).changes; assert.equal(last!.actor.name, 'Luis'); assert.ok(last!.at > 1000); assert.equal(last!.expense, 'cena'); assert.equal(last!.title, 'Comida');
    assert.deepEqual(last!.edits, [{ path: ['title'], before: 'Cena', after: 'Comida' }, { path: ['items', 'cena-vino', 'amount'], before: 1800, after: 2000 }]);
  });
}
