import type { Clash } from '../domain/patch.ts';
/** Lo que se pide no existe, o no para quien lo pide. */
export class NotFoundError extends Error {}
/** Alguien ha cambiado lo mismo entre medias. `clashes` dice qué, para que la persona decida. */
export class ConflictError extends Error {
  readonly clashes: Clash[];
  constructor(message: string, clashes: Clash[] = []) { super(message); this.clashes = clashes; }
}
export function found<T>(v: T | null | undefined, message: string): T { if (v === null || v === undefined) throw new NotFoundError(message); return v; }
/** No se sabe quién es, o no ha entrado en ese grupo. */
export class AccessError extends Error {}
/** Se sabe quién es, pero no puede. */
export class ForbiddenError extends Error {}
export class TooManyError extends Error {}
/** Falla algo de fuera: otra aplicación no contesta, o ha cambiado. El mensaje se puede enseñar. */
export class OutsideError extends Error {}
