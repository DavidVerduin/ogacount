/** La puerta: pasa todo tal cual menos lo que no debe. */
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';
import { forward } from '../src/adapters/http/forward.ts';
import { start } from './helpers.ts';

const CLAVE = 'clave-de-pruebas', A = '/api/v1', G = 'grupo-de-prueba-0000001';
/** Una puerta de verdad delante de `port`. */
async function door(t: TestContext, port: number) {
  const agent = new http.Agent({ keepAlive: true }), server = http.createServer(forward(agent, '127.0.0.1', port)); await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { agent.destroy(); server.closeAllConnections(); server.close(); }); return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
/** Un servidor que cuenta lo que le llega. */
async function mirror(t: TestContext, answer: http.RequestListener) { const s = http.createServer(answer); await new Promise<void>((r) => s.listen(0, '127.0.0.1', r)); t.after(() => { s.closeAllConnections(); s.close(); }); return (s.address() as AddressInfo).port; }

test('escribe de dónde viene cada petición y borra lo que traiga inventado', async (t) => {
  let got: http.IncomingHttpHeaders = {}; const url = await door(t, await mirror(t, (req, res) => { got = req.headers; res.setHeader('Set-Cookie', ['a=1', 'b=2']); res.end('ok'); }));
  const r = await new Promise<http.IncomingMessage>((ok) => http.get(url, { headers: { host: 'casa:4500', cookie: 'x=1', 'x-forwarded-for': '1.2.3.4', 'x-forwarded-proto': 'https', 'x-forwarded-host': 'otra', 'x-real-ip': '1.2.3.4', forwarded: 'for=1.2.3.4', connection: 'close, x-secreta', 'x-secreta': '1', te: 'trailers' } }, ok)); r.resume();
  assert.equal(got['x-forwarded-for'], '127.0.0.1'); for (const h of ['x-forwarded-proto', 'x-forwarded-host', 'x-real-ip', 'forwarded', 'x-secreta', 'te']) assert.equal(got[h], undefined, h);
  assert.equal(got.host, 'casa:4500', 'la dirección que ve el navegador se conserva: con ella se comprueba el origen'); assert.equal(got.cookie, 'x=1'); assert.deepEqual(r.headers['set-cookie'], ['a=1', 'b=2']);
});
test('a través de la puerta funciona todo: entrar, ficheros grandes y avisos en vivo sin esperar', async (t) => {
  const s = await start(t, { TRUST_PROXY: '127.0.0.1' }); await s.access.ensureAdmin('admin', CLAVE); const url = await door(t, Number(new URL(s.base).port)), json = { 'content-type': 'application/json' }, cookie = (await fetch(`${url}${A}/session`, { method: 'POST', headers: json, body: JSON.stringify({ username: 'admin', password: CLAVE }) })).headers.getSetCookie()[0]!.split(';')[0]!;
  const post = (p: string, b: unknown, h = {}) => fetch(url + A + p, { method: 'POST', headers: { ...json, cookie, ...h }, body: JSON.stringify(b) }); assert.equal((await post('/groups', { id: G, name: 'Piso', members: [{ id: 'ana', name: 'Ana' }], me: 'ana' }, { origin: url })).status, 201, 'el origen coincide'); assert.equal((await post('/groups', {}, { origin: 'https://otra.example' })).status, 403);
  assert.equal((await post('/groups/import', { relleno: 'a'.repeat(5_000_000) })).status, 400, 'llega entero y se rechaza por su forma'); assert.equal((await post('/session', { relleno: 'a'.repeat(300_000) })).status, 413);
  const live = await fetch(`${url}${A}/groups/${G}/live`, { headers: { cookie } }), reader = live.body!.pipeThrough(new TextDecoderStream()).getReader(); assert.equal(live.headers.get('content-type'), 'text/event-stream; charset=utf-8'); assert.match((await reader.read()).value!, /"changed","seq":0/);
  await post(`/groups/${G}/commands`, { id: 'c1', type: 'member.add', member: { id: 'luis', name: 'Luis' } }); assert.match((await reader.read()).value!, /"changed","seq":1/); await reader.cancel();
});
test('cuando quien escuchaba se va, la aplicación se entera', async (t) => {
  let gone = false; const url = await door(t, await mirror(t, (_req, res) => { res.write('hola'); res.on('close', () => (gone = true)); })), stop = new AbortController(); await fetch(url, { signal: stop.signal }); assert.equal(gone, false); stop.abort();
  for (let i = 0; i < 100 && !gone; i++) await new Promise((r) => setTimeout(r, 20)); assert.ok(gone);
});
test('si la aplicación se está reiniciando, se dice; si se corta a medias, se corta', async (t) => {
  const r = await fetch(await door(t, 1)); assert.equal(r.status, 502); assert.match((await r.json() as { error: string }).error, /reiniciando/);
  const url = await door(t, await mirror(t, (_req, res) => { res.write('mitad'); setTimeout(() => res.destroy(), 30); })); await assert.rejects(fetch(url).then((x) => x.text()));
});
