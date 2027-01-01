import { expect, Page, test } from '@playwright/test';
import { IDS, PLACES, Step, TourId, TOURS } from '../src/app/tour/steps';
import { errorsOf, shot } from './helpers';
import { call, CLAVE, enter, newGroup, stranger, uid } from './scene';

type G = Awaited<ReturnType<typeof newGroup>>;
const card = (p: Page) => p.locator('tour-view .card'), press = (p: Page, name: string) => card(p).getByRole('button', { name, exact: true }).click(), next = (p: Page) => card(p).getByRole('button', { name: /^(Siguiente|Saltar|Terminar)$/ }).click(), inside = (p: Page) => expect(p.getByRole('link', { name: 'Ajustes del grupo' })).toBeVisible();
/** Da tiempo a que saliera, si fuera a salir. */
const never = async (p: Page) => { await p.locator('ui-topbar').waitFor(); await p.waitForTimeout(1000); await expect(card(p)).toHaveCount(0); };
/** La tarjeta entera en pantalla y sin tapar lo que señala. */
async function fits(p: Page, title: string, over = false) {
  await expect(card(p).getByRole('heading', { name: title, exact: true })).toBeVisible(); await p.waitForTimeout(400);
  const c = (await card(p).boundingBox())!, v = p.viewportSize()!; for (const [name, ok] of [['izquierda', c.x >= 0], ['arriba', c.y >= 0], ['derecha', c.x + c.width <= v.width], ['abajo', c.y + c.height <= v.height]] as const) expect(ok, `«${title}» se sale por ${name}`).toBe(true);
  const hole = p.locator('tour-view .hole'), h = (await hole.count()) ? await hole.boundingBox() : null; if (h && !over) expect(Math.min(c.x + c.width, h.x + h.width) - Math.max(c.x, h.x) > 1 && Math.min(c.y + c.height, h.y + h.height) - Math.max(c.y, h.y) > 1, `la tarjeta tapa «${title}»`).toBe(false);
}
/** Un ticket a medias y un gasto normal, para que haya de todo que enseñar. */
async function fill(g: G) {
  const e = uid('t'), body = { date: '2026-12-20', payers: [{ member: 'ana', amount: null }] };
  await g.order({ type: 'expense.create', expense: { ...body, id: uid('e'), title: 'Hotel', items: [{ id: uid('l'), name: '', amount: 24_000 }] } });
  await g.order({ type: 'expense.create', expense: { ...body, id: e, title: 'Cena', items: [['Vino', 1800], ['Agua', 300], ['Pan', 150]].map(([name, amount], i) => ({ id: `${e}-${i}`, name, amount, shares: [] })) } }); return e;
}
const at = (g: G, ticket: string): Record<TourId, string> => ({ grupo: g.url, gasto: `${g.url}/gasto/nuevo`, ticket: `${g.url}/ticket/${ticket}`, saldos: `${g.url}/saldos`, ajustes: `${g.url}/ajustes` });
const practice: Partial<Record<TourId, (p: Page) => Promise<void>>> = {
  gasto: async (p) => { await p.getByRole('button', { name: '7', exact: true }).click(); await p.getByRole('button', { name: '5', exact: true }).click(); await expect(p.getByLabel('Importe', { exact: true })).toContainText('75'); },
  ticket: async (p) => { const l = p.getByRole('button', { name: /^Vino/ }); await l.click(); await expect(l).toHaveAttribute('aria-pressed', 'true'); await expect(p.locator('page-ticket footer')).toContainText('18,00'); },
};
/** Con gastos no hace falta invitar desde aquí: ese paso es de los grupos vacíos. */
const steps = (id: TourId) => TOURS[id].slice(1).filter((s: Step) => id !== 'grupo' || s.title !== 'Invita a los demás');

for (const id of IDS) test(`tutorial de «${PLACES[id]}»: se ofrece una vez, se recorre entero, no guarda nada y no vuelve en otro dispositivo`, async ({ page, browser }, info) => {
  const errors = errorsOf(page), g = await newGroup(page, undefined, undefined, true), t = await fill(g), url = at(g, t), before = await call(page.request, 'get', `/groups/${g.id}`); await page.goto(url[id]);
  await fits(page, TOURS[id][0]!.title); await shot(page, info, `T29-${id}-0`); await press(page, 'Enséñame');
  for (const [i, s] of steps(id).entries()) {
    await fits(page, s.title); await expect(card(page).getByText(`${i + 1} de ${steps(id).length}`)).toBeVisible(); await expect(page.locator('tour-view .hole')).toHaveCount(s.at ? 1 : 0); if (!i || s.goal) await shot(page, info, `T29-${id}-${i + 1}`);
    if (s.goal) { await practice[id]!(page); await expect(card(page).getByText(s.done!)).toBeVisible(); await expect(card(page).getByRole('heading')).not.toHaveText(s.title, { timeout: 8_000 }); continue; } // avanza solo
    await next(page);
  }
  await expect(card(page)).toHaveCount(0); if (id === 'gasto') await expect(page.getByLabel('Importe', { exact: true })).toContainText('0'); if (id === 'ticket') await expect(page.getByRole('button', { name: /^Vino/ })).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('borrador.grupo')))).toEqual([]); await page.reload(); await never(page); await expect(page.getByText('Sigues donde lo dejaste')).toHaveCount(0); expect(await call(page.request, 'get', `/groups/${g.id}`), 'practicar no guarda nada').toEqual(before);
  const other = await stranger(browser, true), { username } = (await call(page.request, 'get', '/session')).user; await call(other.request, 'post', '/session', { username, password: CLAVE }); await other.goto(url[id]); await never(other);
  const more = id === 'grupo' ? 'saldos' : 'grupo'; await other.goto(url[more]); await expect(card(other).getByRole('heading'), 'el de otra pantalla sí se ofrece').toHaveText(TOURS[more][0]!.title); expect(errors).toEqual([]);
});

test('en un grupo vacío enseña a invitar y no habla de lo que aún no hay', async ({ page }) => {
  const g = await newGroup(page, undefined, undefined, true); await page.goto(g.url); await press(page, 'Enséñame');
  for (const t of ['Apunta lo que pagues', 'Invita a los demás', 'Todo se puede deshacer', 'Ajustes del grupo']) { await fits(page, t); await next(page); } await expect(card(page)).toHaveCount(0); await page.goto(`${g.url}/saldos`); await never(page);
});

test('sin cuenta se ofrece al entrar en el grupo, se recuerda en el dispositivo y pasa a la cuenta al crearla', async ({ page, browser }) => {
  const g = await newGroup(page), t = await fill(g), p = await stranger(browser, true), url = at(g, t), errors = errorsOf(p); await enter(p, g, 'Luis'); await expect(card(p)).toContainText(TOURS.grupo[0]!.title); await press(p, 'Ahora no'); await expect(card(p)).toHaveCount(0); await p.reload(); await never(p);
  await p.getByRole('link', { name: 'Ajustes del grupo' }).click(); await expect(card(p)).toContainText(TOURS.ajustes[0]!.title); await press(p, 'No ofrecer más tutoriales'); for (const u of [url.ajustes, url.saldos, url.ticket, url.gasto]) { await p.goto(u); await never(p); }
  await call(p.request, 'post', '/accounts', { username: uid('u').slice(0, 12), displayName: 'Luis', password: CLAVE }); await p.goto(g.url); await expect.poll(async () => ((await call(p.request, 'get', '/session')).user.prefs.tours ?? []).length).toBe(IDS.length); expect(errors).toEqual([]);
});

test('se repite desde los ajustes del grupo, y mientras tanto lo de detrás no se toca', async ({ page }, info) => {
  const g = await newGroup(page), t = await fill(g), url = at(g, t), again = (n: string) => page.getByRole('button', { name: n, exact: true }).click(); await page.goto(url.ajustes); await never(page); await page.getByRole('heading', { name: 'Tutoriales' }).scrollIntoViewIfNeeded(); await shot(page, info, 'T29-repetir'); await again('Ajustes del grupo'); await fits(page, 'Reparto habitual');
  expect(await page.evaluate(() => { document.querySelector<HTMLElement>('[data-tour=hoja]')!.focus(); return document.activeElement?.closest('page-group-settings') ?? null; })).toBeNull(); await press(page, 'Siguiente'); await fits(page, 'Personas'); await press(page, 'Atrás'); await fits(page, 'Reparto habitual'); await page.keyboard.press('Escape'); await expect(card(page)).toHaveCount(0);
  for (const id of ['grupo', 'gasto', 'ticket', 'saldos'] as const) { await page.goto(url.ajustes); await again(PLACES[id]); await expect(page).toHaveURL(url[id]); await fits(page, steps(id)[0]!.title); if (id === 'saldos') expect(await page.evaluate(() => (window as any).ogaBack()), 'el «atrás» de Android').toBe('hecho'); else await press(page, 'Cerrar el tutorial'); await expect(card(page)).toHaveCount(0); await expect(page).toHaveURL(url[id]); }
});

test('no interrumpe, no sale al modificar, no pisa lo que estaba a medias ni cuenta en la medición de uso', async ({ page }) => {
  const g = await newGroup(page, undefined, undefined, true), t = await fill(g), url = at(g, t), amount = page.getByLabel('Importe', { exact: true }), drafts = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('ogacount.uso.borrador.')).length);
  await page.goto(url.gasto); await page.getByRole('button', { name: '4', exact: true }).click(); await page.waitForTimeout(1200); await expect(card(page), 'ya había empezado').toHaveCount(0); await page.getByRole('button', { name: '2', exact: true }).click(); await expect(amount).toContainText('42');
  await page.goto(url.ajustes); await press(page, 'Ahora no'); await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('ogacount.uso.')) localStorage.removeItem(k); }); await page.getByRole('button', { name: 'Añadir gasto', exact: true }).click(); await fits(page, 'Escribe el importe'); expect(await drafts()).toBe(0); await page.keyboard.press('9'); await expect(amount).toContainText('429'); await next(page); await page.keyboard.press('8'); await page.waitForTimeout(200); await expect(amount, 'fuera de la práctica el teclado no escribe').toContainText('429'); await page.keyboard.press('Escape'); await expect(amount).toContainText('42'); await expect(amount).not.toContainText('429'); await expect.poll(drafts).toBe(1);
  await page.reload(); await expect(page.getByText('Sigues donde lo dejaste.')).toBeVisible(); await expect(amount).toContainText('42'); await page.goto(g.url); await press(page, 'Ahora no'); await page.getByRole('link', { name: /Hotel/ }).click(); await expect(page.getByRole('button', { name: 'Guardar cambios' })).toBeVisible(); await never(page);
});

test('un grupo archivado no tiene tutoriales', async ({ page }) => {
  const g = await newGroup(page, undefined, undefined, true); await fill(g); await g.order({ type: 'group.edit', changes: { archived: true } }); for (const u of [g.url, `${g.url}/ajustes`, `${g.url}/saldos`]) { await page.goto(u); await never(page); } await expect(page.getByRole('heading', { name: 'Tutoriales' })).toHaveCount(0);
});

test('cabe en un móvil pequeño', async ({ page }, info) => {
  test.skip(info.project.name === 'pc'); const g = await newGroup(page), t = await fill(g), url = at(g, t); await page.setViewportSize({ width: 320, height: 568 });
  for (const id of IDS) { await page.goto(url.ajustes); await page.getByRole('button', { name: PLACES[id], exact: true }).click(); for (const s of steps(id)) { await fits(page, s.title, true); await next(page); } await expect(card(page)).toHaveCount(0); }
});
