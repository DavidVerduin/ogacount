/** Un gasto: lo que se pagó, dividido en líneas. Un gasto normal es un gasto de una sola línea. */
import type { Category } from './category.ts';
import { isDate } from './dates.ts';
import { checkExchange, convert, convertAll, type Exchange } from './exchange.ts';
import { decimalsOf, isAmount, money, type Cents } from './money.ts';
import { unitsOf } from './receipt.ts';
import { rule } from './rule.ts';
import { allocate, checkShares, portion, type Portion, type Share } from './split.ts';

/** Quién pagó y cuánto. `null`: todo lo que sume el gasto; solo vale con un único pagador. */
export interface Payer { member: string; amount: Cents | null; }
/** Cada cosa del ticket. Un importe negativo es un descuento de un producto. */
export interface Item { id: string; name: string; amount: Cents; shares: Share[]; }
/** Lo que va aparte de las líneas. `shares` a `null`: según lo que ha consumido cada uno. */
export interface Extra { id: string; kind: 'tip' | 'tax' | 'discount'; amount: Cents; shares: Share[] | null; }
/** `income`: dinero que entra al grupo y se reparte. `transfer`: alguien le paga a otro. Con `exchange`, todos los importes están en esa moneda. */
export interface Expense { id: string; kind: 'expense' | 'income' | 'transfer'; title: string; date: string; note: string; payers: Payer[]; items: Item[]; extras: Extra[]; exchange?: Exchange | null | undefined; /** Elegida a mano. Sin ella, se deduce del nombre. */ category?: Category | null | undefined; }

export const MAX_ITEMS = 200, MAX_EXTRAS = 10, MAX_NAME = 80, MAX_NOTE = 500;
const EXTRA_NAMES = { tip: 'Propina', tax: 'Impuesto', discount: 'Descuento' } as const;
export const extraName = (kind: Extra['kind']): string => EXTRA_NAMES[kind];

const signed = (x: Extra): Cents => (x.kind === 'discount' ? -x.amount : x.amount);
export const totalOf = (e: Pick<Expense, 'items' | 'extras'>): Cents => e.items.reduce((a, i) => a + i.amount, 0) + e.extras.reduce((a, x) => a + signed(x), 0);

/** Tiene líneas que repartir, y no un solo importe. */
export const isTicket = (e: Pick<Expense, 'kind' | 'items' | 'extras'>): boolean => e.kind !== 'transfer' && (e.items.length !== 1 || e.extras.length > 0 || !!e.items[0]!.name.trim());

export interface Breakdown {
  /** Suma de las líneas, propina, impuestos y descuentos. */
  total: Cents;
  /** Lo que se pagó. Si no coincide con `total`, faltan o sobran líneas. */
  paid: Cents;
  /** Lo que consume cada uno. */
  shares: Map<string, Cents>;
  /** Lo que aún no es de nadie. Mientras tanto corre a cargo de quien pagó. */
  unassigned: Cents;
  /** Cómo cambia el saldo de cada uno. Siempre suma cero. */
  net: Map<string, Cents>;
  items: Map<string, Portion>; extras: Map<string, Portion>;
}

const NOBODY = '';
const add = (m: Map<string, Cents>, k: string, v: Cents) => m.set(k, (m.get(k) ?? 0) + v);

/** Hace todas las cuentas de un gasto. Es la única función que las hace: la usan la vista previa, el servidor y los saldos. */
export function breakdown(e: Expense): Breakdown {
  const shares = new Map<string, Cents>(), items = new Map<string, Portion>(), extras = new Map<string, Portion>();
  let unassigned = 0;
  const take = (p: Portion) => { for (const [k, v] of p.shares) add(shares, k, v); unassigned += p.unassigned; return p; };
  for (const i of e.items) items.set(i.id, take(portion(i.amount, i.shares, i.id)));
  // Lo consumido se fija antes de sumar propinas e impuestos: el orden en que se escriben no cambia el resultado.
  const consumed = [...shares, [NOBODY, unassigned] as [string, Cents]].filter(([, v]) => v > 0);
  for (const x of e.extras) extras.set(x.id, take(x.shares ? portion(signed(x), x.shares, x.id) : byConsumption(signed(x), consumed, x.id)));

  const total = totalOf(e), assigned = total - unassigned, sign = e.kind === 'income' ? -1 : 1, net = new Map<string, Cents>();
  const paid = e.payers.some((p) => p.amount === null) ? total : e.payers.reduce((a, p) => a + p.amount!, 0);
  // Lo pagado en otra moneda puede no llegar a un céntimo de la del grupo: entonces nadie pagó más que otro.
  const nothing = e.payers.every((p) => p.amount === 0);
  for (const [k, v] of allocate(assigned, e.payers.map((p) => [p.member, nothing ? 1 : (p.amount ?? 1)] as const), `${e.id}|pago`)) add(net, k, sign * v);
  for (const [k, v] of shares) add(net, k, -sign * v);
  return { total, paid, shares, unassigned, net, items, extras };
}
function byConsumption(amount: Cents, consumed: [string, Cents][], seed: string): Portion {
  if (!consumed.length) return { shares: new Map(), unassigned: amount };
  const shares = allocate(amount, consumed, seed), unassigned = shares.get(NOBODY) ?? 0;
  shares.delete(NOBODY);
  return { shares, unassigned };
}

/** Lo que toma cada uno, sin propinas ni descuentos. */
const consumption = (e: Expense): [string, Cents][] => { const b = breakdown({ ...e, extras: [] }); return [...b.shares, [NOBODY, b.unassigned] as [string, Cents]].filter(([, v]) => v > 0); };

/**
 * El mismo gasto en la moneda del grupo: lo que cuenta para los saldos. Se convierte el total y las líneas se ajustan a él, así que nunca falta ni sobra un céntimo.
 * Lo que va por partes se vuelve a repartir sobre lo convertido, con las reglas de siempre.
 */
export function inGroup<T extends Expense>(e: T): T {
  const x = e.exchange; if (!x) return e;
  const lines = convertAll([...e.items.map((i) => i.amount), ...e.extras.map(signed)], x, convert(totalOf(e), x)), given = e.payers.filter((p) => p.amount !== null).map((p) => p.amount!), paid = convertAll(given, x, convert(given.reduce((a, v) => a + v, 0), x));
  /** Los importes fijos y lo que queda suman la línea: una línea repartida entera lo sigue estando. */
  const fixed = (shares: Share[], before: Cents, after: Cents) => { const l = shares.filter((s) => s.mode === 'fixed'), sums = convertAll([...l.map((s) => s.value), before - l.reduce((a, s) => a + s.value, 0)], x, after); return shares.map((s) => (s.mode === 'fixed' ? { ...s, value: sums[l.indexOf(s)]! } : s)); };
  const out = {
    ...e, exchange: null, payers: e.payers.map((p) => (p.amount === null ? p : { ...p, amount: paid.shift()! })), items: e.items.map((i, n) => ({ ...i, amount: lines[n]!, shares: fixed(i.shares, i.amount, lines[n]!) })),
    extras: e.extras.map((t, n) => { const v = lines[e.items.length + n]!; return { ...t, amount: Math.abs(v), shares: t.shares && fixed(t.shares, signed(t), v) }; }),
  };
  // Si las líneas valen menos de un céntimo se quedan en nada, y la propina no sabría de quién es: se reparte según lo que tomaron de verdad.
  if (out.extras.every((t) => t.shares) || consumption(out).length) return out;
  const real = consumption(e); return real.some(([k]) => k === NOBODY) ? out : { ...out, extras: out.extras.map((t) => (t.shares || !real.length ? t : { ...t, shares: real.map(([member, value]) => ({ member, mode: 'weight' as const, value })) })) };
}
/** Cambia la moneda de un gasto sin cambiar sus números: «1200» apuntado como euros y que eran yenes sigue siendo 1200. */
export function restate<T extends Expense>(e: T, home: string, exchange: Exchange | null): T {
  const k = 10 ** (decimalsOf(exchange?.currency ?? home) - decimalsOf(e.exchange?.currency ?? home)), v = (c: Cents) => Math.round(c * k), shares = (l: Share[]) => (k === 1 ? l : l.map((s) => (s.mode === 'fixed' ? { ...s, value: v(s.value) } : s)));
  return { ...e, exchange, payers: e.payers.map((p) => ({ ...p, amount: p.amount && v(p.amount) })), items: e.items.map((i) => ({ ...i, amount: v(i.amount), shares: shares(i.shares) })), extras: e.extras.map((x) => ({ ...x, amount: v(x.amount), shares: x.shares && shares(x.shares) })) };
}

/** Lanza `RuleError` si el gasto no se puede guardar. */
export function checkExpense(e: Expense, members: ReadonlySet<string>, currency = 'EUR'): void {
  if (e.exchange) { rule(e.kind !== 'transfer', 'Un pago va en la moneda del grupo'); checkExchange(e.exchange, currency); }
  const format = (c: Cents) => money(c, e.exchange?.currency ?? currency), ids = new Set<string>();
  const id = (v: string) => { rule(!ids.has(v), 'Hay dos líneas con el mismo identificador'); ids.add(v); };
  rule(e.title.length <= MAX_NAME, `El nombre admite ${MAX_NAME} caracteres como máximo`);
  rule(e.title.trim(), 'Ponle un nombre al gasto');
  rule(isDate(e.date), 'La fecha no es válida');
  rule(e.note.length <= MAX_NOTE, `La nota admite ${MAX_NOTE} caracteres como máximo`);
  rule(e.items.length <= MAX_ITEMS, `Un ticket admite ${MAX_ITEMS} líneas como máximo`);
  rule(e.extras.length <= MAX_EXTRAS, 'Demasiadas propinas, impuestos o descuentos');
  for (const i of e.items) {
    id(i.id); const what = i.name.trim() || 'Reparto';
    rule(i.name.length <= MAX_NAME, `El nombre de una línea admite ${MAX_NAME} caracteres como máximo`);
    rule(isAmount(i.amount), `${what}: importe no válido`);
    checkShares(i.shares, i.amount, members, what, format);
  }
  for (const x of e.extras) {
    id(x.id); const what = extraName(x.kind);
    rule(isAmount(x.amount) && x.amount > 0, `${what}: importe no válido`);
    if (x.shares) checkShares(x.shares, signed(x), members, what, format);
  }
  const total = totalOf(e);
  rule(isAmount(total) && (!e.exchange || isAmount(convert(total, e.exchange))), 'El total es demasiado grande'); rule(total >= 0, 'Los descuentos superan el total');
  rule(e.payers.length, 'Indica quién ha pagado');
  rule(new Set(e.payers.map((p) => p.member)).size === e.payers.length, 'Hay un pagador repetido');
  for (const p of e.payers) {
    rule(members.has(p.member), 'Quien paga no está en el grupo');
    rule(p.amount === null ? e.payers.length === 1 : isAmount(p.amount) && p.amount > 0, 'Indica cuánto ha pagado cada uno');
  }
  if (e.kind === 'transfer') {
    const [item] = e.items;
    rule(e.payers.length === 1 && e.items.length === 1 && !e.extras.length && item!.shares.length === 1, 'Un pago va de una persona a otra');
    rule(item!.shares[0]!.member !== e.payers[0]!.member, 'Nadie puede pagarse a sí mismo');
    rule(total > 0, 'El pago debe ser mayor que cero');
  }
}

/** De gasto normal a ticket sin líneas. Lo pagado se conserva: así se sabe cuánto falta por anotar. */
export function itemize(e: Expense): Expense {
  rule(e.kind !== 'transfer', 'Un pago no tiene líneas'); rule(!isTicket(e), 'Ese gasto ya tiene líneas');
  const total = totalOf(e);
  return { ...e, payers: total ? e.payers.map((p) => ({ ...p, amount: p.amount ?? total })) : e.payers, items: [], extras: [] };
}
/** De ticket a gasto normal, con `id` para su única línea. Lo que le toca a cada uno no cambia: queda como importe fijo. */
export function simplify(e: Expense, id: string): Expense {
  rule(isTicket(e), 'Ese gasto no tiene líneas');
  const { total, shares, unassigned } = breakdown(e), list = [...shares].filter(([, v]) => v);
  rule(total > 0, 'Añade antes alguna línea'); rule(unassigned >= 0 && list.every(([, v]) => v > 0), 'Los descuentos dejan a alguien con un importe negativo');
  return { ...e, payers: e.payers.length === 1 ? [{ member: e.payers[0]!.member, amount: null }] : e.payers, items: [{ id, name: '', amount: total, shares: list.map(([member, value]) => ({ member, mode: 'fixed', value })) }], extras: [] };
}

/** Separa «3 cañas» en tres líneas de una, para que cada uno se apunte a la suya. Conserva a los apuntados. */
export function splitUnits(item: Item, ids: readonly string[]): Item[] {
  rule(ids.length >= 2 && ids.length <= 50, 'Se puede separar en 2 a 50 unidades');
  rule(!item.shares.some((s) => s.mode === 'fixed'), 'Quita antes los importes fijos de la línea');
  const amounts = [...allocate(item.amount, ids.map((id) => [id, 1] as const), item.id).values()].sort((a, b) => b - a);
  const said = unitsOf(item.name), name = said.units === ids.length ? said.name : item.name;
  return ids.map((id, i) => ({ id, name, amount: amounts[i]!, shares: item.shares.map((s) => ({ ...s })) }));
}
