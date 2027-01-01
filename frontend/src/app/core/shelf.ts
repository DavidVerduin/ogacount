import type { Shelf } from '@core/application/usage-queue';
import { native } from './native';

/** El de Android (`ShelfPlugin.kt`). `set` devuelve falso si no ha podido escribirlo. */
interface NativeShelf { all(): string; set(key: string, value: string | null, sure: boolean): boolean; }

/** De lo que está a medio escribir se guarda cada letra: no se espera al disco. */
export const DRAFTS = 'ogacount.borrador.';

function onDisk(n: NativeShelf): Shelf {
  const all = new Map<string, string>(Object.entries(JSON.parse(n.all())));
  const set = (k: string, v: string | null) => { if (!n.set(k, v, !k.startsWith(DRAFTS))) throw new Error('no se ha podido guardar'); };
  return {
    get length() { return all.size; }, key: (i) => [...all.keys()][i] ?? null, getItem: (k) => all.get(k) ?? null,
    setItem: (k, v) => { set(k, v); all.set(k, v); }, removeItem: (k) => { if (!all.has(k)) return; set(k, null); all.delete(k); },
  };
}
/** Donde va lo que no se puede perder. El almacén de la web tarda unos segundos en llegar al disco: un navegador no se cierra de golpe, pero Android sí cierra así las aplicaciones. */
export const shelf: Shelf = native ? onDisk((window as unknown as { OgaShelf: NativeShelf }).OgaShelf) : localStorage;
