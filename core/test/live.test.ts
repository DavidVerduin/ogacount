import assert from 'node:assert/strict';
import { test } from 'node:test';
import { liveService, type LiveEvent } from '../application/live.ts';

const scene = () => {
  const live = liveService(), join = (group: string, member: string | null, expense: string | null = null) => { const got: LiveEvent[] = [], stop = live.watch(group, { member, expense, send: (e) => { got.push(e); } }); return { got, stop, take: () => got.splice(0) }; };
  return { live, join };
};
test('un cambio llega a todos los del grupo y a nadie más, y al irse se deja de recibir', () => {
  const { live, join } = scene(), ana = join('a', 'ana'), luis = join('a', 'luis', 'cena'), otro = join('b', 'eva'); luis.take(); live.changed('a', 7); live.changed('nadie', 1);
  assert.deepEqual([ana, luis, otro].map((x) => x.take()), [[{ type: 'changed', seq: 7 }], [{ type: 'changed', seq: 7 }], []]);
  ana.stop(); live.changed('a', 8); assert.deepEqual(ana.got, []); assert.deepEqual(luis.take(), [{ type: 'changed', seq: 8 }]);
  luis.stop(); const eva = join('a', 'eva'); luis.stop(); live.changed('a', 9); assert.deepEqual(luis.got, []); assert.deepEqual(eva.got, [{ type: 'changed', seq: 9 }]);
});
test('en un mismo gasto se sabe quién está, sin repetir a quien tiene dos dispositivos ni contar a quien no ha dicho quién es', () => {
  const { join } = scene(), watching = (...members: string[]) => [{ type: 'watching', members }], ana = join('a', 'ana', 'cena'); assert.deepEqual(ana.take(), watching('ana'));
  const luis = join('a', 'luis', 'cena'), otra = join('a', 'marta', 'taxi'), lista = join('a', 'eva'), fuera = join('b', 'eva', 'cena'); assert.deepEqual(ana.take(), watching('ana', 'luis')); assert.deepEqual(luis.take(), watching('ana', 'luis')); assert.deepEqual(otra.take(), watching('marta')); assert.deepEqual(lista.got, []); assert.deepEqual(fuera.take(), watching('eva'));
  const luis2 = join('a', 'luis', 'cena'), nadie = join('a', null, 'cena'); assert.deepEqual(ana.take(), [...watching('ana', 'luis'), ...watching('ana', 'luis')]); luis.stop(); assert.deepEqual(ana.take(), watching('ana', 'luis')); luis2.stop(); assert.deepEqual(ana.take(), watching('ana')); luis2.stop(); assert.deepEqual(ana.got, [], 'irse dos veces no avisa dos veces'); nadie.stop(); assert.deepEqual(otra.got, []);
});
