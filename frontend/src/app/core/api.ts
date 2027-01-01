import { signal } from '@angular/core';
import type { Command } from '@core/application/contract';

/** Si el servidor contestó la última vez que se le habló. */
export const online = signal(navigator.onLine);
addEventListener('offline', () => online.set(false));
/** Nadie espera más que esto: sin cobertura, el navegador puede tardar minutos en rendirse. */
const LIMIT = 60_000;

/** `clashes`: qué campos ha cambiado otra persona entre medias. */
export class ApiError extends Error { constructor(readonly status: number, message: string, readonly clashes: { path: string[]; expected: unknown; current: unknown }[] = []) { super(message); } }

/** `keepalive`: termina aunque se cierre la página. `limit`: cuánto se espera, en milisegundos. */
export async function api<T>(method: string, url: string, body?: unknown, { keepalive = false, limit = LIMIT } = {}): Promise<T> {
  let r: Response;
  try { r = await fetch('/api/v1' + url, { method, keepalive, signal: AbortSignal.timeout(limit), headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch { online.set(false); throw new ApiError(0, 'Sin conexión con el servidor'); }
  online.set(true); const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, data.error || `Error ${r.status}`, data.clashes);
  return data as T;
}
export const get = <T>(u: string, limit?: number) => api<T>('GET', u, undefined, { limit });
export const post = <T>(u: string, b: unknown = {}, limit?: number) => api<T>('POST', u, b, { limit });
export const put = <T>(u: string, b: unknown) => api<T>('PUT', u, b);
export const patch = <T>(u: string, b: unknown) => api<T>('PATCH', u, b, { keepalive: true });
export const del = <T>(u: string) => api<T>('DELETE', u);

/** Identificador al azar. No usa `randomUUID`, que en la red local (sin HTTPS) no existe. */
export const newId = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
/** Una orden sin su identificador. */
export type Order = Command extends infer C ? (C extends { id: string } ? Omit<C, 'id'> : never) : never;
/** Las que cambian un gasto que ya existe: se pueden enseñar antes de que conteste el servidor. */
export type LiveOrder = Extract<Order, { expense: string }>;
