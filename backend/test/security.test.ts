/** Ataques conocidos, hechos contra el servidor de verdad. De dónde sale cada uno: docs/seguridad.md. */
import assert from 'node:assert/strict';
import net from 'node:net';
import { test, type TestContext } from 'node:test';
import { listener } from '../src/adapters/http/listener.ts';
import { nodeVault } from '../src/adapters/system/vault.ts';
import { start } from './helpers.ts';

const A = '/api/v1', G = 'grupo-de-prueba-0000001', H = 'grupo-de-prueba-0000002', CLAVE = 'clave-de-pruebas';
const group = (id: string) => ({ id, name: 'Piso', members: [{ id: 'ana', name: 'Ana' }, { id: 'luis', name: 'Luis' }], me: 'ana' });
const dinner = (id = 'cena') => ({ id: `alta-${id}`, type: 'expense.create', expense: { id, title: 'Cena privada', date: '2026-12-27', payers: [{ member: 'ana', amount: null }], items: [{ id: 'vino', name: 'Vino', amount: 1800 }] } });
async function scene(t: TestContext, env: Record<string, string> = {}, remote = false) {
  const s = await start(t, env, undefined, remote); await s.access.ensureAdmin('admin', CLAVE); const ana = s.client();
  // Para preparar la escena se entra por HTTPS, como hará el túnel.
  assert.equal((await ana.post(`${A}/session`, { username: 'admin', password: CLAVE })).status, 200); assert.equal((await ana.post(`${A}/groups`, group(G))).status, 201);
  return { ...s, ana };
}

test('con el identificador de algo de otro grupo no se obtiene ni se cambia nada', async (t) => {
  const s = await scene(t), { ana } = s; await ana.post(`${A}/groups`, group(H)); await ana.post(`${A}/groups/${H}/commands`, dinner());
  const { password } = (await ana.get(`${A}/groups/${G}/invitation`)).body, luis = s.client(); assert.equal((await luis.post(`${A}/groups/${G}/enter`, { password })).status, 200);
  const send = (b: object) => luis.post(`${A}/groups/${G}/commands`, b);
  for (const r of [await send({ id: 'x1', type: 'expense.edit', expense: 'cena', changes: { title: 'Mía' } }), await send({ id: 'x2', type: 'expense.delete', expense: 'cena' }), await send({ id: 'x3', type: 'item.join', expense: 'cena', item: 'vino', member: 'luis' }), await send({ id: 'x4', type: 'change.undo', change: 'alta-cena' })]) { assert.equal(r.status, 404); assert.ok(!r.raw.includes('privada')); }
  assert.deepEqual((await luis.get(`${A}/groups/${G}/history?expense=cena`)).body.changes, []); assert.equal((await luis.get(`${A}/groups/${G}`)).body.expenses.length, 0); assert.equal((await ana.get(`${A}/groups/${H}`)).body.expenses[0].title, 'Cena privada');
});
test('muchas peticiones seguidas se frenan antes de tocar la base, se anota una vez y sin el enlace del grupo', async (t) => {
  const s = await scene(t, { REQUESTS_PER_MINUTE: '20' }), codes: number[] = []; for (let i = 0; i < 30; i++) codes.push((await s.ana.get(`${A}/groups/${G}`)).status);
  assert.deepEqual([...new Set(codes)], [200, 429]); assert.equal(codes.filter((c) => c === 200).length, 18); const r = await s.ana.get('/'); assert.equal(r.status, 429); assert.equal(r.headers.get('retry-after'), '60');
  assert.equal(s.warnings.length, 1); assert.match(s.warnings[0]!, /^\[seguridad\] límite alcanzado desde 127\.0\.0\.1: demasiadas peticiones$/); assert.equal(s.errors.length, 0);
});
test('una mesa entera en la misma red no nota los límites; quien cambia sin parar, sí, y solo esa persona', async (t) => {
  const s = await scene(t, { WRITES_PER_MINUTE: '40' }), { password } = (await s.ana.get(`${A}/groups/${G}/invitation`)).body; await s.ana.post(`${A}/groups/${G}/commands`, dinner());
  const table = await Promise.all(Array.from({ length: 12 }, async () => { const c = s.client(); assert.equal((await c.post(`${A}/groups/${G}/enter`, { password })).status, 200); return c; }));
  const tap = (c: ReturnType<typeof s.client>, id: string, i: number) => c.post(`${A}/groups/${G}/commands`, { id, type: i % 2 ? 'item.leave' : 'item.join', expense: 'cena', item: 'vino', member: 'luis' });
  for (let i = 0; i < 20; i++) for (const r of await Promise.all(table.map((c, k) => tap(c, `t${k}-${i}`, i)))) assert.equal(r.status, 200, r.raw);
  const bot = table[0]!; let last = 200; for (let i = 0; i < 25 && last === 200; i++) last = (await tap(bot, `bot-${i}`, i)).status; assert.equal(last, 429); assert.match(s.warnings[0]!, /POST \/groups\/\{group\}\/commands$/); assert.ok(!s.warnings.join().includes(G));
  assert.equal((await tap(table[1]!, 'otra', 0)).status, 200); assert.equal((await bot.get(`${A}/groups/${G}`)).status, 200, 'mirar sí puede');
});
test('escribir otra dirección en una cabecera no salta los límites, ni en casa ni por el túnel', async (t) => {
  for (const remote of [false, true]) {
    const s = await start(t, {}, undefined, remote); await s.access.ensureAdmin('admin', CLAVE); const codes: number[] = [];
    // Por el túnel, lo último lo escribe el túnel; lo de antes, quien ataca.
    for (let i = 0; i < 12; i++) codes.push((await s.client().post(`${A}/session`, { username: `quien-${i}`, password: 'x' }, { 'x-forwarded-for': remote ? `10.9.8.${i}, 203.0.113.7` : `10.9.8.${i}` })).status);
    assert.deepEqual(codes, [...Array(10).fill(401), 429, 429], String(remote)); assert.match(s.warnings[0]!, remote ? /desde 203\.0\.113\.7: POST \/session/ : /desde 127\.0\.0\.1: POST \/session/);
    if (remote) assert.equal((await s.client().post(`${A}/session`, { username: 'otra', password: 'x' }, { 'x-forwarded-for': '198.51.100.4' })).status, 401, 'los demás siguen pudiendo entrar');
  }
});
test('por la entrada de internet: cookie blindada, solo HTTPS y sin administración aunque se tenga la contraseña', async (t) => {
  const s = await scene(t, {}, true), r = await s.client().post(`${A}/session`, { username: 'admin', password: CLAVE }); assert.match(r.cookies[0]!, /^__Host-ogacount_session=[\w-]{44}; Path=\/; HttpOnly; SameSite=Strict; Max-Age=\d+; Secure$/);
  assert.equal(r.headers.get('strict-transport-security'), 'max-age=31536000'); assert.equal(r.headers.get('cross-origin-opener-policy'), 'same-origin');
  const all = Object.entries((await s.ana.get(`${A}/openapi.json`)).body.paths as Record<string, object>).filter(([p]) => p.startsWith('/admin')).flatMap(([p, o]) => Object.keys(o).map((m) => [m.toUpperCase(), p.replace('{user}', 'x')] as const)); assert.equal(all.length, 3);
  for (const [m, p] of all) { const x = await s.ana.req(m, A + p, m === 'GET' ? undefined : {}); assert.equal(x.status, 403, `${m} ${p}`); assert.match(x.body.error, /red de casa/); }
  assert.equal((await s.ana.get(`${A}/groups/${G}`)).status, 200, 'sus grupos sí'); const key = [...s.ana.jar.values()][0]!; assert.equal((await s.client().get(`${A}/groups/${G}`, { cookie: `ogacount_session=${key}` })).status, 401, 'la cookie de casa no vale aquí');
  const home = await scene(t); assert.equal((await home.ana.get(`${A}/admin`)).status, 200); assert.equal((await home.ana.get(`${A}/admin`)).headers.get('strict-transport-security'), null);
});
test('los avisos en vivo abiertos tienen un tope por persona, y al cerrar vuelve a haber sitio', async (t) => {
  const s = await scene(t), url = `${A}/groups/${G}/live`, l = []; for (let i = 0; i < 20; i++) { const x = await s.ana.listen(url); assert.equal(x.status, 200); l.push(x); }
  assert.equal((await s.ana.get(url)).status, 429); l[0]!.close(); for (let i = 0; i < 100 && s.live && (await s.ana.listen(url).then((x) => { const ok = x.status === 200; if (!ok) x.close(); return !ok; })); i++) await new Promise((r) => setTimeout(r, 20)); assert.equal((await s.ana.get(url)).status, 429, 'el sitio libre ya está ocupado otra vez');
});
test('una avalancha de contraseñas hace cola corta: lo que no cabe se rechaza y después todo sigue', async () => {
  const hash = await nodeVault.hash(CLAVE), all = await Promise.allSettled(Array.from({ length: 60 }, () => nodeVault.verify(CLAVE, hash))), ok = all.filter((x) => x.status === 'fulfilled'); assert.equal(ok.length, 32); assert.ok(ok.every((x) => x.value === true));
  for (const x of all) if (x.status === 'rejected') assert.match(x.reason.message, /demasiada gente/); assert.equal(await nodeVault.verify('mala', hash), false); assert.equal(await nodeVault.verify(CLAVE, null), false);
});
test('la base no crece sin fin: al llenarse se dice, no se pierde lo que había y se puede seguir leyendo', async (t) => {
  const s = await scene(t, { MAX_DB_MB: '1' }), note = 'ñ'.repeat(500); let r = await s.ana.post(`${A}/groups/${G}/commands`, dinner());
  for (let i = 0; i < 230 && r.status === 200; i++) { const d = dinner(`g${i}`); r = await s.ana.post(`${A}/groups/${G}/commands`, { ...d, expense: { ...d.expense, note, items: Array.from({ length: 60 }, (_, k) => ({ id: `l${k}`, name: 'x'.repeat(80), amount: 1 })) } }); }
  assert.equal(r.status, 507, r.raw); assert.match(r.body.error, /No queda sitio/); const now = await s.ana.get(`${A}/groups/${G}`); assert.equal(now.status, 200); assert.equal(now.body.expenses.length, now.body.group.seq);
});
test('quien envía la petición letra a letra para ocupar sitio se queda sin conexión', async (t) => {
  const server = listener((_req, res) => res.end('ok'), { headersMs: 300 }); await new Promise<void>((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const s = net.connect((server.address() as net.AddressInfo).port, '127.0.0.1'); s.write('GET / HTTP/1.1\r\nHost: x\r\n'); const drip = setInterval(() => s.write('X-A: b\r\n'), 50); let got = ''; s.on('data', (d) => (got += d)); s.on('error', () => {});
  await new Promise((r) => s.on('close', r)); clearInterval(drip); assert.match(got, /^HTTP\/1\.1 408/); assert.ok(server.maxConnections > 0);
});
test('repetir la importación tiene un tope, y se comprueba antes de leer el fichero', async (t) => {
  const s = await scene(t); for (let i = 0; i < 20; i++) assert.equal((await s.ana.post(`${A}/groups/import`, {})).status, 400); assert.equal((await s.ana.post(`${A}/groups/import`, '{')).status, 429);
});
