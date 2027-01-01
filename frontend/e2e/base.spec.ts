import { readdirSync, readFileSync } from 'node:fs';
import { expect, Page, test } from '@playwright/test';
import { THEMES } from '../src/app/core/themes';
import { a11y, bigText, errorsOf, fits, shot } from './helpers';
import { asUser } from './scene';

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
test('sobre el dibujo del fondo se lee todo, en los seis temas, y no ensancha la página', async ({ page }) => {
  // axe no mide lo que se dibuja con `::after`: se calcula aquí, entre los dos colores que mezcla.
  const light = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i]!, 0);
  const ratio = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m) as [number, number]; return (x + 0.05) / (y + 0.05); };
  for (const t of THEMES) for (const c of ['text', 'muted', 'accent', 'out', 'in', 'warn']) for (const b of ['bg', 'raised']) expect(ratio(t.vars[c]!, t.vars[b]!), `${t.id}: ${c} sobre ${b}`).toBeGreaterThanOrEqual(4.5);
  await page.goto('/'); await page.locator('main').waitFor(); const at = () => page.evaluate(() => { const s = getComputedStyle(document.body, '::after'); return { place: s.position, mask: s.maskImage.startsWith('url('), wide: document.documentElement.scrollWidth - document.documentElement.clientWidth }; }); expect(await at()).toEqual({ place: 'fixed', mask: true, wide: 0 }); await page.setViewportSize({ width: 320, height: 568 }); expect((await at()).wide).toBe(0);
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
  await asUser(page); await page.addInitScript(() => {
    // Escribe antes de que el navegador haga ninguna otra cosa: ni temporizadores ni pintado.
    let done = false;
    new MutationObserver(async () => {
      const i = document.querySelector<HTMLInputElement>('input[name=g]'); if (done || !i) return; done = true;
      for (let n = 0; n < 50; n++) await null; i.value = 'Casa'; i.dispatchEvent(new Event('input', { bubbles: true }));
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto('/'); await page.getByRole('link', { name: 'Crear un grupo' }).click(); await page.getByLabel('Tu nombre').fill('Ana'); await expect(page.getByLabel('Nombre del grupo')).toHaveValue('Casa'); await page.getByRole('button', { name: 'Crear grupo' }).click(); await expect(page.getByRole('heading', { name: 'Casa' })).toBeVisible();
});
