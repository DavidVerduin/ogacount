/**
 * Pregunta a cuánto estaban las monedas un día. Va en la puerta, como lo de Tricount. Fuera solo se envía la fecha: se piden todas las monedas y no se dice cuál interesa.
 * Frankfurter reúne lo que publican los bancos centrales. Es gratuito y no pide clave: https://frankfurter.dev
 */
import { capped } from '../system/capped.ts';

const HOST = 'https://api.frankfurter.dev', MAX_BYTES = 500_000, WAIT_MS = 10_000;
export type RatesReader = (date: string) => Promise<{ status: number; body: string }>;
export const ratesReader = (ask: typeof fetch = fetch): RatesReader => async (date) => {
  const r = await ask(`${HOST}/v2/rates?date=${date}&base=EUR`, { redirect: 'error', signal: AbortSignal.timeout(WAIT_MS), headers: { Accept: 'application/json' } });
  return { status: r.status, body: await capped(r, MAX_BYTES) };
};
