import { signal } from '@angular/core';
import { CapacitorHttp } from '@capacitor/core';
import type { Command } from '@core/application/contract';
import { native } from './native';
import { shelf } from './shelf';

/** Si el servidor contestó la última vez que se le habló. */
export const online = signal(navigator.onLine);
addEventListener('offline', () => online.set(false));
/** Nadie espera más que esto: sin cobertura, el navegador puede tardar minutos en rendirse. */
const LIMIT = 60_000;

/** A qué servidor habla la aplicación de Android y con qué llave. En la web, el servidor es el suyo y la llave es una cookie que aquí no se ve. */
export interface Access { server: string; key: string; }
const KEY = 'ogacount.acceso';
let access: Access | null = null;
if (native) try { access = JSON.parse(shelf.getItem(KEY) ?? 'null'); } catch { /* como si fuera nueva */ }
export const accessOf = () => access;
export function keepAccess(a: Access) { access = a; shelf.setItem(KEY, JSON.stringify(a)); }
/** Con qué dirección se llega desde fuera a lo que se ve aquí. */
export const origin = () => (native ? (access?.server ?? '') : location.origin);

/** `clashes`: qué campos ha cambiado otra persona entre medias. */
export class ApiError extends Error { constructor(readonly status: number, message: string, readonly clashes: { path: string[]; expected: unknown; current: unknown }[] = []) { super(message); } }

interface Options { keepalive?: boolean; limit?: number | undefined; to?: Access | null | undefined; }
/** Solo falla si no se llega al servidor. La aplicación de Android no usa `fetch`: una página no puede hablar con otras direcciones. */
export async function request(method: string, url: string, body?: unknown, { keepalive = false, limit = LIMIT, to = access }: Options = {}): Promise<{ status: number; data: any }> {
  const own = to === access;
  const headers: Record<string, string> = body === undefined ? {} : { 'content-type': 'application/json' };
  if (!native) { const r = await fetch(`/api/v1${url}`, { method, keepalive, signal: AbortSignal.timeout(limit), headers, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, data: await r.json().catch(() => ({})) }; }
  if (!to) throw new Error('falta la dirección');
  const r = await Promise.race([
    CapacitorHttp.request({ url: `${to.server}/api/v1${url}`, method, headers: { ...headers, 'x-ogacount-app': '1', ...(to.key ? { authorization: `Bearer ${to.key}` } : {}) }, data: body, connectTimeout: Math.min(limit, 10_000), readTimeout: limit, disableRedirects: true }),
    new Promise<never>((_ok, no) => setTimeout(() => no(new Error('tarda demasiado')), limit)),
  ]);
  // El servidor da una llave al entrar y al cambiar la contraseña. Si entre medias se ha pasado a otro servidor, ya no sirve.
  const key = Object.entries(r.headers).find(([k]) => k.toLowerCase() === 'x-ogacount-key')?.[1]; if (key && (!own || to.server === access?.server)) keepAccess({ server: to.server, key });
  return { status: r.status, data: r.data || {} };
}
/** `keepalive`: termina aunque se cierre la página. `limit`: cuánto se espera, en milisegundos. */
export async function api<T>(method: string, url: string, body?: unknown, o: Options = {}): Promise<T> {
  let r: { status: number; data: any };
  try { r = await request(method, url, body, o); }
  catch { online.set(false); throw new ApiError(0, 'Sin conexión con el servidor'); }
  online.set(true);
  if (r.status < 200 || r.status > 299) throw new ApiError(r.status, r.data.error || `Error ${r.status}`, r.data.clashes);
  return r.data as T;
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
