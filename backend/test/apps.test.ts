/** Otras aplicaciones: lo que puede hacer un programa con una llave, y los avisos de punta a punta. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';
import { destinations, hookDoor } from '../src/adapters/hooks/courier.ts';
import { start } from './helpers.ts';

const A = '/api/v1', G = 'grupo-de-prueba-0000001', CLAVE = 'clave-de-pruebas', NEW = { id: G, name: 'Piso', members: [{ id: 'ana', name: 'Ana' }, { id: 'luis', name: 'Luis' }], me: 'ana' };
const spend = (id: string, amount: number) => ({ id: `c-${id}`, type: 'expense.create', expense: { id, title: 'Cena', date: '2026-12-27', payers: [{ member: 'luis', amount: null }], items: [{ id: `${id}-l`, name: '', amount }] } });
async function serve(t: TestContext, app: http.RequestListener) { const s = http.createServer(app); await new Promise<void>((r) => s.listen(0, '127.0.0.1', r)); t.after(() => { s.closeAllConnections(); s.close(); }); return `http://127.0.0.1:${(s.address() as AddressInfo).port}`; }
/** Una persona con cuenta y grupo. `robot` es un programa: no tiene cookies, solo la llave. */
async function scene(t: TestContext, env = {}) {
  const s = await start(t, env), ana = s.client(); await s.access.ensureAdmin('admin', CLAVE); await ana.post(`${A}/session`, { username: 'admin', password: CLAVE }); assert.equal((await ana.post(`${A}/groups`, NEW)).status, 201);
  const robot = async (write: boolean) => { const { id, key } = (await ana.post(`${A}/keys`, { name: 'Programa', write })).body, ask = (method: string, path: string, body?: unknown) => s.client().req(method, A + path, body, { authorization: `Bearer ${key}` }); return { id, key, ask }; };
  return { ...s, ana, robot };
}

test('un programa crea un gasto solo con lo que dice la documentación', async (t) => {
  const s = await scene(t), { key } = await s.robot(true), doc = (await (await fetch(`${s.base}${A}/openapi.json`)).json()) as any, auth = { authorization: `Bearer ${key}`, 'content-type': 'application/json' }; assert.equal(doc.components.securitySchemes.llave.scheme, 'bearer'); assert.ok(doc.paths['/groups/{group}/commands'].post.security);
  const base = s.base + doc.servers[0].url, mine = (await (await fetch(`${base}/groups`, { headers: auth })).json()) as any, g = mine.groups[0]; assert.equal(g.me, 'ana');
  const r = await fetch(`${base}/groups/${g.id}/commands`, { method: 'POST', headers: auth, body: JSON.stringify({ id: 'orden-1', type: 'expense.create', expense: { id: 'luz', title: 'Luz', date: '2026-12-27', payers: [{ member: g.me, amount: null }], items: [{ id: 'l1', name: '', amount: 4200 }] } }) }); assert.equal(r.status, 200); assert.equal(((await r.json()) as any).change.actor.name, 'Ana');
  assert.equal(((await (await fetch(`${base}/groups`, { headers: auth })).json()) as any).groups[0].balance, 2100);
});
test('una llave de lectura no escribe, y anulada deja de valer al momento, también en lo que estaba abierto', async (t) => {
  const s = await scene(t, {}), r = await s.robot(false); assert.equal((await r.ask('GET', `/groups/${G}`)).status, 200); const no = await r.ask('POST', `/groups/${G}/commands`, spend('a', 100)); assert.equal(no.status, 403); assert.equal(no.body.error, 'Esta llave es solo de lectura'); assert.equal((await r.ask('PUT', '/hooks', { name: 'Ogaspendio', url: 'http://x', groups: [G] })).status, 403); assert.equal((await r.ask('GET', `/groups/${G}`)).body.expenses.length, 0);
  assert.equal((await s.ana.del(`${A}/keys/${r.id}`)).status, 200); for (const p of [`/groups/${G}`, `/groups/${G}/live`]) assert.equal((await r.ask('GET', p)).status, 401); assert.equal((await r.ask('GET', '/session')).body.user, null);
});
test('ninguna llave llega a la cuenta, las contraseñas, otras llaves, la administración ni a crear o borrar grupos', async (t) => {
  const s = await scene(t), doc = (await s.ana.get(`${A}/openapi.json`)).body, r = await s.robot(true), able = ['get /groups', 'get /groups/{group}', 'get /groups/{group}/balances', 'get /groups/{group}/balances/{member}', 'get /groups/{group}/export', 'get /groups/{group}/history', 'get /groups/{group}/live', 'get /groups/{group}/me', 'get /groups/{group}/rate', 'get /health', 'get /hooks', 'get /openapi.json', 'get /people', 'get /session', 'get /version', 'post /groups/{group}/commands', 'put /hooks', 'delete /hooks/{hook}'], said: string[] = [];
  for (const [p, ops] of Object.entries(doc.paths as Record<string, Record<string, any>>)) for (const [m, op] of Object.entries(ops)) { if (op.security) { said.push(`${m} ${p}`); continue; } const x = await r.ask(m.toUpperCase(), p.replace('{group}', G).replace(/\{\w+\}/, r.id), m === 'get' || m === 'delete' ? undefined : {}); assert.equal(x.status, 403, `${m} ${p}`); assert.match(x.body.error, /llave de acceso/); }
  assert.deepEqual(said.sort(), able.sort()); assert.equal((await s.ana.get(`${A}/groups/${G}`)).status, 200); assert.equal((await s.ana.get(`${A}/keys`)).body.keys.length, 1);
  const raw = JSON.stringify(s.db.all('SELECT * FROM keys')); assert.ok(!raw.includes(r.key), 'en la base solo hay un resumen');
});

test('avisos de punta a punta: firmados, por la puerta, y si la otra aplicación está apagada llegan después y una vez', async (t) => {
  const got: { body: string; sign: string; type: string }[] = []; let on = true; const other = await serve(t, (req, res) => { let b = ''; req.on('data', (x) => (b += x)).on('end', () => { if (!on) { res.writeHead(503).end(); return; } got.push({ body: b, sign: String(req.headers['x-ogacount-signature']), type: String(req.headers['content-type']) }); res.end('hola'); }); }), lines: string[] = [], door = await serve(t, hookDoor(other, fetch, { error: (x: string) => void lines.push(x) }));
  const s = await scene(t, { HOOKS_URL: door, HOOKS_TO: other }), { ask } = await s.robot(true), { secret, id } = (await ask('PUT', '/hooks', { name: 'Ogaspendio', url: `${other}/aviso`, groups: [G] })).body; await ask('POST', `/groups/${G}/commands`, spend('a', 1000)); await s.hooks.deliver();
  assert.equal(got.length, 1); const [x] = got.splice(0), [, at, sign] = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(x!.sign) ?? []; assert.equal(sign, crypto.createHmac('sha256', secret).update(`${at}.${x!.body}`).digest('hex')); assert.ok(Math.abs(Number(at) - Date.now() / 1000) < 60); assert.equal(x!.type, 'application/json'); assert.equal(JSON.parse(x!.body).expenses[0].share, 500);
  on = false; await ask('POST', `/groups/${G}/commands`, spend('b', 600)); await s.hooks.deliver(); assert.deepEqual(lines, ['[aviso] responde 503']); assert.ok((await ask('GET', '/hooks')).body.hooks[0].retryAt > Date.now()); await ask('POST', `/groups/${G}/commands`, { id: 'd', type: 'expense.delete', expense: 'a' });
  on = true; await s.hooks.deliver(); assert.equal(got.length, 0, 'todavía no toca'); s.db.run('UPDATE hooks SET next_at = 0'); await s.hooks.deliver(); assert.deepEqual(got.flatMap((e) => JSON.parse(e.body).expenses.map((y: any) => [y.id, y.deleted])), [['b', false], ['a', true]]); await s.hooks.deliver(); assert.equal(got.length, 1);
  await ask('DELETE', `/hooks/${id}`); await ask('POST', `/groups/${G}/commands`, spend('c', 600)); await s.hooks.deliver(); assert.equal(got.length, 1);
});
test('la puerta solo lleva avisos a los servidores de la lista, sin seguir desvíos ni contar lo que responden', async (t) => {
  const ok = destinations(' http://casa:4400 , https://otra.example'); for (const u of ['http://casa:4400/a?b=1', 'https://otra.example/x']) assert.ok(ok(u), u); for (const u of ['http://casa/', 'http://casa:4401/', 'https://casa:4400/', 'http://casa:4400@router/', 'http://yo:clave@casa:4400/', 'http://otra.example/', 'file:///etc/passwd', 'nada', '']) assert.ok(!ok(u), u); assert.ok(!destinations('')('http://casa:4400/'));
  const seen: string[] = [], inner = await serve(t, (_req, res) => { seen.push('dentro'); res.end(); }), other = await serve(t, (req, res) => { seen.push(req.url!); if (req.url === '/desvio') res.writeHead(307, { location: inner }).end(); else res.end('secreto'); }), door = await serve(t, hookDoor(other, fetch, { error: () => {} }));
  const send = async (to: string, method = 'POST', body = '{}') => { const r = await fetch(`${door}/aviso`, { method, headers: { 'x-to': to }, ...(method === 'POST' ? { body } : {}) }); return [r.status, await r.text()]; };
  assert.deepEqual(await send(`${other}/bien`), [204, '']); assert.deepEqual(await send(inner), [404, '']); assert.deepEqual(await send(`${other}/bien`, 'GET'), [404, '']); assert.deepEqual(await send(`${other}/desvio`), [502, '']); assert.deepEqual(await send(`${other}/grande`, 'POST', 'a'.repeat(1_100_000)), [502, '']); assert.deepEqual(seen, ['/bien', '/desvio']);
  const s = await scene(t, { HOOKS_URL: door }); assert.equal((await s.ana.req('PUT', `${A}/hooks`, { name: 'Ogaspendio', url: other, groups: [G] })).status, 422, 'sin lista no se avisa a nadie');
});
