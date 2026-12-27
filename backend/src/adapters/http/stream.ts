import type { Response } from 'express';
import { TooManyError } from '../../../../core/application/errors.ts';
import type { LiveEvent } from '../../../../core/application/live.ts';

/** Cada cuánto se envía algo aunque no haya novedades: mantiene abierta la conexión y permite notar que se ha cortado. */
export const PING_MS = 25_000;
/** Conexiones abiertas a la vez: por persona, contando pestañas y dispositivos, y en total. */
const PER_VIEWER = 20, TOTAL = 1000;
export interface Channel { send(e: LiveEvent): void; closed(fn: () => void): void; }

/** Lleva la cuenta de las conexiones abiertas. */
export function channels(perViewer = PER_VIEWER, total = TOTAL) {
  const open = new Map<string, number>(); let all = 0;
  return (viewer: string, ...args: Parameters<typeof openChannel>): Channel => {
    const n = open.get(viewer) ?? 0; if (n >= perViewer || all >= total) throw new TooManyError('Hay demasiadas ventanas abiertas a la vez');
    open.set(viewer, n + 1); all++;
    args[0].on('close', () => { all--; const left = open.get(viewer)! - 1; if (left) open.set(viewer, left); else open.delete(viewer); });
    return openChannel(...args);
  };
}
/** Conexión que queda abierta para enviar avisos (SSE). Antes de cada uno se vuelve a comprobar que quien escucha puede estar en el grupo. */
export function openChannel(res: Response, allowed: () => Promise<boolean>, pingMs = PING_MS): Channel {
  let last: Promise<void> = Promise.resolve();
  const send = (e: LiveEvent) => {
    last = last.then(async () => {
      if (res.destroyed) return;
      if (await allowed()) res.write(`data: ${JSON.stringify(e)}\n\n`); else res.end();
    }).catch(() => { res.destroy(); });
  };
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'X-Accel-Buffering': 'no' }).flushHeaders();
  const beat = setInterval(() => send({ type: 'ping' }), pingMs).unref();
  res.on('close', () => clearInterval(beat));
  return { send, closed: (fn) => { res.on('close', fn); } };
}
