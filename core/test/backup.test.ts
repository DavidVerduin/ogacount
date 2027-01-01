import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { MAX_WORK, unpack } from '../application/backup.ts';
import { backup, type Backup } from '../application/contract.ts';
import { toCsv } from '../application/csv.ts';
import { NotFoundError } from '../application/errors.ts';
import { ShapeError } from '../application/shape.ts';
import { balances } from '../domain/balance.ts';
import { RuleError } from '../domain/rule.ts';
import { order } from './arbitrary.ts';
import { memoryStore } from './memory.ts';
import { GROUP, LUIS, scene } from './suite.ts';

const RUNS = Number(process.env['FC_RUNS'] ?? 2000), COPY = 'grupo-copiado-000000001';
const start = async () => { const t = await scene(memoryStore(), [6, 4, 0]); await t.dinner(); return t; };
/** Por el mismo camino que un fichero: a texto, de vuelta y comprobado. */
const trip = (b: Backup): Backup => backup.parse(JSON.parse(JSON.stringify(b)), '');
const sheet = (x: { group: { members: { id: string }[] }; expenses: Backup['expenses'] }) => Object.fromEntries(balances(x.expenses.filter((e) => !e.deleted), x.group.members.map((m) => m.id)));

test('una copia vuelve a dar el mismo grupo: gastos, saldos e historial', async () => {
  await fc.assert(fc.asyncProperty(fc.array(order, { maxLength: 12 }), async (orders) => {
    const t = await start(); await t.run({ type: 'member.add', member: { id: 'zoe', name: 'Zoe' } }); let last = '';
    for (const o of orders) try { const r = await t.run(o as never, LUIS); last = r.change?.id ?? last; } catch (x) { assert.ok(x instanceof RuleError || x instanceof NotFoundError, String(x)); }
    const file = trip(await t.app.backup(GROUP)), now = await t.app.read(GROUP), copy = unpack(file, COPY);
    assert.deepEqual(copy.group, { ...now.group, id: COPY }); assert.deepEqual(copy.expenses, now.expenses); assert.deepEqual(sheet(copy), sheet(now));
    const { changes } = await t.app.history(GROUP, { limit: 99 }); assert.deepEqual(copy.changes, changes.reverse().map((c) => ({ ...c, actor: { ...c.actor, id: 'u:' } })).map((c, i) => ({ ...c, actor: { ...c.actor, id: copy.changes[i]!.actor.id } }))); assert.ok(!last || copy.changes.some((c) => c.id === last));
  }), { numRuns: RUNS / 10 });
});
test('la copia no lleva el enlace del grupo ni qué cuenta hizo cada cambio', async () => {
  const t = await start(); await t.run({ type: 'expense.edit', expense: 'cena', changes: { title: 'x' } }, { id: 's:sesion-secreta', name: 'Luis', member: 'luis' }); await t.run({ type: 'expense.edit', expense: 'cena', changes: { title: 'y' } }, { id: 'u:cuenta-secreta', name: 'Eva', member: null });
  const s = JSON.stringify(await t.app.backup(GROUP)); assert.ok(!s.includes(GROUP)); assert.ok(!s.includes('secreta')); assert.deepEqual(trip(JSON.parse(s)).changes.map((c) => c.actor), [{ id: 'u:', name: 'Ana', member: 'ana' }, { id: 's:', name: 'Luis', member: 'luis' }, { id: 'u:', name: 'Eva', member: null }]);
});
test('un fichero que no cuadra se rechaza, y dice qué falla', async () => {
  const t = await start(), good = trip(await t.app.backup(GROUP)), e = good.expenses[0]!, g = good.group, bad = (x: Partial<Backup>, re: RegExp) => assert.throws(() => unpack({ ...good, ...x }, COPY), (y) => y instanceof RuleError && re.test(y.message), String(re));
  bad({ expenses: [e, e] }, /«Cena» está repetido/); bad({ expenses: [{ ...e, payers: [{ member: 'nadie', amount: null }] }] }, /^«Cena»: /); for (const weights of [[{ member: 'nadie', weight: 1 }], [{ member: 'ana', weight: 1 }, { member: 'nadie', weight: 1 }]]) bad({ expenses: [{ ...e, weights }] }, /«Cena»: hay alguien que no está/); bad({ expenses: [{ ...e, items: [{ ...e.items[0]!, shares: [{ member: 'nadie', mode: 'weight', value: 1 }] }] }] }, /^«Cena»: /);
  bad({ group: { ...g, members: [] } }, /participar/); bad({ group: { ...g, members: [...g.members, { ...g.members[0]!, id: 'otra' }] } }, /Ya hay alguien/);
  for (const x of [{ ...good, format: 'otro' }, { ...good, version: 2 }, { ...good, mas: 1 }, { ...good, group: { ...g, id: GROUP } }, {}, null]) assert.throws(() => backup.parse(x, ''), ShapeError);
});
test('un historial manipulado no cuela nada: se conserva hasta donde cuadra', async () => {
  const t = await start(); await t.run({ type: 'expense.edit', expense: 'cena', changes: { title: 'Dos' } }); await t.run({ type: 'group.edit', changes: { name: 'Casa' } }); await t.run({ type: 'expense.edit', expense: 'cena', changes: { title: 'Tres' } }); const file = trip(await t.app.backup(GROUP)), ids = (f: Backup) => unpack(f, COPY).changes.map((c) => c.seq); assert.deepEqual(ids(file), [1, 2, 3, 4]);
  const tamper = (i: number, edits: unknown[]) => trip({ ...file, changes: file.changes.map((c, k) => (k === i ? { ...c, edits } : c)) } as Backup);
  assert.deepEqual(ids(tamper(1, [{ path: ['title'], before: 'Cena', after: 'Mentira' }])), [3, 4], 'los de antes de ese gasto caen; los del grupo, no'); assert.deepEqual(ids(tamper(1, [{ path: ['title'], before: { a: 1 }, after: 'Dos' }])), [3, 4]); assert.deepEqual(ids(tamper(1, [{ path: ['title'], before: 'x'.repeat(500), after: 'Dos' }])), [3, 4]);
  assert.deepEqual(ids(tamper(1, [])), [3, 4]); assert.deepEqual(ids(tamper(1, [{ path: ['__proto__', 'polluted'], before: 'sí', after: null }])), [3, 4]); assert.deepEqual(ids(tamper(1, [{ path: ['__proto__'], before: { polluted: 'sí' }, after: null }])), [3, 4]); assert.equal(({} as Record<string, unknown>)['polluted'], undefined);
  assert.deepEqual(ids(tamper(2, [{ path: ['members', 'ana'], before: null, after: file.group.members[0] }, { path: ['members', 'luis', 'name'], before: 'marta', after: 'Luis' }])), [1, 2, 4], 'un grupo que no se admite'); assert.deepEqual(ids({ ...file, changes: [...file.changes, file.changes[3]!] }), [3, 4], 'uno repetido'); assert.deepEqual(ids({ ...file, changes: file.changes.map((c) => ({ ...c, expense: 'otro' })) }), []);
  // Al deshacer se usa lo recalculado, no lo que trajera el fichero.
  const lie = unpack(tamper(3, [{ path: ['title'], before: 'Dos', after: 'Tres' }, { path: ['note'], before: '', after: '' }]), COPY); assert.deepEqual(lie.changes.at(-1)!.edits, [{ path: ['title'], before: 'Dos', after: 'Tres' }]);
});
test('un historial hecho para tener ocupado el servidor se corta a tiempo, y se conserva lo más reciente', async () => {
  const good = trip(await (await start()).app.backup(GROUP)), e = good.expenses[0]!, shares = good.group.members.map((m) => ({ member: m.id, mode: 'weight' as const, value: 1 })), items = Array.from({ length: 200 }, (_, i) => ({ id: `i${i}`, name: 'x'.repeat(80), amount: 100, shares })), name = (i: number) => (i % 2 ? 'a' : 'b');
  const changes = Array.from({ length: 4000 }, (_, i) => ({ id: `c${i}`, seq: i + 2, at: 1, actor: { id: 'u:', name: 'a', member: null }, type: 'expense.edit', expense: e.id, title: 'x', edits: [{ path: ['title'], before: name(i), after: name(i + 1) }], undoes: null })), big = { ...e, title: name(4000), items };
  const from = performance.now(), out = unpack({ ...good, expenses: [big], changes }, COPY), ms = performance.now() - from; assert.equal(out.expenses.length, 1);
  const each = JSON.stringify(big).length; assert.ok(out.changes.length > 100 && out.changes.length <= MAX_WORK / (each * 0.8), String(out.changes.length)); assert.equal(out.changes.at(-1)!.id, 'c3999'); assert.ok(ms < 10_000, `${Math.round(ms)} ms`);
});
test('el número de cambio sigue donde estaba, aunque el fichero diga otro', async () => { const file = trip(await (await start()).app.backup(GROUP)); assert.equal(unpack({ ...file, group: { ...file.group, seq: 0 } }, COPY).group.seq, 1); assert.equal(unpack({ ...file, group: { ...file.group, seq: 9 } }, COPY).group.seq, 9); });

test('grupo archivado: se consulta, no se toca, y se puede reabrir o deshacer', async () => {
  const t = await start(), closed = await t.run({ type: 'group.edit', changes: { archived: true } }, LUIS); assert.equal(closed.group.archived, true); const no = (c: Parameters<typeof t.run>[0]) => assert.rejects(t.run(c), (e) => e instanceof RuleError && /archivado: solo se puede consultar/.test(e.message));
  await no({ type: 'expense.edit', expense: 'cena', changes: { title: 'x' } }); await no({ type: 'group.edit', changes: { name: 'x' } }); await no({ type: 'member.add', member: { id: 'z', name: 'Z' } }); await no({ type: 'expense.delete', expense: 'cena' }); await no({ type: 'change.undo', change: 'c1' });
  assert.equal((await t.app.balances(GROUP)).transfers.length, 0); assert.equal((await t.expense()).title, 'Cena'); assert.equal((await t.run({ type: 'group.edit', changes: { archived: false } })).group.archived, false); await t.run({ type: 'expense.edit', expense: 'cena', changes: { title: 'x' } });
  const again = await t.run({ type: 'group.edit', changes: { archived: true } }); assert.equal((await t.run({ type: 'change.undo', change: again.change!.id })).group.archived, false);
});

test('CSV: lo abre bien una hoja de cálculo en español', async () => {
  const t = await start(), make = (id: string, x: object) => t.run({ type: 'expense.create', expense: { id, title: id, date: '2026-12-01', payers: [{ member: 'ana', amount: null }], items: [{ id: `${id}-1`, name: '', amount: 1000 }], ...x } } as never);
  await make('luz', { note: 'dos\nlíneas; y "comillas"' }); await make('=1+1', { payers: [{ member: 'luis', amount: 400 }, { member: 'ana', amount: 600 }] }).catch(() => make('f', { title: '=1+1', payers: [{ member: 'luis', amount: 400 }, { member: 'ana', amount: 600 }] })); await make('fianza', { kind: 'income', date: '2026-11-30' }); await make('fuera', {}); await t.run({ type: 'expense.delete', expense: 'fuera' });
  const { group, expenses } = await t.app.read(GROUP), csv = toCsv(group, expenses);
  assert.equal(csv, ['\ufeffFecha;Tipo;Nombre;Importe;Moneda;Sin repartir;Pagó Ana;Pagó Luis;Pagó Marta;Le toca a Ana;Le toca a Luis;Le toca a Marta;Categoría;Nota',
    '30/11/2026;Ingreso;fianza;-10,00;EUR;0,00;-10,00;0,00;0,00;-6,00;-4,00;0,00;Otros;', '01/12/2026;Gasto;luz;10,00;EUR;0,00;10,00;0,00;0,00;6,00;4,00;0,00;Casa y facturas;"dos\nlíneas; y ""comillas"""', "01/12/2026;Gasto;'=1+1;10,00;EUR;0,00;6,00;4,00;0,00;6,00;4,00;0,00;Otros;", '27/12/2026;Gasto;Cena;31,00;EUR;31,00;31,00;0,00;0,00;0,00;0,00;0,00;Bares y restaurantes;', ''].join('\r\n'));
  for (const s of ['=A1', '+1', '-1', '@x', '\tx']) assert.match(toCsv({ ...group, members: [{ ...group.members[0]!, name: s }] }, expenses.map((e) => ({ ...e, title: s, note: s }))).split('\r\n')[1]!, /;'[=+\-@\t]/, s);
});
test('CSV: por fecha y después por orden de alta; los pagos con su nombre, y un signo en medio no es una fórmula', async () => {
  const t = await start(), make = (id: string, date: string, title: string, x: object = {}) => t.run({ type: 'expense.create', expense: { id, title, date, payers: [{ member: 'ana', amount: null }], items: [{ id: `${id}-1`, name: '', amount: 500 }], ...x } } as never); await make('a', '2026-12-30', 'Pre-cena'); await make('b', '2026-12-28', 'Pan'); await make('c', '2026-12-30', 'a@b = c'); await make('d', '2026-12-29', 'Pago', { kind: 'transfer', items: [{ id: 'd-1', name: '', amount: 500, shares: [{ member: 'luis', mode: 'weight', value: 1 }] }] });
  const { group, expenses } = await t.app.read(GROUP), rows = (l: typeof expenses) => toCsv(group, l).split('\r\n').slice(1, -1).map((r) => r.split(';').slice(0, 3).join(' ')), want = ['27/12/2026 Gasto Cena', '28/12/2026 Gasto Pan', '29/12/2026 Pago Pago', '30/12/2026 Gasto Pre-cena', '30/12/2026 Gasto a@b = c']; assert.deepEqual(rows(expenses), want); assert.deepEqual(rows([...expenses].reverse()), want);
});
