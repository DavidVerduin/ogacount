import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { openDb } from '../src/adapters/sqlite/db.ts';
import { sqliteStore } from '../src/adapters/sqlite/store.ts';
import { originOf } from '../src/adapters/http/session.ts';
import { start } from './helpers.ts';
import { CAMBIO, ID, registry, sierra } from './tricount-falso.ts';

const G = 'grupo-de-prueba-0000001', H = 'grupo-de-prueba-0000002', NEW = { id: G, name: 'Piso secreto', members: [{ id: 'ana', name: 'Ana' }, { id: 'luis', name: 'Luis' }], me: 'ana' }, CLAVE = 'clave-de-pruebas';
const CENA = { id: 'c1', type: 'expense.create', expense: { id: 'cena', title: 'Cena', date: '2026-12-27', payers: [{ member: 'ana', amount: null }], items: [{ id: 'vino', name: 'Vino', amount: 1800 }, { id: 'carne', name: 'Carne', amount: 1300, shares: [] }] } };
type Doc = { paths: Record<string, Record<string, any>> };

/** Servidor con administrador. Cada cliente compara lo que recibe con la descripción publicada, con un validador ajeno al proyecto. */
async function scene(t: TestContext, env = {}) {
  const s = await start(t, env), doc = (await s.client().get('/api/v1/openapi.json')).body as Doc, used = new Set<string>(); await s.access.ensureAdmin('admin', CLAVE);
  const ajv = new Ajv2020({ strict: true }), browser = () => {
    const c = s.client(), call = async (method: string, path: string, body?: unknown) => {
      const r = await c.req(method.toUpperCase(), `/api/v1${path}`, body), clean = path.split('?')[0]!, key = Object.keys(doc.paths).find((p) => new RegExp(`^${p.replace(/\{\w+\}/g, '[^/]+')}$`).test(clean)); assert.ok(key, `${path} no está descrita`);
      const op = doc.paths[key]![method], answer = op.responses[r.status] ?? op.responses.default, ok = ajv.compile(answer.content['application/json'].schema);
      assert.ok(ok(r.body), `${method} ${path} → ${r.status}: ${ajv.errorsText(ok.errors)}`); if (r.status < 400) used.add(`${method} ${key}`);
      if (body !== undefined && r.status < 400) assert.ok(ajv.compile(op.requestBody.content['application/json'].schema)(body), 'lo que acepta el servidor también lo acepta la descripción');
      return r;
    };
    /** Avisos en vivo: el primero, comparado con la descripción. */
    const live = async (g: string) => { const l = await c.listen(`/api/v1/groups/${g}/live?expense=cena`), op = doc.paths['/groups/{group}/live']!['get'], ok = ajv.compile(op.responses[200].content['text/event-stream'].schema); for (let i = 0; i < 2; i++) { const e = await l.next(); assert.ok(ok(e), JSON.stringify(e)); } l.close(); used.add('get /groups/{group}/live'); };
    return { jar: c.jar, live, get: (p: string) => call('get', p), post: (p: string, b: unknown) => call('post', p, b), put: (p: string, b: unknown) => call('put', p, b), patch: (p: string, b: unknown) => call('patch', p, b), del: (p: string) => call('delete', p) };
  };
  const ana = browser(); assert.equal((await ana.post('/session', { username: 'admin', password: CLAVE })).status, 200); assert.equal((await ana.post('/groups', NEW)).status, 201);
  const password = async (g = G) => (await ana.get(`/groups/${g}/invitation`)).body.password as string;
  const guest = async (member: string) => { const b = browser(); assert.equal((await b.post(`/groups/${G}/enter`, { password: await password() })).status, 200); await b.put(`/groups/${G}/me`, { member }); return b; };
  return { ...s, doc, used, browser, ana, guest, password };
}

test('la API y su descripción coinciden: mismas rutas y mismas respuestas', async (t) => {
  const door = http.createServer((req, res) => void res.end(JSON.stringify(req.url!.startsWith('/cambio/') ? CAMBIO : registry(house)))), house = sierra().slice(0, 2); await new Promise<void>((r) => door.listen(0, '127.0.0.1', r)); t.after(() => { door.closeAllConnections(); door.close(); });
  const s = await scene(t, { TRICOUNT_URL: `http://127.0.0.1:${(door.address() as AddressInfo).port}`, HOOKS_TO: 'http://otra.example' }), { ana } = s, luis = await s.guest('luis');
  const a = await ana.post(`/groups/${G}/commands`, CENA); assert.equal(a.status, 200); assert.equal(a.body.group.seq, 1); assert.equal(a.body.change.actor.name, 'Ana'); assert.deepEqual(a.body.expense.items[0].shares.map((x: any) => x.member), ['ana', 'luis']);
  const join = { id: 'c2', type: 'item.join', expense: 'cena', item: 'carne', member: 'luis' }, [x, y] = await Promise.all([luis.post(`/groups/${G}/commands`, join), luis.post(`/groups/${G}/commands`, join)]); assert.deepEqual(x.body, y.body); assert.equal(x.body.change.actor.name, 'Luis');
  assert.equal((await ana.get(`/groups/${G}`)).body.expenses.length, 1); assert.equal((await ana.get(`/groups/${G}?since=2`)).body.expenses.length, 0); assert.equal((await ana.get(`/groups/${G}/history?limit=1&expense=cena&before=2`)).body.changes[0].id, 'c1');
  assert.deepEqual((await ana.get(`/groups/${G}/balances`)).body, { balances: [{ member: 'ana', amount: 2200 }, { member: 'luis', amount: -2200 }], transfers: [{ from: 'luis', to: 'ana', amount: 2200 }] }); assert.equal((await ana.get(`/groups/${G}/balances/luis`)).body.lines[0].net, -2200);
  const mine = (await luis.get('/groups')).body.groups; assert.equal(mine[0].balance, -2200); assert.equal((await luis.get(`/groups/${G}/me`)).body.me, 'luis'); assert.equal((await luis.get('/session')).body.user, null);
  assert.equal((await luis.post('/accounts', { username: 'Luis', displayName: 'Luis', password: CLAVE })).body.username, 'luis'); assert.equal((await luis.patch('/me', { password: 'otra-clave-1', currentPassword: CLAVE })).status, 200); assert.equal((await luis.patch('/me', { displayName: 'L' })).body.displayName, 'L'); assert.equal((await luis.get('/admin')).status, 403);
  const users = (await ana.get('/admin')).body.users; assert.equal((await ana.put('/admin/registration', { registrationOpen: true })).body.registrationOpen, true); assert.equal((await ana.patch(`/admin/users/${users[1].id}`, { disabled: false })).status, 200); assert.equal((await ana.post(`/groups/${G}/invitation`, { closeSessions: false })).status, 200);
  await luis.live(G); assert.equal((await luis.del(`/groups/${G}/me`)).status, 200); assert.equal((await luis.del('/session')).status, 200); assert.equal(luis.jar.size, 0); await ana.get('/health'); assert.equal((await ana.get('/version')).body.apk, 0); await ana.get('/openapi.json'); await ana.post('/usage', { trips: [], sequels: [] });
  const rate = (await ana.get(`/groups/${G}/rate?currency=JPY&date=2026-12-27`)).body; assert.deepEqual(rate, { exchange: { currency: 'JPY', from: 17_211, to: 10_000 }, date: '2026-12-27' }); for (const [status, q] of [[422, 'currency=EUR&date=2026-12-27'], [502, 'currency=ARS&date=2026-12-27'], [400, 'currency=XXX&date=2026-12-27'], [400, 'currency=JPY'], [400, 'currency=JPY&date=ayer']] as const) assert.equal((await ana.get(`/groups/${G}/rate?${q}`)).status, status, q);
  const ramen = (await ana.post(`/groups/${G}/commands`, { id: 'y1', type: 'expense.create', expense: { id: 'ramen', title: 'Ramen', date: '2026-12-27', payers: [{ member: 'ana', amount: null }], items: [{ id: 'l', name: '', amount: 5000 }], exchange: rate.exchange } })).body; assert.equal(ramen.expense.exchange.currency, 'JPY'); assert.equal((await ana.get(`/groups/${G}/balances/ana`)).body.lines.find((l: any) => l.expense === 'ramen').credit, 2905); assert.equal((await ana.post(`/groups/${G}/commands`, { id: 'y2', type: 'expense.edit', expense: 'ramen', changes: { exchange: null } })).body.expense.exchange, null);
  const from = new Date().toLocaleDateString('sv'), fixed = await ana.post(`/groups/${G}/commands`, { id: 'r1', type: 'repeat.set', repeat: { id: 'net', title: 'Internet', every: 'month', from, payers: [{ member: 'ana', amount: null }], amount: 3000 } }); assert.equal(fixed.body.group.repeats[0].next, from);
  const after = (await ana.get(`/groups/${G}`)).body; assert.ok(after.group.repeats[0].next > from); assert.deepEqual(after.expenses.filter((e: any) => e.repeat).map((e: any) => e.id), [`net-${from}`], 'el de hoy ya está al recibir la respuesta');
  const file = (await ana.get(`/groups/${G}/export`)).body; assert.equal((await ana.post('/groups/import', { id: H, file })).status, 201); assert.deepEqual((await ana.get(`/groups/${H}/balances`)).body, (await ana.get(`/groups/${G}/balances`)).body);
  assert.equal((await ana.del(`/groups/${H}`)).status, 200); assert.equal((await ana.get(`/groups/${H}`)).status, 404); assert.equal((await ana.get('/groups')).body.deleted[0].id, H); assert.equal((await ana.post(`/groups/${H}/recover`, undefined)).status, 200); assert.equal((await ana.get(`/groups/${H}`)).status, 200);
  await ana.put(`/groups/${H}/me`, { member: 'ana' }); const eva = s.browser(); await eva.post('/accounts', { username: 'eva', displayName: 'Eva', password: CLAVE }); for (const id of [G, H]) { await eva.post(`/groups/${id}/enter`, { password: await s.password(id) }); await eva.put(`/groups/${id}/me`, { member: 'luis' }); } const [both] = (await ana.get('/people')).body.people; assert.equal(both.groups.length, 2); assert.ok(both.groups[0].amount > 0 && both.groups[0].amount === both.groups[1].amount);
  const link = 'https://tricount.com/tAbCdEf123456', I = 'grupo-importado-0000001'; assert.equal((await ana.post('/foreign', { link })).body.expenses, 2); assert.equal((await ana.post('/foreign/groups', { id: I, link, me: ID.ana, change: 'i1' })).body.imported, true); assert.equal((await ana.post('/foreign', { link: 'nada' })).status, 422);
  house.push(...sierra().slice(3)); assert.equal((await ana.get(`/groups/${I}/foreign`)).body.transfers, 1); assert.equal((await ana.post(`/groups/${I}/foreign`, { id: 'i2' })).body.change.batch.length, 2); assert.equal((await ana.get(`/groups/${I}/history`)).body.changes.length, 2);
  const { id, key } = (await ana.post('/keys', { name: 'Hoja', write: false })).body; assert.match(key, /^ogc_[\w-]{44}$/); assert.deepEqual((await ana.get('/keys')).body.keys.map((k: any) => k.name), ['Hoja']); assert.equal((await ana.del(`/keys/${id}`)).status, 200);
  const hook = (await ana.put('/hooks', { name: 'Ogaspendio', url: 'http://otra.example/aviso', groups: [G] })).body; assert.equal((await ana.get('/hooks')).body.hooks[0].id, hook.id); assert.equal((await ana.del(`/hooks/${hook.id}`)).status, 200);
  const stack = (s.app as any).router.stack.find((l: any) => l.name === 'router').handle.stack, real = stack.flatMap((l: any) => Object.keys(l.route.methods).map((m) => `${m} ${l.route.path.replace(/:(\w+)/g, '{$1}')}`)).sort();
  assert.deepEqual(Object.entries(s.doc.paths).flatMap(([p, o]) => Object.keys(o).map((m) => `${m} ${p}`)).sort(), real); assert.deepEqual([...s.used].sort(), real, 'cada ruta se ha probado al menos una vez');
});
test('cada fallo tiene su código y un mensaje que se puede enseñar', async (t) => {
  const s = await scene(t), { ana } = s, order = (b: unknown) => ana.post(`/groups/${G}/commands`, b); await order(CENA);
  const cases: [Promise<any>, number, RegExp][] = [
    [order({ id: 'x', type: 'nada' }), 400, /^type/], [order({ ...CENA, id: 'x', extra: 1 }), 400, /extra: campo desconocido/], [ana.get(`/groups/${G}?since=-1`), 400, /^since/], [ana.get(`/groups/${G}?otro=1`), 400, /^otro/], [ana.get(`/groups/${G}?since=1&since=2`), 400, /^since/], [ana.post('/groups', { ...NEW, id: 'corto' }), 400, /^id/],
    [order({ id: 'x', type: 'expense.edit', expense: 'cena', changes: { title: ' ' } }), 422, /Ponle un nombre/], [order({ id: 'x', type: 'item.leave', expense: 'cena', item: 'no', member: 'ana' }), 404, /línea/], [s.browser().get('/admin'), 401, /Inicia sesión/], [s.browser().post('/session', { username: 'admin', password: 'x' }), 401, /incorrectos/], [s.browser().post('/accounts', { username: 'eva', displayName: 'Eva', password: 'corta' }), 400, /^password/],
  ];
  for (const [r, status, message] of cases) { const x = await r; assert.equal(x.status, status, x.raw); assert.match(x.body.error, message); assert.equal(x.body.clashes, undefined); }
  const file = (await ana.get(`/groups/${G}/export`)).body; for (const [x, status, message] of [[{ ...file, version: 2 }, 400, /^file\.version/], [{ ...file, expenses: [...file.expenses, ...file.expenses] }, 422, /«Cena» está repetido/], ['texto', 400, /^file/]] as const) { const r = await ana.post('/groups/import', { id: H, file: x }); assert.equal(r.status, status, r.raw); assert.match(r.body.error, message); } assert.equal((await ana.get('/groups')).body.groups.length, 1);
  await order({ id: 'e1', type: 'expense.edit', expense: 'cena', changes: { title: 'A' } }); await order({ id: 'e2', type: 'expense.edit', expense: 'cena', changes: { title: 'B' } });
  const r = await order({ id: 'u', type: 'change.undo', change: 'e1' }); assert.equal(r.status, 409); assert.deepEqual(r.body.clashes, [{ path: ['title'], expected: 'A', current: 'B' }]); assert.equal(s.errors.length, 0);
});
test('sin contraseña no se obtiene nada, ni el nombre del grupo, en ninguna ruta', async (t) => {
  const s = await scene(t), luis = await s.guest('luis'); await s.ana.post('/groups', { ...NEW, id: H }); const all = Object.entries(s.doc.paths).filter(([p]) => p.includes('{group}') && !p.endsWith('/enter')).flatMap(([p, o]) => Object.keys(o).map((m) => [m, p.replace('{member}', 'ana')] as const)); assert.ok(all.length >= 9);
  for (const [who, group] of [[s.browser(), G], [s.browser(), 'no-existe'], [luis, H]] as const) for (const [m, p] of all) { const path = p.replace('{group}', group), r = await (m === 'get' ? who.get(path) : m === 'delete' ? who.del(path) : m === 'put' ? who.put(path, {}) : who.post(path, {})); assert.equal(r.status, 401, `${m} ${path}`); assert.deepEqual(r.body, { error: 'Entra con el enlace y la contraseña del grupo' }); }
  const wrong = [await s.browser().post(`/groups/${G}/enter`, { password: 'mala' }), await s.browser().post('/groups/no-existe/enter', { password: 'mala' })]; assert.deepEqual(wrong.map((r) => [r.status, r.raw]), [[403, wrong[0]!.raw], [403, wrong[0]!.raw]]);
});
test('la contraseña no va en direcciones ni en registros, y el bloqueo no echa a quien ya había entrado', async (t) => {
  const lines: unknown[] = []; for (const k of ['log', 'error', 'warn', 'info'] as const) t.mock.method(console, k, (...a: unknown[]) => void lines.push(a));
  const s = await scene(t), luis = await s.guest('luis'), p = await s.password(); assert.equal((await s.browser().get(`/groups/${G}/me?password=${p}`)).status, 401);
  const thief = s.browser(); for (let i = 0; i < 10; i++) assert.equal((await thief.post(`/groups/${G}/enter`, { password: `mala-${i}` })).status, 403); assert.equal((await thief.post(`/groups/${G}/enter`, { password: p })).status, 429); assert.equal((await luis.get(`/groups/${G}`)).status, 200); assert.ok(!JSON.stringify([lines, s.errors]).includes(p));
});
test('cookie de sesión: no la lee la página, no viaja a otras webs y solo es Secure por HTTPS', async (t) => {
  const s = await start(t, { TRUST_PROXY: '127.0.0.1' }); await s.access.ensureAdmin('admin', CLAVE); const login = async (h = {}) => (await s.client().post('/api/v1/session', { username: 'admin', password: CLAVE }, h)).cookies[0]!;
  assert.match(await login(), /^ogacount_session=[\w-]{44}; Path=\/; HttpOnly; SameSite=Strict; Max-Age=15552000$/); assert.match(await login({ 'x-forwarded-proto': 'https' }), /; Secure$/);
  const c = s.client(); await c.post('/api/v1/session', { username: 'admin', password: CLAVE }); assert.equal((await c.get('/api/v1/session')).cookies.length, 0); s.db.run('UPDATE sessions SET expires_at = ?', Date.now() + 864e5); assert.match((await c.get('/api/v1/session')).cookies[0]!, /Max-Age=15552000/, 'con uso se alarga');
  assert.equal(originOf('::ffff:10.0.0.1'), '10.0.0.1'); assert.equal(originOf('2001:db8:1:2:3:4:5:6'), '2001:db8:1:2'); assert.equal(originOf('2001:db8::1'), '2001:db8:0:0'); assert.equal(originOf('::1'), '0:0:0:0'); assert.equal(originOf(), '');
});
test('los datos siguen ahí al volver a abrir la base, y la llave de sesión no se guarda', async (t) => {
  const s = await scene(t); await s.ana.post(`/groups/${G}/commands`, CENA); const db = openDb(`${s.dir}/ogacount.db`); t.after(() => db.close());
  assert.equal((await sqliteStore(db).atomic((tx) => tx.expense(G, 'cena')))!.title, 'Cena'); assert.ok(!JSON.stringify([db.all('SELECT * FROM sessions'), db.all('SELECT * FROM users')]).match(new RegExp(`${[...s.ana.jar.values()][0]}|${CLAVE}`)));
});

test('medición de uso: se guarda sin saber de quién es, y lo que no está en la lista se rechaza', async (t) => {
  const s = await scene(t), luis = await s.guest('luis'), nobody = s.browser(), day = new Date().toISOString().slice(0, 10), trip = (n: number, x = {}) => ({ type: 'expense', id: `recorrido-de-prueba-0${n}`, day, device: 'phone', input: 'touch', theme: 'auto', version: '2026.12.27', online: true, ms: 5000, result: 'saved', steps: [{ c: 'digit', a: 'tap', t: 10, n: 3 }], ...x });
  const send = (b: ReturnType<typeof s.browser>, trips: object[], sequels: object[] = []) => b.post('/usage', { trips, sequels }); assert.deepEqual((await send(luis, [trip(1)], [{ id: trip(1).id, after: 'undone' }])).body, { stored: 2 }); assert.deepEqual((await send(luis, [trip(1)])).body, { stored: 0 });
  assert.deepEqual((await send(nobody, [trip(2), trip(3, { type: 'enter', result: 'abandoned', steps: [{ c: 'password', a: 'error', t: 9, n: 2 }] })])).body, { stored: 1 }, 'sin haber entrado, solo cómo se intenta entrar');
  for (const x of [{ amount: 1800 }, { steps: [{ c: 'Vino', a: 'tap', t: 1, n: 1 }] }, { member: 'luis' }]) assert.equal((await s.client().post('/api/v1/usage', { trips: [trip(4, x)], sequels: [] })).status, 400); assert.equal((await s.log.trips('0')).length, 2);
  await s.ana.patch('/me', { prefs: { usage: false } }); assert.deepEqual((await send(s.ana, [trip(5)])).body, { stored: 0 }); const all = JSON.stringify(s.db.all('SELECT * FROM usage')); for (const x of ['luis', 'Luis', G, 'Piso']) assert.ok(!all.includes(x), x);
});
test('un fichero grande solo se lee si lo envía alguien con cuenta', async (t) => {
  const s = await scene(t), luis = await s.guest('luis'), file = (await s.ana.get(`/groups/${G}/export`)).body, note = 'ñ'.repeat(500), item = { id: 'l', name: '', amount: 100, shares: [] }; file.expenses = Array.from({ length: 600 }, (_, i) => ({ ...CENA.expense, id: `g${i}`, kind: 'expense', note, items: [item], extras: [], deleted: false, weights: [], createdAt: 1, seq: i + 1 }));
  for (const c of [s.browser(), luis]) assert.equal((await c.post('/groups/import', { id: H, file })).status, 401); const r = await s.ana.post('/groups/import', { id: H, file }); assert.equal(r.status, 201, r.raw); const g = (await s.ana.get(`/groups/${H}`)).body; assert.equal(g.expenses.length, 600); assert.equal(g.group.seq, 600);
  assert.equal((await s.client().post('/api/v1/groups/import', { id: H, file }, { origin: 'https://otra.example' })).status, 403); assert.equal((await s.ana.post(`/groups/${G}/commands`, { ...CENA, relleno: 'a'.repeat(300_000) })).status, 413, 'en lo demás, el límite de siempre');
});
test('pasado el plazo no queda ni rastro del grupo en el disco', async (t) => {
  const s = await scene(t); await s.ana.post(`/groups/${G}/commands`, { ...CENA, expense: { ...CENA.expense, title: 'Rastro-inconfundible' } }); const db = s.db, files = () => fs.readdirSync(s.dir).filter((f) => f.startsWith('ogacount.db')).map((f) => fs.readFileSync(path.join(s.dir, f)).includes('Rastro-inconfundible')); assert.ok(files().includes(true));
  await s.ana.del(`/groups/${G}`); assert.equal(await s.access.purgeGroups(), 0); db.run('UPDATE gates SET deleted_at = ?', Date.now() - 31 * 864e5); assert.equal(await s.access.purgeGroups(), 1); await db.flush(); assert.ok(!files().includes(true)); for (const x of ['groups', 'expenses', 'changes', 'gates', 'grants']) assert.equal(db.all(`SELECT * FROM ${x}`).length, 0, x);
});
