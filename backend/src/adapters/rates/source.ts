/** Puerto `RateSource`: se lo pide a la puerta y comprueba lo que llega. */
import { OutsideError } from '../../../../core/application/errors.ts';
import type { RateSource } from '../../../../core/application/ports.ts';

const DOWN = 'Ahora mismo no se puede consultar el cambio. Escríbelo a mano';
/** `url`: dónde escucha la puerta. Vacía: este servidor no consulta nada fuera. */
export function rateSource(url: string, ask: typeof fetch = fetch): RateSource {
  return {
    async on(date) {
      if (!url) throw new OutsideError('Este servidor no consulta el cambio. Escríbelo a mano');
      let list: unknown; try { const r = await ask(`${url}/cambio/${date}`, { signal: AbortSignal.timeout(15_000) }); list = r.ok && (await r.json()); } catch { /* se dice abajo */ }
      const rates = Object.fromEntries((Array.isArray(list) ? list : []).flatMap((x) => (x?.base === 'EUR' && typeof x.quote === 'string' && Number.isFinite(x.rate) && x.rate > 0 ? [[x.quote, x.rate as number]] : [])));
      if (!Object.keys(rates).length) throw new OutsideError(DOWN); return { rates: { ...rates, EUR: 1 } };
    },
  };
}
