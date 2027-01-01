/** Lo último que se vio, guardado en el dispositivo para mirarlo sin conexión. Si el dispositivo no lo guarda, se sigue como si no hubiera nada. */
import type { ExpenseRecord } from '@core/application/ports';
import type { Group } from '@core/domain/group';
import { ApiError, get, online } from './api';

/** Un grupo tal como estaba en el servidor. */
export interface Snapshot { group: Group; expenses: ExpenseRecord[]; }
export const groupKey = (id: string) => `grupo.${id}`, lobbyKey = (id: string) => `yo.${id}`;
/** Se sube cuando cambia lo que se guarda: lo anterior se borra y se vuelve a pedir. */
const FORMAT = 1, STORE = 'visto';
/** Habiendo algo que enseñar, no se espera más que esto. */
export const SOON = 4000;

let base: Promise<IDBDatabase | null> | undefined;
const open = () => (base ??= new Promise((ok) => {
  try {
    const r = indexedDB.open('ogacount', FORMAT);
    r.onupgradeneeded = () => { for (const s of [...r.result.objectStoreNames]) r.result.deleteObjectStore(s); r.result.createObjectStore(STORE); };
    r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); ok(r.result); }; r.onerror = r.onblocked = () => ok(null);
  } catch { ok(null); }
}));
async function use<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  const db = await open(); if (!db) return undefined;
  return new Promise((ok) => { try { const t = db.transaction(STORE, mode), r = fn(t.objectStore(STORE)); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => ok(undefined); } catch { ok(undefined); } });
}
export const recall = <T>(key: string) => use<T>('readonly', (s) => s.get(key)), remember = (key: string, value: unknown) => use('readwrite', (s) => s.put(value, key));
/** Sin `key`, todo. */
export const forget = (key?: string) => use<undefined>('readwrite', (s) => (key === undefined ? s.clear() : s.delete(key)));
export const forgetGroup = (id: string) => Promise.all([forget(groupKey(id)), forget(lobbyKey(id))]);

/** Lo que diga el servidor o, si no contesta, lo último que dijo. */
export async function latest<T>(key: string, url: string): Promise<T> {
  const old = await recall<T>(key); if (old !== undefined && !online()) return old;
  try { const v = await get<T>(url, old === undefined ? undefined : SOON); void remember(key, v); return v; } catch (e) { if (old === undefined || !(e instanceof ApiError) || e.status) throw e; return old; }
}
