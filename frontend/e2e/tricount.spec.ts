import { expect, Page, test } from '@playwright/test';
import { bigText, errorsOf, fits, shot } from './helpers';
import { asUser, call, uid } from './scene';

/** Cada código es un caso del Tricount inventado: `backend/test/tricount-falso.ts`. */
const link = (kind = 'tCasa') => `https://tricount.com/${kind}${uid()}`;
const look = async (p: Page, l: string) => { await p.getByLabel('Enlace').fill(l); await p.getByRole('button', { name: 'Ver qué hay' }).click(); };
const standing = (p: Page, who: string) => p.getByRole('listitem').filter({ hasText: who }).locator('ui-standing');

test('con el enlace se ve cómo queda, se elige quién eres y entra todo; se deshace de una vez', async ({ page }, info) => {
  const errors = errorsOf(page); await asUser(page); await page.goto('/nuevo'); await page.getByRole('link', { name: 'Traer de Tricount' }).click(); await shot(page, info, 'T12-enlace'); const l = link(); await look(page, `Únete a mi grupo: ${l}`);
  await expect(page.getByRole('heading', { name: 'Casa de la sierra' })).toBeVisible(); await expect(page.getByText('3 gastos y 1 pago, del 20 dic 2026 al 23 dic 2026.')).toBeVisible(); await expect(standing(page, 'Ana')).toHaveText(/Le deben\s*61,67/); await expect(standing(page, 'Luis')).toHaveText(/Debe\s*19,35/); await expect(standing(page, 'Marta')).toHaveText(/Debe\s*42,32/); expect((await call(page.request, 'get', '/groups')).groups, 'mirar no guarda nada').toEqual([]); await shot(page, info, 'T12-vista');
  await expect(page.getByRole('radio', { name: 'Ana' }), 'se llama como la cuenta').toBeChecked(); await page.getByRole('radio', { name: 'Luis' }).check(); await page.getByRole('button', { name: 'Traer 3 gastos y 1 pago' }).click(); await expect(page.getByRole('link', { name: /^Alquiler/ })).toBeVisible(); await expect(page.getByText('3 gastos y 1 pago de Tricount')).toBeVisible(); await shot(page, info, 'T12-grupo');
  const g = page.url().split('/g/')[1]!; expect((await call(page.request, 'get', `/groups/${g}/balances`)).balances.map((b: any) => b.amount)).toEqual([6167, -1935, -4232]);
  await page.getByRole('link', { name: /Historial/ }).click(); await expect(page.getByText('Importados 4 gastos')).toBeVisible(); await shot(page, info, 'T12-historial'); await page.getByRole('button', { name: /^Deshacer: Importados 4 gastos/ }).click(); await expect(page.getByText('Deshecha la importación de 4 gastos')).toBeVisible(); await page.getByRole('link', { name: 'Volver' }).click(); await expect(page.getByRole('link', { name: /^Alquiler/ })).toHaveCount(0);
  await page.goto('/nuevo/tricount'); await look(page, l); await expect(page.getByRole('heading', { name: 'Este grupo ya lo tienes' })).toBeVisible(); await expect(page.getByText('No hay nada nuevo.')).toBeVisible(); await shot(page, info, 'T12-repetido'); expect(errors).toEqual([]);
});
test('más adelante se traen solo los gastos nuevos, desde los ajustes del grupo', async ({ page }, info) => {
  await asUser(page); const id = uid('grupo-'); await call(page.request, 'post', '/foreign/groups', { id, link: link('tCrece'), me: '00000000-0000-4000-8000-000000000001', change: uid() }); await page.goto(`/g/${id}/ajustes`); await page.getByRole('link', { name: 'Buscar gastos nuevos' }).click();
  await expect(page.getByRole('heading', { name: 'Lo nuevo' })).toBeVisible(); await expect(page.getByText('1 gasto, del 24 dic 2026.')).toBeVisible(); await expect(standing(page, 'Marta')).toHaveText(/Debe\s*30,32/); await shot(page, info, 'T12-nuevo'); await page.getByRole('button', { name: 'Traer 1 gasto' }).click(); await expect(page.getByRole('link', { name: /^Leña/ })).toBeVisible();
  await page.getByRole('button', { name: 'Deshacer' }).click(); await expect(page.getByRole('link', { name: /^Leña/ })).toHaveCount(0); await expect(page.getByRole('link', { name: /^Alquiler/ })).toBeVisible(); await page.goto(`/g/${id}/tricount`); await expect(page.getByRole('heading', { name: 'No hay nada nuevo' })).toBeVisible(); await shot(page, info, 'T12-nada');
});
test('un enlace que no vale o un fallo de Tricount se explican, y se puede seguir', async ({ page }, info) => {
  await asUser(page); await page.goto('/nuevo/tricount'); const says = (t: RegExp) => expect(page.getByRole('alert')).toHaveText(t); await look(page, 'https://otra.example/x'); await says(/no es de un grupo de Tricount/); await look(page, link('tNada')); await says(/No se encuentra ese grupo/); await look(page, link('tRoto')); await says(/Tricount no contesta/); await shot(page, info, 'T12-fallo');
  await page.getByLabel('Enlace').fill(link()); await expect(page.getByRole('alert')).toHaveCount(0); await page.getByRole('button', { name: 'Ver qué hay' }).click(); await expect(page.getByRole('heading', { name: 'Casa de la sierra' })).toBeVisible(); await bigText(page); await fits(page, 'tricount'); await page.goto(`/nuevo/tricount?enlace=${encodeURIComponent(link())}`); await expect(page.getByRole('heading', { name: 'Casa de la sierra' }), 'con el enlace ya puesto').toBeVisible();
});
