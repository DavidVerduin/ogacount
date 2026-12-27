import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import type { Command } from '../application/contract.ts';
import { ConflictError, NotFoundError } from '../application/errors.ts';
import type { ExpenseRecord } from '../application/ports.ts';
import { breakdown } from '../domain/expense.ts';
import { RuleError } from '../domain/rule.ts';
import { memoryStore } from './memory.ts';
import { ANA, GROUP, LUIS, scene, storeSuite } from './suite.ts';

storeSuite('memoria', memoryStore);
const RUNS = Number(process.env['FC_RUNS'] ?? 2000), start = (w?: [number, number, number]) => scene(memoryStore(), w);
const cost = (e: ExpenseRecord) => Object.fromEntries(breakdown(e).shares);

test('con 60-40 puesto, un gasto de 100 € sale 60 y 40 sin indicar el reparto', async () => {
  const t = await start([60, 40, 0]);
  const r = await t.run({ type: 'expense.create', expense: { id: 'luz', title: 'Luz', date: '2026-12-01', payers: [{ member: 'ana', amount: null }], items: [{ id: 'l', name: '', amount: 10_000 }] } });
  assert.deepEqual(cost(r.expense!), { ana: 6000, luis: 4000 }); assert.deepEqual((await t.app.balances(GROUP)).transfers, [{ from: 'luis', to: 'ana', amount: 4000 }]);
  await t.run({ type: 'group.edit', changes: { members: [{ id: 'ana', weight: 1 }, { id: 'luis', weight: 1 }] } }); assert.deepEqual(cost(await t.expense('luz')), { ana: 6000, luis: 4000 }, 'lo ya apuntado no cambia');
  await t.run({ type: 'item.add', expense: 'luz', items: [{ id: 'm', name: 'Gas', amount: 1000 }] }); assert.deepEqual(cost(await t.expense('luz')), { ana: 6600, luis: 4400 }, 'el gasto sigue con sus coeficientes');
});
test('apuntarse, quitarse e importe fijo', async () => {
  const t = await start([60, 40, 0]); await t.dinner(); const join = (member: string, x: object = {}) => t.run({ type: 'item.join', expense: 'cena', item: 'cena-vino', member, ...x });
  const shares = async () => (await t.expense()).items[0]!.shares; await join('luis'); await join('marta'); assert.deepEqual(await shares(), [{ member: 'luis', mode: 'weight', value: 40 }, { member: 'marta', mode: 'weight', value: 60 }], 'quien tiene cero, si se apunta, cuenta');
  assert.equal((await join('luis')).change, null, 'apuntarse dos veces no cambia nada'); await join('luis', { mode: 'fixed', value: 500 }); assert.deepEqual((await shares())[0], { member: 'luis', mode: 'fixed', value: 500 }); assert.equal((await join('luis')).change, null, 'ni pisa el importe fijo');
  await join('marta', { mode: 'weight', value: 7 }); assert.equal((await shares())[1]!.value, 7); await assert.rejects(join('ana', { mode: 'fixed' }), /Indica el importe/); await assert.rejects(join('nadie'), RuleError);
  await t.run({ type: 'item.leave', expense: 'cena', item: 'cena-vino', member: 'luis' }); assert.deepEqual(await t.who('cena-vino'), ['marta']); assert.equal((await t.run({ type: 'item.leave', expense: 'cena', item: 'cena-vino', member: 'luis' })).change, null);
  await assert.rejects(t.run({ type: 'item.leave', expense: 'cena', item: 'nada', member: 'luis' }), NotFoundError);
});
test('«entre todos» completa las líneas sin nadie, o las que se digan', async () => {
  const t = await start(); await t.dinner(); await t.run({ type: 'item.join', expense: 'cena', item: 'cena-vino', member: 'ana' });
  await t.run({ type: 'expense.everyone', expense: 'cena' }); assert.deepEqual(await t.who('cena-vino'), ['ana']); assert.deepEqual(await t.who('cena-carne'), ['ana', 'luis', 'marta']);
  await t.run({ type: 'expense.everyone', expense: 'cena', items: ['cena-vino'] }); assert.deepEqual(await t.who('cena-vino'), ['ana', 'luis', 'marta']); assert.equal((await t.run({ type: 'expense.everyone', expense: 'cena' })).change, null);
  await assert.rejects(t.run({ type: 'expense.everyone', expense: 'cena', items: ['nada'] }), NotFoundError);
});
test('líneas y extras: separar, quitar, propina', async () => {
  const t = await start(); await t.dinner(); await t.run({ type: 'item.split', expense: 'cena', item: 'cena-vino', ids: ['v1', 'v2'] }); assert.deepEqual((await t.expense()).items.map((i) => [i.id, i.amount]), [['v1', 900], ['v2', 900], ['cena-carne', 1300]]);
  await t.run({ type: 'item.remove', expense: 'cena', item: 'v2' }); await assert.rejects(t.run({ type: 'item.remove', expense: 'cena', item: 'v2' }), NotFoundError); await assert.rejects(t.run({ type: 'item.split', expense: 'cena', item: 'v2', ids: ['a', 'b'] }), NotFoundError);
  const tip = (amount: number, id = 'p') => t.run({ type: 'extra.set', expense: 'cena', extra: { id, kind: 'tip', amount, shares: null } }); await tip(100); await tip(50, 'q'); await tip(200); assert.deepEqual((await t.expense()).extras.map((x) => [x.id, x.amount]), [['p', 200], ['q', 50]]);
  await t.run({ type: 'extra.remove', expense: 'cena', extra: 'q' }); assert.equal((await t.expense()).extras.length, 1);
});
test('borrar, recuperar y no tocar lo borrado', async () => {
  const t = await start(); await t.dinner(); await t.run({ type: 'expense.everyone', expense: 'cena' }); await t.run({ type: 'expense.delete', expense: 'cena' });
  assert.ok((await t.expense()).deleted); assert.ok((await t.app.balances(GROUP)).balances.every((b) => b.amount === 0)); assert.equal((await t.run({ type: 'expense.delete', expense: 'cena' })).change, null);
  await assert.rejects(t.run({ type: 'expense.edit', expense: 'cena', changes: { title: 'x' } }), /borrado/); await assert.rejects(t.dinner(), ConflictError);
  await t.run({ type: 'expense.restore', expense: 'cena' }); assert.equal((await t.app.balances(GROUP)).transfers.length, 2);
});
test('deshacer un cambio respeta lo que otros hicieron después en otros campos', async () => {
  const t = await start(); await t.dinner(); const a = await t.run({ type: 'expense.edit', expense: 'cena', changes: { title: 'Comida', date: '2026-12-24' } }); await t.run({ type: 'item.join', expense: 'cena', item: 'cena-vino', member: 'luis' }, LUIS);
  const u = await t.run({ type: 'change.undo', change: a.change!.id }); assert.equal(u.expense!.title, 'Cena'); assert.deepEqual(await t.who('cena-vino'), ['luis']); assert.equal(u.change!.undoes, a.change!.id);
  await assert.rejects(t.run({ type: 'change.undo', change: a.change!.id }), /ya está deshecho/); assert.equal((await t.run({ type: 'change.undo', change: u.change!.id })).expense!.title, 'Comida', 'deshacer se puede deshacer');
  await assert.rejects(t.run({ type: 'change.undo', change: 'nada' }), NotFoundError);
});
test('si alguien cambió lo mismo después, se enseña qué y se puede forzar', async () => {
  const t = await start(); await t.dinner(); const a = await t.run({ type: 'expense.edit', expense: 'cena', changes: { title: 'Comida' } }); await t.run({ type: 'expense.edit', expense: 'cena', changes: { title: 'Merienda' } }, LUIS);
  await assert.rejects(t.run({ type: 'change.undo', change: a.change!.id }), (e) => e instanceof ConflictError && assert.deepEqual(e.clashes, [{ path: ['title'], expected: 'Comida', current: 'Merienda' }]) === undefined);
  assert.equal((await t.run({ type: 'change.undo', change: a.change!.id, force: true })).expense!.title, 'Cena');
  const add = await t.run({ type: 'item.add', expense: 'cena', items: [{ id: 'pan', name: 'Pan', amount: 100, shares: [] }] }); await t.run({ type: 'item.join', expense: 'cena', item: 'pan', member: 'luis' }, LUIS); await assert.rejects(t.run({ type: 'change.undo', change: add.change!.id }), ConflictError, 'ya se había apuntado alguien');
  const leave = await t.run({ type: 'item.leave', expense: 'cena', item: 'pan', member: 'luis' }); await t.run({ type: 'item.remove', expense: 'cena', item: 'pan' }); await assert.rejects(t.run({ type: 'change.undo', change: leave.change!.id }), ConflictError); await assert.rejects(t.run({ type: 'change.undo', change: leave.change!.id, force: true }), RuleError, 'la línea ya no está');
});
test('deshacer un alta borra el gasto entero y se puede recuperar', async () => {
  const t = await start(), c = await t.dinner(); await t.run({ type: 'expense.edit', expense: 'cena', changes: { title: 'Comida' } }); const u = await t.run({ type: 'change.undo', change: c.change!.id }); assert.ok(u.expense!.deleted); assert.equal(u.expense!.items.length, 2);
  await assert.rejects(t.run({ type: 'change.undo', change: 'c2' }), /borrado/); assert.equal((await t.run({ type: 'change.undo', change: u.change!.id })).expense!.title, 'Comida');
});
test('una línea quitada vuelve a su sitio', async () => {
  const t = await start(); await t.dinner(); const ids = async () => (await t.expense()).items.map((i) => i.id); const r = await t.run({ type: 'item.split', expense: 'cena', item: 'cena-vino', ids: ['a', 'b', 'c'] }); await t.run({ type: 'change.undo', change: r.change!.id }); assert.deepEqual(await ids(), ['cena-vino', 'cena-carne']);
});
test('participantes: añadir, renombrar, quitar y coeficientes', async () => {
  const t = await start(), add = (id: string, name: string, x: object = {}) => t.run({ type: 'member.add', member: { id, name, ...x } }); const a = await add('zoe', 'Zoe'); assert.equal(a.group.members[3]!.weight, 1); await assert.rejects(add('ana2', 'ÁNA'), /Ya hay alguien/); await assert.rejects(add('zoe', 'Otra'), RuleError);
  await t.run({ type: 'group.edit', changes: { name: 'Casa', members: [{ id: 'ana', weight: 60 }, { id: 'luis', weight: 40 }] } }); assert.equal((await add('eva', 'Eva')).group.members[4]!.weight, 0, 'con pesos distintos, se decide en los ajustes'); await assert.rejects(t.run({ type: 'group.edit', changes: { members: [{ id: 'nadie', weight: 1 }] } }), NotFoundError);
  await t.run({ type: 'change.undo', change: a.change!.id, force: true }); assert.ok(!(await t.app.read(GROUP)).group.members.some((m) => m.id === 'zoe'));
  const b = await add('pau', 'Pau'); await t.run({ type: 'expense.create', expense: { id: 'e', title: 'Pan', date: '2026-12-27', payers: [{ member: 'pau', amount: null }], items: [{ id: 'l', name: '', amount: 100, shares: [] }] } }); await assert.rejects(t.run({ type: 'change.undo', change: b.change!.id }), /ya tiene gastos/);
  await t.run({ type: 'group.edit', changes: { members: [{ id: 'pau', active: false }] } }); await assert.rejects(t.run({ type: 'item.join', expense: 'e', item: 'l', member: 'pau' }), /no está en el grupo/); await assert.rejects(t.run({ type: 'group.edit', changes: { members: ['ana', 'luis', 'marta', 'eva'].map((id) => ({ id, active: false })) } }), /participar/);
  assert.equal((await t.run({ type: 'group.edit', changes: {} })).change, null);
});
test('el mismo grupo no se crea dos veces y el saldo se explica gasto a gasto', async () => {
  const t = await start(); await assert.rejects(t.app.create(ANA, { id: GROUP, name: 'Otro', members: [{ id: 'a', name: 'A' }] }), ConflictError); await assert.rejects(t.app.read('nada'), NotFoundError);
  await t.dinner('a'); await t.dinner('b'); await t.run({ type: 'expense.everyone', expense: 'a' }); await t.run({ type: 'expense.everyone', expense: 'b' }); await t.run({ type: 'expense.edit', expense: 'a', changes: { date: '2026-12-28' } });
  const s = await t.app.statement(GROUP, 'ana'); assert.deepEqual(s.lines.map((l) => l.expense), ['a', 'b']); assert.equal(s.balance, (await t.app.balances(GROUP)).balances[0]!.amount); await t.run({ type: 'expense.edit', expense: 'a', changes: { date: '2026-12-01' } }); await t.dinner('c'); await t.run({ type: 'expense.everyone', expense: 'c' });
  assert.deepEqual((await t.app.statement(GROUP, 'luis')).lines.map((l) => l.expense), ['c', 'b', 'a']); await assert.rejects(t.app.statement(GROUP, 'nadie'), NotFoundError);
  const h = await t.app.history(GROUP, { limit: 2 }); assert.equal(h.changes.length, 2); assert.ok(h.more); assert.ok(!(await t.app.history(GROUP, { before: 3, limit: 2 })).more); assert.equal((await t.app.history(GROUP, { expense: 'c' })).changes.length, 2);
});
test('cualquier secuencia: los saldos suman cero y cada cambio se deshace exacto', async () => {
  const m = fc.constantFrom('ana', 'luis', 'marta'), i = fc.constantFrom('cena-vino', 'cena-carne', 'n1', 'n2'), e = fc.constant('cena'), amount = fc.integer({ min: 1, max: 5000 });
  const order = fc.oneof(
    fc.record({ type: fc.constant('item.join'), expense: e, item: i, member: m }), fc.record({ type: fc.constant('item.join'), expense: e, item: i, member: m, mode: fc.constant('fixed'), value: amount }), fc.record({ type: fc.constant('item.leave'), expense: e, item: i, member: m }),
    fc.record({ type: fc.constant('item.add'), expense: e, items: fc.tuple(fc.record({ id: i, name: fc.constant('x'), amount, shares: fc.constant([]) })) }), fc.record({ type: fc.constant('item.remove'), expense: e, item: i }), fc.record({ type: fc.constant('item.split'), expense: e, item: i, ids: fc.constant(['n1', 'n2']) }),
    fc.record({ type: fc.constant('expense.everyone'), expense: e }), fc.record({ type: fc.constant('extra.set'), expense: e, extra: fc.record({ id: fc.constant('p'), kind: fc.constantFrom('tip', 'discount'), amount, shares: fc.constantFrom(null, [{ member: 'ana', mode: 'weight', value: 1 }]) }) }), fc.record({ type: fc.constant('extra.remove'), expense: e, extra: fc.constant('p') }),
    fc.record({ type: fc.constant('expense.edit'), expense: e, changes: fc.record({ title: fc.constantFrom('A', 'B'), payers: m.map((member) => [{ member, amount: null }]) }) }), fc.record({ type: fc.constantFrom('expense.delete', 'expense.restore'), expense: e }),
  ) as fc.Arbitrary<Omit<Command, 'id'>>;
  const plain = ({ seq: _, ...x }: ExpenseRecord) => x;
  await fc.assert(fc.asyncProperty(fc.array(order, { maxLength: 12 }), async (orders) => {
    const t = await start([3, 2, 1]); await t.dinner(); let made = 0;
    for (const o of orders) {
      const before = await t.expense(); let r; try { r = await t.run(o as never); } catch (x) { assert.ok(x instanceof RuleError || x instanceof NotFoundError, String(x)); assert.deepEqual(await t.expense(), before); continue; }
      if (!r.change) { assert.deepEqual(plain(await t.expense()), plain(before)); continue; }
      assert.equal((await t.app.balances(GROUP)).balances.reduce((a, b) => a + b.amount, 0), 0);
      if (made++ % 2) { const u = await t.run({ type: 'change.undo', change: r.change.id }); assert.deepEqual(plain(u.expense!), plain(before)); }
    }
  }), { numRuns: RUNS / 10 });
});
