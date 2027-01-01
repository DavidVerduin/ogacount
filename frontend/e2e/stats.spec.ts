import { expect, Page, test } from '@playwright/test';
import { bigText, errorsOf, fits, shot } from './helpers';
import { asUser, call, newGroup, stranger, uid } from './scene';

type G = Awaited<ReturnType<typeof newGroup>>;
const save = (p: Page) => p.getByRole('button', { name: /^Guardar/ }), category = (p: Page) => p.getByLabel('Categoría'), cat = (p: Page, name: RegExp) => p.getByRole('button', { name });
const spend = async (g: Pick<G, 'order'>, title: string, amount: number, date: string, x: object = {}) => { const id = uid('e'); await g.order({ type: 'expense.create', expense: { id, title, date, payers: [{ member: 'ana', amount: null }], items: [{ id: `${id}-l`, name: '', amount }], ...x } }); return id; };

test('la categoría la pone el nombre; si no acierta se cambia, y se aprende para el siguiente', async ({ page }, info) => {
  const errors = errorsOf(page), g = await newGroup(page); await page.goto(`${g.url}/gasto/nuevo`); await expect(category(page)).toHaveValue(''); await page.getByRole('button', { name: '9', exact: true }).click(); const title = page.getByLabel('Nombre', { exact: true }); await title.fill('Cena'); await expect(category(page)).toHaveValue('eat'); await title.fill('Cosas de Luis'); await expect(category(page)).toHaveValue('other');
  await category(page).selectOption('Compras'); await shot(page, info, 'T19-categoria'); await save(page).click(); await expect(page.getByText('Gasto guardado')).toBeVisible(); const { expenses } = await call(page.request, 'get', `/groups/${g.id}`); expect(expenses[0].category).toBe('shopping');
  await page.goto(`${g.url}/gasto/nuevo`); await title.fill('cosas de luis'); await expect(category(page)).toHaveValue('shopping'); await page.getByLabel('Cada cuánto se repite').selectOption('Cada mes'); await expect(category(page)).toHaveCount(0);
  await page.goto(`${g.url}/gasto/${expenses[0].id}`); await category(page).selectOption('Ocio'); await save(page).click(); await expect(page.getByText('Cambios guardados')).toBeVisible(); await page.getByRole('link', { name: /^Historial/ }).click(); await expect(page.getByText('Categoría: Ocio (antes, Compras)')).toBeVisible(); expect(errors).toEqual([]);
});
test('en qué se va: por categorías, por meses y por personas, y cuadra con los gastos', async ({ page }, info) => {
  const errors = errorsOf(page), g = await newGroup(page, 'Casa de la sierra'); await page.goto(`${g.url}/estadisticas`); await expect(page.getByText('Aún no hay gastos')).toBeVisible();
  const dinner = await spend(g, 'Cena', 6000, '2026-12-20'); await spend(g, 'Mercadona', 4530, '2026-12-19', { payers: [{ member: 'luis', amount: null }] }); await spend(g, 'Cañas', 1500, '2026-11-28'); await spend(g, 'Alquiler', 30_000, '2026-11-01'); await spend(g, 'Vino', 900, '2026-12-21', { items: [{ id: uid('l'), name: 'Vino', amount: 900, shares: [] }] }); await spend(g, 'Pago', 5000, '2026-12-22', { kind: 'transfer', items: [{ id: uid('l'), name: '', amount: 5000, shares: [{ member: 'luis', mode: 'weight', value: 1 }] }] });
  await page.goto(g.url); await page.getByRole('link', { name: 'En qué se va' }).click(); await expect(page.locator('output')).toHaveText(/^429,30\s€$/); await expect(cat(page, /^Casa y facturas/)).toContainText(/70 %\s*300,00\s€/); await expect(cat(page, /^Bares y restaurantes/)).toContainText(/20 %\s*84,00\s€/); await expect(page.getByText(/^9,00\s€ todavía no son de nadie/)).toBeVisible(); await shot(page, info, 'T19-estadisticas');
  await cat(page, /^Bares y restaurantes/).click(); await expect(page.locator('.in li')).toHaveText([/Cena.*60,00/, /Cañas.*15,00/, /Vino.*9,00/]); await cat(page, /^Diciembre de 2026/).click(); await expect(page.locator('output')).toHaveText(/^114,30\s€$/); await expect(page.locator('.in li')).toHaveCount(2); await expect(page.getByLabel('Cuándo')).toHaveValue('2026-12'); await expect(page.locator('.one').filter({ hasText: 'Luis' })).toContainText(/Gastó 35,10\s€\s*Pagó 45,30\s€/);
  await page.getByLabel('De quién').selectOption('Mi parte'); await expect(page.locator('output')).toHaveText(/^35,10\s€$/); await expect(page.getByText('Tu parte · Diciembre de 2026')).toBeVisible(); await shot(page, info, 'T19-mi-parte');
  await page.locator('.in').getByRole('link', { name: /Cena/ }).click(); await expect(page).toHaveURL(new RegExp(dinner)); await page.goBack(); await expect(page.locator('output')).toHaveText(/^35,10\s€$/); await expect(page.locator('.in li')).toHaveCount(1); await bigText(page); await fits(page, 'estadísticas con texto grande'); expect(errors).toEqual([]);
});
test('con cada persona: lo de todos los grupos que se comparten, junto', async ({ page, browser }, info) => {
  const errors = errorsOf(page); await asUser(page); const luis = await stranger(browser); await asUser(luis); const groups: Pick<G, 'order' | 'id'>[] = [];
  for (const [name, currency] of [['Piso', 'EUR'], ['Lisboa', 'EUR'], ['Tokio', 'JPY']]) {
    const id = uid('grupo-'); await call(page.request, 'post', '/groups', { id, name, currency, members: [{ id: 'ana', name: 'Ana' }, { id: 'luis', name: 'Luis' }], me: 'ana' }); groups.push({ id, order: (o) => call(page.request, 'post', `/groups/${id}/commands`, { id: uid(), ...o }) });
    const { password } = await call(page.request, 'get', `/groups/${id}/invitation`); await call(luis.request, 'post', `/groups/${id}/enter`, { password }); await call(luis.request, 'put', `/groups/${id}/me`, { member: 'luis' });
  }
  await page.goto('/'); await expect(page.getByRole('link', { name: /Tokio/ })).toBeVisible(); await expect(page.getByText('Con cada persona')).toHaveCount(0); // sin nada pendiente no hay nada que decir
  await spend(groups[0]!, 'Luz', 5000, '2026-12-20'); await spend(groups[1]!, 'Cena', 2000, '2026-12-20', { payers: [{ member: 'luis', amount: null }] }); await spend(groups[2]!, 'Ramen', 3000, '2026-12-20'); await page.goto('/'); const one = page.locator('summary').filter({ hasText: 'Luis' }); await expect(one).toContainText(/Te debe 15,00\s€\s*Te debe 1500\sJPY/);
  await one.click(); await expect(page.locator('.each li')).toHaveText([/Piso\s*Te debe 25,00\s€/, /Lisboa\s*Le debes 10,00\s€/, /Tokio\s*Te debe 1500\sJPY/]); await shot(page, info, 'T19-personas'); await bigText(page); await fits(page, 'personas con texto grande');
  await luis.goto('/'); await expect(luis.locator('summary').filter({ hasText: 'Ana' })).toContainText(/Le debes 15,00\s€/); await page.locator('.each').getByRole('link', { name: /Lisboa/ }).click(); await expect(page).toHaveURL(new RegExp(`${groups[1]!.id}/saldos`)); expect(errors).toEqual([]);
});
