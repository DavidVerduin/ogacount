import { expect, test } from '@playwright/test';
import { bigText, errorsOf, fits, shot } from './helpers';
import { call, newGroup, uid } from './scene';

test('una llave se crea, se enseña una vez, sirve y al anularla deja de servir', async ({ page, playwright, baseURL }, info) => {
  const errors = errorsOf(page), g = await newGroup(page); await page.goto('/cuenta'); await page.getByRole('link', { name: 'Otras aplicaciones' }).click(); await expect(page.getByRole('heading', { name: 'Avisos' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Crear una llave' }).click(); await page.getByLabel('Para qué es').fill('Hoja de gastos'); await page.getByLabel(/También puede apuntar/).check(); await shot(page, info, 'T15-nueva'); await page.getByRole('button', { name: 'Crear', exact: true }).click(); const key = (await page.locator('.key').textContent())!; expect(key).toMatch(/^ogc_[\w-]{44}$/);
  const robot = await playwright.request.newContext({ baseURL: baseURL!, extraHTTPHeaders: { authorization: `Bearer ${key}` } }); await call(robot, 'post', `/groups/${g.id}/commands`, { id: uid(), type: 'expense.create', expense: { id: uid(), title: 'Del programa', date: '2026-12-20', payers: [{ member: 'ana', amount: null }], items: [{ id: uid(), name: '', amount: 900 }] } });
  await page.getByRole('button', { name: 'Ya la tengo' }).click(); await expect(page.getByText(key)).toHaveCount(0); await page.reload(); await expect(page.getByText('Lee y escribe. Última vez: hoy')).toBeVisible(); await expect(page.getByText(key)).toHaveCount(0);
  await page.getByRole('button', { name: 'Anular Hoja de gastos' }).click(); await expect(page.getByText('La aplicación que use «Hoja de gastos» dejará de entrar ahora mismo.')).toBeVisible(); await page.getByRole('button', { name: 'Anular', exact: true }).click(); await expect(page.getByText('Llave anulada')).toBeVisible(); await expect(page.getByText('Lee y escribe')).toHaveCount(0);
  expect((await robot.get(`/api/v1/groups/${g.id}`)).status()).toBe(401); await robot.dispose(); await page.goto(g.url); await expect(page.getByRole('link', { name: /^Del programa/ })).toBeVisible(); expect(errors).toEqual([]);
});
test('se ve a quién se avisa y de qué grupos, y se puede quitar', async ({ page }, info) => {
  const g = await newGroup(page); await call(page.request, 'post', '/keys', { name: 'Calculadora de la oficina', write: false }); await call(page.request, 'put', '/hooks', { name: 'Ogaspendio', url: 'http://ogaspendio.example/aviso', groups: [g.id] }); await page.goto('/cuenta/aplicaciones');
  await expect(page.getByRole('listitem').filter({ hasText: 'Ogaspendio' })).toContainText('Viaje a Lisboa'); await expect(page.getByText('Solo lee. Sin usar todavía')).toBeVisible(); await shot(page, info, 'T15-aplicaciones'); await bigText(page); await fits(page, 'aplicaciones');
  await page.getByRole('button', { name: 'Dejar de avisar a Ogaspendio' }).click(); await expect(page.getByText('Ya no se le avisa')).toBeVisible(); await expect(page.getByRole('heading', { name: 'Avisos' })).toHaveCount(0); expect((await call(page.request, 'get', '/hooks')).hooks).toEqual([]);
});
