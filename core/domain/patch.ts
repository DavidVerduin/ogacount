/** Diferencias entre dos versiones de un dato, campo a campo, y cómo deshacerlas sin pisar lo que otros cambiaron después. */

/** Un campo que cambió. `path` llega hasta él: `['items', 'l1', 'shares', 'ana']`. `index` es su sitio en la lista, si se añadió o se quitó. */
export interface Edit { path: string[]; before: unknown; after: unknown; index?: number; }
/** Un campo que ya no está como lo dejó el cambio que se quiere deshacer. `current` a `null`: ya no existe. */
export interface Clash { path: string[]; expected: unknown; current: unknown; }

type Obj = Record<string, unknown>;
/** Listas cuyos elementos se reconocen por un campo y no por su posición. */
const KEYS = new Map([['items', 'id'], ['extras', 'id'], ['members', 'id'], ['repeats', 'id'], ['shares', 'member']]);
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => same(v, b[i]));
  if (!isObj(a) || !isObj(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => k in b && same(a[k], b[k]));
}

export function diff(a: object, b: object, path: readonly string[] = []): Edit[] {
  const x = a as Obj, y = b as Obj;
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].flatMap((k): Edit[] => {
    const before = x[k] ?? null, after = y[k] ?? null, at = [...path, k], key = KEYS.get(k);
    if (key && Array.isArray(before) && Array.isArray(after)) return diffList(before, after, key, at);
    return same(before, after) ? [] : [{ path: at, before, after }];
  });
}
function diffList(a: Obj[], b: Obj[], key: string, path: string[]): Edit[] {
  const id = (x: Obj) => x[key] as string, old = new Map(a.map((x) => [id(x), x])), now = new Set(b.map(id));
  return [
    ...a.flatMap((x, index): Edit[] => (now.has(id(x)) ? [] : [{ path: [...path, id(x)], before: x, after: null, index }])),
    ...b.flatMap((x, index): Edit[] => {
      const prev = old.get(id(x)), at = [...path, id(x)];
      if (!prev) return [{ path: at, before: null, after: x, index }];
      if (key === 'id') return diff(prev, x, at);
      return same(prev, x) ? [] : [{ path: at, before: prev, after: x }];
    }),
  ];
}

/** Devuelve una copia con los campos como estaban antes, y la lista de los que alguien ha cambiado desde entonces. Decide quien llama. */
export function revert<T extends object>(state: T, edits: readonly Edit[]): { state: T; clashes: Clash[] } {
  const next = JSON.parse(JSON.stringify(state)) as T, clashes: Clash[] = [];
  // Primero se quita lo añadido y luego se repone lo quitado, por orden: cada línea vuelve a su sitio.
  const order = [...edits].sort((a, b) => Number(a.before !== null) - Number(b.before !== null) || (a.index ?? 0) - (b.index ?? 0));
  for (const e of order) {
    const spot = locate(next, e.path), current = spot ? spot.get() : null;
    if (spot && same(current, e.before)) continue;
    if (!spot || !same(current, e.after)) clashes.push({ path: e.path, expected: e.after, current });
    spot?.set(e.before, e.index);
  }
  return { state: next, clashes };
}

interface Spot { get(): unknown; set(v: unknown, index?: number): void; }
function locate(root: object, path: readonly string[]): Spot | null {
  let cur: unknown = root, key = '';
  for (const step of path.slice(0, -1)) {
    cur = Array.isArray(cur) ? cur.find((x: Obj) => x[key] === step) : isObj(cur) && Object.hasOwn(cur, step) ? cur[step] : undefined; // solo lo suyo: «__proto__» no lleva a ningún sitio
    key = KEYS.get(step) ?? '';
  }
  const last = path.at(-1)!;
  if (Array.isArray(cur)) {
    const list = cur as Obj[], find = () => list.findIndex((x) => x[key] === last);
    return {
      get: () => list[find()] ?? null,
      set: (v, index = list.length) => { const i = find(); if (v === null) list.splice(i, i < 0 ? 0 : 1); else if (i < 0) list.splice(Math.min(index, list.length), 0, v as Obj); else list[i] = v as Obj; },
    };
  }
  if (!isObj(cur) || last === '__proto__') return null;
  const obj = cur;
  return { get: () => obj[last] ?? null, set: (v) => { obj[last] = v; } };
}
