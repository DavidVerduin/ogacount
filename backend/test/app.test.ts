import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { randomIds, systemClock } from '../src/adapters/system/system.ts';
import { loadConfig } from '../src/config.ts';
import { start } from './helpers.ts';

test('salud y cabeceras de seguridad', async (t) => {
  const s = await start(t), r = await s.client().get('/api/v1/health');
  assert.equal(r.status, 200); assert.equal(r.body.status, 'ok');
  assert.match(r.headers.get('content-security-policy')!, /default-src 'self'.*frame-ancestors 'none'/); assert.equal(r.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.equal(r.headers.get('cache-control'), 'no-store'); assert.equal(r.headers.get('x-powered-by'), null);
});
test('rechaza otros orígenes, JSON roto, cuerpos enormes y rutas que no existen', async (t) => {
  const s = await start(t), c = s.client(), u = '/api/v1/nada';
  assert.equal((await c.post(u, {}, { origin: 'https://otra.example' })).status, 403); assert.equal((await c.post(u, {}, { origin: 'x' })).status, 403);
  assert.equal((await c.post(u, {}, { origin: s.base })).status, 404); assert.equal((await c.get(u)).body.error, 'No existe');
  assert.deepEqual((await c.post(u, '{')).body, { error: 'JSON inválido' }); assert.equal((await c.post(u, { x: 'a'.repeat(300_000) })).status, 413);
});
test('un fallo interno no cuenta detalles y queda en el registro', async (t) => {
  const s = await start(t); s.db.close();
  const r = await s.client().get('/api/v1/health');
  assert.equal(r.status, 500); assert.deepEqual(r.body, { error: 'Error interno' }); assert.equal(s.errors.length, 1);
  s.db.close = () => {};
});
test('sirve la interfaz en cualquier ruta que no sea de la API', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'web-')); t.after(() => fs.rmSync(dir, { recursive: true }));
  fs.writeFileSync(path.join(dir, 'index.html'), '<app-root>'); fs.writeFileSync(path.join(dir, 'main-ABCD1234.js'), '1');
  const c = (await start(t, { STATIC_DIR: dir })).client();
  assert.match((await c.get('/g/abc')).raw, /app-root/); assert.match((await c.get('/main-ABCD1234.js')).headers.get('cache-control')!, /immutable/);
  assert.equal((await c.get('/falta.js')).status, 404); assert.equal((await c.get('/')).headers.get('cache-control'), 'no-cache');
});
test('configuración, reloj e identificadores', () => {
  const c = loadConfig({ PORT: 'x', TRUST_PROXY: ' 10.1.0.0/16, ' }); assert.equal(c.port, 4500); assert.deepEqual(c.trustProxy, ['10.1.0.0/16']); assert.equal(loadConfig({ PORT: '81' }).port, 81); assert.deepEqual(loadConfig({}).trustProxy, [], 'por defecto no se fía de nadie'); assert.equal(loadConfig({}).publicPort, 0);
  assert.ok(Math.abs(systemClock.now() - Date.now()) < 1000); assert.match(randomIds.next(), /^[\w-]{22}$/); assert.notEqual(randomIds.next(), randomIds.next());
});
