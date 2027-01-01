/** Tricount: lo que se le pide, cómo se entiende y qué pasa cuando cambia. Nada de esto sale a internet. */
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';
import { OutsideError } from '../../core/application/errors.ts';
import { listener } from '../src/adapters/http/listener.ts';
import { CODE, readerDoor, tricountReader } from '../src/adapters/tricount/reader.ts';
import { cents, parse, tricountSource } from '../src/adapters/tricount/source.ts';
import { start } from './helpers.ts';
import { ID, person, registry, sierra, spend } from './tricount-falso.ts';

const CODIGO = 'tAbCdEf123456', LINK = `https://tricount.com/${CODIGO}`, G = 'grupo-importado-0000001', A = '/api/v1';
const json = (status: number, body: unknown) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
const session = (n = 1) => ({ Response: [{ Id: { id: 1 } }, { Token: { token: `llave-${n}` } }, { UserPerson: { id: 70 + n } }] });
/** Un `fetch` de mentira que apunta lo que se le pide. */
function outside(answer: (url: string, n: number) => Response) { const asked: { url: string; method: string; headers: Record<string, string>; body: any }[] = []; return { asked, ask: (async (url: string, o: RequestInit) => { asked.push({ url, method: o.method!, headers: o.headers as Record<string, string>, body: o.body ? JSON.parse(o.body as string) : null }); return answer(url, asked.length); }) as unknown as typeof fetch }; }
async function serve(t: TestContext, app: http.RequestListener) { const s = listener(app); await new Promise<void>((r) => s.listen(0, '127.0.0.1', r)); t.after(() => { s.closeAllConnections(); s.close(); }); return `http://127.0.0.1:${(s.address() as AddressInfo).port}`; }
const quiet = () => { const lines: string[] = []; return { lines, error: (...a: unknown[]) => void lines.push(a.join(' ')) }; };

test('entra una vez, lee, y solo usa dos direcciones: ninguna cambia nada', async () => {
  const o = outside((url) => (url.includes('installation') ? json(200, session()) : json(200, registry([])))), read = tricountReader(o.ask); assert.equal((await read(CODIGO)).status, 200); await read(CODIGO);
  assert.deepEqual(o.asked.map((x) => `${x.method} ${x.url}`), ['POST https://api.tricount.bunq.com/v1/session-registry-installation', ...Array(2).fill(`GET https://api.tricount.bunq.com/v1/user/71/registry?public_identifier_token=${CODIGO}`)]);
  assert.match(o.asked[0]!.body.client_public_key, /^-----BEGIN RSA PUBLIC KEY/); assert.deepEqual(Object.keys(o.asked[0]!.body).sort(), ['app_installation_uuid', 'client_public_key', 'device_description'], 'no dice quién pregunta'); assert.equal(o.asked[1]!.headers['X-Bunq-Client-Authentication'], 'llave-1'); assert.notEqual(o.asked[1]!.headers['X-Bunq-Client-Request-Id'], o.asked[2]!.headers['X-Bunq-Client-Request-Id']);
});
test('si la sesión ha caducado entra otra vez, y si sigue sin dejar, lo dice', async () => {
  let n = 0; const o = outside((url) => (url.includes('installation') ? json(200, session(++n)) : url.includes('/71/') ? json(401, '') : json(200, registry([])))); assert.equal((await tricountReader(o.ask)(CODIGO)).status, 200); assert.equal(n, 2);
  const never = outside((url) => (url.includes('installation') ? json(200, session()) : json(403, ''))); assert.equal((await tricountReader(never.ask)(CODIGO)).status, 403); assert.equal(never.asked.length, 4, 'no insiste sin fin');
});
test('si no puede entrar lo vuelve a intentar la próxima vez', async () => {
  for (const first of [json(422, ''), json(200, { Response: [] }), json(200, { Response: [{ Token: { token: 'x' } }] })]) { const o = outside((url, n) => (n === 1 ? first : url.includes('installation') ? json(200, session()) : json(200, registry([])))), read = tricountReader(o.ask); await assert.rejects(read(CODIGO)); assert.equal((await read(CODIGO)).status, 200); }
  const huge = outside((url) => (url.includes('installation') ? json(200, session()) : new Response(new ReadableStream({ pull: (c) => c.enqueue(new Uint8Array(5_000_000)) })))); await assert.rejects(tricountReader(huge.ask)(CODIGO), /demasiado grande/);
});
test('a la puerta solo se le puede pedir un código o el cambio de un día, y en su registro el código no queda', async (t) => {
  const log = quiet(), got: string[] = [], url = await serve(t, readerDoor(async (code) => { got.push(code); if (code === 'tCaido123') throw new Error('sin red'); return code === 'tRaro1234' ? { status: 500, body: 'secreto' } : { status: 200, body: '{"Response":[]}' }; }, async (date) => { got.push(date); if (date === '2026-12-02') throw new Error('sin red'); return { status: date === '2026-12-01' ? 429 : 200, body: '[]' }; }, log));
  for (const [path, method] of [['/', 'GET'], ['/tricount/', 'GET'], ['/tricount/../v1/user', 'GET'], [`/tricount/${CODIGO}?x=1`, 'GET'], [`/tricount/${CODIGO}`, 'POST'], ['/tricount/corto', 'GET'], [`/tricount/${'t'.repeat(60)}`, 'GET'], [`/tricount/${CODIGO}%26a`, 'GET'], ['/cambio/', 'GET'], ['/cambio/hoy', 'GET'], ['/cambio/2026-02-30', 'GET'], ['/cambio/2026-12-30?base=USD', 'GET'], ['/cambio/2026-12-30', 'POST'], [`/cambio/${CODIGO}`, 'GET'], ['/tricount/2026-12-30', 'GET']] as const) assert.equal((await fetch(url + path, { method })).status, 404, path); assert.deepEqual(got, []);
  const ok = await fetch(`${url}/tricount/${CODIGO}`); assert.equal(ok.status, 200); assert.deepEqual(await ok.json(), { Response: [] }); for (const c of ['tRaro1234', 'tCaido123']) { const r = await fetch(`${url}/tricount/${c}`); assert.equal(r.status, 502); assert.equal(await r.text(), '{}'); } assert.equal((await fetch(`${url}/cambio/2026-12-30`)).status, 200); for (const d of ['2026-12-01', '2026-12-02']) assert.equal((await fetch(`${url}/cambio/${d}`)).status, 502); assert.deepEqual(got.slice(3), ['2026-12-30', '2026-12-01', '2026-12-02']); assert.deepEqual(log.lines, ['[tricount] responde 500', '[tricount] sin red', '[cambio] responde 429', '[cambio] sin red']); assert.ok(!CODE.test('nada'));
});

test('reconoce el enlace, también dentro de un mensaje', () => {
  const { ref } = tricountSource('x'); for (const l of [LINK, `tricount.com/${CODIGO}`, `https://www.tricount.com/es/${CODIGO}?a=1`, `Únete a «Casa» en Tricount: ${LINK} 🎉`, `${LINK}/`]) assert.equal(ref(l), CODIGO, l);
  for (const l of ['', 'tricount.com', 'https://tricount.com/es/ayuda', `https://otra.example/${CODIGO}`, `tricount.com/${'t'.repeat(50)}`, 'tricount.com/t-a_b!c%d']) assert.equal(ref(l), null, l);
});
test('los importes se leen sin pasar por decimales', () => {
  for (const [v, c] of [['-25.5', -2550], ['0.29', 29], ['507', 50_700], ['1.10', 110], ['-0.00', 0], ['12.3400', 1234], ['-100', -10_000]] as const) assert.equal(cents(v), c, v); assert.ok(Object.is(cents('-0'), 0)); for (const v of ['1,5', '', '1.005', '1e3', null, '99999999999', 'NaN']) assert.throws(() => cents(v), OutsideError, String(v));
});
test('traduce gastos, ingresos, pagos, partes, categorías y otras monedas', () => {
  const f = parse(registry(sierra()))!; assert.deepEqual([f.title, f.currency, f.members.map((m) => m.name)], ['Casa de la sierra', 'EUR', ['Ana', 'Luis', 'Marta']]);
  assert.deepEqual(f.entries.map((e) => [e.title, e.kind, e.amount, e.date, e.payer === ID.ana ? 'ana' : e.payer === ID.luis ? 'luis' : 'marta', e.shares.map((s) => `${s.amount} ${s.weight}`).join(', '), e.remarks.join(), e.category]), [
    ['Alquiler', 'expense', 10_000, '2026-12-20', 'ana', '3333 1, 3333 1, 3334 1', '', undefined], ['Compra', 'expense', 4597, '2026-12-21', 'luis', '1000 null, 1199 1, 2398 2', '', 'market'], ['Devolución', 'income', 3000, '2026-12-22', 'luis', '1000 1, 1000 1, 1000 1', '', undefined], ['', 'transfer', 500, '2026-12-23', 'marta', '500 1', '', undefined]]);
  const one = (x: Record<string, unknown>, value = '-10.00', parts: Parameters<typeof spend>[3] = [['ana', value, 1]]) => parse(registry([spend('X', 'ana', value, parts, x)]))!.entries; assert.deepEqual(one({ category: 'OTHER', category_custom: 'Café ☕' })[0]!.remarks, ['Categoría: Café ☕']);
  const abroad = (currency: string, value: string, x: Record<string, unknown> = {}) => { const [e] = one({ amount_local: { currency, value }, allocations: [{ amount: { currency: 'EUR', value: '-10.00' }, amount_local: { currency, value }, membership: person('ana'), type: 'AMOUNT' }], ...x }); return [e!.local, e!.remarks]; };
  assert.deepEqual(abroad('USD', '-11.50'), [{ currency: 'USD', amount: 1150, shares: [1150] }, []]); assert.deepEqual(abroad('JPY', '-1721.000000'), [{ currency: 'JPY', amount: 1721, shares: [1721] }, []]); assert.deepEqual(abroad('EUR', '-10.00'), [undefined, []]);
  for (const [currency, value] of [['XAF', '-6559.57'], ['JPY', '-1721.5'], ['USD', '-0.00']] as const) assert.deepEqual(abroad(currency, value), [undefined, [`Importe original: ${value.slice(1).replace('.', ',')} ${currency}`]], 'lo que no se puede guardar como importe se queda en la nota'); assert.deepEqual(abroad('USD', '11.50', { type_transaction: 'BALANCE', amount: { currency: 'EUR', value: '10.00' }, membership_owned: person('luis'), allocations: [{ amount: { currency: 'EUR', value: '10.00' }, membership: person('ana') }] }), [undefined, ['Importe original: 11,50 USD']], 'un pago va en la moneda del grupo');
  assert.equal(one({}, '10.00')[0]!.kind, 'income', 'un gasto al revés es dinero que entra'); assert.equal(one({ type_transaction: 'INCOME' })[0]!.kind, 'expense'); assert.equal(one({ created: 'nada' })[0]!.at, Date.parse('2026-12-20')); assert.deepEqual(one({}, '-3.00', [['ana', '-1.00', 1.5], ['luis', '-2.00', 3]])[0]!.shares.map((s) => s.weight), [null, null], 'unas partes con decimales pasan a importes');
  assert.deepEqual(one({ type_transaction: 'BALANCE' }, '5.00', [['ana', '0', null], ['luis', '2.00', null], ['marta', '3.00', null]]).map((e) => [e.id.length, e.amount, e.shares[0]!.member === ID.luis]), [[36, 200, true], [38, 300, false]], 'un pago a dos son dos pagos'); assert.equal(parse({ Response: [] }), null); assert.equal(parse(registry([], { memberships: [person('ana', 'Ana', 'INACTIVE')] }))!.members[0]!.active, false);
});
test('si Tricount cambia algo, no adivina', () => {
  const e = (x: Record<string, unknown>) => registry([spend('X', 'ana', '-10.00', [['ana', '-10.00', 1]], x)]);
  for (const x of [null, {}, { Response: {} }, { Response: [null] }, registry([], { memberships: null }), registry([], { title: 5 }), registry([], { currency: null }), registry([null]), registry([], { all_registry_entry: 'x' }), e({ type_transaction: 'NUEVO' }), e({ uuid: 'con espacio' }), e({ date: 'ayer' }), e({ amount: null }), e({ allocations: null }), e({ type_transaction: 'BALANCE' }), registry([spend('X', 'ana', '-1', [['ana', '-1', 1]])], { memberships: [person('luis')] })]) assert.throws(() => parse(x), (y) => y instanceof OutsideError && /ha cambiado/.test(y.message), JSON.stringify(x)?.slice(0, 200));
});

/** Un servidor con su puerta, y quien administra ya dentro. */
async function app(t: TestContext, answer: () => { status: number; body: string }) { const s = await start(t, { TRICOUNT_URL: await serve(t, readerDoor(async () => answer(), async () => ({ status: 500, body: '' }), quiet())) }); await s.access.ensureAdmin('admin', 'clave-de-pruebas'); const c = s.client(); await c.post(`${A}/session`, { username: 'admin', password: 'clave-de-pruebas' }); return { s, c }; }
test('de punta a punta: se mira, se importa, se trae lo nuevo y se deshace', async (t) => {
  const list = sierra(), { s, c } = await app(t, () => ({ status: 200, body: JSON.stringify(registry(list)) })), see = await c.post(`${A}/foreign`, { link: LINK }); assert.equal(see.status, 200); assert.deepEqual([see.body.expenses, see.body.transfers, see.body.spent, see.body.members.map((m: any) => m.balance)], [3, 1, 11_597, [6167, -1935, -4232]]);
  const made = await c.post(`${A}/foreign/groups`, { id: G, link: LINK, me: ID.ana, change: 'imp' }); assert.equal(made.status, 201); assert.equal(made.body.imported, true); assert.deepEqual((await c.get(`${A}/groups/${G}/balances`)).body.balances.map((b: any) => b.amount), [6167, -1935, -4232]); assert.ok(!(await c.get(`${A}/groups/${G}`)).raw.includes(CODIGO) && !(await c.get(`${A}/groups/${G}/export`)).raw.includes(CODIGO), 'el código abre el original: no se enseña');
  list.push(spend('Leña', 'marta', '-3.00', [['ana', '-1.00', 1], ['luis', '-1.00', 1], ['marta', '-1.00', 1]])); const more = await c.get(`${A}/groups/${G}/foreign`); assert.deepEqual([more.body.group.id, more.body.expenses, more.body.latest[0].title], [G, 1, 'Leña']); const r = await c.post(`${A}/groups/${G}/foreign`, { id: 'imp2' }); assert.equal(r.body.change.batch.length, 1); assert.equal((await c.post(`${A}/groups/${G}/foreign`, { id: 'imp3' })).status, 422);
  for (const change of ['imp2', 'imp']) assert.equal((await c.post(`${A}/groups/${G}/commands`, { id: `u-${change}`, type: 'change.undo', change })).status, 200); assert.deepEqual((await c.get(`${A}/groups/${G}/balances`)).body.transfers, []); assert.deepEqual((await c.get(`${A}/groups/${G}/history`)).body.changes.map((x: any) => x.id), ['u-imp', 'u-imp2', 'imp2', 'imp']); assert.deepEqual(s.errors, []);
});
test('cuando Tricount falla se dice, sin guardar nada', async (t) => {
  let now = { status: 500, body: '' }; const { s, c } = await app(t, () => now), ask = async () => { const r = await c.post(`${A}/foreign`, { link: LINK }); return [r.status, r.body.error]; };
  assert.deepEqual(await ask(), [502, 'Tricount no contesta o ha dejado de admitir la importación. Prueba dentro de un rato; aquí no se ha cambiado nada']); now = { status: 200, body: '{"Response":[]}' }; assert.deepEqual(await ask(), [404, 'No se encuentra ese grupo. Comprueba que el enlace está entero']); now = { status: 200, body: '{}' }; assert.match((await ask())[1], /ha cambiado/); now = { status: 200, body: 'no es json' }; assert.match((await ask())[1], /no se puede llegar/);
  assert.equal((await c.post(`${A}/foreign/groups`, { id: G, link: LINK, me: ID.ana, change: 'i' })).status, 502); assert.equal((await c.get(`${A}/groups`)).body.groups.length, 0); assert.ok(s.errors.length && !JSON.stringify(s.errors).includes(CODIGO)); assert.equal((await s.client().post(`${A}/foreign`, { link: LINK })).status, 401); await assert.rejects(tricountSource('').read(CODIGO), /no tiene activada/); await assert.rejects(tricountSource('http://127.0.0.1:1').read(CODIGO), /no se puede llegar/);
});
