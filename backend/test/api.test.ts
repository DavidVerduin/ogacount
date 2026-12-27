import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { closed } from '../src/adapters/http/access.ts';
import { start } from './helpers.ts';

const G = 'grupo-de-prueba-0000001', NEW = { id: G, name: 'Piso', members: [{ id: 'ana', name: 'Ana' }, { id: 'luis', name: 'Luis' }] };
const CENA = { id: 'c1', type: 'expense.create', expense: { id: 'cena', title: 'Cena', date: '2026-12-27', payers: [{ member: 'ana', amount: null }], items: [{ id: 'vino', name: 'Vino', amount: 1800 }, { id: 'carne', name: 'Carne', amount: 1300, shares: [] }] } };
type Doc = { paths: Record<string, Record<string, any>> };

/** Cliente que compara cada respuesta con lo que promete la descripción publicada, con un validador ajeno al proyecto. */
async function client(t: TestContext, who = 'ana') {
  const s = await start(t), c = s.client(), doc = (await c.get('/api/v1/openapi.json')).body as Doc, ajv = new Ajv2020({ strict: true, allowUnionTypes: true }), used = new Set<string>();
  const call = async (method: 'get' | 'post', path: string, body?: unknown, as = who) => {
    const r = await c.req(method.toUpperCase(), `/api/v1${path}`, body, { 'x-quien': as }), clean = path.split('?')[0]!;
    const key = Object.keys(doc.paths).find((p) => new RegExp(`^${p.replace(/\{\w+\}/g, '[^/]+')}$`).test(clean)); assert.ok(key, `${path} no está descrita`);
    const op = doc.paths[key]![method], answer = op.responses[r.status] ?? op.responses.default, ok = ajv.compile(answer.content['application/json'].schema);
    assert.ok(ok(r.body), `${method} ${path} → ${r.status}: ${ajv.errorsText(ok.errors)}`); if (r.status < 400) used.add(`${method} ${key}`);
    if (body !== undefined && r.status < 400) assert.ok(ajv.compile(op.requestBody.content['application/json'].schema)(body), 'lo que acepta el servidor también lo acepta la descripción');
    return r;
  };
  return { ...s, doc, used, ajv, get: (p: string, as?: string) => call('get', p, undefined, as), post: (p: string, b: unknown, as?: string) => call('post', p, b, as) };
}

test('la API y su descripción coinciden: mismas rutas y mismas respuestas', async (t) => {
  const c = await client(t); assert.equal((await c.post('/groups', NEW)).status, 201);
  const a = await c.post(`/groups/${G}/commands`, CENA); assert.equal(a.status, 200); assert.equal(a.body.group.seq, 1); assert.equal(a.body.change.actor.id, 'ana'); assert.deepEqual(a.body.expense.items[0].shares.map((x: any) => x.member), ['ana', 'luis']);
  const join = { id: 'c2', type: 'item.join', expense: 'cena', item: 'carne', member: 'luis' }; assert.deepEqual((await c.post(`/groups/${G}/commands`, join, 'luis')).body, (await c.post(`/groups/${G}/commands`, join, 'luis')).body);
  assert.equal((await c.get(`/groups/${G}`)).body.expenses.length, 1); assert.equal((await c.get(`/groups/${G}?since=2`)).body.expenses.length, 0); assert.equal((await c.get(`/groups/${G}/history?limit=1&expense=cena&before=2`)).body.changes[0].id, 'c1');
  assert.deepEqual((await c.get(`/groups/${G}/balances`)).body, { balances: [{ member: 'ana', amount: 2200 }, { member: 'luis', amount: -2200 }], transfers: [{ from: 'luis', to: 'ana', amount: 2200 }] }); assert.equal((await c.get(`/groups/${G}/balances/luis`)).body.lines[0].net, -2200);
  await c.get('/health'); await c.get('/openapi.json');
  const stack = (c.app as any).router.stack.find((l: any) => l.name === 'router').handle.stack, real = stack.flatMap((l: any) => Object.keys(l.route.methods).map((m) => `${m} ${l.route.path.replace(/:(\w+)/g, '{$1}')}`)).sort();
  assert.deepEqual(Object.entries(c.doc.paths).flatMap(([p, o]) => Object.keys(o).map((m) => `${m} ${p}`)).sort(), real); assert.deepEqual([...c.used].sort(), real, 'cada ruta se ha probado al menos una vez');
});
test('cada fallo tiene su código y un mensaje que se puede enseñar', async (t) => {
  const c = await client(t), order = (b: unknown) => c.post(`/groups/${G}/commands`, b); await c.post('/groups', NEW); await order(CENA);
  const cases: [Promise<any>, number, RegExp][] = [
    [order({ id: 'x', type: 'nada' }), 400, /^type/], [order({ ...CENA, id: 'x', extra: 1 }), 400, /extra: campo desconocido/], [c.get(`/groups/${G}?since=-1`), 400, /^since/], [c.get(`/groups/${G}?otro=1`), 400, /^otro/], [c.get(`/groups/${G}?since=1&since=2`), 400, /^since/],
    [order({ id: 'x', type: 'expense.edit', expense: 'cena', changes: { title: ' ' } }), 422, /Ponle un nombre/], [order({ id: 'x', type: 'item.leave', expense: 'cena', item: 'no', member: 'ana' }), 404, /línea/], [c.get('/groups/otro-grupo-cualquiera-1'), 404, /no existe/], [c.post('/groups', NEW), 409, /ya existe/], [c.post('/groups', { ...NEW, id: 'corto' }), 400, /^id/],
  ];
  for (const [r, status, message] of cases) { const x = await r; assert.equal(x.status, status, x.raw); assert.match(x.body.error, message); assert.equal(x.body.clashes, undefined); }
  await order({ id: 'e1', type: 'expense.edit', expense: 'cena', changes: { title: 'A' } }); await order({ id: 'e2', type: 'expense.edit', expense: 'cena', changes: { title: 'B' } });
  const r = await order({ id: 'u', type: 'change.undo', change: 'e1' }); assert.equal(r.status, 409); assert.deepEqual(r.body.clashes, [{ path: ['title'], expected: 'A', current: 'B' }]); assert.equal(c.errors.length, 0);
});
test('sin acceso no se aprende nada: ni si el grupo existe ni si la petición estaba bien', async (t) => {
  const c = (await start(t, {}, closed)).client(); assert.equal((await c.get('/api/v1/health')).status, 200);
  for (const r of [await c.get(`/api/v1/groups/${G}`), await c.get('/api/v1/groups/x?mal=1'), await c.post('/api/v1/groups', { mal: 1 }), await c.post(`/api/v1/groups/${G}/commands`, CENA)]) { assert.equal(r.status, 401); assert.deepEqual(r.body, { error: 'Todavía no se puede entrar' }); }
});
test('los datos siguen ahí al volver a abrir la base', async (t) => {
  const c = await client(t); await c.post('/groups', NEW); await c.post(`/groups/${G}/commands`, CENA);
  const { openDb } = await import('../src/adapters/sqlite/db.ts'), { sqliteStore } = await import('../src/adapters/sqlite/store.ts'), db = openDb(`${c.dir}/ogacount.db`); t.after(() => db.close());
  assert.equal((await sqliteStore(db).atomic((tx) => tx.expense(G, 'cena')))!.title, 'Cena');
});
