/** Puertos de salida: lo que la aplicación necesita del exterior. Cada adaptador de `backend/` cumple uno. */
import type { Expense } from '../domain/expense.ts';
import type { Group, Weight } from '../domain/group.ts';
import type { Edit } from '../domain/patch.ts';

/** Hora actual en milisegundos. */
export interface Clock { now(): number; }
/** Identificadores imposibles de adivinar. */
export interface Ids { next(): string; }
/** Avisa a quien esté mirando un grupo de que hay algo nuevo. Se llama cuando ya está guardado. */
export interface Publisher { changed(group: string, seq: number): void; }

/** Quién hace un cambio. `member`: qué participante es, si ya lo ha elegido. */
export interface Actor { id: string; name: string; member: string | null; }
/** Un gasto guardado. `weights` son los coeficientes que había al crearlo; `seq`, su último cambio. */
export interface ExpenseRecord extends Expense { deleted: boolean; weights: Weight[]; createdAt: number; seq: number; }
/** Un renglón del historial. `id` es el de la orden que lo causó. `title`, el nombre del gasto en ese momento. */
export interface Change { id: string; seq: number; at: number; actor: Actor; type: string; expense: string | null; title: string; edits: Edit[]; undoes: string | null; }

/** Lo que se puede hacer dentro de una operación. Lo que devuelve son copias: modificarlas no guarda nada. */
export interface Tx {
  group(id: string): Promise<Group | null>;
  saveGroup(g: Group): Promise<void>;
  expense(group: string, id: string): Promise<ExpenseRecord | null>;
  /** Los que han cambiado después de `since`, en el orden en que cambiaron. Incluye los borrados. */
  expenses(group: string, since?: number): Promise<ExpenseRecord[]>;
  saveExpense(group: string, e: ExpenseRecord): Promise<void>;
  change(group: string, id: string): Promise<Change | null>;
  /** Del más reciente al más antiguo, anteriores a `before`. */
  changes(group: string, q: { before?: number | undefined; expense?: string | undefined; limit: number }): Promise<Change[]>;
  addChange(group: string, c: Change): Promise<void>;
}
export interface Store {
  /** Lo que haga `fn` se guarda entero o no se guarda nada. Las operaciones van de una en una y nadie ve otra a medias. */
  atomic<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
}
