import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { start } from './helpers.ts';

const G = 'grupo-de-prueba-0000001', CLAVE = 'clave-de-pruebas', LIVE = `/api/v1/groups/${G}/live`;
async function scene(t: TestContext, pingMs?: number) {
  const s = await start(t, {}, pingMs), ana = s.client(); await s.access.ensureAdmin('admin', CLAVE); await ana.post('/api/v1/session', { username: 'admin', password: CLAVE });
  await ana.post('/api/v1/groups', { id: G, name: 'Piso', members: [{ id: 'ana', name: 'Ana' }, { id: 'luis', name: 'Luis' }], me: 'ana' }); const { password } = (await ana.get(`/api/v1/groups/${G}/invitation`)).body;
  const luis = s.client(); await luis.post(`/api/v1/groups/${G}/enter`, { password }); await luis.req('PUT', `/api/v1/groups/${G}/me`, { member: 'luis' });
  let n = 0; const order = (c = ana) => c.post(`/api/v1/groups/${G}/commands`, { id: `m${++n}`, type: 'member.add', member: { id: `p${n}`, name: `P${n}` } });
  return { ...s, ana, luis, order };
}
test('un cambio avisa enseguida a quien mira, y al conectarse se sabe por dónde va el grupo', async (t) => {
  const s = await scene(t); await s.order(); const live = await s.luis.listen(LIVE); assert.equal(live.status, 200); assert.equal(live.type, 'text/event-stream; charset=utf-8'); assert.deepEqual(await live.next(), { type: 'changed', seq: 1 });
  const at = performance.now(); await s.order(); assert.deepEqual(await live.next(), { type: 'changed', seq: 2 }); assert.ok(performance.now() - at < 1000);
  const again = { id: 'm2', type: 'member.add', member: { id: 'p2', name: 'P2' } }; await s.ana.post(`/api/v1/groups/${G}/commands`, again); await s.order(); assert.deepEqual(await live.next(), { type: 'changed', seq: 3 }, 'repetir una orden no avisa otra vez');
});
test('quien no está en el grupo no recibe avisos, y a quien se echa se le corta', async (t) => {
  const s = await scene(t); assert.equal((await s.client().get(LIVE)).status, 401); const luis = await s.luis.listen(LIVE), ana = await s.ana.listen(LIVE); await luis.next(); await ana.next();
  await s.ana.post(`/api/v1/groups/${G}/invitation`, { closeSessions: true }); await s.order(); assert.deepEqual(await ana.next(), { type: 'changed', seq: 1 }); assert.equal(await luis.next(), null, 'se cierra sin avisar de nada'); assert.equal((await s.luis.get(LIVE)).status, 401);
});
test('se ve quién más tiene abierto el gasto, y deja de verse cuando se va', async (t) => {
  const s = await scene(t), ana = await s.ana.listen(`${LIVE}?expense=cena`); assert.deepEqual([await ana.next(), await ana.next()], [{ type: 'watching', members: ['ana'] }, { type: 'changed', seq: 0 }]);
  const luis = await s.luis.listen(`${LIVE}?expense=cena`); assert.deepEqual(await ana.next(), { type: 'watching', members: ['ana', 'luis'] }); luis.close(); assert.deepEqual(await ana.next(), { type: 'watching', members: ['ana'] });
});
test('sin novedades envía algo cada poco, y también así se corta a quien ha salido', async (t) => {
  const s = await scene(t, 40), luis = await s.luis.listen(LIVE); await luis.next(); assert.deepEqual(await luis.next(), { type: 'ping' }); await s.luis.del('/api/v1/session'); let e; while ((e = await luis.next())) assert.equal(e.type, 'ping');
});
test('si la base falla con los avisos abiertos, se corta la conexión y se anota', async (t) => {
  const s = await scene(t), luis = await s.luis.listen(LIVE); await luis.next(); t.mock.method(s.db, 'get', () => { throw new Error('disco'); }); s.live.changed(G, 9); await assert.rejects(luis.next());
});
