/** Contrato de la aplicación: las órdenes que acepta y lo que devuelve. Lo usan todos los clientes. */
import { CATEGORY_IDS } from '../domain/category.ts';
import { MAX_EXTRAS, MAX_ITEMS, MAX_NAME, MAX_NOTE } from '../domain/expense.ts';
import type { Exchange } from '../domain/exchange.ts';
import { MAX_MEMBER_NAME, MAX_MEMBERS, type Group } from '../domain/group.ts';
import { CURRENCIES, MAX_AMOUNT } from '../domain/money.ts';
import { MAX_REPEATS, type Repeat } from '../domain/repeat.ts';
import { MAX_WEIGHT, type Share } from '../domain/split.ts';
import type { LiveEvent } from './live.ts';
import type { Change, ExpenseRecord } from './ports.ts';
import { MIN_PASSWORD } from './password.ts';
import { anything, flag, integer, list, nullable, object, oneOf, optional, tagged, text, type Infer, type Shape } from './shape.ts';

/** Lo crea el cliente, y así repetir un envío no duplica nada. */
const id = text({ max: 64, pattern: /^[\w-]{1,64}$/ });
/** Más largo que los demás: forma parte del enlace y no se debe poder adivinar. */
const groupId = text({ max: 64, pattern: /^[\w-]{20,64}$/ });
const date = text({ max: 10, pattern: /^\d{4}-\d{2}-\d{2}$/ }), name = text({ max: MAX_NAME }), note = text({ max: MAX_NOTE });
const weight = integer(0, MAX_WEIGHT), kind = oneOf('expense', 'income', 'transfer'), when = integer(0, Number.MAX_SAFE_INTEGER);
const share: Shape<Share> = object({ member: id, mode: oneOf('weight', 'fixed'), value: integer(1, MAX_AMOUNT) }), shares = list(share, MAX_MEMBERS);
const payers = list(object({ member: id, amount: nullable(integer(1, MAX_AMOUNT)) }), MAX_MEMBERS);
const amount = integer(-MAX_AMOUNT, MAX_AMOUNT);
const extra = object({ id, kind: oneOf('tip', 'tax', 'discount'), amount: integer(1, MAX_AMOUNT), shares: nullable(shares) });
/** Sin `shares`: entre todos, con los coeficientes del grupo. Con la lista vacía: de nadie todavía. */
const newItem = object({ id, name, amount, shares: optional(shares) });

/** `me`: cuál de los participantes es quien lo crea. */
export const newGroup = object({ id: groupId, name, currency: optional(oneOf(...CURRENCIES)), members: list(object({ id, name: text({ max: MAX_MEMBER_NAME }), weight: optional(weight) }), MAX_MEMBERS, 1), me: id });
const category = oneOf(...CATEGORY_IDS), currency = oneOf(...CURRENCIES), exchange: Shape<Exchange> = object({ currency, from: integer(1, Number.MAX_SAFE_INTEGER), to: integer(1, Number.MAX_SAFE_INTEGER) });
/** `exchange`: se pagó en otra moneda, y en ella van todos los importes. `category`: solo si se elige a mano; sin ella, se deduce del nombre. */
export const newExpense = object({ id, kind: optional(kind), title: name, date, note: optional(note), payers, items: list(newItem, MAX_ITEMS), extras: optional(list(extra, MAX_EXTRAS)), exchange: optional(exchange), category: optional(category) });

/** Más corto que los demás: con la fecha detrás es el identificador de cada gasto. */
const repeatId = text({ max: 50, pattern: /^[\w-]{1,50}$/ }), every = oneOf('week', 'month', 'year');
const newRepeat = object({ id: repeatId, title: name, note: optional(note), every, from: date, until: optional(nullable(date)), payers, amount: integer(1, MAX_AMOUNT), shares: optional(nullable(shares)) });

export const command = tagged({ id }, {
  'group.edit': { changes: object({ name: optional(name), archived: optional(flag), members: optional(list(object({ id, name: optional(text({ max: MAX_MEMBER_NAME })), weight: optional(weight), active: optional(flag), /** La misma para quienes pagan juntos. */ unit: optional(nullable(id)) }), MAX_MEMBERS)) }) },
  'member.add': { member: object({ id, name: text({ max: MAX_MEMBER_NAME }), weight: optional(weight) }) },
  /** Crea una regla o la cambia. `replaces`: la que termina el día antes de que empiece esta. */
  'repeat.set': { repeat: newRepeat, replaces: optional(repeatId) },
  'repeat.pause': { repeat: repeatId, paused: flag },
  'repeat.remove': { repeat: repeatId },
  'expense.create': { expense: newExpense },
  'expense.edit': { expense: id, changes: object({ kind: optional(kind), title: optional(name), date: optional(date), note: optional(note), exchange: optional(nullable(exchange)), category: optional(nullable(category)), payers: optional(payers), items: optional(list(object({ id, name: optional(name), amount: optional(amount), shares: optional(shares) }), MAX_ITEMS)) }) },
  'expense.delete': { expense: id },
  'expense.restore': { expense: id },
  /** Sin `items`: las líneas que aún no tienen a nadie. */
  'expense.everyone': { expense: id, items: optional(list(id, MAX_ITEMS)) },
  /** De gasto normal a ticket sin líneas, y al revés. `item`: la única línea que queda. */
  'expense.itemize': { expense: id },
  'expense.simplify': { expense: id, item: id },
  'item.add': { expense: id, items: list(newItem, MAX_ITEMS, 1) },
  'item.remove': { expense: id, item: id },
  'item.split': { expense: id, item: id, ids: list(id, 50, 2) },
  /** Sin `mode`: en proporcional, con su coeficiente. */
  'item.join': { expense: id, item: id, member: id, mode: optional(oneOf('weight', 'fixed')), value: optional(integer(1, MAX_AMOUNT)) },
  'item.leave': { expense: id, item: id, member: id },
  'extra.set': { expense: id, extra },
  'extra.remove': { expense: id, extra: id },
  /** `force`: deshacer aunque alguien lo haya cambiado después. */
  'change.undo': { change: id, force: optional(flag) },
});
export type NewGroup = Infer<typeof newGroup>;
export type Command = Infer<typeof command>;
export type CommandOf<T extends Command['type']> = Extract<Command, { type: T }>;
export type GroupCommand = CommandOf<'group.edit' | 'member.add' | 'repeat.set' | 'repeat.pause' | 'repeat.remove'>;
export type ExpenseCommand = Exclude<Command, GroupCommand | CommandOf<'expense.create' | 'change.undo'>>;

const seq = integer(0, Number.MAX_SAFE_INTEGER), member = object({ id, name: text({ max: MAX_MEMBER_NAME }), weight, active: flag, unit: optional(nullable(id)) });
const repeat: Shape<Repeat> = object({ id: repeatId, title: name, note, every, from: date, until: nullable(date), paused: flag, payers, amount: integer(1, MAX_AMOUNT), shares: nullable(shares), next: nullable(date) });
const groupFields = { name, currency: oneOf(...CURRENCIES), createdAt: when, seq, archived: flag, members: list(member, MAX_MEMBERS), repeats: optional(list(repeat, MAX_REPEATS)) };
export const group: Shape<Group> = object({ id: groupId, ...groupFields });
export const expense: Shape<ExpenseRecord> = object({
  id, kind, title: name, date, note, payers, items: list(object({ id, name, amount, shares }), MAX_ITEMS), extras: list(extra, MAX_EXTRAS),
  deleted: flag, weights: list(object({ member: id, weight }), MAX_MEMBERS), createdAt: when, seq, repeat: optional(repeatId), exchange: optional(nullable(exchange)), category: optional(nullable(category)),
});
const path = list(text({ max: 64 }), 6);
export const clash = object({ path, expected: anything, current: anything });
export const change: Shape<Change> = object({
  id, seq, at: when, actor: object({ id: text({ max: 80 }), name: text({ max: 80 }), member: nullable(id) }), type: text({ max: 40 }), expense: nullable(id), title: name,
  edits: list(object({ path, before: anything, after: anything, index: optional(integer(0, MAX_ITEMS)) }), 2000), undoes: nullable(id), batch: optional(list(id, 20_000)),
});
/** Copia de un grupo. Lleva los gastos borrados y el historial. */
export const backup = object({ format: oneOf('ogacount'), version: integer(1, 1), exportedAt: when, group: object(groupFields), expenses: list(expense, 20_000), changes: list(change, 100_000) });
export type Backup = Infer<typeof backup>;
export const restored = object({ id: groupId, file: backup });
export const snapshot = object({ group, expenses: list(expense, 100_000) });
/** `change` a `null`: ya estaba así y no se ha guardado nada. */
export const result = object({ change: nullable(change), group, expense: nullable(expense) });
/** Avisos en vivo. `watching`: quiénes tienen abierto el mismo gasto. */
export const liveEvent: Shape<LiveEvent> = tagged({}, { changed: { seq }, watching: { members: list(id, MAX_MEMBERS) }, ping: {} });
export const history = object({ changes: list(change, 100), more: flag });
/** Un cambio y el día del que es. */
export const rate = object({ exchange, date });
export const rateQuery = object({ currency, date });
const cents = integer(-Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER);
export const balanceSheet = object({ balances: list(object({ member: id, amount: cents }), 1000), transfers: list(object({ from: id, to: id, amount: cents }), 1000) });
const link = text({ max: 1000 });
export const foreignLink = object({ link });
/** `change`: el identificador que tendrá la importación en el historial. */
export const foreignGroup = object({ id: groupId, link, me: id, change: id });
export const foreignMore = object({ id });
/** Lo que se traería, sin haberlo guardado. `balance`: cómo quedaría cada uno. `group`: ya se importó antes, y esto es solo lo nuevo. */
export const foreignPreview = object({
  title: name, currency: oneOf(...CURRENCIES), group: nullable(object({ id: groupId, name })), members: list(object({ id, name: text({ max: MAX_MEMBER_NAME }), balance: cents, fresh: flag }), MAX_MEMBERS),
  expenses: integer(0, 100_000), transfers: integer(0, 100_000), spent: cents, from: nullable(date), to: nullable(date), latest: list(object({ id, title: name, date, amount: cents, kind }), 5),
});
export type ForeignPreview = Infer<typeof foreignPreview>;
export const statementOf = object({ member: id, balance: cents, lines: list(object({ expense: id, credit: cents, share: cents, net: cents, pending: cents }), 100_000) });
export type Result = Infer<typeof result>;

// Quién entra
const username = text({ max: 30, pattern: /^[A-Za-z0-9._-]{3,30}$/ }), displayName = text({ min: 1, max: 40 });
/** Sin recortar espacios: forman parte de la contraseña. */
const secret = (min: number): Shape<string> => text({ max: 200, pattern: new RegExp(`^[^]{${min},200}$`) });
export const credentials = object({ username: text({ max: 60 }), password: secret(0) });
export const signup = object({ username, displayName, password: secret(MIN_PASSWORD) });
const prefs = object({ theme: optional(text({ max: 20, pattern: /^[a-z]{1,20}$/ })), /** Tutoriales ya vistos. */ tours: optional(list(text({ max: 20, pattern: /^[a-z]{1,20}$/ }), 30)), usage: optional(flag) });
/** De `prefs` se cambia solo lo que viene. */
export const profile = object({ displayName: optional(displayName), prefs: optional(prefs), password: optional(secret(MIN_PASSWORD)), currentPassword: optional(secret(0)) });
export const entry = object({ password: text({ max: 200 }) });
export const choice = object({ member: id });
export const newLock = object({ closeSessions: flag });
export const userEdit = object({ disabled: optional(flag), password: optional(secret(MIN_PASSWORD)) });
export const registration = object({ registrationOpen: flag });
const role = oneOf('admin', 'user');
export const account = object({ id: text({ max: 64 }), username, displayName, role, prefs });
/** `canRegister`: el registro está abierto, o ha entrado en algún grupo como invitado. */
export const sessionInfo = object({ user: nullable(account), canRegister: flag });
/** Lo que se ve al entrar en un grupo. `taken`: otra persona ya ha dicho ser ese participante. `imported`: se trajo de otra aplicación, y se puede mirar si allí hay algo nuevo. */
export const lobby = object({ id: groupId, name, me: nullable(id), owner: flag, imported: flag, members: list(object({ id, name: text({ max: MAX_MEMBER_NAME }), taken: flag }), MAX_MEMBERS) });
export const groupList = object({ groups: list(object({ id: groupId, name, currency: oneOf(...CURRENCIES), me: nullable(id), owner: flag, archived: flag, people: integer(0, MAX_MEMBERS), balance: cents, /** El saldo es el de quienes pagamos juntos. */ joint: flag }), 1000), deleted: list(object({ id: groupId, name, until: when }), 1000) });
/** Lo pendiente con alguien, grupo a grupo. Positivo: me debe. El nombre es el que tiene en el primero. */
export const debts = object({ people: list(object({ name: text({ max: MAX_MEMBER_NAME }), groups: list(object({ id: groupId, name, currency: oneOf(...CURRENCIES), amount: cents }), 1000) }), 1000) });
export const invitation = object({ password: text({ max: 200 }) });
export const adminView = object({ registrationOpen: flag, users: list(object({ id: text({ max: 64 }), username, displayName, role, prefs, disabled: flag, createdAt: when }), 10_000) });
export const done = object({ ok: flag });

// Otras aplicaciones
const keyName = text({ min: 1, max: 40 });
export const newKey = object({ name: keyName, write: flag });
/** `key` solo se dice esta vez: aquí se guarda un resumen. */
export const keyMade = object({ id, key: text({ max: 100 }) });
export const keyList = object({ keys: list(object({ id, name: keyName, write: flag, createdAt: when, usedAt: nullable(when) }), 100) });
const url = text({ max: 500 });
/** `name`: la aplicación que lo pide, para que la persona sepa de quién es. */
export const newHook = object({ name: keyName, url, groups: list(groupId, 200, 1) });
/** Con `secret` se comprueba la firma de cada aviso. */
export const hookMade = object({ id, secret: text({ max: 100 }) });
/** `retryAt`: no contesta, y cuándo se vuelve a probar. */
export const hookList = object({ hooks: list(object({ id, name: keyName, url, groups: list(groupId, 200), retryAt: nullable(when) }), 100) });
/** Lo que se envía: cómo está ahora cada gasto que ha cambiado. `credit`, `share` y `net` son los de `me`, con el mismo significado que en `/balances/{member}`. */
export const hookEvent = object({ group: object({ id: groupId, name, currency: oneOf(...CURRENCIES) }), me: id, expenses: list(object({ id, deleted: flag, title: name, date, kind, category, credit: cents, share: cents, net: cents }), 100) });
export type HookEvent = Infer<typeof hookEvent>;
export const stored = object({ stored: integer(0, 100) });
export type Signup = Infer<typeof signup>;
export type Lobby = Infer<typeof lobby>;
export type Account = Infer<typeof account>;
