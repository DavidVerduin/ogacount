import { APIRequestContext, Browser, expect, Page, test } from '@playwright/test';

const CLAVE = 'clave-de-pruebas';
export const uid = (p = '') => p + [...crypto.getRandomValues(new Uint8Array(12))].map((x) => x.toString(16).padStart(2, '0')).join('');
/** Llamada a la API con la sesión de la página. Falla si el servidor la rechaza. */
export async function call<T = any>(r: APIRequestContext, method: 'get' | 'post' | 'put' | 'patch' | 'delete', url: string, data?: unknown): Promise<T> {
  const x = await r[method](`/api/v1${url}`, data === undefined ? {} : { data }); expect(x.ok(), `${method} ${url}: ${await x.text()}`).toBeTruthy(); return x.json();
}
export const asAdmin = (page: Page) => call(page.request, 'post', '/session', { username: 'admin', password: CLAVE });
/** Entra como administrador y crea un grupo. Los participantes se identifican por su nombre en minúsculas. */
export async function newGroup(page: Page, name = 'Viaje a Lisboa', people: Record<string, number> = { Ana: 1, Luis: 1, Marta: 1 }) {
  await asAdmin(page); const id = uid('grupo-'), members = Object.entries(people).map(([n, weight]) => ({ id: n.toLowerCase(), name: n, weight }));
  await call(page.request, 'post', '/groups', { id, name, members, me: members[0]!.id });
  return { id, url: `/g/${id}`, password: (await call(page.request, 'get', `/groups/${id}/invitation`)).password as string, order: (o: object) => call(page.request, 'post', `/groups/${id}/commands`, { id: uid(), ...o }) };
}
/** Otro navegador, sin sesión y con el mismo tamaño de pantalla que el proyecto. */
export async function stranger(browser: Browser) {
  const { viewport, hasTouch, isMobile, locale, timezoneId, baseURL } = test.info().project.use, p = await (await browser.newContext({ viewport, hasTouch, isMobile, locale, timezoneId, baseURL })).newPage();
  await p.goto('/'); expect(await p.evaluate(() => innerWidth), 'mismo ancho que el proyecto').toBe(viewport!.width); return p;
}
export async function enter(p: Page, g: { url: string; password: string }, who: string) { await p.goto(g.url); await p.getByLabel(/Contraseña/).fill(g.password); await p.getByRole('button', { name: 'Entrar' }).click(); await p.getByRole('button', { name: who, exact: true }).click(); }
/** Está dentro del grupo y el servidor sabe que es esa persona. */
export async function isMember(p: Page, g: { id: string }, who: string) {
  await expect(p.getByRole('link', { name: 'Ajustes del grupo' })).toBeVisible(); const l = await call(p.request, 'get', `/groups/${g.id}/me`);
  expect(l.members.find((m: any) => m.id === l.me)?.name).toBe(who);
}
export { CLAVE };
