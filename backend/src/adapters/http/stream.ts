import type { Response } from 'express';
import type { LiveEvent } from '../../../../core/application/live.ts';

/** Cada cuánto se envía algo aunque no haya novedades: mantiene abierta la conexión y permite notar que se ha cortado. */
export const PING_MS = 25_000;
export interface Channel { send(e: LiveEvent): void; closed(fn: () => void): void; }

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
