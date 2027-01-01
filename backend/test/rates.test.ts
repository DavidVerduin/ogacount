/** A cuánto están las monedas: qué se pregunta fuera y qué se entiende. Nada de esto sale a internet. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OutsideError } from '../../core/application/errors.ts';
import { loadConfig } from '../src/config.ts';
import { ratesReader } from '../src/adapters/rates/reader.ts';
import { rateSource } from '../src/adapters/rates/source.ts';
import { CAMBIO } from './tricount-falso.ts';

const answer = (body: unknown, status = 200) => { const asked: [string, RequestInit][] = []; return { asked, ask: (async (url: string, o: RequestInit) => { asked.push([url, o]); return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }); }) as unknown as typeof fetch }; };
test('fuera solo se dice el día', async () => {
  const o = answer('[]'); assert.deepEqual(await ratesReader(o.ask)('2026-12-27'), { status: 200, body: '[]' }); assert.equal(o.asked.length, 1); const [url, { method, body, headers, redirect }] = o.asked[0]!; assert.equal(url, 'https://api.frankfurter.dev/v2/rates?date=2026-12-27&base=EUR'); assert.deepEqual([method, body, headers, redirect], [undefined, undefined, { Accept: 'application/json' }, 'error']);
  await assert.rejects(ratesReader(answer('x'.repeat(500_001)).ask)('2026-12-27'), /demasiado grande/);
});
test('se queda con lo que entiende, y si no hay nada lo dice', async () => {
  const o = answer([...CAMBIO, null, { base: 'USD', quote: 'ARS', rate: 9 }, { base: 'EUR', quote: 'COP', rate: 0 }, { base: 'EUR', quote: 'PEN', rate: '4' }, { base: 'EUR', quote: 5, rate: 4 }]); assert.deepEqual(await rateSource('http://puerta', o.ask).on('2026-12-27'), { rates: { JPY: 172.11, USD: 1.0585, GBP: 0.833, MAD: 10.5, EUR: 1 } }); assert.equal(o.asked[0]![0], 'http://puerta/cambio/2026-12-27');
  for (const bad of [answer([]), answer({}), answer('no es json'), answer(CAMBIO, 502)]) await assert.rejects(rateSource('http://puerta', bad.ask).on('2026-12-27'), (e) => e instanceof OutsideError && /a mano/.test(e.message)); await assert.rejects(rateSource('').on('2026-12-27'), /no consulta el cambio/); await assert.rejects(rateSource('http://127.0.0.1:1').on('2026-12-27'), OutsideError);
});
test('sin decir otra cosa, el cambio se pide a la misma puerta que lo de Tricount', () => {
  assert.deepEqual([{}, { TRICOUNT_URL: 'http://a' }, { TRICOUNT_URL: 'http://a', RATES_URL: 'http://b' }, { TRICOUNT_URL: 'http://a', RATES_URL: '' }].map((e) => loadConfig(e).ratesUrl), ['', 'http://a', 'http://b', '']);
});
