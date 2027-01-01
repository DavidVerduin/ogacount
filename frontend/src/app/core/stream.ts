import { accessOf } from './api';
import { Events, native } from './native';

interface Hear { data(text: string): void; cut(): void; }
let last = 0, now: ({ id: number } & Hear) | undefined, heard = false;
/** Abre los avisos en vivo de una dirección de la API. En la aplicación de Android los recibe la parte nativa. `cut`: se ha cortado. */
export function stream(url: string, hear: Hear): { close(): void } {
  if (!native) { const s = new EventSource(`/api/v1${url}`); s.onmessage = (m) => hear.data(m.data); s.onerror = () => hear.cut(); return s; }
  if (!heard) { heard = true; void Events.addListener('event', (e) => { if (e.id !== now?.id) return; if (e.data === undefined) now.cut(); else now.data(e.data); }); }
  const me = (now = { id: ++last, ...hear }), a = accessOf(); void Events.open({ id: me.id, url: `${a?.server}/api/v1${url}`, key: a?.key ?? '' }).catch(() => now === me && me.cut());
  return { close() { if (now === me) { now = undefined; void Events.close(); } } };
}
