/** La aplicación de Android, con su parte nativa simulada: habla con el servidor desde fuera de la página, como la de verdad. Lo que solo se ve en un móvil se prueba en `android/pruebas`. */
import { Browser, expect, Page, TestInfo } from '@playwright/test';
import { errorsOf } from './helpers';
import { stranger } from './scene';

/** El servidor de las pruebas, con dos direcciones. La página se abre con otra distinta: lo que dependa de la suya se nota. */
export const HOME = '127.0.0.1:4710', SAME = '127.0.0.2:4710', OTHER = 'otro.local:4500';
export async function phone(browser: Browser, _info: TestInfo, code = 3) {
  const page: Page = await stranger(browser), errors = errorsOf(page), net = { off: false, apk: 0 }; let live: AbortController | undefined;
  /** Otro Ogacount es el mismo con otro arranque. */
  const real = (url: string) => url.replace(OTHER, HOME);
  await page.exposeFunction('androidHttp', async ({ url, method, headers, data }: { url: string; method: string; headers: Record<string, string>; data?: unknown }) => {
    if (net.off || !(url.includes(HOME) || url.includes(SAME) || url.includes(OTHER) || url.includes(':4711'))) return null;
    const r = await fetch(real(url), { method, headers, ...(data === undefined ? {} : { body: JSON.stringify(data) }), redirect: 'manual' }), t = await r.text(); let body: any = t; try { body = JSON.parse(t); } catch { /* no es JSON */ }
    if (url.endsWith('/version') && body.run) body = { apk: net.apk, run: url.includes(OTHER) ? 'otro' : body.run }; return { status: r.status, data: body, headers: Object.fromEntries(r.headers), url };
  });
  await page.exposeFunction('androidLive', async (o: { id: number; url: string; key: string } | null) => {
    live?.abort(); live = undefined; if (!o) return; const mine = (live = new AbortController()), tell = (data?: string) => page.evaluate((x) => (window as any).fire('event', x), { id: o.id, ...(data === undefined ? {} : { data }) }).catch(() => {});
    void (async () => { try { if (net.off) throw 0; const r = await fetch(real(o.url), { headers: { authorization: `Bearer ${o.key}` }, signal: mine.signal }); if (r.status === 200) { let rest = ''; for await (const part of r.body!.pipeThrough(new TextDecoderStream())) { rest += part; for (let i; (i = rest.indexOf('\n\n')) >= 0; rest = rest.slice(i + 2)) await tell(rest.slice(5, i).trim()); } } } catch { /* cortada */ } await tell(); })();
  });
  await page.addInitScript((version) => {
    const w = window as any, listeners: Record<string, (x: unknown) => void> = {}, waiting: Record<string, unknown[]> = {}; w.calls = [];
    const methods: Record<string, Record<string, (o: any) => unknown>> = {
      CapacitorHttp: { request: async (o) => { const r = await w.androidHttp(o); if (!r) throw new Error('no se llega'); return r; } },
      Version: { get: () => ({ code: version }) }, Screen: { bars: () => undefined }, Files: { save: () => ({ saved: true }) }, Link: { share: () => undefined }, Live: { open: (o) => w.androidLive(o), close: () => w.androidLive(null) },
    };
    // El almacén nativo, aparte del de la web: si algo importante se guarda en el que no es, se nota.
    w.OgaShelf = { all: () => JSON.stringify(Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith('nativo:')).map(([k, v]) => [k.slice(7), v]))), set: (k: string, v: string | null) => { if (v === null) localStorage.removeItem(`nativo:${k}`); else localStorage.setItem(`nativo:${k}`, v); return true; } };
    w.fire = (name: string, x: unknown) => { if (listeners[name]) listeners[name](x); else (waiting[name] ??= []).push(x); };
    w.CapacitorCustomPlatform = { name: 'android' };
    w.Capacitor = {
      PluginHeaders: Object.entries(methods).map(([name, m]) => ({ name, methods: [...Object.keys(m).map((x) => ({ name: x, rtype: 'promise' })), { name: 'addListener' }, { name: 'removeListener' }] })),
      nativePromise: async (p: string, m: string, o: unknown) => { if (p !== 'CapacitorHttp') w.calls.push([`${p}.${m}`, o]); return methods[p]![m]!(o); },
      nativeCallback: async (_p: string, m: string, o: { eventName: string }, cb: (x: unknown) => void) => { if (m === 'addListener') { listeners[o.eventName] = cb; for (const x of waiting[o.eventName]?.splice(0) ?? []) cb(x); } return '1'; },
    };
  }, code);
  await page.goto('/');
  return {
    page, errors, net,
    /** Lo último que la interfaz pidió a esa función nativa. */ last: (name: string) => page.evaluate((n) => (window as any).calls.filter((c: unknown[]) => c[0] === n).at(-1)?.[1], name),
    /** Pulsa «atrás» como lo hace Android. */ back: async () => { const r = await page.evaluate(() => (window as any).ogaBack()); if (r === 'atras') await page.goBack(); return r as string; },
    /** Otra aplicación abre o comparte un enlace con esta. */ give: (text: string) => page.evaluate((t) => (window as any).fire('open', { text: t }), text),
    access: () => page.evaluate(() => JSON.parse(localStorage.getItem('nativo:ogacount.acceso') ?? 'null')) as Promise<{ server: string; key: string } | null>,
    enter: async (username: string, password: string, server = HOME) => { if (!/entrar/.test(page.url())) await page.getByRole('link', { name: 'Entrar con mi cuenta' }).click(); await page.getByLabel('Dirección de tu servidor').fill(server); await page.getByLabel(/^Usuario/).fill(username); await page.getByLabel(/^Contraseña/).fill(password); await page.getByRole('button', { name: 'Entrar', exact: true }).click(); },
  };
}
export const inside = (p: Page) => expect(p.getByRole('link', { name: 'Ajustes del grupo' })).toBeVisible();
