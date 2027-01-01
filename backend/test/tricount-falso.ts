/** Un Tricount inventado, con la misma forma que el de verdad. Ningún dato es de nadie. */
import http from 'node:http';

const ID = { ana: '00000000-0000-4000-8000-000000000001', luis: '00000000-0000-4000-8000-000000000002', marta: '00000000-0000-4000-8000-000000000003' };
type Who = keyof typeof ID; type Part = [Who, string, number | null];
const person = (who: Who, name = who[0]!.toUpperCase() + who.slice(1), status = 'ACTIVE') => ({ RegistryMembershipNonUser: { id: 1, uuid: ID[who], alias: { display_name: name, pointer: { type: 'UUID', value: ID[who], name } }, status, setting: null } });
let n = 0;
/** Un apunte. Cada parte: quién, cuánto y, si va por partes, cuántas. */
export const spend = (description: string, by: Who, value: string, parts: Part[], x: Record<string, unknown> = {}) => ({ RegistryEntry: {
  id: ++n, uuid: `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`, created: '2026-12-20 10:00:00.000000', updated: '2026-12-20 10:00:00.000000', date: '2026-12-20 02:00:00.000000', description, type: 'MANUAL', type_transaction: 'NORMAL', status: 'ACTIVE',
  amount: { currency: 'EUR', value }, amount_local: { currency: 'EUR', value }, exchange_rate: '1', membership_owned: person(by), category: 'UNCATEGORIZED', category_custom: null, attachment: [],
  allocations: parts.map(([who, v, ratio]) => ({ amount: { currency: 'EUR', value: v }, amount_local: { currency: 'EUR', value: v }, membership: person(who), type: ratio === null ? 'AMOUNT' : 'RATIO', share_ratio: ratio })), ...x,
} });
export const registry = (entries: unknown[], x: Record<string, unknown> = {}) => ({ Response: [{ Registry: { id: 7, uuid: 'u', title: 'Casa de la sierra', description: '', currency: 'EUR', emoji: '🏔️', category: 'GENERAL', status: 'READ_WRITE', membership_uuid_active: null, memberships: [person('ana'), person('luis'), person('marta')], all_registry_entry: entries, all_registry_gallery_attachment: [], setting: null, ...x } }], Pagination: {} });
export { ID, person };

/** Los saldos que da: Ana +61,67 €, Luis −19,35 € y Marta −42,32 €. */
export const sierra = () => [
  spend('Alquiler', 'ana', '-100.00', [['ana', '-33.33', 1], ['luis', '-33.33', 1], ['marta', '-33.34', 1]]),
  spend('Compra', 'luis', '-45.97', [['ana', '-10.00', null], ['luis', '-11.99', 1], ['marta', '-23.98', 2]], { date: '2026-12-21 19:30:00.000000', category: 'GROCERIES' }),
  spend('Fianza', 'ana', '-0', [['ana', '0', 1], ['luis', '0', 1]], { status: 'DELETED' }),
  spend('Devolución', 'luis', '30.00', [['ana', '10.00', 1], ['luis', '10.00', 1], ['marta', '10.00', 1]], { type_transaction: 'INCOME', date: '2026-12-22 00:00:00.000000' }),
  spend('', 'marta', '5.00', [['ana', '5.00', null], ['marta', '0', null]], { type_transaction: 'BALANCE', date: '2026-12-23 00:00:00.000000' }),
];
const later = () => spend('Leña', 'marta', '-18.00', [['ana', '-6.00', 1], ['luis', '-6.00', 1], ['marta', '-6.00', 1]], { uuid: '20000000-0000-4000-8000-000000000001', date: '2026-12-24 00:00:00.000000' });

/** A cuánto están las monedas, con la forma de Frankfurter. */
export const CAMBIO = Object.entries({ JPY: 172.11, USD: 1.0585, GBP: 0.833, MAD: 10.5 }).map(([quote, rate]) => ({ date: '2026-12-27', base: 'EUR', quote, rate }));

/** Hace de puerta para las pruebas del navegador: cada código es un caso. Con `tCrece…`, la segunda vez que se mira hay un gasto más. */
if (import.meta.main) {
  const asked = new Map<string, number>(), house = sierra();
  http.createServer((req, res) => {
    const code = (req.url ?? '').split('/').at(-1)!, times = (asked.get(code) ?? 0) + 1; asked.set(code, times);
    const say = (status: number, body: unknown) => void res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    if (req.url!.startsWith('/cambio/')) say(200, CAMBIO); else if (code.startsWith('tRoto')) say(502, {}); else if (code.startsWith('tNada')) say(200, { Response: [] }); else say(200, registry(code.startsWith('tCrece') && times > 1 ? [...house, later()] : house));
  }).listen(Number(process.env['PORT'] ?? 4711));
}
