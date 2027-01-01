/** Batería que debe pasar cualquier adaptador que guarde datos. La usan `core/` con el de memoria y `backend/` con SQLite. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Command, Result } from '../application/contract.ts';
import { ConflictError, NotFoundError } from '../application/errors.ts';
import { buildGroup, groupService } from '../application/groups.ts';
import type { Actor, Change, ExpenseRecord, Store, UsageLog, User } from '../application/ports.ts';
import type { Trip } from '../application/usage.ts';
import { RuleError } from '../domain/rule.ts';

export const GROUP = 'grupo-de-prueba-0000001', ANA: Actor = { id: 'ana', name: 'Ana', member: 'ana' }, LUIS: Actor = { id: 'luis', name: 'Luis', member: 'luis' };
type Body = Command extends infer C ? (C extends { id: string } ? Omit<C, 'id'> & { id?: string } : never) : never;
const pause = () => new Promise<void>((r) => { setTimeout(r, 5); });

/** Aplicación lista para usar con un grupo de Ana, Luis y Marta, y atajos para escribir tests cortos. */
export async function scene(store: Store, weights: [number, number, number] = [1, 1, 1]) {
  let now = 1000, n = 0; const seen: [string, number][] = [], day = { today: '2026-12-28' };
  const app = groupService({ store, clock: { now: () => ++now }, calendar: { today: () => day.today }, publisher: { changed: (g, seq) => { seen.push([g, seq]); } } });
  await store.atomic((tx) => tx.saveGroup(buildGroup({ id: GROUP, name: 'Piso', members: ['ana', 'luis', 'marta'].map((id, i) => ({ id, name: id[0]!.toUpperCase() + id.slice(1), weight: weights[i]! })) }, 1000)));
  const run = (c: Body, actor = ANA): Promise<Result> => app.execute(GROUP, actor, { id: `c${++n}`, ...c } as Command);
  const dinner = (id = 'cena') => run({ type: 'expense.create', expense: { id, title: 'Cena', date: '2026-12-27', payers: [{ member: 'ana', amount: null }], items: [{ id: `${id}-vino`, name: 'Vino', amount: 1800, shares: [] }, { id: `${id}-carne`, name: 'Carne', amount: 1300, shares: [] }] } });
  const expense = async (id = 'cena') => (await app.read(GROUP)).expenses.find((e) => e.id === id)!;
  const who = async (item: string, id = 'cena') => (await expense(id)).items.find((i) => i.id === item)!.shares.map((s) => s.member);
  return { app, run, dinner, expense, who, seen, day };
}

export function storeSuite(name: string, open: () => Store): void {
  const it = (what: string, fn: () => Promise<void>) => test(`${name}: ${what}`, fn);
  const group = (id: string, seq = 0) => ({ id, name: 'Piso', currency: 'EUR', createdAt: 1, seq, archived: false, members: [{ id: 'ana', name: 'Ana', weight: 1, active: true }] });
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
  it('recuerda de dónde viene un grupo, y un cambio de varios gastos sale en el historial de cada uno', async () => {
    const s = open(); await s.atomic(async (tx) => {
      await tx.saveGroup(group('a')); await tx.saveGroup(group('b')); assert.equal(await tx.source('a'), null); await tx.saveSource('a', 'x'); await tx.saveSource('a', 'y'); assert.equal(await tx.source('a'), 'y'); assert.equal(await tx.source('b'), null);
      await tx.addChange('a', { ...change(1), batch: ['e1', 'e2'] }); await tx.addChange('a', change(2, 'e1')); await tx.addChange('a', change(3)); const of = async (expense: string) => (await tx.changes('a', { expense, limit: 9 })).map((c) => c.seq); assert.deepEqual(await of('e1'), [2, 1]); assert.deepEqual(await of('e2'), [1]); assert.deepEqual(await of('e'), []); assert.deepEqual((await tx.change('a', 'c1'))!.batch, ['e1', 'e2']);
      await tx.dropGroup('a'); await tx.saveGroup(group('a')); assert.equal(await tx.source('a'), null);
    });
  });
  it('guarda llaves y avisos de cada cuenta, y un grupo que desaparece se va también de los avisos', async () => {
    const s = open(), user = (id: string): User => ({ id, username: id, displayName: id, passwordHash: 'x', role: 'user', disabled: false, createdAt: 1, prefs: {} }), key = { id: 'k1', digest: '#1', user: '1', name: 'Hoja', write: false, createdAt: 5, usedAt: null }, hook = { id: 'h1', user: '1', name: 'Otra', url: 'http://x/a', secret: 's', sent: { a: 3, b: 0 }, createdAt: 5, fails: 0, nextAt: 0 };
    await s.atomic(async (tx) => {
      for (const id of ['1', '2']) await tx.saveUser(user(id)); for (const g of ['a', 'b']) await tx.saveGroup(group(g)); await tx.saveKey(key); await tx.saveKey({ ...key, id: 'k2', digest: '#2', write: true, createdAt: 6 }); await tx.saveKey({ ...key, id: 'k3', digest: '#3', user: '2' });
      assert.deepEqual(await tx.key('#1'), key); assert.equal(await tx.key('k1'), null); await tx.saveKey({ ...key, usedAt: 9 }); assert.deepEqual((await tx.keysOf('1')).map((k) => [k.id, k.write, k.usedAt]), [['k1', false, 9], ['k2', true, null]]); await tx.deleteKey('k1'); assert.equal(await tx.key('#1'), null); assert.equal((await tx.keysOf('2')).length, 1);
      await tx.saveHook(hook); await tx.saveHook({ ...hook, id: 'h2', user: '2', createdAt: 6, sent: { a: 1 } }); assert.deepEqual((await tx.hooks())[0], hook); await tx.saveHook({ ...hook, sent: { b: 7 }, fails: 2, nextAt: 99 }); assert.deepEqual((await tx.hooks()).map((h) => [h.id, h.sent, h.fails, h.nextAt]), [['h1', { b: 7 }, 2, 99], ['h2', { a: 1 }, 0, 0]]);
      await tx.dropGroup('a'); assert.deepEqual((await tx.hooks()).map((h) => h.sent), [{ b: 7 }, {}]); await tx.deleteHook('h1'); assert.deepEqual((await tx.hooks()).map((h) => h.id), ['h2']);
    });
  });
  it('sabe en qué grupos toca apuntar algo', async () => {
    const s = open(), r = { id: 'r', title: 'Luz', note: '', every: 'month' as const, from: '2027-01-05', until: null, paused: false, payers: [], amount: 1, shares: null, next: '2027-01-05' as string | null };
    await s.atomic(async (tx) => {
      for (const [id, x] of Object.entries({ si: { repeats: [{ ...r, next: null }, r, { ...r, id: 'q' }] }, pausa: { repeats: [{ ...r, paused: true }] }, fin: { repeats: [{ ...r, next: null }] }, vacio: { repeats: [] }, sin: {}, archivado: { archived: true, repeats: [r] } })) await tx.saveGroup({ ...group(id), ...x });
      assert.deepEqual(await tx.due('2027-01-04'), []); assert.deepEqual(await tx.due('2027-01-05'), ['si']); assert.deepEqual(await tx.due('2028-01-01'), ['si']);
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

  it('un grupo borrado se encuentra por su fecha, y al quitarlo se va todo lo suyo', async () => {
    const s = open(), gate = (g: string, deletedAt: number | null) => ({ group: g, owner: '1', password: 'x', deletedAt });
    await s.atomic(async (tx) => {
      await tx.saveUser({ id: '1', username: 'n', displayName: 'N', passwordHash: 'x', role: 'user', disabled: false, createdAt: 1, prefs: {} }); for (const id of ['a', 'b', 'c']) { await tx.saveGroup(group(id)); await tx.saveExpense(id, expense('e1', 1)); await tx.addChange(id, change(1, 'e1')); await tx.saveGrant({ subject: 'u:1', group: id, member: null, open: true }); }
      await tx.saveGate(gate('a', 10)); await tx.saveGate(gate('b', 20)); await tx.saveGate(gate('c', null)); assert.deepEqual(await tx.gate('a'), gate('a', 10)); assert.deepEqual(await tx.gone(20), ['a']); assert.deepEqual((await tx.gone(21)).sort(), ['a', 'b']); await tx.saveGate(gate('b', null)); assert.deepEqual(await tx.gone(99), ['a']);
      await tx.dropGroup('a'); assert.equal(await tx.group('a'), null); assert.deepEqual(await tx.expenses('a'), []); assert.deepEqual(await tx.changes('a', { limit: 9 }), []); assert.equal(await tx.gate('a'), null); assert.deepEqual((await tx.grantsOf('u:1')).map((g) => g.group).sort(), ['b', 'c']); assert.equal((await tx.expenses('b')).length, 1); assert.equal((await tx.changes('c', { limit: 9 })).length, 1);
    });
  });
  it('cuentas, sesiones, permisos y ajustes', async () => {
    const s = open(), user = (id: string, createdAt = 1): User => ({ id, username: `n-${id}`, displayName: 'Ñ', passwordHash: 'x', role: 'user', disabled: false, createdAt, prefs: {} });
    const session = (id: string, u: string | null, expiresAt = 100) => ({ id, digest: `d-${id}`, user: u, expiresAt }), grant = (subject: string, g: string, member: string | null = null, open = true) => ({ subject, group: g, member, open });
    await s.atomic(async (tx) => {
      await tx.saveGroup(group('a')); await tx.saveGroup(group('b')); await tx.saveUser(user('1', 5)); await tx.saveUser(user('2', 6)); await tx.saveUser({ ...user('1', 5), disabled: true, role: 'admin', prefs: { theme: 'noche' } }); assert.deepEqual((await tx.user('1'))!.prefs, { theme: 'noche' });
      assert.deepEqual((await tx.users()).map((u) => [u.id, u.disabled, u.role]), [['1', true, 'admin'], ['2', false, 'user']]); assert.deepEqual(await tx.userByName('n-2'), user('2', 6)); assert.deepEqual(await tx.user('2'), user('2', 6)); assert.equal(await tx.user('9'), null); assert.equal(await tx.userByName('9'), null);
      for (const x of [session('s1', '1'), session('s2', '1'), session('s3', null), session('s4', null, 10), session('s5', '2')]) await tx.saveSession(x); await tx.saveSession(session('s5', '2', 200)); assert.deepEqual(await tx.session('d-s5'), session('s5', '2', 200)); assert.deepEqual(await tx.session('d-s3'), session('s3', null)); assert.equal(await tx.session('no'), null);
      for (const g of [grant('s:s3', 'a', 'ana'), grant('s:s4', 'a'), grant('u:1', 'a', null, false), grant('u:1', 'b')]) await tx.saveGrant(g); await tx.saveGrant(grant('s:s3', 'a', 'luis')); assert.deepEqual(await tx.grant('s:s3', 'a'), grant('s:s3', 'a', 'luis')); assert.deepEqual(await tx.grant('u:1', 'a'), grant('u:1', 'a', null, false)); assert.equal(await tx.grant('u:2', 'a'), null);
      assert.deepEqual((await tx.grantsOf('u:1')).map((g) => g.group).sort(), ['a', 'b']); assert.equal((await tx.grantsIn('a')).length, 3);
      await tx.purgeSessions(10); assert.equal(await tx.session('d-s4'), null); assert.equal(await tx.grant('s:s4', 'a'), null, 'el invitado caducado pierde su permiso'); assert.ok(await tx.grant('s:s3', 'a')); assert.ok(await tx.grant('u:1', 'a'));
      await tx.deleteSessionsOf('1'); assert.equal(await tx.session('d-s1'), null); assert.ok(await tx.session('d-s3')); await tx.deleteSession('d-s3'); assert.equal(await tx.session('d-s3'), null); await tx.deleteGrant('u:1', 'b'); assert.equal((await tx.grantsOf('u:1')).length, 1);
      await tx.saveGate({ group: 'a', owner: '1', password: 'x', deletedAt: null }); await tx.saveGate({ group: 'a', owner: '1', password: 'y', deletedAt: null }); assert.deepEqual(await tx.gate('a'), { group: 'a', owner: '1', password: 'y', deletedAt: null }); assert.equal(await tx.gate('b'), null);
      assert.equal(await tx.setting('k'), null); await tx.saveSetting('k', { a: 1 }); await tx.saveSetting('k', false); assert.equal(await tx.setting('k'), false);
    });
  });

  it('enviar dos veces la misma orden no la aplica dos veces', async () => {
    const t = await scene(open()); await t.dinner(); const send = () => t.run({ id: 'x1', type: 'item.add', expense: 'cena', items: [{ id: 'pan', name: 'Pan', amount: 200, shares: [] }] });
    const [a, b] = await Promise.all([send(), send()]); assert.deepEqual(a, b);
    assert.equal((await t.expense()).items.length, 3); assert.equal((await t.app.history(GROUP)).changes.length, 2); assert.deepEqual(t.seen, [[GROUP, 1], [GROUP, 2]], 'un solo aviso por cambio');
    await assert.rejects(t.run({ id: 'x1', type: 'expense.delete', expense: 'cena' }), ConflictError);
  });
  it('un gasto pasa a ticket y vuelve; cada paso se deshace entero', async () => {
    const t = await scene(open()); await t.run({ type: 'expense.create', expense: { id: 'luz', title: 'Luz', date: '2026-12-27', payers: [{ member: 'ana', amount: null }], items: [{ id: 'l', name: '', amount: 5000 }] } }); const before = await t.expense('luz');
    const r = await t.run({ type: 'expense.itemize', expense: 'luz' }); assert.deepEqual([r.expense!.items, r.expense!.payers], [[], [{ member: 'ana', amount: 5000 }]]); await t.run({ type: 'change.undo', change: r.change!.id }); assert.deepEqual((await t.expense('luz')).items, before.items); assert.deepEqual((await t.expense('luz')).payers, before.payers);
    await t.run({ type: 'expense.itemize', expense: 'luz' }); await t.run({ type: 'item.add', expense: 'luz', items: [{ id: 'fijo', name: 'Fijo', amount: 2000 }, { id: 'consumo', name: 'Consumo', amount: 3000, shares: [{ member: 'ana', mode: 'weight', value: 1 }] }] });
    const s = await t.run({ type: 'expense.simplify', expense: 'luz', item: 'uno' }); assert.equal(s.expense!.items.length, 1); assert.equal(s.expense!.items[0]!.amount, 5000); assert.deepEqual(s.expense!.payers, [{ member: 'ana', amount: null }]);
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

export const TRIP: Trip = { type: 'expense', id: 'recorrido-de-prueba-01', day: '2026-12-27', device: 'phone', input: 'touch', theme: 'auto', version: '2026.12.27', online: true, ms: 5000, result: 'saved', steps: [{ c: 'digit', a: 'tap', t: 10, n: 3 }, { c: 'save', a: 'error', t: 20, n: 1 }, { c: 'save', a: 'tap', t: 30, n: 1 }] };
/** Lo mismo para la medición de uso. */
export function usageSuite(name: string, open: () => UsageLog): void {
  const it = (what: string, fn: () => Promise<void>) => test(`${name}, medición: ${what}`, fn), id = (n: number) => `recorrido-de-prueba-0${n}`, at = (n: number, x: Partial<Trip> = {}) => ({ ...TRIP, id: id(n), ...x }) as Trip;
  it('repetir no duplica, y de un mismo recorrido queda la versión más larga', async () => {
    const l = open(); assert.equal(await l.save([at(1, { ms: 100, result: 'abandoned', steps: [] }), at(2)], []), 2); assert.equal(await l.save([at(2)], []), 0); assert.equal(await l.save([at(1, { input: 'keyboard' })], []), 1); assert.equal(await l.save([at(1, { ms: 200, result: 'abandoned' }), { ...at(1, { ms: 9000, result: 'looked', steps: [] }), type: 'ticket' } as Trip], []), 0);
    assert.equal(await l.count(), 2); assert.deepEqual(await l.trips('2026-01-01'), [{ ...at(1, { input: 'keyboard' }), after: null }, { ...at(2), after: null }]);
  });
  it('lo que pasó después se anota una sola vez, aunque llegue junto', async () => {
    const l = open(); assert.equal(await l.save([at(1)], [{ id: id(1), after: 'undone' }, { id: id(1), after: 'corrected' }, { id: id(9), after: 'undone' }]), 2); await l.save([at(1, { ms: 6000 })], []); assert.deepEqual((await l.trips('2026-12-27')).map((t) => [t.ms, t.after]), [[6000, 'undone']]); assert.deepEqual(await l.trips('2026-12-28'), []);
  });
  it('lo antiguo queda en totales por día, y se suma a lo que ya hubiera', async () => {
    const l = open(), old = { day: '2026-06-01' }, sum = { ...old, type: 'expense', device: 'phone', input: 'touch', version: '2026.12.27' }; await l.save([at(1, old), at(2, { ...old, ms: 7000 }), at(3, { ...old, result: 'cancelled' }), at(4)], [{ id: id(2), after: 'corrected' }]);
    assert.equal(await l.fold('2026-06-02'), 3); assert.equal(await l.fold('2026-06-02'), 0); assert.equal(await l.count(), 1); assert.deepEqual(await l.totals(), [{ ...sum, result: 'cancelled', n: 1, ms: 5000, taps: 4, fixed: 0 }, { ...sum, result: 'saved', n: 2, ms: 12000, taps: 8, fixed: 1 }]);
    await l.save([at(5, old)], []); assert.equal(await l.fold('2026-06-02'), 1); assert.deepEqual((await l.totals()).map((t) => [t.result, t.n, t.taps]), [['cancelled', 1, 4], ['saved', 3, 12]]);
  });
}
