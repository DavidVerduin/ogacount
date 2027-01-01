import assert from 'node:assert/strict';
import { after, afterEach, before, test } from 'node:test';
import { airplane, APP, follow, helper, home, installed, online, open, photo, reset, screen, sh, share, sleep, stop, touch, until, upgrade, web } from './movil.mjs';
import { createServer, join, spend, type } from './servidor.mjs';

const server = createServer(4730);
before(async () => { helper(); await server.start(); }); after(() => server.end()); afterEach(() => airplane(false));
const back = () => { sh('input keyevent KEYCODE_BACK'); return sleep(500); };

test('T28 · se instala y se abre sin conexión', async () => {
  reset(1); airplane(true); const app = await open(); await app.see('Tengo un enlace');
  assert.equal(await app.eval('navigator.onLine'), false); assert.equal(await app.eval('Capacitor.isNativePlatform()'), true); photo('01-inicio'); app.close(); airplane(false); await online();
});

test('T28 · con la invitación compartida desde otra aplicación entra sin cuenta, y lo apuntado en modo avión llega una sola vez', async () => {
  reset(1); const g = await server.group(); share(g.message); let app = await web(); await join(app, g); photo('02-grupo');
  assert.ok(await app.eval("parseInt(document.documentElement.style.getPropertyValue('--safe-area-inset-top')) > 20 && document.querySelector('ui-topbar h1').getBoundingClientRect().top > 24"), 'deja sitio a las barras del móvil');
  airplane(true); await spend(app, '12,5', 'Taxi'); await until('queda pendiente', () => app.eval("!!document.querySelector('[aria-label*=\"1 cambio por enviar\"]')")); app.close(); stop();
  app = await open(); await app.tap(g.name); await app.see('12,50'); photo('03-sin-red'); assert.deepEqual(await g.titles(), []); airplane(false); await online(); await until('llega', async () => (await g.titles()).length); await until('ya no está pendiente', () => app.eval("!document.querySelector('[aria-label*=\"por enviar\"]')"));
  await server.halt(); await spend(app, '7', 'Pan'); await sleep(1000); await server.start(); await until('llega al volver el servidor', async () => (await g.titles()).length > 1, 60_000); await sleep(1500); assert.deepEqual(await g.titles(), ['Pan', 'Taxi']); app.close();
});

test('T28 · una versión nueva se instala encima sin perder la sesión, lo visto ni lo pendiente', async () => {
  reset(1); const g = await server.group(); share(g.message); let app = await web(); await join(app, g); airplane(true); await spend(app, '3', 'Café'); await until('queda pendiente', () => app.eval("!!document.querySelector('[aria-label*=\"1 cambio por enviar\"]')")); app.close(); stop();
  upgrade(2); assert.equal(installed(), 2); app = await open(); await app.tap(g.name); await app.see('Café'); airplane(false); await online(); await until('llega', async () => (await g.titles()).length === 1); app.close();
});

test('T28 · ve al momento lo que apuntan los demás, y en segundo plano deja de mirar', async () => {
  reset(1); const g = await server.group(); share(g.message); const app = await web(); await join(app, g); const lines = (id, title) => ({ type: 'expense.create', expense: { id, title, date: '2026-12-20', payers: [{ member: 'ana', amount: null }], items: [['Vino', 1800], ['Agua', 300]].map(([name, amount], i) => ({ id: `${id}${i}`, name, amount, shares: [] })) } });
  const at = Date.now(); await g.order(lines(`c-${at}`, 'Cena')); await until('se ve sin tocar nada', async () => (await app.text()).includes('Cena'), 5000, 100); await app.tap('Cena'); await app.see('Vino'); const sees = async () => { const stop = new AbortController(), r = await fetch(`http://127.0.0.1:4730/api/v1/groups/${g.id}/live?expense=c-${at}`, { headers: { cookie: await cookie() }, signal: stop.signal }); let all = ''; setTimeout(() => stop.abort(), 1500); try { for await (const c of r.body) all += Buffer.from(c); } catch { /* ya basta */ } return [...all.matchAll(/"members":(\[[^\]]*\])/g)].at(-1)?.[1] ?? ''; };
  await until('Ana sabe que Luis mira el ticket', async () => (await sees()).includes('luis')); await home(); await until('ya no mira', async () => !(await sees()).includes('luis'), 30_000); app.close();
});
/** La de quien administra, para mirar los avisos desde fuera. */
async function cookie() { const r = await fetch('http://127.0.0.1:4730/api/v1/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'clave-de-pruebas' }) }); await r.text(); return r.headers.get('set-cookie').split(';')[0]; }

test('T28 · un enlace de Tricount compartido abre la importación, y Ogacount sale en la lista de compartir', async () => {
  reset(1); const link = 'https://tricount.com/tPrueba123'; share(`Únete a mi tricount: ${link}`); let app = await web(); await type(app, 'Dirección de tu servidor', server.address); await type(app, 'Usuario', 'admin'); await type(app, 'Contraseña', 'clave-de-pruebas'); await app.tap('Entrar');
  await until('el enlace está puesto', () => app.eval(`document.querySelector('input[name=l]')?.value === ${JSON.stringify(link)}`)); photo('04-tricount'); app.close(); await home();
  assert.match(sh('cmd package query-activities --brief -a android.intent.action.SEND -t text/plain'), new RegExp(APP)); await home();
  // Al volver desde las recientes, el mismo enlace no se abre otra vez.
  app = await open(); await app.eval("document.querySelector('a[aria-label=Volver]')?.click()"); app.close(); await home(); sh('input keyevent KEYCODE_APP_SWITCH'); await sleep(1500); sh('input keyevent KEYCODE_APP_SWITCH'); await sleep(1500); app = await open(); assert.ok(!(await app.eval('location.pathname')).includes('tricount')); app.close();
});

test('T28 · «Ábrelo en ella» desde la web lleva al grupo; «atrás» cierra lo abierto y nunca cierra la aplicación; la hoja se guarda en el móvil', async () => {
  reset(1); const g = await server.group(); follow(`ogacount://abrir?url=${encodeURIComponent(g.link)}`); const app = await web(); await join(app, g); await spend(app, '9', 'Cine');
  await app.tap('Ajustes del grupo'); await app.see('Descargar'); await app.eval("[...document.querySelectorAll('button')].find((b) => /hoja de cálculo/i.test(b.innerText)).click()"); await until('pregunta dónde guardarlo', () => screen().some((n) => n.from !== APP && /\.csv/.test(n.text))); photo('05-guardar'); await touch(/^(guardar|save)$/i); await app.see('Guardado'); assert.match(sh('cat /sdcard/Download/*.csv | head -3'), /Cine/); sh('rm -f /sdcard/Download/*.csv');
  await back(); await until('vuelve al grupo', () => app.eval(`location.pathname === '/g/${g.id}'`)); await app.tap('Cine'); await back(); await until('vuelve del gasto', () => app.eval(`location.pathname === '/g/${g.id}'`)); await back(); await until('vuelve a la lista', () => app.eval("location.pathname === '/'")); await app.tap('Abrir un enlace'); await until('se abre', () => app.eval("!!document.querySelector('dialog[open]')")); await back(); await until('se cierra', () => app.eval("!document.querySelector('dialog[open]') && location.pathname === '/'"));
  await app.eval('window.same = true'); await back(); await until('queda detrás', () => !sh('dumpsys activity activities | grep -m1 topResumedActivity').includes(APP)); app.close(); const again = await open(); assert.equal(await again.eval('window.same'), true, 'sigue donde estaba'); again.close(); await home();
});
