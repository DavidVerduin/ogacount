import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { unpack } from '../application/backup.ts';
import { backup, command, type Command } from '../application/contract.ts';
import { ConflictError, NotFoundError } from '../application/errors.ts';
import { groupService } from '../application/groups.ts';
import { tell } from '../application/story.ts';
import { daysBetween, isDate, monthsBetween, shift, shiftMonths } from '../domain/dates.ts';
import { breakdown } from '../domain/expense.ts';
import { MAX_REPEATS, checkRepeat, everyName, firstAt, occurrence, occurrenceId, upcoming, type Every, type Repeat, type Rule } from '../domain/repeat.ts';
import { memoryStore } from './memory.ts';
import { GROUP, LUIS, scene } from './suite.ts';

const RUNS = Number(process.env['FC_RUNS'] ?? 2000), ana = [{ member: 'ana', amount: null }];
const rule = (x: Partial<Rule> = {}): Rule => ({ id: 'net', title: 'Internet', note: '', every: 'month', from: '2027-01-31', until: null, paused: false, payers: ana, amount: 3000, shares: null, ...x });
/** Las `n` primeras veces. */
function times(r: Rule, n: number): (string | null)[] {
  const out: (string | null)[] = []; let since: string | null = r.from;
  while (since && out.length < n) { const date: string | null = firstAt(r, since); out.push(date); since = date && shift(date, 1); }
  return out;
}

test('el día 31 es el último de los meses cortos y vuelve a ser 31 en los largos', () => {
  assert.deepEqual(times(rule(), 5), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31']);
  assert.deepEqual(times(rule({ from: '2024-02-29', every: 'year' }), 5), ['2024-02-29', '2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29']);
  assert.deepEqual(times(rule({ from: '2026-12-28', every: 'week' }), 3), ['2026-12-28', '2027-01-04', '2027-01-11']);
  assert.deepEqual(times(rule({ from: '2027-01-10', until: '2027-03-10' }), 9), ['2027-01-10', '2027-02-10', '2027-03-10', null]); assert.equal(firstAt(rule({ from: '2027-01-10' }), '2020-01-01'), '2027-01-10');
  assert.deepEqual((['week', 'month', 'year'] as const).map(everyName), ['cada semana', 'cada mes', 'cada año']);
});
test('ir directo a una fecha da lo mismo que ir de una en una', () => {
  const date = fc.integer({ min: 0, max: 20_000 }).map((n) => shift('1990-01-01', n));
  fc.assert(fc.property(date, fc.integer({ min: 0, max: 1500 }), fc.constantFrom<Every>('week', 'month', 'year'), (from, gap, every) => {
    const since = shift(from, gap), step = (n: number) => (every === 'week' ? shift(from, 7 * n) : shiftMonths(from, every === 'month' ? n : 12 * n)); let n = 0; while (step(n) < since) n++;
    assert.equal(firstAt(rule({ from, every }), since), step(n)); assert.ok(isDate(step(n)));
  }), { numRuns: RUNS });
  const t = performance.now(); assert.equal(firstAt(rule({ from: '1970-01-01', every: 'week' }), '9999-01-01'), '9999-01-07'); assert.ok(performance.now() - t < 50, 'una fecha muy lejana no entretiene al servidor');
});
test('fechas: días y meses de diferencia', () => {
  assert.equal(shift('2027-01-01', -1), '2026-12-31'); assert.equal(shift('2024-02-28', 1), '2024-02-29'); assert.equal(daysBetween('2026-12-31', '2027-01-02'), 2); assert.equal(monthsBetween('2026-12-31', '2027-02-01'), 2);
  assert.equal(shiftMonths('2027-01-31', -2), '2026-11-30'); assert.equal(shiftMonths('2026-11-30', 1), '2026-12-30'); assert.equal(shiftMonths('2026-12-05', 1), '2027-01-05');
});
test('cuándo toca después de un cambio', () => {
  const old: Repeat = { ...rule({ from: '2026-11-05' }), next: '2027-01-05' }, { next: _, ...same } = old, at = (x: Partial<Rule>, o: Repeat | undefined = old, today = '2027-01-10') => upcoming({ ...same, ...x }, o, today);
  assert.equal(at({ amount: 1 }), '2027-01-05', 'lo que no cambia el calendario no salta lo que aún no se ha apuntado'); assert.equal(at({ until: '2027-01-04' }), null); assert.equal(at({ from: '2026-11-12' }), '2027-01-12'); assert.equal(at({ every: 'year' }), '2027-11-05');
  assert.equal(at({ paused: true }), '2027-02-05'); assert.equal(at({}, { ...old, paused: true }), '2027-02-05', 'lo de la pausa no se recupera'); assert.equal(at({}, { ...old, next: null, until: '2026-12-31' }), '2027-02-05'); assert.equal(upcoming(same, undefined, '2027-01-10'), '2027-02-05');
});
test('lo que no puede repetirse se dice al guardarlo, no el día que toca', () => {
  const here = new Set(['ana', 'luis']), bad = (x: Partial<Rule>, why: RegExp) => assert.throws(() => checkRepeat(rule(x), here, 'EUR'), why); checkRepeat(rule(), here, 'EUR'); checkRepeat(rule({ until: '2027-01-31', shares: [{ member: 'luis', mode: 'weight', value: 1 }], payers: [{ member: 'ana', amount: 1000 }, { member: 'luis', amount: 2000 }] }), here, 'EUR');
  bad({ from: '2027-02-30' }, /La fecha no es/); bad({ until: '2027-02-30' }, /en que termina/); bad({ until: '2027-01-30' }, /antes de empezar/); bad({ amount: 0 }, /Escribe el importe/); bad({ title: ' ' }, /nombre/); bad({ shares: [] }, /entre quién/);
  bad({ payers: [{ member: 'eva', amount: null }] }, /«Internet» se repite y cuenta con alguien que ya no participa/); bad({ shares: [{ member: 'eva', mode: 'weight', value: 1 }] }, /ya no participa/); bad({ payers: [{ member: 'ana', amount: 1000 }, { member: 'luis', amount: 1999 }] }, /no suma/); bad({ shares: [{ member: 'ana', mode: 'fixed', value: 4000 }] }, /./);
});
test('el céntimo suelto no le toca siempre al mismo', () => {
  const r = rule({ amount: 1001 }), w = ['ana', 'luis'].map((member) => ({ member, weight: 1 })), more = new Set(times(r, 12).map((d) => breakdown(occurrence(r, d!, w)).shares.get('ana'))); assert.deepEqual([...more].sort(), [500, 501]);
  assert.equal(occurrenceId(r, '2027-01-31'), 'net-2027-01-31');
});

/** Un grupo el 1 de enero de 2027, con atajos para lo que se repite. */
async function start(store = memoryStore()) {
  const t = await scene(store); t.day.today = '2027-01-01';
  const set = (x: object = {}, more: object = {}) => t.run({ type: 'repeat.set', repeat: { id: 'net', title: 'Internet', every: 'month', from: '2027-01-01', payers: ana, amount: 3000, ...x }, ...more } as never);
  const dates = async (id = 'net') => (await t.app.read(GROUP)).expenses.filter((e) => e.repeat === id && !e.deleted).map((e) => e.date), on = async (today: string) => { t.day.today = today; await t.app.repeat(); return dates(); };
  const rules = async () => (await t.app.read(GROUP)).group.repeats!, last = async () => (await t.app.history(GROUP, { limit: 1 })).changes[0]!;
  return { ...t, store, set, dates, on, rules, last };
}
test('se apunta el primer día y cada mes, una sola vez, y avisa', async () => {
  const t = await start(), r = await t.set(); assert.equal(r.change!.type, 'repeat.set'); assert.deepEqual(await t.dates(), ['2027-01-01'], 'el de hoy, al momento'); assert.deepEqual(t.seen.map(([, n]) => n), [1, 2]);
  const e = await t.expense('net-2027-01-01'); assert.deepEqual([e.title, e.repeat, e.kind, Object.fromEntries(breakdown(e).shares)], ['Internet', 'net', 'expense', { ana: 1000, luis: 1000, marta: 1000 }]); assert.deepEqual(e.weights.map((w) => w.member), ['ana', 'luis', 'marta']);
  const c = await t.last(); assert.deepEqual([c.type, c.expense, c.actor, c.title], ['repeat.run', 'net-2027-01-01', { id: 'ogacount', name: 'Ogacount', member: null }, 'Internet']);
  assert.deepEqual(await t.on('2027-01-31'), ['2027-01-01']); assert.deepEqual(await t.on('2027-02-01'), ['2027-01-01', '2027-02-01']); await t.app.repeat(); assert.equal((await t.dates()).length, 2); assert.equal(t.seen.length, 3, 'si no toca nada, no avisa'); assert.equal((await t.rules())[0]!.next, '2027-03-01');
});
test('con el servidor apagado varios meses se apunta todo lo que faltaba, una vez', async () => {
  const t = await start(); await t.set({ from: '2027-01-31' }); assert.deepEqual(await t.dates(), []);
  const again = groupService({ store: t.store, clock: { now: () => 9 }, calendar: { today: () => '2027-04-30' }, publisher: { changed: () => {} } }); await Promise.all([again.repeat(), again.repeat(), t.on('2027-04-30')]);
  assert.deepEqual(await t.dates(), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']); assert.equal((await t.app.balances(GROUP)).balances.find((b) => b.member === 'ana')!.amount, 8000);
});
test('una regla que empezó antes se pone al día, pero no más de un año atrás', async () => {
  const t = await start(); await t.set({ from: '2026-11-15' }); assert.deepEqual(await t.dates(), ['2026-11-15', '2026-12-15']); await t.set({ id: 'old', from: '2026-01-01' }); assert.equal((await t.dates('old')).length, 13); await assert.rejects(t.set({ id: 'older', from: '2025-12-31' }), /hace un año/);
});
test('cambiar la regla no toca lo ya apuntado', async () => {
  const t = await start(); await t.set({ note: 'Fibra' }); await t.set({ amount: 4500, title: 'Fibra' }); assert.deepEqual([(await t.expense('net-2027-01-01')).items[0]!.amount, (await t.expense('net-2027-01-01')).note], [3000, 'Fibra']); assert.deepEqual(await t.dates(), ['2027-01-01']);
  await t.on('2027-02-01'); const e = await t.expense('net-2027-02-01'); assert.deepEqual([e.title, e.items[0]!.amount, e.note], ['Fibra', 4500, '']); assert.equal((await t.set({ amount: 4500, title: 'Fibra' })).change, null, 'sin cambios no hay renglón');
});
test('cambiar desde una fecha: la de antes sigue hasta ese día', async () => {
  const t = await start(); await t.set(); await t.set({ id: 'net2', from: '2027-03-01', amount: 4000 }, { replaces: 'net' }); assert.deepEqual((await t.rules()).map((r) => [r.id, r.until, r.next]), [['net', '2027-02-28', '2027-02-01'], ['net2', null, '2027-03-01']]);
  await t.on('2027-04-01'); assert.deepEqual(await t.dates(), ['2027-01-01', '2027-02-01']); assert.deepEqual(await t.dates('net2'), ['2027-03-01', '2027-04-01']); assert.equal((await t.rules())[0]!.next, null);
  await assert.rejects(t.set({ id: 'net3' }, { replaces: 'nada' }), NotFoundError); await assert.rejects(t.set({ id: 'net' }, { replaces: 'net2' }), /ya se usó/);
});
test('pausar, reanudar y terminar', async () => {
  const t = await start(), pause = (paused: boolean) => t.run({ type: 'repeat.pause', repeat: 'net', paused }); await t.set(); await pause(true); assert.deepEqual(await t.on('2027-03-15'), ['2027-01-01']); await t.set({ amount: 9000 }); assert.equal((await t.rules())[0]!.paused, true, 'editarla no la reanuda');
  await pause(false); await t.app.repeat(); assert.deepEqual(await t.dates(), ['2027-01-01'], 'lo de la pausa no se recupera'); assert.deepEqual(await t.on('2027-04-01'), ['2027-01-01', '2027-04-01']);
  await pause(true); t.day.today = '2027-05-01'; await pause(false); assert.deepEqual(await t.dates(), ['2027-01-01', '2027-04-01', '2027-05-01'], 'si toca hoy, se apunta al reanudar');
  await t.run({ type: 'repeat.remove', repeat: 'net' }); assert.deepEqual(await t.rules(), []); assert.equal((await t.on('2027-09-01')).length, 3); await assert.rejects(t.run({ type: 'repeat.remove', repeat: 'net' }), NotFoundError); await assert.rejects(pause(true), NotFoundError);
});
test('deshacer: el gasto borrado no vuelve solo, y la regla quitada vuelve sin repetir nada', async () => {
  const t = await start(); await t.set(); const first = (await t.last()).id; await t.run({ type: 'change.undo', change: first }); assert.deepEqual(await t.dates(), []); await t.app.repeat(); assert.deepEqual(await t.dates(), [], 'borrado se queda');
  const gone = await t.run({ type: 'repeat.remove', repeat: 'net' }); await t.on('2027-03-15'); await t.run({ type: 'change.undo', change: gone.change!.id }); assert.equal((await t.rules())[0]!.next, '2027-04-01'); assert.deepEqual(await t.on('2027-04-01'), ['2027-04-01']);
  await t.run({ type: 'change.undo', change: (await t.app.history(GROUP)).changes.find((c) => c.type === 'repeat.set')!.id }); assert.deepEqual(await t.rules(), []); assert.deepEqual(await t.dates(), ['2027-04-01'], 'quitar la regla deja sus gastos');
});
test('si el gasto de ese día ya existe, la regla sigue con el siguiente', async () => {
  const t = await start(); await t.set(); const g = (await t.app.read(GROUP)).group; await t.store.atomic((tx) => tx.saveGroup({ ...g, repeats: g.repeats!.map((r) => ({ ...r, next: '2027-01-01' })) })); t.seen.length = 0; assert.deepEqual(await t.on('2027-01-02'), ['2027-01-01']); assert.equal((await t.rules())[0]!.next, '2027-02-01'); assert.deepEqual(t.seen, []);
});
test('un grupo archivado no apunta nada, y al abrirlo no recupera lo de ese tiempo', async () => {
  const t = await start(), archived = (v: boolean) => t.run({ type: 'group.edit', changes: { archived: v } }); await t.set(); await archived(true); assert.deepEqual(await t.on('2027-03-15'), ['2027-01-01']); await assert.rejects(t.set({ amount: 1 }), /archivado/); await archived(false); assert.equal((await t.rules())[0]!.next, '2027-04-01');
});
test('quien participa en algo que se repite no se puede quitar sin cambiarlo antes, y quien llega entra si es entre todos', async () => {
  const t = await start(), off = (id: string) => t.run({ type: 'group.edit', changes: { members: [{ id, active: false }] } }); await t.set(); await t.set({ id: 'gym', title: 'Gimnasio', shares: [{ member: 'luis', mode: 'weight', value: 1 }] });
  await assert.rejects(off('ana'), /«Internet» se repite/); await assert.rejects(off('luis'), /«Gimnasio» se repite/); await off('marta'); await t.run({ type: 'member.add', member: { id: 'eva', name: 'Eva' } }); await t.on('2027-02-01');
  assert.deepEqual([...breakdown(await t.expense('net-2027-02-01')).shares.keys()], ['ana', 'luis', 'eva']); await t.run({ type: 'repeat.remove', repeat: 'gym' }); await off('luis');
});
test('un grupo que falla no deja sin los suyos a los demás', async () => {
  const t = await start(), other = 'grupo-de-prueba-0000002'; await t.set({ from: '2027-02-01' }); const g = (await t.app.read(GROUP)).group; await t.store.atomic((tx) => tx.saveGroup({ ...g, id: other })); await t.store.atomic((tx) => tx.saveGroup({ ...g, repeats: g.repeats!.map((r) => ({ ...r, title: '' })) })); t.day.today = '2027-02-01';
  await assert.rejects(t.app.repeat(), /Ponle un nombre/); assert.equal((await t.app.read(other)).expenses.length, 1); assert.equal((await t.app.read(GROUP)).expenses.length, 0);
  const r = await t.run({ type: 'member.add', member: { id: 'eva', name: 'Eva' } }).catch((e: unknown) => e); assert.match(String(r), /nombre/, 'la orden se comprueba entera');
});
test('hay un máximo, y los identificadores dejan sitio a la fecha', async () => {
  const t = await start(); const g = (await t.app.read(GROUP)).group, full = Array.from({ length: MAX_REPEATS }, (_, i): Repeat => ({ ...rule({ id: `r${i}`, from: '2030-01-01' }), next: '2030-01-01' })); await t.store.atomic((tx) => tx.saveGroup({ ...g, repeats: full }));
  await assert.rejects(t.set(), /50 gastos que se repiten/); await t.store.atomic((tx) => tx.saveGroup({ ...g, repeats: [full[0]!, full[0]!] })); await assert.rejects(t.set(), /mismo identificador/);
  const parse = (x: object) => command.parse({ id: 'c', type: 'repeat.set', repeat: { id: 'a'.repeat(50), title: 'x', every: 'week', from: '2027-01-01', payers: ana, amount: 1, ...x } }, ''); parse({}); for (const x of [{ id: 'a'.repeat(51) }, { every: 'day' }, { amount: 0 }, { paused: true }]) assert.throws(() => parse(x));
});
test('la copia se lleva lo que se repite, en pausa y con su historial', async () => {
  const t = await start(); await t.set(); await t.set({ amount: 4000 }); const file = backup.parse(JSON.parse(JSON.stringify(await t.app.backup(GROUP))), ''), x = unpack(file, 'grupo-copiado-000000001');
  assert.deepEqual(x.group.repeats!.map((r) => [r.id, r.amount, r.paused]), [['net', 4000, true]]); assert.deepEqual(x.changes.map((c) => c.type), ['repeat.set', 'repeat.run', 'repeat.set']); assert.equal(x.expenses[0]!.repeat, 'net');
  const { repeats: _, ...old } = file.group; assert.equal('repeats' in unpack({ ...file, group: old, changes: [] }, 'grupo-copiado-000000001').group, false, 'las copias de antes siguen valiendo');
  assert.throws(() => unpack({ ...file, group: { ...file.group, repeats: file.group.repeats!.map((r) => ({ ...r, payers: [{ member: 'nadie', amount: null }] })) } }, 'grupo-copiado-000000001'), /ya no participa/);
});
test('el historial lo cuenta con palabras', async () => {
  const t = await start(), nb = (s: string) => s.replace(/[\u202f\u00a0]/g, ' '), say = async (c: Command['type'] | null = null) => { const { changes } = await t.app.history(GROUP, { limit: 5 }), ch = c ? changes.find((x) => x.type === c)! : changes[0]!, { group } = await t.app.read(GROUP), s = tell(ch, { members: group.members, repeats: group.repeats, expense: null, currency: 'EUR', day: (d) => d.slice(5) }); return [s.head, ...s.details].map(nb); };
  await t.set(); assert.deepEqual(await say(), ['Apuntado solo: «Internet»', '30,00 €, pagó Ana']); assert.deepEqual(await say('repeat.set'), ['Se repetirá cada mes: «Internet»', '30,00 €, paga Ana', 'Desde: 01-01']);
  await t.run({ type: 'repeat.pause', repeat: 'net', paused: true }); assert.deepEqual(await say(), ['En pausa: «Internet»']); await t.run({ type: 'repeat.pause', repeat: 'net', paused: false }); assert.deepEqual(await say(), ['Se reanuda: «Internet»']);
  await t.set({ id: 'net2', from: '2027-03-01', payers: [{ member: 'ana', amount: 1000 }, { member: 'luis', amount: 2000 }] }, { replaces: 'net' }); assert.deepEqual(await say(), ['Cambia lo que se repite: «Internet»', '30,00 €, paga Ana 10,00 € y Luis 20,00 €', 'Desde: 03-01']);
  const two = { id: 'net2', from: '2027-03-01' }; await t.set({ ...two, title: 'Fibra', note: 'Nueva', every: 'year', amount: 5000, until: '2029-01-01', shares: [{ member: 'luis', mode: 'weight', value: 1 }] });
  assert.deepEqual(await say(), ['Cambio en «Fibra», que se repite', 'Nombre: «Fibra» (antes, «Internet»)', 'Se repite: cada año (antes, cada mes)', 'Paga: Ana (antes, Ana 10,00 € y Luis 20,00 €)', 'Importe: 50,00 € (antes, 30,00 €)', 'Nota: «Nueva»', 'Hasta: 01-01', 'Reparto: a medida']);
  await t.set({ ...two, title: 'Fibra', from: '2027-03-02', every: 'year', amount: 5000, shares: [{ member: 'ana', mode: 'fixed', value: 1000 }, { member: 'marta', mode: 'weight', value: 1 }] }); assert.deepEqual(await say(), ['Cambio en «Fibra», que se repite', 'Desde: 03-02 (antes, 03-01)', 'Nota: sin nota', 'Hasta: sin fecha de fin', 'Participa Marta', 'Ya no participa Luis', 'Ana: 10,00 € fijos']);
  await t.set({ ...two, title: 'Fibra', from: '2027-03-02', every: 'year', amount: 5000 }); assert.deepEqual(await say(), ['Cambio en «Fibra», que se repite', 'Reparto: entre todos']); await t.run({ type: 'change.undo', change: (await t.last()).id }); assert.equal((await say())[0], 'Deshecho un cambio en «Fibra», que se repite');
  await t.run({ type: 'repeat.remove', repeat: 'net2' }, LUIS); assert.deepEqual(await say(), ['Ya no se repite: «Fibra»']); const gone = (await t.last()).id; await t.run({ type: 'change.undo', change: gone }); assert.equal((await say())[0], 'Se repetirá cada año: «Fibra»');
});
test('una orden repetida o con un identificador ajeno no hace nada raro', async () => {
  const t = await start(), c = { id: 'igual', type: 'repeat.set', repeat: { id: 'net', title: 'Internet', every: 'month', from: '2027-01-01', payers: ana, amount: 3000 } } as const; await t.run(c as never); await t.run(c as never); assert.equal((await t.rules()).length, 1); assert.equal((await t.dates()).length, 1); await assert.rejects(t.run({ id: 'igual', type: 'repeat.remove', repeat: 'net' } as never), ConflictError);
});
