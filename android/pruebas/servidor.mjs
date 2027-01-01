/** El servidor de verdad, en este equipo, para las pruebas del móvil. Desde el móvil emulado se llega a él por 10.0.2.2. */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sleep, until } from './movil.mjs';

const PASSWORD = 'clave-de-pruebas', uid = () => randomBytes(12).toString('hex');
export function createServer(port, more = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oga-')), env = { ...process.env, PORT: String(port), DATA_DIR: dir, ADMIN_PASSWORD: PASSWORD, STATIC_DIR: '/nada', ...more }; let run, cookie;
  const s = {
    address: `10.0.2.2:${port}`,
    async start() { run = spawn('node', ['--disable-warning=ExperimentalWarning', 'backend/src/server.ts'], { env, stdio: 'ignore' }); await until('el servidor responde', async () => (await fetch(`http://127.0.0.1:${port}/api/v1/health`)).ok); },
    async halt() { run.kill(); await new Promise((r) => { run.once('exit', r); }); },
    async end() { await s.halt(); fs.rmSync(dir, { recursive: true, force: true }); },
    /** Una petición desde un navegador, con la cuenta de quien administra. Cada una con su conexión: mientras se instala la APK, esta prueba no se entera de que el servidor ha cerrado la anterior. */
    async web(method, route, body) {
      if (!cookie && route !== '/session') await s.web('POST', '/session', { username: 'admin', password: PASSWORD });
      const r = await fetch(`http://127.0.0.1:${port}/api/v1${route}`, { method, headers: { 'content-type': 'application/json', connection: 'close', ...(cookie ? { cookie } : {}) }, body: body && JSON.stringify(body) }); if (!r.ok) throw new Error(`${route}: ${r.status} ${await r.text()}`); cookie ??= r.headers.get('set-cookie')?.split(';')[0]; return r.json();
    },
    /** Un grupo de Ana y Luis, con su invitación tal como se envía. */
    async group(name = 'Viaje a Lisboa') {
      const id = `grupo-${uid()}`; await s.web('POST', '/groups', { id, name, members: [{ id: 'ana', name: 'Ana' }, { id: 'luis', name: 'Luis' }], me: 'ana' }); const { password } = await s.web('GET', `/groups/${id}/invitation`), link = `http://${s.address}/g/${id}`;
      return { id, name, password, link, message: `Entra en «${name}» para compartir gastos:\n${link}\nContraseña: ${password}`, order: (o) => s.web('POST', `/groups/${id}/commands`, { id: uid(), ...o }), titles: async () => (await s.web('GET', `/groups/${id}`)).expenses.map((e) => e.title).sort() };
    },
    async enter(app, password = PASSWORD) { await app.tap('Entrar con mi cuenta'); await type(app, 'Dirección de tu servidor', s.address); await type(app, 'Usuario', 'admin'); await type(app, 'Contraseña', password); await app.tap('Entrar'); },
  };
  return s;
}
/** Quien recibe la invitación entra en el grupo como Luis. */
export async function join(app, g) { await app.see('Entrar en el grupo'); await type(app, 'Contraseña que te han pasado con el enlace', g.password); await app.tap('Entrar'); await app.tap('Luis'); await app.see('Añadir gasto'); await app.tap('No ofrecer más tutoriales'); }
/** Escribe en el campo que tenga esa etiqueta. */
export const type = (app, label, text) => until(`hay un campo «${label}»`, () => app.eval(`(() => { const f = [...document.querySelectorAll('label')].find((l) => l.innerText.trim().split('\\n')[0] === ${JSON.stringify(label)})?.querySelector('input,textarea'); if (!f) return false; f.value = ${JSON.stringify(text)}; for (const e of ['input', 'change']) f.dispatchEvent(new Event(e, { bubbles: true })); return true; })()`));
/** Apunta un gasto tocando el teclado de la pantalla. */
export async function spend(app, keys, title) { await app.tap('Añadir gasto'); for (const k of keys) await app.tap(k === ',' ? 'Coma' : k); await app.eval(`(() => { const f = [...document.querySelectorAll('input')].find((i) => i.labels?.[0]?.innerText.trim().startsWith('Nombre') || i.getAttribute('aria-label') === 'Nombre'); f.value = ${JSON.stringify(title)}; f.dispatchEvent(new Event('input', { bubbles: true })); })()`); await app.tap('Guardar'); await app.see(title); await sleep(300); }
