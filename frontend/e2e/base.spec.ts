import { readdirSync, readFileSync } from 'node:fs';
import { expect, Page, test } from '@playwright/test';
import { THEMES } from '../src/app/core/themes';
import { a11y, bigText, errorsOf, fits, shot } from './helpers';
import { asAdmin } from './scene';

test('quien llega sin enlace ni cuenta sabe qué hacer', async ({ page }, info) => {
  const errors = errorsOf(page); await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Ogacount' })).toBeVisible(); await expect(page.getByText('no hace falta tener cuenta')).toBeVisible();
  await shot(page, info, 'T04-inicio'); await bigText(page); await fits(page, 'texto al 200 %');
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
/** Deja sin servir el trozo de la pantalla de ajustes mientras `off()` sea cierto. */
const DIST = 'dist/frontend/browser', settings = readdirSync(DIST).find((f) => f.startsWith('chunk-') && readFileSync(`${DIST}/${f}`, 'utf8').includes('page-settings'))!;
const withoutSettings = (page: Page, off: () => boolean) => page.route(`**/${settings}`, (r) => (off() ? r.abort() : r.continue()));
test('con una versión nueva publicada, el enlace abre la página de nuevo en vez de no hacer nada', async ({ page }) => {
  let off = true; await withoutSettings(page, () => off); await page.goto('/'); await page.getByRole('link', { name: 'Colores' }).waitFor(); await page.waitForLoadState('networkidle');
  page.on('request', (r) => { if (r.isNavigationRequest()) off = false; }); await page.getByRole('link', { name: 'Colores' }).click(); await expect(page.getByRole('heading', { name: 'Ajustes' })).toBeVisible(); await expect(page).toHaveURL('/ajustes'); expect(off).toBe(false);
});
test('sin conexión avisa, sigue donde estaba y después funciona', async ({ page }) => {
  let off = true; await withoutSettings(page, () => off); await page.route('**/api/v1/health', (r) => (off ? r.abort() : r.continue())); await page.goto('/'); await page.getByRole('link', { name: 'Colores' }).waitFor(); await page.waitForLoadState('networkidle');
  await page.getByRole('link', { name: 'Colores' }).click(); await expect(page.getByText('Comprueba la conexión')).toBeVisible(); await expect(page.getByRole('heading', { name: 'Ogacount' })).toBeVisible(); off = false; await page.getByRole('link', { name: 'Colores' }).click(); await expect(page.getByRole('heading', { name: 'Ajustes' })).toBeVisible();
});
test('recargar a media carga no deja fallos', async ({ page }) => {
  const errors = errorsOf(page); await page.route(/chunk-.*\.js$/, async (r) => { await new Promise((k) => setTimeout(k, 300)); await r.continue().catch(() => {}); });
  await page.goto('/', { waitUntil: 'commit' }); await page.waitForTimeout(350); await page.reload({ waitUntil: 'commit' }); await expect(page.getByRole('heading', { name: 'Ogacount' })).toBeVisible(); await page.waitForLoadState('networkidle'); expect(errors).toEqual([]);
});
test('lo escrito nada más aparecer un campo no se borra', async ({ page }) => {
  await asAdmin(page); await page.addInitScript(() => {
    // Escribe antes de que el navegador haga ninguna otra cosa: ni temporizadores ni pintado.
    let done = false;
    new MutationObserver(async () => {
      const i = document.querySelector<HTMLInputElement>('input[name=g]'); if (done || !i) return; done = true;
      for (let n = 0; n < 50; n++) await null; i.value = 'Casa'; i.dispatchEvent(new Event('input', { bubbles: true }));
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto('/'); await page.getByRole('link', { name: 'Crear un grupo' }).click(); await page.getByLabel('Tu nombre').fill('Ana'); await expect(page.getByLabel('Nombre del grupo')).toHaveValue('Casa'); await page.getByRole('button', { name: 'Crear grupo' }).click(); await expect(page.getByRole('heading', { name: 'Casa' })).toBeVisible();
});
