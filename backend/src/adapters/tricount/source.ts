/** Puerto `ForeignSource` sobre Tricount. Traduce lo que entrega la puerta; si algo no es como se espera, no adivina. */
import { OutsideError } from '../../../../core/application/errors.ts';
import type { Foreign, ForeignEntry, ForeignSource } from '../../../../core/application/ports.ts';
import type { Category } from '../../../../core/domain/category.ts';
import { isDate } from '../../../../core/domain/dates.ts';
import { CURRENCIES, decimalsOf, isAmount, type Cents } from '../../../../core/domain/money.ts';
import { MAX_WEIGHT } from '../../../../core/domain/split.ts';

type Raw = Record<string, any>;
/** «Otros» no dice nada: mejor lo que sugiera el nombre. */
const CATEGORIES: Record<string, Category> = { TRAVEL: 'travel', ENTERTAINMENT: 'fun', GROCERIES: 'market', HEALTHCARE: 'health', INSURANCE: 'home', RENT_AND_UTILITIES: 'home', FOOD_AND_DRINK: 'eat', SHOPPING: 'shopping', TRANSPORT: 'transport' };
const KINDS = { NORMAL: 'expense', INCOME: 'income', BALANCE: 'transfer' } as const;

const need = <T>(v: T | null | undefined | false, what: string): T => { if (v === null || v === undefined || v === false) throw new OutsideError(`Tricount ha cambiado la forma de dar sus datos y no se puede importar (${what})`); return v; };
/** Cada cosa viene envuelta en un objeto con el nombre de su tipo. */
const inner = (v: unknown, what: string): Raw => need(typeof v === 'object' && v !== null && (Object.values(v)[0] as Raw | undefined), what);
const text = (v: unknown, what: string): string => need(typeof v === 'string' && { v }, what).v;
/** «-25.5» son −2550 céntimos. Sin pasar por decimales, que no son exactos. */
export function cents(v: unknown, decimals = 2): Cents {
  const [, sign, units, rest = ''] = need(/^(-?)(\d+)(?:\.(\d+))?$/.exec(String(v)), 'un importe'), c = Number(units) * 10 ** decimals + Number(rest.slice(0, decimals).padEnd(decimals, '0'));
  need(isAmount(c) && /^0*$/.test(rest.slice(decimals)), 'un importe'); return sign && c ? -c : c;
}

/** Lo que se pagó en otra moneda. Si no se entiende no pasa nada: queda escrito en la nota. */
function original(total: Raw, parts: Raw[]): ForeignEntry['local'] {
  const currency = CURRENCIES.find((c) => c === total['currency']); if (!currency) return undefined;
  try { const read = (v: unknown) => Math.abs(cents(v, decimalsOf(currency))), amount = read(total['value']); return amount ? { currency, amount, shares: parts.map((p) => read(p['amount_local']?.value)) } : undefined; } catch { return undefined; }
}

export function parse(answer: unknown): Foreign | null {
  const list = need(Array.isArray((answer as Raw | null)?.['Response']) && ((answer as Raw)['Response'] as unknown[]), 'la respuesta'); if (!list.length) return null;
  const g = inner(list[0], 'el grupo'), members = need(Array.isArray(g['memberships']) && (g['memberships'] as unknown[]), 'las personas').map((x) => { const m = inner(x, 'una persona'); return { id: text(m['uuid'], 'una persona'), name: text(m['alias']?.display_name, 'un nombre'), active: m['status'] === 'ACTIVE' }; });
  const ids = new Set(members.map((m) => m.id)), member = (x: unknown) => { const id = text(inner(x, 'una persona')['uuid'], 'una persona'); need(ids.has(id), 'una persona que no está en el grupo'); return id; };
  const entries = need(Array.isArray(g['all_registry_entry']) && (g['all_registry_entry'] as unknown[]), 'los gastos').flatMap((x): ForeignEntry[] => {
    const e = inner(x, 'un gasto'); if (e['status'] !== 'ACTIVE') return [];
    const id = text(e['uuid'], 'un gasto'), date = text(e['date'], 'una fecha').slice(0, 10), value = cents(e['amount']?.value); let kind: ForeignEntry['kind'] = need(KINDS[e['type_transaction'] as keyof typeof KINDS], 'el tipo de un gasto');
    need(/^[\w-]{1,50}$/.test(id) && isDate(date), 'un gasto');
    // Allí los gastos van en negativo. Uno en positivo es dinero que entra, y al revés.
    let sign = kind === 'expense' ? -1 : 1; if (sign * value < 0) { need(kind !== 'transfer', 'un pago'); kind = kind === 'expense' ? 'income' : 'expense'; sign = -sign; }
    const shares = need(Array.isArray(e['allocations']) && (e['allocations'] as Raw[]), 'un reparto').map((a) => ({ member: member(a['membership']), amount: sign * cents(a['amount']?.value) + 0, ratio: a['type'] === 'RATIO' ? Number(a['share_ratio']) : null }));
    const whole = shares.every((s) => s.ratio === null || (Number.isSafeInteger(s.ratio) && s.ratio >= 0 && s.ratio <= MAX_WEIGHT)), own = e['category_custom'], category = own || kind === 'transfer' ? undefined : CATEGORIES[e['category']], local = e['amount_local'], foreign = !!local?.currency && local.currency !== e['amount']?.currency, paid = foreign && kind !== 'transfer' ? original(local, e['allocations'] as Raw[]) : undefined, other = foreign && !paid ? `${String(local.value).replace('-', '').replace('.', ',')} ${local.currency}` : '';
    const base = { title: text(e['description'] ?? '', 'un nombre'), remarks: [...(own ? [`Categoría: ${own}`] : []), ...(other ? [`Importe original: ${other}`] : [])], date, at: Date.parse(`${String(e['created']).slice(0, 19).replace(' ', 'T')}Z`) || Date.parse(date), payer: member(e['membership_owned']), category, local: paid };
    if (kind !== 'transfer') return [{ ...base, id, kind, amount: sign * value + 0, shares: shares.map((s) => ({ member: s.member, amount: s.amount, weight: whole ? s.ratio : null })) }];
    // Un pago va de una persona a otra: si allí hay varias que cobran, son varios.
    return shares.filter((s) => s.amount && s.member !== base.payer).map((s, i) => ({ ...base, id: i ? `${id}-${i}` : id, kind, amount: s.amount, shares: [{ member: s.member, amount: s.amount, weight: 1 }] }));
  });
  return { title: text(g['title'], 'el nombre'), currency: text(g['currency'], 'la moneda'), members, entries };
}

/** `url`: dónde escucha la puerta. Vacía: este servidor no importa. */
export function tricountSource(url: string, ask: typeof fetch = fetch): ForeignSource {
  return {
    ref: (link) => /tricount\.com\/(?:[a-z-]{2,5}\/)?(t[A-Za-z0-9]{6,40})(?![A-Za-z0-9])/.exec(link)?.[1] ?? null,
    async read(ref) {
      if (!url) throw new OutsideError('Este servidor no tiene activada la importación de Tricount');
      let r: Response, body: unknown;
      try { r = await ask(`${url}/tricount/${ref}`, { signal: AbortSignal.timeout(90_000) }); body = await r.json(); } catch { throw new OutsideError('Ahora mismo no se puede llegar a Tricount. Prueba dentro de un rato'); }
      if (!r.ok) throw new OutsideError('Tricount no contesta o ha dejado de admitir la importación. Prueba dentro de un rato; aquí no se ha cambiado nada');
      return parse(body);
    },
  };
}
