import AxeBuilder from '@axe-core/playwright';
import { expect, Locator, Page, test, TestInfo } from '@playwright/test';

/** Captura para revisar y para el PR. Comprueba además que nada se sale por los lados y que no hay fallos de accesibilidad. */
export async function shot(page: Page, info: TestInfo, name: string) {
  await fits(page, name);
  await page.screenshot({ path: `test-results/shots/${name}-${info.project.name}.png` });
  await a11y(page, name);
}
export async function fits(page: Page, name = '') {
  const out = await page.evaluate(() => (document.documentElement.scrollWidth <= innerWidth ? [] : [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 0.5).map((e) => `${e.tagName.toLowerCase()}.${e.getAttribute('class') ?? ''} «${(e.textContent ?? '').trim().slice(0, 25)}» +${Math.round(e.getBoundingClientRect().right - innerWidth)}`).concat('la página es más ancha que la pantalla')));
  expect(out, `desbordamiento horizontal en ${name}`).toEqual([]);
}
/** Reglas WCAG 2.2 AA que se pueden comprobar de forma automática, y tamaño mínimo de lo que se toca. */
export async function a11y(page: Page, name = '') {
  await page.locator('main').first().waitFor(); // con la pantalla aún sin dibujar, mediría una página vacía
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((x) => `${x.target} ${x.any[0]?.message ?? ''}`).join(' | ')}`), `accesibilidad en ${name}`).toEqual([]);
  const small = await page.locator('button:visible, a.btn:visible, input:visible:not([type=checkbox]):not([type=radio]), select:visible').evaluateAll((l) => l.map((e) => { const b = e.getBoundingClientRect(); return { h: Math.round(b.height), w: Math.round(b.width), t: (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 30) }; }).filter((b) => b.h < 44 || b.w < 44));
  expect(small, `objetivos táctiles de menos de 44 px en ${name}`).toEqual([]);
}
/** Texto al doble, como quien lo amplía en su navegador. */
export async function bigText(page: Page) { await page.addStyleTag({ content: 'html{font-size:200%!important}' }); }
/** Fallos de consola de la página. */
export function errorsOf(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|WebKit encountered an internal error/.test(m.text())) errors.push(m.text()); });
  return errors;
}
/** Toca un campo y escribe, como una persona: `fill` no pasa por el toque. */
export async function retype(l: Locator, text: string) { await (test.info().project.use.hasTouch ? l.tap() : l.click()); await l.page().keyboard.type(text); }
