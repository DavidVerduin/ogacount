/** Avisos a otras aplicaciones. La aplicación no tiene salida: se los da a la puerta, y los lleva ella. */
import type { IncomingMessage, RequestListener } from 'node:http';
import type { Courier } from '../../../../core/application/ports.ts';

const WAIT_MS = 10_000, MAX_BYTES = 1_000_000;
/** Solo a los servidores de la lista: si se pudiera avisar a cualquier dirección, valdría para llamar a lo que hay dentro de la red de casa. */
export function destinations(list: string): (url: string) => boolean {
  const known = new Set(list.split(',').map((x) => x.trim()).filter(Boolean).map((x) => new URL(x).origin));
  return (url) => { const u = URL.parse(url); return u !== null && /^https?:$/.test(u.protocol) && !u.username && !u.password && known.has(u.origin); };
}

/** Puerto `Courier`. `door`: dónde escucha la puerta. Las dos miran la lista: la aplicación, para decirlo al pedirlo; la puerta, porque no se fía. */
export function doorCourier(door: string, list: string, ask: typeof fetch = fetch): Courier {
  const allowed = destinations(list);
  return {
    allows: (url) => door !== '' && allowed(url),
    async send(url, signature, body) { const r = await ask(`${door}/aviso`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-to': url, 'x-ogacount-signature': signature }, body, signal: AbortSignal.timeout(WAIT_MS + 5000) }); await r.body?.cancel(); if (!r.ok) throw new Error(`responde ${r.status}`); },
  };
}

async function read(req: IncomingMessage): Promise<Buffer> {
  let size = 0; const parts: Buffer[] = [];
  for await (const p of req) { if ((size += p.length) > MAX_BYTES) throw new Error('aviso demasiado grande'); parts.push(p); }
  return Buffer.concat(parts);
}
/** El lado de la puerta. Contesta 204 si la otra aplicación lo ha aceptado; de lo que responda no se guarda ni se devuelve nada. */
export function hookDoor(list: string, ask: typeof fetch = fetch, log: Pick<Console, 'error'> = console): RequestListener {
  const allowed = destinations(list);
  return (req, res) => {
    const to = String(req.headers['x-to'] ?? ''), end = (status: number) => { res.writeHead(status).end(); };
    if (req.method !== 'POST' || !allowed(to)) { req.resume(); end(404); return; }
    read(req).then((body) => ask(to, { method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json', 'user-agent': 'Ogacount', 'x-ogacount-signature': String(req.headers['x-ogacount-signature'] ?? '') }, body: new Uint8Array(body), signal: AbortSignal.timeout(WAIT_MS) }))
      .then(async (r) => { await r.body?.cancel(); if (!r.ok) log.error(`[aviso] responde ${r.status}`); end(r.ok ? 204 : 502); }, (e: unknown) => { log.error(`[aviso] ${e instanceof Error ? e.message : e}`); end(502); });
  };
}
