/** Cada cambio contado con palabras: para el historial, y para cualquier otra aplicación que quiera decir qué ha pasado. */
import { extraName, isTicket, totalOf, type Expense, type Extra, type Item, type Payer } from '../domain/expense.ts';
import type { Member } from '../domain/group.ts';
import { CATEGORIES, type Category } from '../domain/category.ts';
import { quoteText, type Exchange } from '../domain/exchange.ts';
import { money } from '../domain/money.ts';
import { same, type Clash, type Edit } from '../domain/patch.ts';
import { everyName, type Repeat, type Rule } from '../domain/repeat.ts';
import type { Share } from '../domain/split.ts';
import type { Actor, Change } from './ports.ts';

export interface Story { head: string; details: string[]; }
/** De dónde salen los nombres: quién es cada uno, qué se repite y cómo es hoy el gasto. `day` escribe una fecha. */
export interface Cast { members: readonly Pick<Member, 'id' | 'name'>[]; repeats?: readonly Pick<Repeat, 'id' | 'title'>[] | undefined; expense: Pick<Expense, 'kind' | 'items' | 'extras' | 'exchange'> | null; currency: string; day: (date: string) => string; }
/** Algo que otra persona cambió después: cómo está ahora y cómo volvería a estar. */
export interface Dispute { what: string; now: string; back: string; }

/** Entró con la contraseña del grupo, sin cuenta. */
export const isGuest = (a: Pick<Actor, 'id'>): boolean => a.id.startsWith('s:');

const KINDS = { expense: 'gasto', income: 'ingreso', transfer: 'pago' }, THE = { tip: 'la propina', tax: 'el impuesto', discount: 'el descuento' };
const listed = new Intl.ListFormat('es'), quote = (v: string) => `«${v}»`, some = (l: readonly unknown[], one: string, many: string) => (l.length === 1 ? one : many);
/** «de el descuento» se dice «del descuento». */
const join = (s: string) => s.replace(/\b(de|a) el (?=impuesto|descuento)/, (_, p: string) => (p === 'a' ? 'al ' : 'del '));
/** Los porcentajes se guardan en centésimas; las partes son números pequeños. */
const portion = (w: number) => (w >= 100 ? `${(w / 100).toLocaleString('es-ES')} %` : `${w} ${w === 1 ? 'parte' : 'partes'}`);

function narrator(edits: readonly Edit[], { members, repeats, expense, currency, day }: Cast) {
  const swap = edits.find((e) => e.path[0] === 'exchange'), coinOf = (x: unknown) => (x as Exchange | null | undefined)?.currency ?? currency, after = coinOf(swap ? swap.after : expense?.exchange), before = swap ? coinOf(swap.before) : after;
  let coin = after; const cash = (c: number) => money(c, coin);
  /** Lo añadido o quitado en este mismo cambio lleva su nombre dentro; el resto, como se llama hoy. */
  const inside = <T>(at: string, id: string) => { const e = edits.find((x) => x.path.length === 2 && x.path[0] === at && x.path[1] === id); return (e?.after ?? e?.before) as T | undefined; };
  const who = (id: string) => (members.find((m) => m.id === id) ?? inside<Member>('members', id))?.name ?? 'alguien';
  const item = (id: string) => (inside<Item>('items', id) ?? expense?.items.find((i) => i.id === id))?.name ?? 'una línea que ya no está';
  const extra = (id: string) => (inside<Extra>('extras', id) ?? expense?.extras.find((x) => x.id === id))?.kind ?? 'tip';
  const repeated = (id: string) => (repeats?.find((r) => r.id === id) ?? inside<Rule>('repeats', id))?.title ?? 'algo que ya no está';
  const share = (s: Share) => (s.mode === 'fixed' ? `${cash(s.value)} fijos` : portion(s.value));
  const payers = (l: Payer[]) => listed.format(l.map((p) => who(p.member) + (p.amount === null ? '' : ` ${cash(p.amount)}`)));

  const RULE = {
    title: ['Nombre', quote, ''], note: ['Nota', quote, 'sin nota'], every: ['Se repite', everyName, ''], from: ['Desde', day, ''], until: ['Hasta', day, 'sin fecha de fin'], paused: ['Estado', (v) => (v ? 'en pausa' : 'en marcha'), ''],
    payers: ['Paga', payers, 'nadie'], amount: ['Importe', cash, ''], shares: ['Reparto', () => 'a medida', 'entre todos'],
  } satisfies Record<string, [string, (v: any) => string, string]>;

  /** Cómo se llama un campo, cómo se dice su valor y qué se dice si no tiene. */
  function field([top, id = '', part, member = '']: readonly string[]): [string, (v: any) => string, string] {
    switch (top) {
      case 'items': {
        const name = item(id);
        if (!part) return ['Línea', (v: Item) => (v.name ? `${v.name}, ${cash(v.amount)}` : cash(v.amount)), 'no está'];
        if (part === 'shares') return [name ? `${who(member)} en ${name}` : who(member), share, 'no participa'];
        return part === 'amount' ? [name || 'Importe', cash, ''] : ['Nombre de la línea', quote, 'sin nombre'];
      }
      case 'extras': {
        const name = extraName(extra(id));
        if (!part) return [name, (v: Extra) => cash(v.amount), 'no está'];
        if (part === 'shares') return member ? [`${who(member)} en ${THE[extra(id)]}`, share, 'no participa'] : [join(`Reparto de ${THE[extra(id)]}`), () => 'a medida', 'según lo que toma cada uno'];
        return part === 'amount' ? [name, cash, ''] : ['Tipo', extraName, ''];
      }
      case 'members': return !part ? ['Persona', (v: Member) => v.name, 'no está'] : part === 'name' ? ['Nombre', quote, ''] : part === 'weight' ? [`Reparto habitual de ${who(id)}`, portion, ''] : part === 'unit' ? [who(id), () => 'paga junto a otros', 'paga por su cuenta'] : [who(id), (v) => (v ? 'vuelve a participar' : 'ya no participa'), ''];
      case 'repeats': return part === 'shares' && member ? [who(member), share, 'no participa'] : RULE[part as keyof typeof RULE];
      case 'payers': return ['Pagó', payers, 'nadie'];
      case 'date': return ['Fecha', day, 'sin fecha'];
      case 'note': return ['Nota', quote, 'sin nota'];
      case 'category': return ['Categoría', (v: Category) => CATEGORIES[v], 'la que sugiere el nombre'];
      case 'exchange': return ['Moneda', (v: Exchange) => `${v.currency}, a ${quoteText(v, currency)}`, 'la del grupo'];
      case 'kind': return ['Tipo', (v: Expense['kind']) => KINDS[v], ''];
      case 'deleted': return ['Estado', (v) => (v ? 'borrado' : 'sin borrar'), ''];
      case 'archived': return ['Estado', (v) => (v ? 'archivado' : 'abierto'), ''];
      default: return ['Nombre', quote, 'sin nombre'];
    }
  }
  const none = (v: unknown) => v === null || v === '';
  const say = (path: readonly string[], v: unknown) => { const [, words, empty] = field(path); return none(v) ? empty : words(v); };

  /** Un valor de antes, en la moneda que tenía el gasto antes. */
  const was = (path: readonly string[], v: unknown) => { coin = before; const s = say(path, v); coin = after; return s; };

  /** Quién se apunta y quién se quita, juntos por línea: «Entre todos» en diez líneas son diez renglones, no cincuenta. */
  function people(at: string, id: string, l: readonly Edit[]): string[] {
    const name = at === 'items' ? item(id) : at === 'extras' ? THE[extra(id)] : '', names = (x: readonly Edit[]) => listed.format(x.map((e) => who(e.path[3]!))), fixed = (e: Edit) => (e.after as Share).mode === 'fixed';
    const joined = l.filter((e) => e.before === null && !fixed(e)), left = l.filter((e) => e.after === null), rest = l.filter((e) => e.after !== null && (e.before !== null || fixed(e))), out: string[] = [];
    if (!name && expense?.kind === 'transfer') return joined.length ? [`Cobra ${names(joined)}`] : [];
    if (joined.length) out.push(name ? `${some(joined, 'Se apunta', 'Se apuntan')} ${names(joined)} a ${name}` : `${some(joined, 'Participa', 'Participan')} ${names(joined)}`);
    if (left.length) out.push(name ? `${some(left, 'Se quita', 'Se quitan')} ${names(left)} de ${name}` : `${some(left, 'Ya no participa', 'Ya no participan')} ${names(left)}`);
    return [...out.map(join), ...rest.map(plain)];
  }
  function plain(e: Edit): string {
    const [what] = field(e.path), top = e.path[0]!;
    if (none(e.after)) return top === 'items' && !e.path[2] ? `Se quita la línea ${was(e.path, e.before)}` : top === 'extras' && !e.path[2] ? `Se quita ${THE[extra(e.path[1]!)]}, ${was(e.path, e.before)}` : `${what}: ${say(e.path, null)}`;
    if (e.path[2] === 'active') return `${what} ${say(e.path, e.after)}`;
    return `${what === 'Línea' ? 'Línea nueva' : what}: ${say(e.path, e.after)}${none(e.before) ? '' : ` (antes, ${was(e.path, e.before)})`}`;
  }
  function details(): string[] {
    const out = new Map<string, Edit[]>();
    for (const e of edits) { const [top, id, part, member] = e.path, key = part === 'shares' && member ? `${top}/${id}` : e.path.join('/') + '!'; out.set(key, [...(out.get(key) ?? []), e]); }
    return [...out].flatMap(([key, l]) => (key.endsWith('!') ? l.map(plain) : people(l[0]!.path[0]!, l[0]!.path[1]!, l)));
  }
  return { cash, who, repeated, payers, say, field, details };
}

/** Un gasto recién apuntado, reconstruido a partir de su primer cambio. */
function created(edits: readonly Edit[]): Pick<Expense, 'kind' | 'payers' | 'items' | 'extras'> {
  const top = <T>(k: string, or: T) => (edits.find((e) => e.path.length === 1 && e.path[0] === k)?.after ?? or) as T, all = <T>(k: string) => edits.filter((e) => e.path.length === 2 && e.path[0] === k).map((e) => e.after as T);
  return { kind: top<Expense['kind']>('kind', 'expense'), payers: top<Payer[]>('payers', []), items: all<Item>('items'), extras: all<Extra>('extras') };
}

/** Un cambio en lo que se repite. */
function repeats({ edits, undoes }: Change, n: ReturnType<typeof narrator>, day: Cast['day']): Story {
  const whole = edits.filter((e) => e.path.length === 2), came = whole.find((e) => e.after)?.after as Rule | undefined, gone = whole.find((e) => e.before)?.before as Rule | undefined, [first] = edits;
  // Si además termina otra, es la misma, que cambia a partir de un día.
  if (came) return { head: `${whole.length === edits.length ? `Se repetirá ${everyName(came.every)}` : 'Cambia lo que se repite'}: ${quote(came.title)}`, details: [`${n.cash(came.amount)}, paga ${came.payers.length > 1 ? n.payers(came.payers) : n.who(came.payers[0]!.member)}`, `Desde: ${day(came.from)}`] };
  const name = quote(n.repeated(first!.path[1]!));
  if (gone) return { head: `Ya no se repite: ${quote(gone.title)}`, details: [] };
  if (edits.length === 1 && first!.path[2] === 'paused') return { head: `${first!.after ? 'En pausa' : 'Se reanuda'}: ${name}`, details: [] };
  return { head: `${undoes ? 'Deshecho un cambio' : 'Cambio'} en ${name}, que se repite`, details: n.details() };
}

export function tell(c: Change, cast: Cast): Story {
  const fresh = c.type === 'expense.create' || c.type === 'repeat.run', n = narrator(c.edits, fresh && cast.expense ? { ...cast, expense: { ...cast.expense, exchange: null } } : cast), name = quote(c.title), flip = c.edits.find((e) => e.path[0] === 'deleted');
  if (c.batch) {
    const n = c.batch.length, what = `${n} ${n === 1 ? 'gasto' : 'gastos'}`, came = c.edits.filter((e) => e.path.length === 2 && e.path[0] === 'members').map((e) => (e.after as Member).name), add = came.length ? [`${some(came, 'Persona nueva', 'Personas nuevas')}: ${listed.format(came)}`] : [];
    return { head: !c.undoes ? `${n === 1 ? 'Importado' : 'Importados'} ${what}` : `${c.edits[0]!.after ? 'Deshecha' : 'Recuperada'} la importación de ${what}`, details: add };
  }
  if (!c.expense && c.edits.length && c.edits.every((e) => e.path[0] === 'repeats')) return repeats(c, n, cast.day);
  if (!c.expense) {
    const added = c.edits.filter((e) => e.path[0] === 'members' && e.path.length === 2 && e.before === null).map((e) => (e.after as Member).name);
    if (c.edits.length === 1 && c.edits[0]!.path[0] === 'archived') return { head: c.edits[0]!.after ? 'Grupo archivado' : 'Grupo abierto de nuevo', details: [] };
    const unit = c.edits.every((e) => e.path[2] === 'unit') ? c.edits : [], names = listed.format(unit.map((e) => n.who(e.path[1]!)));
    if (unit.length > 1 && new Set(unit.map((e) => e.after)).size === 1) return { head: `${names} ${unit[0]!.after ? 'pagan juntos' : 'pagan por separado'}`, details: [] };
    return added.length === c.edits.length ? { head: `${some(added, 'Persona nueva', 'Personas nuevas')}: ${listed.format(added)}`, details: [] } : { head: c.undoes ? 'Deshecho un cambio en el grupo' : 'Cambio en el grupo', details: n.details() };
  }
  if (fresh) {
    const e = created(c.edits), total = Math.max(totalOf(e), e.payers.reduce((a, p) => a + (p.amount ?? 0), 0)), ticket = isTicket(e), payer = n.who(e.payers[0]?.member ?? '');
    if (e.kind === 'transfer') return { head: 'Pago nuevo', details: [`${payer} a ${n.who(e.items[0]?.shares[0]?.member ?? '')}, ${n.cash(total)}`] };
    return { head: `${c.type === 'repeat.run' ? 'Apuntado solo' : ticket ? 'Ticket nuevo' : e.kind === 'income' ? 'Ingreso nuevo' : 'Gasto nuevo'}: ${name}`, details: [`${n.cash(total)}, ${e.kind === 'income' ? 'cobró' : 'pagó'} ${e.payers.length > 1 ? n.payers(e.payers) : payer}`, ...(ticket && e.items.length ? [`${e.items.length} ${some(e.items, 'línea', 'líneas')}`] : [])] };
  }
  if (flip) return { head: `${flip.after ? 'Borrado' : 'Recuperado'}: ${name}`, details: [] };
  if (c.type === 'expense.itemize') return { head: `${name} pasa a ser un ticket`, details: [] };
  if (c.type === 'expense.simplify') return { head: `${name} pasa a tener un solo importe`, details: [] };
  return { head: `${c.undoes ? 'Deshecho un cambio' : 'Cambio'} en ${name}`, details: n.details() };
}

/** El gasto de hoy con la moneda que tenía al hacerse `c`. `later`: los cambios que vinieron después, del más reciente al más antiguo. */
export function atTheTime<T extends Pick<Expense, 'exchange'>>(expense: T, c: Pick<Change, 'expense'>, later: readonly Pick<Change, 'expense' | 'edits'>[]): T {
  const next = later.flatMap((x) => (x.expense === c.expense ? x.edits : [])).filter((e) => e.path[0] === 'exchange').at(-1); return next ? { ...expense, exchange: next.before as Exchange | null } : expense;
}
/** Para elegir al deshacer: lo que otra persona cambió después de `c`. */
export function disputes(c: Change, clashes: readonly Clash[], cast: Cast): Dispute[] {
  const n = narrator(c.edits, cast);
  return clashes.map((x) => ({ what: n.field(x.path)[0], now: n.say(x.path, x.current) || 'ya no está', back: n.say(x.path, c.edits.find((e) => same(e.path, x.path))?.before ?? null) }));
}
/** Los cambios que ya están deshechos. Deshacer lo deshecho los vuelve a poner. `all`: del más reciente al más antiguo. */
export function undone(all: readonly Pick<Change, 'id' | 'undoes'>[]): Set<string> {
  const out = new Set<string>();
  for (const c of all) if (c.undoes && !out.has(c.id)) out.add(c.undoes);
  return out;
}
