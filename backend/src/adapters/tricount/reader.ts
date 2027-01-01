/**
 * Lo único de Ogacount que llama a internet, y solo para leer un grupo de Tricount por su código. Va en la puerta: la aplicación, que tiene los datos,
 * no puede salir, y lo único que puede pedirle es «léeme este código». No hay ninguna operación que escriba en Tricount.
 * Tricount no publica esta API. Cómo se sabe y qué dicen sus condiciones: docs/investigacion.md.
 */
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import type { RequestListener } from 'node:http';

const HOST = 'https://api.tricount.bunq.com', MAX_BYTES = 30_000_000, WAIT_MS = 30_000;
/** Solo contesta a quien se presenta como su aplicación: a cualquier otro nombre responde «Invalid client request». Si deja de admitir esta versión, hay que poner aquí una más nueva. */
const AGENT = 'com.bunq.tricount.android:RELEASE:14.10.1:500004160:ANDROID:13:C';
export const CODE = /^t[A-Za-z0-9]{6,40}$/;

interface Answer { status: number; body: string; }
export type Reader = (code: string) => Promise<Answer>;
/** Entra como un móvil recién instalado, sin cuenta. La sesión se guarda solo en memoria y dura hasta que Tricount la rechaza. */
export function tricountReader(ask: typeof fetch = fetch): Reader {
  interface Session { app: string; token: string; user: number; }
  let session: Promise<Session> | null = null;
  async function call(path: string, app: string, token: string | null, body?: object): Promise<Answer> {
    const r = await ask(HOST + path, {
      method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(WAIT_MS), ...(body ? { body: JSON.stringify(body) } : {}),
      headers: { 'User-Agent': AGENT, 'app-id': app, 'X-Bunq-Client-Request-Id': randomUUID(), 'Content-Type': 'application/json', ...(token ? { 'X-Bunq-Client-Authentication': token } : {}) },
    });
    let size = 0; const parts: Uint8Array[] = [];
    for await (const part of r.body ?? []) { if ((size += part.length) > MAX_BYTES) throw new Error('respuesta demasiado grande'); parts.push(part); }
    return { status: r.status, body: Buffer.concat(parts).toString('utf8') };
  }
  async function open(): Promise<Session> {
    const app = randomUUID(), { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const r = await call('/v1/session-registry-installation', app, null, { app_installation_uuid: app, client_public_key: publicKey.export({ type: 'pkcs1', format: 'pem' }), device_description: 'Android' });
    if (r.status !== 200) throw new Error(`no deja entrar: ${r.status}`);
    const all = Object.assign({}, ...JSON.parse(r.body).Response), token: unknown = all.Token?.token, user: unknown = all.UserPerson?.id;
    if (typeof token !== 'string' || !Number.isSafeInteger(user)) throw new Error('la sesión no tiene la forma esperada');
    return { app, token, user: user as number };
  }
  return async (code) => {
    for (let again = false; ; again = true) {
      const s = await (session ??= open().catch((e: unknown) => { session = null; throw e; })), r = await call(`/v1/user/${s.user}/registry?public_identifier_token=${code}`, s.app, s.token);
      if (again || (r.status !== 401 && r.status !== 403)) return r;
      session = null; // ha caducado: se entra otra vez
    }
  };
}

/** Lo que la aplicación puede pedir a la puerta. Nada más que esto sale de ella. */
export function readerDoor(read: Reader, log: Pick<Console, 'error'> = console): RequestListener {
  return (req, res) => {
    const code = /^\/tricount\/(\w+)$/.exec(req.url ?? '')?.[1] ?? '', say = (status: number, body: string) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' }).end(body); };
    if (req.method !== 'GET' || !CODE.test(code)) { say(404, '{}'); return; }
    // El código no va al registro: con él se puede abrir el grupo.
    read(code).then((r) => { if (r.status === 200) say(200, r.body); else { log.error(`[tricount] responde ${r.status}`); say(502, '{}'); } }, (e: unknown) => { log.error(`[tricount] ${e instanceof Error ? e.message : e}`); say(502, '{}'); });
  };
}
