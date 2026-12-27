import { Browser, expect, Page, test } from '@playwright/test';
import { errorsOf, shot } from './helpers';
import { call, enter, newGroup, stranger, uid } from './scene';

type G = Awaited<ReturnType<typeof newGroup>>;
const line = (p: Page, n: string) => p.getByRole('list', { name: 'Líneas del ticket' }).getByRole('button', { name: new RegExp(`^${n}`) }), mine = (p: Page) => p.getByText(/^Te tocan/), seen = (p: Page) => p.getByText(/también lo está/);
/** Ana y Luis, cada uno en su navegador, con el mismo ticket abierto. */
async function table(page: Page, browser: Browser, lines: [string, number][] = [['Vino', 1800], ['Agua', 300], ['Pan', 150]]) {
  const g = await newGroup(page), luis = await stranger(browser), e = uid('t'); await enter(luis, g, 'Luis'); await luis.getByRole('link', { name: 'Ajustes del grupo' }).waitFor();
  await g.order({ type: 'expense.create', expense: { id: e, title: 'Cena', date: '2026-12-20', payers: [{ member: 'ana', amount: null }], items: lines.map(([name, amount], i) => ({ id: `${e}-${i}`, name, amount, shares: [] })) } });
  for (const p of [page, luis]) await p.goto(`${g.url}/ticket/${e}`); await expect(seen(page)).toHaveText('Luis también lo está mirando'); await expect(seen(luis)).toHaveText('Ana también lo está mirando');
  return { g, e, luis, item: (i: number) => `${e}-${i}`, asLuis: (o: object) => call(luis.request, 'post', `/groups/${g.id}/commands`, { id: uid(), ...o }) };
}
const shares = async (p: Page, g: G, e: string) => (await call(p.request, 'get', `/groups/${g.id}`)).expenses.find((x: any) => x.id === e).items.map((i: any) => i.shares.map((s: any) => s.member).sort().join('+'));

test('dos personas se apuntan a la vez a la misma línea: salen las dos, y cada una ve a la otra en menos de un segundo', async ({ page, browser }, info) => {
  const errors = errorsOf(page), { g, e, luis } = await table(page, browser); await Promise.all([line(page, 'Vino').click(), line(luis, 'Vino').click()]);
  for (const p of [page, luis]) { await expect(line(p, 'Vino')).toHaveAttribute('aria-pressed', 'true'); await expect(mine(p)).toContainText('9,00'); } await expect(line(page, 'Vino')).toContainText('tú y Luis'); await expect(line(luis, 'Vino')).toContainText('Ana y tú'); expect(await shares(page, g, e)).toEqual(['ana+luis', '', '']);
  await line(luis, 'Agua').click(); await expect(line(page, 'Agua')).toContainText('Luis', { timeout: 1000 }); await shot(page, info, 'T08-vivo'); await luis.goto(g.url); await expect(seen(page)).toHaveCount(0); expect(errors).toEqual([]);
});
test('tras un corte de red, o al volver a la aplicación, no falta ni sobra ningún cambio', async ({ page, browser }) => {
  const { g, e, luis, item, asLuis } = await table(page, browser), changes = async (n: number) => { await asLuis({ type: 'item.join', expense: e, item: item(0), member: 'luis' }); await asLuis({ type: 'item.add', expense: e, items: [{ id: `${e}-n${n}`, name: `Postre ${n}`, amount: 500 }] }); await asLuis({ type: 'item.remove', expense: e, item: item(n) }); await asLuis({ type: 'expense.create', expense: { id: `${e}-x${n}`, title: `Taxi ${n}`, date: '2026-12-20', payers: [{ member: 'luis', amount: null }], items: [{ id: `${e}-x${n}l`, name: '', amount: 1000 }] } }); };
  await page.context().setOffline(true); await expect(seen(luis)).toHaveCount(0); await changes(1); await page.waitForTimeout(300); await expect(line(page, 'Agua'), 'sin red sigue lo que había').toBeVisible(); await page.context().setOffline(false);
  await expect(line(page, 'Postre 1')).toBeVisible(); await expect(line(page, 'Agua')).toHaveCount(0); await expect(line(page, 'Vino')).toContainText('Luis'); await expect(seen(luis)).toBeVisible();
  const hide = (hidden: boolean) => page.evaluate((h) => { Object.defineProperty(document, 'hidden', { value: h, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, hidden); await hide(true); await expect(seen(luis), 'en segundo plano no cuenta como que mira').toHaveCount(0); await changes(2); await hide(false); await expect(line(page, 'Postre 2')).toBeVisible(); await expect(line(page, 'Pan')).toHaveCount(0);
  await page.getByRole('link', { name: 'Volver' }).click(); await expect(page.getByRole('link', { name: /Taxi/ })).toHaveCount(2); await luis.getByRole('link', { name: 'Volver' }).click(); const text = (p: Page) => p.locator('ui-expenses ul b').allTextContents(); expect(await text(page)).toEqual(await text(luis)); expect(g.id).toBeTruthy();
});
test('si los avisos no llegan, los cambios se ven igualmente', async ({ page, browser }) => {
  await page.route('**/live*', (r) => r.abort()); const g = await newGroup(page), luis = await stranger(browser); await enter(luis, g, 'Luis'); await page.goto(g.url); await page.getByRole('heading', { name: 'Aún no hay gastos' }).waitFor();
  await call(luis.request, 'post', `/groups/${g.id}/commands`, { id: uid(), type: 'expense.create', expense: { id: uid('e'), title: 'Taxi', date: '2026-12-20', payers: [{ member: 'luis', amount: null }], items: [{ id: uid('l'), name: '', amount: 1000 }] } }); await expect(page.getByRole('link', { name: /Taxi/ })).toBeVisible({ timeout: 15_000 });
});
test('si cambia el precio de una línea en la que pongo un importe fijo, se avisa; si lo cambio yo, no', async ({ page, browser }) => {
  const { g, e, item, asLuis } = await table(page, browser), price = (amount: number) => ({ type: 'expense.edit', expense: e, changes: { items: [{ id: item(0), amount }] } }), notice = page.getByText(/Tú sigues poniendo/); await g.order({ type: 'item.join', expense: e, item: item(0), member: 'ana', mode: 'fixed', value: 1000 }); await expect(mine(page)).toContainText('10,00');
  await asLuis({ type: 'expense.edit', expense: e, changes: { items: [{ id: item(1), amount: 400 }] } }); await expect(line(page, 'Agua')).toContainText('4,00'); await expect(notice).toHaveCount(0); await asLuis(price(2100)); await expect(notice).toHaveText(/^«Vino» ha pasado de 18,00.€ a 21,00.€\. Tú sigues poniendo 10,00.€$/); await expect(notice).toHaveCount(0, { timeout: 12_000 });
  await page.getByRole('button', { name: 'Opciones de Vino' }).click(); await page.locator('dialog[open]').getByLabel('Importe', { exact: true }).fill('25'); await page.locator('dialog[open]').getByRole('button', { name: 'Listo' }).click(); await expect(line(page, 'Vino')).toContainText('25,00'); await expect.poll(async () => (await call(page.request, 'get', `/groups/${g.id}`)).expenses[0].items[0].amount).toBe(2500); await expect(notice).toHaveCount(0);
  await page.getByRole('link', { name: 'Volver' }).click(); await asLuis(price(3000)); await expect(notice).toHaveText(/^Cena: «Vino» ha pasado/);
});
test('los cambios de otros no quitan el foco ni lo que se está escribiendo', async ({ page, browser }) => {
  const { g, e, item, asLuis } = await table(page, browser), box = page.locator('dialog[open]'); await page.getByLabel('Qué es').fill('Tarta de'); await asLuis({ type: 'item.join', expense: e, item: item(0), member: 'luis' }); await expect(line(page, 'Vino')).toContainText('Luis'); await expect(page.getByLabel('Qué es')).toBeFocused(); await expect(page.getByLabel('Qué es')).toHaveValue('Tarta de');
  await page.getByRole('button', { name: 'Opciones de Agua' }).click(); await box.getByLabel('Nombre').fill('Agua con'); await asLuis({ type: 'item.join', expense: e, item: item(1), member: 'luis' }); await expect(page.locator('li', { has: page.getByRole('button', { name: 'Opciones de Agua', includeHidden: true }) })).toContainText('Luis'); await expect(box.getByLabel('Nombre')).toHaveValue('Agua con'); await box.getByRole('button', { name: 'Listo' }).click(); await expect(line(page, 'Agua con')).toContainText('Luis');
  await page.goto(`${g.url}/ajustes`); const f = page.locator('ui-weights'); await f.getByLabel('Por partes').check(); await f.getByLabel(/^Ana/).fill('7'); const news = page.waitForResponse((r) => r.url().includes('since=')); await asLuis({ type: 'item.leave', expense: e, item: item(0), member: 'luis' }); await news; await page.waitForTimeout(100); await expect(f.getByLabel(/^Ana/)).toHaveValue('7');
  await page.goto(`${g.url}/ticket/${e}`); await expect(line(page, 'Vino')).toBeVisible(); await asLuis({ type: 'expense.delete', expense: e }); await expect(page.getByText('«Cena» está borrado')).toBeVisible(); await expect(page).toHaveURL(g.url);
});
test('a quien se le vuelve a pedir la contraseña sale de la pantalla, y al ponerla sigue donde estaba', async ({ page, browser }) => {
  const { g, e, luis } = await table(page, browser); await call(page.request, 'post', `/groups/${g.id}/invitation`, { closeSessions: true }); await line(page, 'Vino').click(); await expect(luis.getByRole('heading', { name: 'Entrar en el grupo' })).toBeVisible(); await expect(luis.getByText('Vino')).toHaveCount(0);
  await luis.getByLabel(/Contraseña/).fill((await call(page.request, 'get', `/groups/${g.id}/invitation`)).password); await luis.getByRole('button', { name: 'Entrar', exact: true }).click(); await expect(luis).toHaveURL(`${g.url}/ticket/${e}`); await expect(line(luis, 'Vino')).toContainText('Ana');
});
test('salir a otro grupo con algo a medio enviar no lo pierde ni lo mezcla', async ({ page, browser }) => {
  const { g, e } = await table(page, browser), h = uid('grupo-'); await call(page.request, 'post', '/groups', { id: h, name: 'Otro', members: [{ id: 'ana', name: 'Ana' }], me: 'ana' }); let hold = true; await page.route('**/commands', async (r) => { while (hold) await new Promise((k) => setTimeout(k, 20)); await r.continue(); });
  await line(page, 'Vino').click(); await line(page, 'Pan').click(); await page.getByRole('link', { name: 'Volver' }).click(); await page.getByRole('link', { name: 'Volver' }).click(); await page.getByRole('link', { name: /Otro/ }).click(); await expect(page.getByRole('heading', { name: 'Otro' })).toBeVisible(); hold = false;
  await expect.poll(() => shares(page, g, e)).toEqual(['ana', '', 'ana']); await expect(page.getByRole('heading', { name: 'Otro' })).toBeVisible(); await expect(page.getByRole('heading', { name: 'Aún no hay gastos' })).toBeVisible(); expect((await call(page.request, 'get', `/groups/${h}`)).group.seq).toBe(0);
});
