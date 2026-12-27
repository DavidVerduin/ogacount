import { expect, test } from '@playwright/test';
import { THEMES } from '../src/app/core/themes';
import { a11y, bigText, errorsOf, fits, shot } from './helpers';

test('la aplicación abre, usa el núcleo común y no tiene fallos', async ({ page }, info) => {
  const errors = errorsOf(page); await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Ogacount' })).toBeVisible(); await expect(page.getByText(/0,00/)).toBeVisible();
  await shot(page, info, 'T01-inicio'); await bigText(page); await fits(page, 'texto al 200 %');
  await page.goto('/no-existe'); await expect(page).toHaveURL('/'); expect(errors).toEqual([]);
});
test('todos los temas cumplen el contraste AA', async ({ page }) => {
  for (const t of THEMES) {
    await page.addInitScript((id) => localStorage.setItem('ogacount.tema', id), t.id); await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', t.id); await a11y(page, t.id);
  }
});
test('sin elegir nada sigue el modo del sistema', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' }); await page.goto('/'); await expect(page.locator('html')).toHaveAttribute('data-theme', 'noche');
  await page.emulateMedia({ colorScheme: 'light' }); await expect(page.locator('html')).toHaveAttribute('data-theme', 'menta');
});
