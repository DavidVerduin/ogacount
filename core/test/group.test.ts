import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkGroup, joinWeight, partOf, weightsFor, weightsOf, type Group, type Member } from '../domain/group.ts';
import { RuleError } from '../domain/rule.ts';

const m = (id: string, x: Partial<Member> = {}): Member => ({ id, name: id, weight: 1, active: true, ...x }), make = (x: Partial<Group> = {}): Group => ({ id: 'g', name: 'Piso', currency: 'EUR', createdAt: 0, seq: 0, archived: false, members: [m('ana'), m('luis')], ...x });
test('lo que un grupo no admite se explica', () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => m(`p${i}`)), bad: [Partial<Group>, RegExp][] = [
    [{ name: '  ' }, /nombre al grupo/], [{ name: 'x'.repeat(81) }, /80 caracteres/], [{ currency: 'JPY' }, /moneda/], [{ members: many(51) }, /50 personas/], [{ members: [m('a'), m('a', { name: 'b' })] }, /mismo identificador/], [{ members: [m('a', { name: ' ' })] }, /Falta el nombre/], [{ members: [m('a', { name: 'x'.repeat(41) })] }, /40 caracteres/],
    [{ members: [m('a', { weight: -1 })] }, /a: coeficiente/], [{ members: [m('a', { weight: 1.5 })] }, /coeficiente/], [{ members: [m('a', { weight: 1_000_001 })] }, /coeficiente/], [{ members: [m('1', { name: 'Álex' }), m('2', { name: ' alex ' })] }, /Ya hay alguien que se llama/], [{ members: [] }, /participar/], [{ members: [m('a', { weight: 0 }), m('b', { active: false })] }, /participar/],
  ];
  for (const [x, message] of bad) assert.throws(() => checkGroup(make(x)), (e) => e instanceof RuleError && message.test(e.message), String(message));
  for (const x of [{ name: 'x'.repeat(80) }, { currency: 'USD' }, { members: many(50) }, { members: [m('a', { name: 'x'.repeat(40), weight: 1_000_000 }), m('b', { weight: 0 })] }, { members: [m('1', { name: 'Ana', active: false }), m('2', { name: 'Ana' })] }]) checkGroup(make(x));
});
test('cada gasto conserva sus coeficientes y quien llega después usa los del grupo', () => {
  const g = make({ members: [m('ana', { weight: 1 }), m('luis', { weight: 0 }), m('ido', { active: false }), m('zoe', { weight: 5 })] }); assert.deepEqual(weightsOf(g), [{ member: 'ana', weight: 1 }, { member: 'luis', weight: 0 }, { member: 'zoe', weight: 5 }]);
  const w = weightsFor(g, [{ member: 'ana', weight: 60 }, { member: 'luis', weight: 40 }, { member: 'ido', weight: 9 }]); assert.deepEqual([...w], [['ana', 60], ['luis', 40], ['zoe', 5]]);
  const now = weightsFor(g, []); assert.equal(joinWeight(now, 'zoe'), 5); assert.equal(joinWeight(now, 'luis'), 5, 'quien tiene cero cuenta como el que más'); assert.equal(joinWeight(new Map([['a', 0]]), 'a'), 1); assert.equal(joinWeight(new Map(), 'a'), 1);
});
test('una parte es lo más grande que cabe en todos los coeficientes, o el menor si saldrían números enormes', () => {
  const part = (...l: number[]) => partOf(new Map(l.map((w, i) => [String(i), w])));
  for (const [l, want] of [[[1, 1, 1], 1], [[6000, 4000], 2000], [[4000, 6000, 0], 2000], [[2, 1], 1], [[3333, 3334, 3333], 3333], [[20, 1], 1], [[21, 1], 1], [[2100, 200], 200], [[0], 1], [[], 1], [[7], 7]] as const) assert.equal(part(...l), want, String(l));
});
