import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { evaluate, hasOperation, press, toExpr } from '../domain/calc.ts';
import { isAmount, MAX_AMOUNT, money } from '../domain/money.ts';

const type = (keys: string) => [...keys].reduce((e, k) => press(e, k), '');

test('teclear ignora lo que no tiene sentido', () => {
  assert.equal(type('12,50'), '12,50'); assert.equal(type('1,,2'), '1,2'); assert.equal(type('1,234'), '1,23'); assert.equal(type(',5'), '0,5');
  assert.equal(type('007'), '7'); assert.equal(type('+5'), '5'); assert.equal(type('5+−3'), '5−3'); assert.equal(type('5,+3'), '5+3'); assert.equal(type('123456789'), '12345678');
  assert.equal(press('12', 'borrar'), '1'); assert.equal(press('12', 'vaciar'), ''); assert.equal(press('12', 'x'), '12');
  assert.equal(press('123', 'borrar'), '12'); assert.equal(press('1', '23'), '1'); assert.equal(press('1', 'a2'), '1'); assert.equal(type('1,5+2,'), '1,5+2,'); assert.equal(type('1,5+2,+'), '1,5+2+'); assert.equal(type('123+×4'), '123×4'); assert.equal(type('1,5+3,5'), '1,5+3,5'); assert.equal(type('12+0'), '12+0'); assert.equal(type('12+05'), '12+5');
});
test('calcula en céntimos y respeta la prioridad', () => {
  for (const [e, r] of [['', 0], ['12,5', 1250], ['10+2×3', 1600], ['10−2,50', 750], ['10÷3', 333], ['5+', 500], ['1,', 100]] as const) assert.equal(evaluate(e), r, e);
  assert.equal(evaluate('1−1'), 0); assert.equal(evaluate('0÷0'), null); assert.equal(evaluate('5÷0'), null); assert.equal(evaluate('1−2'), null); assert.equal(evaluate('99999999×9'), null);
  assert.ok(hasOperation('1+1')); assert.ok(!hasOperation('11'));
});
test('un importe guardado se puede volver a editar', () => {
  assert.equal(toExpr(1200), '12'); assert.equal(toExpr(1205), '12,05'); assert.equal(toExpr(0), '0');
  fc.assert(fc.property(fc.integer({ min: 0, max: MAX_AMOUNT }), (c) => evaluate(toExpr(c)) === c));
});
test('formato y límites', () => {
  assert.equal(money(123456), '1.234,56\u202f€'); assert.equal(money(-350), '−3,50\u202f€'); assert.match(money(1000, 'USD'), /10,00/);
  assert.ok(isAmount(0)); assert.ok(isAmount(-MAX_AMOUNT)); assert.ok(!isAmount(1.5)); assert.ok(!isAmount(MAX_AMOUNT + 1)); assert.ok(!isAmount('1'));
});
