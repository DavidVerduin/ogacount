import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { decideExpense, expenseContent, type OnExpense } from '../application/apply.ts';
import type { Command } from '../application/contract.ts';
import { ConflictError, NotFoundError } from '../application/errors.ts';
import { expenseOf, outbox, project, type Reply, type Waiting } from '../application/outbox.ts';
import type { Actor, ExpenseRecord } from '../application/ports.ts';
import type { Shelf } from '../application/usage-queue.ts';
import type { Group } from '../domain/group.ts';
import { RuleError } from '../domain/rule.ts';
import { order } from './arbitrary.ts';
import { memoryStore, shelf } from './memory.ts';
import { ANA, GROUP, LUIS, scene } from './suite.ts';

const RUNS = Number(process.env['FC_RUNS'] ?? 300), TEXT = { head: 'Cambio', details: [] };
type Fault = 'bien' | 'no sale' | 'no vuelve'; type Body = OnExpense extends infer C ? (C extends { id: string } ? Omit<C, 'id'> : never) : never;
const expense = (id: string, title = 'Taxi') => ({ type: 'expense.create', expense: { id, title, date: '2026-12-27', payers: [{ member: 'ana', amount: null }], items: [{ id: `${id}-l`, name: '', amount: 1000 }] } }) as Body;
const join = (item: string, member: string, e = 'cena') => ({ type: 'item.join', expense: e, item, member }) as Body;
let n = 0;

/** Un móvil: lo que tenía del grupo la última vez que hubo conexión y su cola. `faults`: qué pasa con cada envío. */
async function phone(app: Awaited<ReturnType<typeof scene>>['app'], actor: Actor, clock = () => 1000) {
  const disk = shelf(); let box = outbox({ shelf: disk, prefix: 'cola', now: clock }), group!: Group, all: ReadonlyMap<string, ExpenseRecord> = new Map(); const told: [string, string][] = [];
  const pull = async () => { const r = await app.read(GROUP); group = r.group; all = new Map(r.expenses.map((e) => [e.id, e])); };
  const send = (faults: Fault[]) => async (w: Waiting): Promise<Reply> => {
    const f = faults.shift() ?? 'bien'; if (f === 'no sale') return 'later';
    try { const r = await app.execute(w.group, actor, w.command as Command); if (r.change || f === 'bien') told.push([w.command.id, r.change ? 'guardada' : 'ya estaba así']); } // lo que no cambió nada no queda escrito: sin respuesta, no se sabe
    catch (e) { if (!(e instanceof RuleError || e instanceof NotFoundError || e instanceof ConflictError)) throw e; if (f === 'bien') return { refused: e.message }; }
    return f === 'bien' ? 'ok' : 'later';
  };
  await pull();
  return {
    disk, told, pull, get box() { return box; }, get seen() { return project(group, all, box.list); },
    /** Falso si el propio móvil ya sabe que no se puede. */
    give(c: Body) { const command = { ...c, id: `o${++n}` } as Waiting['command']; try { decideExpense(group, this.seen.get(expenseOf(command)), command, 1); } catch { return ''; } box.add({ group: GROUP, place: 'Piso', text: TEXT, command }); return command.id; },
    drain: (...faults: Fault[]) => box.drain(send(faults)), reopen() { box = outbox({ shelf: disk, prefix: 'cola', now: clock }); },
  };
}
const content = (m: Iterable<ExpenseRecord>) => JSON.parse(JSON.stringify(Object.fromEntries([...m].map((e) => [e.id, expenseContent(e)]))));

test('un gasto apuntado sin conexión llega una sola vez, aunque se cierre la aplicación y se pierda la respuesta', async () => {
  const t = await scene(memoryStore()), p = await phone(t.app, ANA); assert.ok(p.give(expense('taxi'))); assert.equal(p.seen.get('taxi')!.title, 'Taxi'); assert.deepEqual((await t.app.read(GROUP)).expenses, []);
  assert.equal(await p.drain('no sale'), false); p.reopen(); assert.equal(p.box.list.length, 1); assert.equal(p.seen.get('taxi')!.title, 'Taxi'); assert.equal(await p.drain('no vuelve'), false); assert.equal(p.box.list.length, 1, 'sin respuesta, no se sabe: se repite'); p.reopen();
  assert.equal(await p.drain(), true); assert.equal(p.box.list.length, 0); assert.equal(p.disk.m.size, 0); const { expenses } = await t.app.read(GROUP), { changes } = await t.app.history(GROUP); assert.equal(expenses.length, 1); assert.equal(changes.length, 1); assert.deepEqual(content(p.seen.values()), {}, 'el móvil aún no ha mirado'); await p.pull(); assert.deepEqual(content(p.seen.values()), content(expenses));
});
test('dos móviles sin red cambian el mismo ticket y se queda lo de los dos', async () => {
  const t = await scene(memoryStore()); await t.dinner(); const a = await phone(t.app, ANA), b = await phone(t.app, LUIS);
  for (const c of [join('cena-vino', 'ana'), { type: 'expense.edit', expense: 'cena', changes: { title: 'Cena en el puerto' } }, { type: 'item.add', expense: 'cena', items: [{ id: 'pan', name: 'Pan', amount: 200, shares: [] }] }, join('pan', 'ana')] as Body[]) assert.ok(a.give(c));
  for (const c of [join('cena-vino', 'luis'), { type: 'expense.edit', expense: 'cena', changes: { date: '2026-12-26' } }, { type: 'extra.set', expense: 'cena', extra: { id: 'p', kind: 'tip', amount: 300, shares: null } }, join('cena-carne', 'luis')] as Body[]) assert.ok(b.give(c));
  await a.drain(); await b.drain(); const e = await t.expense(); assert.deepEqual([a.box.list.length, b.box.list.length], [0, 0]); assert.deepEqual([e.title, e.date, e.extras.length], ['Cena en el puerto', '2026-12-26', 1]);
  for (const [item, l] of [['cena-vino', ['ana', 'luis']], ['cena-carne', ['luis']], ['pan', ['ana']]] as const) assert.deepEqual(await t.who(item), l);
});
test('lo que ya no es posible se aparta con su motivo, sin detener lo demás', async () => {
  const t = await scene(memoryStore()); await t.dinner(); const p = await phone(t.app, ANA), line = p.give(join('cena-vino', 'ana')), meat = p.give(join('cena-carne', 'ana')); await t.run({ type: 'item.remove', expense: 'cena', item: 'cena-vino' });
  assert.equal(await p.drain(), true); assert.deepEqual(p.box.list.map((w) => [w.command.id, w.failed]), [[line, 'Esa línea ya no existe']]); assert.deepEqual(await t.who('cena-carne'), ['ana']); assert.ok(p.told.some(([id]) => id === meat)); p.reopen(); assert.equal(p.box.list[0]!.failed, 'Esa línea ya no existe', 'se recuerda al cerrar');
  assert.ok(!(await t.app.history(GROUP)).changes.some((c) => c.id === line)); const undo = (await t.app.history(GROUP)).changes.find((c) => c.type === 'item.remove')!; await t.run({ type: 'change.undo', change: undo.id }); p.box.retry(line); assert.equal(p.box.list[0]!.failed, null); await p.drain(); assert.deepEqual(await t.who('cena-vino'), ['ana']); assert.equal(p.box.list.length, 0);
});
test('si no se admite el alta, lo que se hizo después con ese gasto va con ella', async () => {
  const t = await scene(memoryStore()); await t.dinner(); const p = await phone(t.app, ANA), up = p.give(expense('taxi')), edit = p.give({ type: 'expense.edit', expense: 'taxi', changes: { title: 'Taxi al hotel' } }), other = p.give(join('cena-vino', 'ana')); await t.run({ type: 'group.edit', changes: { archived: true } });
  await p.drain(); assert.deepEqual(p.box.list.map((w) => [w.command.id, w.failed]), [[up, 'Este grupo está archivado: solo se puede consultar'], [edit, ''], [other, 'Este grupo está archivado: solo se puede consultar']]); assert.deepEqual([...p.seen.keys()], ['cena'], 'lo apartado ya no se enseña');
  await t.run({ type: 'group.edit', changes: { archived: false } }); p.box.retry(up); p.box.drop(other); await p.drain(); assert.equal(p.box.list.length, 0); assert.equal((await t.expense('taxi')).title, 'Taxi al hotel'); assert.deepEqual(await t.who('cena-vino'), []);
  p.box.retry('nada'); p.box.drop('nada'); const a = p.give(expense('bus')); p.give({ type: 'expense.delete', expense: 'bus' }); const rest = p.give(expense('tren')); p.box.drop(a); assert.deepEqual(p.box.list.map((w) => w.command.id), [rest], 'descartar el alta descarta lo suyo, y nada más'); assert.equal(p.disk.m.size, 1);
});
test('un grupo que pide la contraseña no detiene a los demás, y sin conexión se para', async () => {
  const box = outbox({ shelf: shelf(), prefix: 'cola', now: () => 1 }), sent: string[] = [], add = (group: string, id: string) => box.add({ group, place: group, text: TEXT, command: { ...expense(id), id } as Waiting['command'] }); add('a', 'a1'); add('b', 'b1'); add('a', 'a2'); add('b', 'b2');
  assert.equal(await box.drain(async (w) => { sent.push(w.command.id); return w.group === 'a' ? 'closed' : 'ok'; }), true); assert.deepEqual(sent, ['a1', 'b1', 'b2']); assert.deepEqual(box.list.map((w) => w.command.id), ['a1', 'a2']); sent.length = 0;
  assert.equal(await box.drain(async (w) => { sent.push(w.command.id); return 'later'; }), false); assert.deepEqual(sent, ['a1']); add('c', 'c1'); box.clear('a'); assert.deepEqual(box.list.map((w) => w.group), ['c']); assert.ok(box.has('c1') && !box.has('a1')); box.clear(); assert.equal(box.list.length, 0);
  add('a', 'a1'); await box.drain(async (w) => { if (w.command.id === 'a1') add('a', 'a9'); sent.push(w.command.id); return 'ok'; }); assert.equal(sent.at(-1), 'a9', 'lo que llega mientras se envía también sale'); assert.equal(box.list.length, 0);
});
test('se conserva el orden aunque se atrase el reloj, y dos pestañas comparten la cola', () => {
  let now = 5000; const disk = shelf(new Map([['otra', 'x'], ['cola.roto', '{'], ['cola.vacio', 'null'], ['cola.raro', '{"group":"g"}']])), open = () => outbox({ shelf: disk, prefix: 'cola', now: () => now }), ids = (b: ReturnType<typeof open>) => b.list.map((w) => w.command.id), add = (b: ReturnType<typeof open>, id: string) => b.add({ group: GROUP, place: 'Piso', text: TEXT, command: { ...expense(id), id } as Waiting['command'] });
  const a = open(), b = open(); assert.equal(add(a, 'x1'), true); now = 100; add(a, 'x2'); now = 6000; add(a, 'x3'); assert.deepEqual(ids(open()), ['x1', 'x2', 'x3']); assert.deepEqual(a.list.map((w) => w.at), [5000, 100, 6000]); assert.deepEqual(ids(b), []); b.reload(); assert.deepEqual(ids(b), ['x1', 'x2', 'x3']); b.drop('x1'); a.reload(); assert.deepEqual(ids(a), ['x2', 'x3']); assert.equal(disk.m.get('otra'), 'x');
});
test('sin sitio en el dispositivo se avisa a quien la da, y la orden sigue mientras no se cierre', async () => {
  const no = (): never => { throw new Error('lleno'); }, disk = shelf(), full: Shelf = { ...disk, get length() { return disk.m.size; }, setItem: no, removeItem: no }, box = outbox({ shelf: full, prefix: 'cola', now: () => 1 }), command = { ...expense('taxi'), id: 'x' } as Waiting['command'];
  assert.equal(box.add({ group: GROUP, place: 'Piso', text: TEXT, command }), false); box.reload(); assert.equal(box.list.length, 1); await box.drain(async () => ({ refused: 'no' })); assert.equal(box.list[0]!.failed, 'no'); box.retry('x'); await box.drain(async () => 'ok'); assert.equal(box.list.length, 0); assert.deepEqual(outbox({ shelf: { ...full, key: no, length: 3 }, prefix: 'cola', now: () => 1 }).list, []);
});
test('lo que enseña el móvil sin conexión es lo que queda después en el servidor', async () => {
  await fc.assert(fc.asyncProperty(fc.array(order, { maxLength: 12 }), async (l) => {
    const t = await scene(memoryStore()); await t.dinner(); const p = await phone(t.app, ANA); p.give(expense('taxi')); for (const c of l) p.give(c as Body); const seen = content(p.seen.values());
    await p.drain(); assert.deepEqual(p.box.list, [], 'lo que el móvil da por bueno, el servidor lo admite'); assert.deepEqual(content((await t.app.read(GROUP)).expenses), seen);
  }), { numRuns: RUNS });
});
test('con cortes, cierres y dos personas a la vez, cada orden acaba guardada una vez o apartada con su motivo', async () => {
  const who = fc.constantFrom(0, 1), fault = fc.constantFrom<Fault>('bien', 'bien', 'no sale', 'no vuelve'), step = fc.oneof(fc.record({ who, give: order }), fc.record({ who, drain: fc.array(fault, { maxLength: 4 }) }), fc.record({ who, close: fc.constant(true) }), fc.record({ who, pull: fc.constant(true) }));
  await fc.assert(fc.asyncProperty(fc.array(step, { maxLength: 30 }), async (steps) => {
    const t = await scene(memoryStore()); await t.dinner(); const phones = [await phone(t.app, ANA), await phone(t.app, LUIS)], given: string[][] = [[], []];
    for (const s of steps) { const p = phones[s.who]!; if ('give' in s) { const id = p.give(s.give as Body); if (id) given[s.who]!.push(id); } else if ('drain' in s) await p.drain(...s.drain); else if ('close' in s) p.reopen(); else await p.pull(); }
    for (const p of phones) assert.equal(await p.drain(), true); for (const p of phones) await p.pull(); assert.deepEqual(content(phones[0]!.seen.values()), content(phones[1]!.seen.values()), 'los dos acaban viendo lo mismo');
    const saved = (await t.app.history(GROUP, { limit: 1000 })).changes.map((c) => c.id); assert.equal(new Set(saved).size, saved.length);
    phones.forEach((p, i) => { const out = new Map(p.box.list.map((w) => [w.command.id, w.failed])), told = new Map(p.told); for (const id of given[i]!) { assert.ok(told.has(id) !== out.has(id), 'ni perdida ni repetida'); if (told.get(id) === 'guardada') assert.ok(saved.includes(id)); if (out.has(id)) assert.ok(out.get(id) && !saved.includes(id)); } });
  }), { numRuns: RUNS });
});
