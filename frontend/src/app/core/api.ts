import type { Command } from '@core/application/contract';

/** `clashes`: qué campos ha cambiado otra persona entre medias. */
export class ApiError extends Error { constructor(readonly status: number, message: string, readonly clashes: { path: string[]; expected: unknown; current: unknown }[] = []) { super(message); } }

/** `keepalive`: termina aunque se cierre la página. */
export async function api<T>(method: string, url: string, body?: unknown, keepalive = false): Promise<T> {
  let r: Response;
  try { r = await fetch('/api/v1' + url, { method, keepalive, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch { throw new ApiError(0, 'Sin conexión con el servidor'); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, data.error || `Error ${r.status}`, data.clashes);
  return data as T;
}
export const get = <T>(u: string) => api<T>('GET', u);
export const post = <T>(u: string, b: unknown = {}) => api<T>('POST', u, b);
export const put = <T>(u: string, b: unknown) => api<T>('PUT', u, b);
export const patch = <T>(u: string, b: unknown) => api<T>('PATCH', u, b, true);
export const del = <T>(u: string) => api<T>('DELETE', u);

/** Identificador al azar. No usa `randomUUID`, que en la red local (sin HTTPS) no existe. */
export const newId = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
/** Una orden sin su identificador. */
export type Order = Command extends infer C ? (C extends { id: string } ? Omit<C, 'id'> : never) : never;
/** Las que cambian un gasto que ya existe: se pueden enseñar antes de que conteste el servidor. */
export type LiveOrder = Extract<Order, { expense: string }>;
