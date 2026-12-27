import assert from 'node:assert/strict';
import { test } from 'node:test';
import { command, newExpense, newGroup } from '../application/contract.ts';
import { anything, digits, flag, integer, ShapeError, text } from '../application/shape.ts';
import { diff, revert, same } from '../domain/patch.ts';

const no = (fn: () => unknown, message: RegExp) => assert.throws(fn, (e) => e instanceof ShapeError && message.test(e.message), String(message));
test('una orden bien escrita pasa y una mal escrita dice dónde falla', () => {
  assert.deepEqual(command.parse({ id: 'a', type: 'item.leave', expense: 'e', item: 'i', member: 'm' }, ''), { id: 'a', type: 'item.leave', expense: 'e', item: 'i', member: 'm' });
  const x = { id: 'e', title: ' Cena ', date: '2026-12-27', payers: [{ member: 'a', amount: null }], items: [{ id: 'i', name: '', amount: 5 }] }; assert.equal(newExpense.parse(x, '').title, 'Cena');
  no(() => command.parse({ id: 'a', type: 'borrar.todo' }, ''), /^type: debe ser uno de/); no(() => command.parse(null, ''), /^type/); no(() => command.parse({ id: 'a', type: '__proto__' }, 'orden'), /^orden\.type/); no(() => command.parse({ id: 'a', type: 'expense.create', expense: { ...x, items: [{ id: 'i', name: '', amount: 1.5 }] } }, ''), /^expense\.items\[0\]\.amount: .*entero/);
  no(() => newExpense.parse({ ...x, titel: 1 }, ''), /^titel: campo desconocido/); no(() => newExpense.parse(JSON.parse('{"__proto__":{"a":1}}'), ''), /__proto__: campo desconocido/); no(() => newExpense.parse({ id: 'e' }, 'gasto'), /^gasto\.title: falta/); no(() => newExpense.parse([], ''), /^cuerpo: .*objeto/); no(() => newExpense.parse({ ...x, kind: 'otro' }, ''), /^kind: debe ser uno de: expense/);
  no(() => newExpense.parse({ ...x, items: 'a' }, ''), /lista/); no(() => newGroup.parse({ id: 'x'.repeat(20), name: 'a', members: [] }, ''), /members: debe tener entre 1/); no(() => newGroup.parse({ id: 'corto', name: 'a', members: [{ id: 'a', name: 'A' }] }, ''), /^id: formato/); no(() => newExpense.parse({ ...x, id: 'a b' }, ''), /^id: formato/);
});
test('datos sueltos', () => {
  assert.equal(digits(0, 100).parse('42', ''), 42); no(() => digits(0, 100).parse('101', 'n'), /entre 0 y 100/); no(() => digits(0, 9).parse('1e0', 'n'), /entero/); assert.equal(flag.parse(true, ''), true); no(() => flag.parse('true', 'f'), /verdadero/); assert.equal(anything.parse(7, ''), 7);
  no(() => text({ max: 3 }).parse('hola', 't'), /3 caracteres/); no(() => text({ max: 3 }).parse(3, 't'), /texto/); no(() => text({ min: 1, max: 3 }).parse('  ', 't'), /formato/); no(() => integer(0, 5).parse(-1, 'n'), /entre 0 y 5/); assert.deepEqual(text({ min: 1, max: 3 }).schema, { type: 'string', minLength: 1, maxLength: 3 });
});
test('comparar y deshacer datos', () => {
  assert.ok(same({ a: [1, { b: null }] }, { a: [1, { b: null }] })); for (const [a, b] of [[{ a: 1 }, { a: 1, b: 2 }], [{ a: 1 }, { b: 1 }], [[1], [1, 2]], [[1], { 0: 1 }], [null, {}], [1, '1']]) assert.ok(!same(a, b), JSON.stringify([a, b]));
  const a = { extras: [{ id: 'p', shares: null }], n: 1 }, b = { extras: [{ id: 'p', shares: [{ member: 'x', value: 1 }] }], n: 1 }; assert.deepEqual(diff(a, b), [{ path: ['extras', 'p', 'shares'], before: null, after: [{ member: 'x', value: 1 }] }]); assert.deepEqual(revert(b, diff(a, b)), { state: a, clashes: [] }); assert.deepEqual(revert(a, diff(a, b)).clashes, [], 'ya estaba deshecho');
  assert.deepEqual(diff({ a: 1 }, { b: 2 }), [{ path: ['a'], before: 1, after: null }, { path: ['b'], before: null, after: 2 }]);
});
