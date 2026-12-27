/** Puertos de salida: lo que la aplicación necesita del exterior. Cada adaptador de `backend/` cumple uno. */

/** Hora actual en milisegundos. */
export interface Clock { now(): number; }
/** Identificadores imposibles de adivinar. */
export interface Ids { next(): string; }
