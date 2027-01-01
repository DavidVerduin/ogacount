/** Puertos de salida: lo que la aplicación necesita del exterior. Cada adaptador de `backend/` cumple uno. */
import type { Category } from '../domain/category.ts';
import type { Expense } from '../domain/expense.ts';
import type { Group, Weight } from '../domain/group.ts';
import type { Edit } from '../domain/patch.ts';
import type { Sequel, Trip } from './usage.ts';

/** Hora actual en milisegundos. */
export interface Clock { now(): number; }
/** Qué día es para quien usa la aplicación, `AAAA-MM-DD`. */
export interface Calendar { today(): string; }
/** Identificadores imposibles de adivinar. */
export interface Ids { next(): string; }
/** Azar y resúmenes seguros. */
export interface Vault {
  /** Número al azar entre 0 y `max` − 1. */
  int(max: number): number;
  /** Resumen de una llave de sesión: en la base solo se guarda esto. */
  digest(token: string): string;
  hash(password: string): Promise<string>;
  /** Con `null` tarda lo mismo y da falso: el tiempo no revela si el usuario existe. */
  verify(password: string, hash: string | null): Promise<boolean>;
  /** Firma de un texto: solo puede hacerla quien tiene el secreto (HMAC-SHA256, en hexadecimal). */
  sign(secret: string, text: string): string;
}
/** Avisa a quien esté mirando un grupo de que hay algo nuevo. Se llama cuando ya está guardado. */
export interface Publisher { changed(group: string, seq: number): void; }

/** Quién hace un cambio. `member`: qué participante es, si ya lo ha elegido. */
export interface Actor { id: string; name: string; member: string | null; }
/** Un gasto guardado. `weights` son los coeficientes que había al crearlo; `seq`, su último cambio. `repeat`: la regla que lo apuntó. */
export interface ExpenseRecord extends Expense { deleted: boolean; weights: Weight[]; createdAt: number; seq: number; repeat?: string | undefined; }
/** Un renglón del historial. `id` es el de la orden que lo causó. `title`, el nombre del gasto en ese momento. `batch`: los gastos que entraron o salieron a la vez, sin repetir aquí lo que llevan. */
export interface Change { id: string; seq: number; at: number; actor: Actor; type: string; expense: string | null; title: string; edits: Edit[]; undoes: string | null; batch?: string[] | undefined; }

/** Lo que cada uno elige para sí. `tours`: tutoriales que ya ha visto. `usage`: a falso, no quiere que se mida cómo usa la aplicación. */
export interface Prefs { theme?: string | undefined; tours?: string[] | undefined; usage?: boolean | undefined; }
export interface User { id: string; username: string; displayName: string; passwordHash: string; role: 'admin' | 'user'; disabled: boolean; createdAt: number; prefs: Prefs; }
/** Un navegador que ha entrado. `user` a `null`: invitado. */
export interface Session { id: string; digest: string; user: string | null; expiresAt: number; }
/** Una llave para que otra aplicación actúe como esta cuenta. `write`: también puede cambiar cosas, no solo leer. */
export interface Key { id: string; digest: string; user: string; name: string; write: boolean; createdAt: number; usedAt: number | null; }
/** Dónde avisar de los cambios. `sent`: de qué grupos, y el último cambio de cada uno que se ha confirmado. `fails`: fallos seguidos; hasta `nextAt` no se vuelve a probar. */
export interface Hook { id: string; user: string; /** La aplicación que lo pide. */ name: string; url: string; secret: string; sent: Record<string, number>; createdAt: number; fails: number; nextAt: number; }
/** Permiso para un grupo. `subject` es una cuenta (`u:…`) o la sesión de un invitado (`s:…`). Con `open` a falso hay que volver a poner la contraseña, pero se recuerda quién era. */
export interface Grant { subject: string; group: string; member: string | null; open: boolean; }
/** La puerta de un grupo. La contraseña se guarda tal cual, porque hay que poder enseñarla para invitar: es aleatoria y solo protege datos que están en esta misma base. `deletedAt`: cuándo lo borró quien lo creó; hasta que pase el plazo se puede recuperar. */
export interface Gate { group: string; owner: string; password: string; deletedAt: number | null; }

/** Lo que se puede hacer dentro de una operación. Lo que devuelve son copias: modificarlas no guarda nada. */
export interface Tx {
  group(id: string): Promise<Group | null>;
  saveGroup(g: Group): Promise<void>;
  /** Los grupos en los que ya toca apuntar algo que se repite. */
  due(today: string): Promise<string[]>;
  expense(group: string, id: string): Promise<ExpenseRecord | null>;
  /** Los que han cambiado después de `since`, en el orden en que cambiaron. Incluye los borrados. */
  expenses(group: string, since?: number): Promise<ExpenseRecord[]>;
  saveExpense(group: string, e: ExpenseRecord): Promise<void>;
  change(group: string, id: string): Promise<Change | null>;
  /** Del más reciente al más antiguo, anteriores a `before`. */
  changes(group: string, q: { before?: number | undefined; expense?: string | undefined; limit: number }): Promise<Change[]>;
  addChange(group: string, c: Change): Promise<void>;

  user(id: string): Promise<User | null>;
  userByName(username: string): Promise<User | null>;
  /** Por orden de alta. */
  users(): Promise<User[]>;
  saveUser(u: User): Promise<void>;
  session(digest: string): Promise<Session | null>;
  saveSession(s: Session): Promise<void>;
  deleteSession(digest: string): Promise<void>;
  /** Cierra todas las de una cuenta. */
  deleteSessionsOf(user: string): Promise<void>;
  /** Olvida las caducadas y los permisos de sus invitados. */
  purgeSessions(now: number): Promise<void>;
  key(digest: string): Promise<Key | null>;
  /** Por orden de creación. */
  keysOf(user: string): Promise<Key[]>;
  saveKey(k: Key): Promise<void>;
  deleteKey(id: string): Promise<void>;
  hooks(): Promise<Hook[]>;
  saveHook(h: Hook): Promise<void>;
  deleteHook(id: string): Promise<void>;
  grant(subject: string, group: string): Promise<Grant | null>;
  grantsOf(subject: string): Promise<Grant[]>;
  grantsIn(group: string): Promise<Grant[]>;
  saveGrant(g: Grant): Promise<void>;
  deleteGrant(subject: string, group: string): Promise<void>;
  gate(group: string): Promise<Gate | null>;
  saveGate(g: Gate): Promise<void>;
  /** De qué grupo de otra aplicación viene. */
  source(group: string): Promise<string | null>;
  saveSource(group: string, ref: string): Promise<void>;
  /** Grupos borrados antes de ese momento. */
  gone(before: number): Promise<string[]>;
  /** Borra de verdad el grupo y todo lo suyo. */
  dropGroup(id: string): Promise<void>;
  setting(key: string): Promise<unknown>;
  saveSetting(key: string, value: unknown): Promise<void>;
}
export interface Store {
  /** Lo que haga `fn` se guarda entero o no se guarda nada. Las operaciones van de una en una y nadie ve otra a medias. */
  atomic<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
}

/** Lleva avisos a otras aplicaciones. */
export interface Courier {
  /** Si quien administra permite avisar a esa dirección. */
  allows(url: string): boolean;
  /** Falla si no contesta que lo ha recibido. */
  send(url: string, signature: string, body: string): Promise<void>;
}

/** Cuántas unidades de cada moneda son un euro. */
export interface RateTable { rates: Readonly<Record<string, number>>; }
/** Consulta fuera el cambio de un día. Si no se puede, lanza `OutsideError`. */
export interface RateSource { on(date: string): Promise<RateTable>; }

/** Un grupo leído de otra aplicación. Importes siempre en positivo: el signo lo dice `kind`. */
export interface Foreign { title: string; currency: string; members: { id: string; name: string; active: boolean }[]; entries: ForeignEntry[]; }
/** `weight` a `null`: su parte se puso a mano. `at`: cuándo se apuntó. `remarks`: lo que aquí no tiene un sitio propio. `category`: la que tenía allí, si aquí hay una igual. `local`: lo mismo en la moneda en que se pagó, con las partes en el mismo orden. */
export interface ForeignEntry { id: string; kind: Expense['kind']; title: string; remarks: string[]; date: string; at: number; payer: string; amount: number; shares: { member: string; amount: number; weight: number | null }[]; category?: Category | undefined; local?: { currency: string; amount: number; shares: number[] } | undefined; }
/** Lee grupos de otra aplicación. Nunca escribe en ella. */
export interface ForeignSource {
  /** Qué grupo es, a partir del enlace que se comparte. `null`: no es un enlace suyo. */
  ref(link: string): string | null;
  /** `null`: ese grupo no existe. Si no contesta o no se entiende, lanza `OutsideError`. */
  read(ref: string): Promise<Foreign | null>;
}

/** Un recorrido guardado. */
export type StoredTrip = Trip & { after: Sequel['after'] | null };
/** Lo que queda de un día cuando se borra el detalle. `fixed`: cuántos se deshicieron o corrigieron enseguida. */
export interface UsageTotal { day: string; type: Trip['type']; device: Trip['device']; input: Trip['input']; version: string; result: Trip['result']; n: number; ms: number; taps: number; fixed: number; }
/** Medición de uso. Aparte de `Store`: si falla, no puede estorbar a un gasto. */
export interface UsageLog {
  count(): Promise<number>;
  /** De un mismo recorrido se queda la versión más larga: puede llegar antes de haber terminado. Devuelve cuántos ha guardado. */
  save(trips: readonly Trip[], sequels: readonly Sequel[]): Promise<number>;
  /** Pasa a totales los anteriores a `day` y borra el detalle, todo o nada. */
  fold(day: string): Promise<number>;
  /** Desde ese día, por orden de día. */
  trips(from: string): Promise<StoredTrip[]>;
  totals(): Promise<UsageTotal[]>;
}
