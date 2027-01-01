/** La llave de la aplicación de Android: va en una cabecera y no en una cookie. Un navegador no puede obtenerla ni usarla desde otra página. */
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { start } from './helpers.ts';

const CLAVE = 'clave-de-pruebas', G = 'grupo-de-prueba-0000001', APP = { 'x-ogacount-app': '1' };
/** La aplicación en un móvil: sin cookies, guarda la llave que le den. */
function phone(s: Awaited<ReturnType<typeof start>>) {
  const p = { key: '', async call(method: string, url: string, body?: unknown, h: Record<string, string> = {}) {
    const r = await fetch(`${s.base}/api/v1${url}`, { method, headers: { ...APP, ...(body ? { 'content-type': 'application/json' } : {}), ...(p.key ? { authorization: `Bearer ${p.key}` } : {}), ...h }, ...(body ? { body: JSON.stringify(body) } : {}) }), key = r.headers.get('x-ogacount-key');
    if (key) p.key = key; return { status: r.status, body: await r.json() as any, key, cookies: r.headers.getSetCookie() };
  } }; return p;
}
async function house(t: TestContext, env = {}) { const s = await start(t, env); await s.access.ensureAdmin('admin', CLAVE); return s; }
const login = { username: 'admin', password: CLAVE };

test('con cuenta: recibe una llave, entra con ella sin cookies y al salir deja de valer', async (t) => {
  const s = await house(t, { APK_CODE: '7' }), p = phone(s), r = await p.call('POST', '/session', login);
  assert.match(r.key!, /^[\w-]{44}$/); assert.deepEqual(r.cookies, []); assert.ok(!JSON.stringify(r.body).includes(r.key!)); assert.ok(!JSON.stringify(s.db.all('SELECT * FROM sessions')).includes(r.key!), 'se guarda su resumen');
  assert.equal((await p.call('GET', '/session')).body.user.username, 'admin'); assert.equal((await p.call('POST', '/groups', { id: G, name: 'Piso', members: [{ id: 'ana', name: 'Ana' }], me: 'ana' })).status, 201); const v = (await p.call('GET', '/version')).body; assert.equal(v.apk, 7); assert.deepEqual((await p.call('GET', '/version')).body, v, 'el mismo servidor se reconoce'); assert.notEqual((await phone(await start(t)).call('GET', '/version')).body.run, v.run);
  s.db.run('UPDATE sessions SET expires_at = ?', Date.now() + 864e5); const again = await p.call('GET', '/session'); assert.deepEqual([again.key, again.cookies], [null, []]); assert.ok((s.db.get('SELECT expires_at FROM sessions') as any).expires_at > Date.now() + 100 * 864e5, 'con uso se alarga, y la llave es la misma');
  const old = p.key, out = await p.call('DELETE', '/session'); assert.deepEqual([out.key, out.cookies], [null, []]); assert.equal((await p.call('GET', '/session', undefined, { authorization: `Bearer ${old}` })).body.user, null);
});
test('sin cuenta: la recibe al poner la contraseña del grupo, y al crear una cuenta conserva sus grupos', async (t) => {
  const s = await house(t), admin = s.client(), A = '/api/v1'; await admin.post(`${A}/session`, login); await admin.post(`${A}/groups`, { id: G, name: 'Piso', members: [{ id: 'ana', name: 'Ana' }, { id: 'luis', name: 'Luis' }], me: 'ana' });
  const p = phone(s), { password } = (await admin.get(`${A}/groups/${G}/invitation`)).body; assert.equal((await p.call('GET', `/groups/${G}`)).status, 401); assert.equal((await p.call('POST', `/groups/${G}/enter`, { password: 'mala' })).key, null);
  assert.ok((await p.call('POST', `/groups/${G}/enter`, { password })).key); const guest = p.key; await p.call('PUT', `/groups/${G}/me`, { member: 'luis' }); assert.equal(p.key, guest); assert.equal((await p.call('GET', '/groups')).body.groups.length, 1);
  await p.call('POST', '/accounts', { username: 'luis', displayName: 'Luis', password: CLAVE }); const first = p.key; assert.notEqual(first, guest); assert.equal((await p.call('GET', '/groups')).body.groups[0].me, 'luis');
  await p.call('PATCH', '/me', { password: 'otra-clave-1', currentPassword: CLAVE }); assert.notEqual(p.key, first, 'al cambiar la contraseña recibe otra'); assert.equal((await p.call('GET', '/session')).body.user.username, 'luis'); assert.equal((await p.call('GET', '/session', undefined, { authorization: `Bearer ${first}` })).body.user, null);
  const live = await fetch(`${s.base}${A}/groups/${G}/live`, { headers: { authorization: `Bearer ${p.key}` } }); assert.equal(live.status, 200); await live.body!.cancel(); assert.equal((await fetch(`${s.base}${A}/groups/${G}/live`)).status, 401);
});
test('una página, nuestra o de otro, no consigue la llave; y otra web no puede usar la API', async (t) => {
  const s = await house(t), url = `${s.base}/api/v1/session`, json = { 'content-type': 'application/json' }, body = JSON.stringify(login), own = await fetch(url, { method: 'POST', headers: { ...json, ...APP, origin: s.base }, body });
  assert.equal(own.headers.get('x-ogacount-key'), null); assert.equal(own.headers.getSetCookie().length, 1); const cookie = own.headers.getSetCookie()[0]!.split(';')[0]!; s.db.run('UPDATE sessions SET expires_at = ?', Date.now() + 864e5);
  const renewed = await fetch(url, { headers: { ...APP, cookie } }); assert.equal(renewed.headers.get('x-ogacount-key'), null, 'al leer, el navegador no dice de qué página viene: ahí no se da nunca'); assert.equal(renewed.headers.getSetCookie().length, 1);
  const origin = 'https://otra.example.com'; assert.equal((await fetch(url, { method: 'POST', headers: { ...json, ...APP, origin }, body })).status, 403);
  // Para poner esas cabeceras, el navegador pregunta antes. Sin permiso en la respuesta, ni envía la petición ni deja leer nada.
  const ask = await fetch(url, { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization,x-ogacount-app' } }); for (const r of [ask, own, renewed]) assert.deepEqual([...r.headers.keys()].filter((h) => h.startsWith('access-control')), []);
});
test('una cabecera que no es una llave no vale', async (t) => {
  const s = await house(t), p = phone(s); await p.call('POST', '/session', login); for (const authorization of ['Bearer', 'Bearer ', `bearer ${p.key}`, `Basic ${p.key}`, `Bearer ${p.key} x`, 'Bearer null']) assert.equal((await p.call('GET', '/session', undefined, { authorization })).body.user, null, authorization);
});
