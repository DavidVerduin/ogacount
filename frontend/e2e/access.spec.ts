import { expect, test } from '@playwright/test';
import { a11y, bigText, errorsOf, fits, shot } from './helpers';
import { asAdmin, call, CLAVE, enter, isMember, newGroup, stranger, uid } from './scene';

test('quien recibe el enlace entra en tres pasos y el dispositivo lo recuerda', async ({ page, browser }, info) => {
  const g = await newGroup(page), p = await stranger(browser), errors = errorsOf(p); await p.goto(g.url);
  await expect(p.getByRole('heading', { name: 'Entrar en el grupo' })).toBeFocused(); await expect(p.getByText('Lisboa')).toHaveCount(0); await shot(p, info, 'T04-puerta'); const input = p.getByLabel(/Contraseña/);
  await input.fill('no-es-esta'); await p.getByRole('button', { name: 'Entrar' }).click(); await expect(p.getByRole('alert')).toHaveText('El enlace o la contraseña no son correctos');
  await input.fill(` ${g.password.replaceAll('-', '  ').toUpperCase()} `); await p.getByRole('button', { name: 'Entrar' }).click();
  await expect(p.getByRole('heading', { name: '¿Quién eres en «Viaje a Lisboa»?' })).toBeFocused(); await shot(p, info, 'T04-quien'); await p.getByRole('button', { name: 'Luis' }).click(); await isMember(p, g, 'Luis');
  await p.reload(); await isMember(p, g, 'Luis'); expect(new URL(p.url()).pathname).toBe(`/g/${g.id}`); expect(p.url()).not.toMatch(/[?#]/);
  await p.getByRole('link', { name: 'Volver' }).click(); await expect(p.getByRole('link', { name: /Viaje a Lisboa 3 personas/ })).toBeVisible(); await expect(p.getByText('En paz')).toBeVisible(); await shot(p, info, 'T04-grupos'); expect(errors).toEqual([]);
});
test('un nombre ya elegido avisa y deja seguir; quien no está se añade', async ({ page, browser }, info) => {
  const g = await newGroup(page), p = await stranger(browser); await p.goto(g.url); await p.getByLabel(/Contraseña/).fill(g.password); await p.keyboard.press('Enter');
  await p.getByRole('button', { name: 'Ana ya elegido' }).click(); await expect(p.getByRole('alert')).toContainText('Alguien ha elegido ya a Ana'); await shot(p, info, 'T04-ya-elegido'); await p.getByRole('button', { name: 'Soy Ana' }).click(); await isMember(p, g, 'Ana');
  await p.goto(`${g.url}/ajustes`); await p.getByRole('link', { name: 'Cambiar quién soy' }).click(); await p.getByRole('button', { name: 'No estoy en la lista' }).click(); await p.getByLabel('Tu nombre').fill('luis'); await p.getByRole('button', { name: 'Añadirme' }).click(); await expect(p.getByRole('alert')).toContainText('Ya hay alguien que se llama luis');
  await p.getByLabel('Tu nombre').fill('Zoe'); await p.keyboard.press('Enter'); await isMember(p, g, 'Zoe'); expect((await call(page.request, 'get', `/groups/${g.id}`)).group.members.map((m: any) => m.name)).toEqual(['Ana', 'Luis', 'Marta', 'Zoe']);
});
test('un invitado crea su cuenta y sigue siendo la misma persona en otro dispositivo', async ({ page, browser }, info) => {
  const g = await newGroup(page), p = await stranger(browser), user = uid('u').slice(0, 12); await enter(p, g, 'Luis'); await p.goto('/'); await p.getByRole('link', { name: 'Crea una cuenta' }).click();
  await p.getByLabel(/^Usuario/).fill('ñu'); await p.getByLabel(/^Contraseña/).fill(CLAVE); await p.getByRole('button', { name: 'Crear cuenta' }).click(); await expect(p.getByRole('alert')).toContainText('sin acento'); await shot(p, info, 'T04-registro');
  await p.getByLabel(/^Usuario/).fill(user); await p.getByLabel(/^Contraseña/).fill('password123'); await p.getByRole('button', { name: 'Crear cuenta' }).click(); await expect(p.getByRole('alert')).toContainText('primeras que se prueban'); await p.getByLabel(/^Contraseña/).fill(CLAVE);
  await p.getByLabel(/^Usuario/).fill(user); await p.getByRole('button', { name: 'Crear cuenta' }).click(); await expect(p.getByRole('link', { name: 'Crear un grupo' })).toBeVisible();
  const other = await stranger(browser); await other.goto(g.url); await other.getByRole('link', { name: 'entra con ella' }).click(); await other.getByLabel('Usuario').fill(user); await other.getByLabel('Contraseña').fill(CLAVE); await other.keyboard.press('Enter'); await expect(other).toHaveURL(g.url); await isMember(other, g, 'Luis');
});
test('sin grupos ni registro abierto no se puede crear una cuenta, y se explica', async ({ page }) => {
  await page.goto('/entrar?nueva=1'); await expect(page.getByText('El registro está cerrado')).toBeVisible(); await page.getByRole('button', { name: 'Ya tengo cuenta' }).click(); await page.getByLabel('Usuario').fill('nadie'); await page.getByLabel('Contraseña').fill('x'); await page.getByRole('button', { name: 'Entrar' }).click(); await expect(page.getByRole('alert')).toHaveText('Usuario o contraseña incorrectos');
});
test('cuenta y administración', async ({ page, browser }, info) => {
  const g = await newGroup(page), p = await stranger(browser), user = uid('u').slice(0, 12); await enter(p, g, 'Luis'); await call(p.request, 'post', '/accounts', { username: user, displayName: 'Luis Prueba', password: CLAVE });
  await p.goto('/admin'); await expect(p).toHaveURL('/'); await p.getByRole('link', { name: 'Ajustes' }).click(); await p.getByRole('link', { name: 'Mi cuenta' }).click(); await expect(p.getByText(`Usuario: ${user}`)).toBeVisible(); await expect(p.getByRole('link', { name: 'Administración' })).toHaveCount(0); await shot(p, info, 'T04-cuenta');
  await p.getByLabel('Contraseña actual').fill('mala'); await p.getByLabel(/nueva/).fill('otra-clave-1'); await p.getByRole('button', { name: 'Cambiar contraseña' }).click(); await expect(p.getByRole('alert')).toContainText('no es correcta'); await p.getByLabel('Contraseña actual').fill(CLAVE); await p.getByRole('button', { name: 'Cambiar contraseña' }).click(); await expect(p.getByText('Contraseña cambiada')).toBeVisible();
  await asAdmin(page); await page.goto('/admin'); const row = page.getByRole('listitem').filter({ hasText: user }); await expect(row).toBeVisible(); await shot(page, info, 'T04-administracion'); await row.getByRole('button', { name: 'Desactivar' }).click(); await expect(row.getByText('desactivada')).toBeVisible(); await p.goto('/cuenta'); await expect(p).toHaveURL(/\/entrar/);
  await row.getByRole('button', { name: 'Activar' }).click(); await row.getByRole('button', { name: 'Nueva contraseña' }).click(); await row.getByLabel(/nueva para Luis/).fill('puesta-por-admin'); await row.getByRole('button', { name: 'Guardar' }).click(); await expect(page.getByText('Sus sesiones se han cerrado')).toBeVisible(); await call(p.request, 'post', '/session', { username: user, password: 'puesta-por-admin' });
  await p.goto('/cuenta'); await p.getByRole('button', { name: 'Cerrar sesión' }).click(); await expect(p.getByRole('heading', { name: 'Ogacount' })).toBeVisible();
});
test('con contraseña nueva y sesiones cerradas, vuelve a aparecer la puerta', async ({ page, browser }) => {
  const g = await newGroup(page), p = await stranger(browser); await enter(p, g, 'Luis'); await isMember(p, g, 'Luis'); const { password } = await call(page.request, 'post', `/groups/${g.id}/invitation`, { closeSessions: true });
  await p.reload(); await p.getByLabel(/Contraseña/).fill(password); await p.keyboard.press('Enter'); await isMember(p, g, 'Luis');
});
test('todo con teclado y con el texto al doble', async ({ page, browser }, info) => {
  test.skip(info.project.name === 'webkit', 'Safari solo tabula por enlaces si se activa en sus ajustes');
  const g = await newGroup(page, 'Un nombre de grupo bastante largo para ver si cabe bien'), p = await stranger(browser); await p.goto(g.url); await p.getByRole('heading').waitFor(); await bigText(p); await fits(p, 'puerta al 200 %'); await p.keyboard.press('Tab'); await p.keyboard.type(g.password); await p.keyboard.press('Enter');
  await p.getByRole('heading', { name: /Quién eres/ }).waitFor(); await fits(p, 'quién eres al 200 %'); await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await expect(p.getByRole('button', { name: 'Luis' })).toBeFocused(); await p.keyboard.press('Enter'); await isMember(p, g, 'Luis'); await fits(p, 'grupo al 200 %');
  await asAdmin(page); for (const u of ['/', '/cuenta', '/admin', '/entrar']) { await page.goto(u); await page.getByRole('heading').first().waitFor(); await bigText(page); await fits(page, `${u} al 200 %`); }
});
test('mientras llegan los datos, cada pantalla ya tiene su zona principal y su título', async ({ page }) => {
  const g = await newGroup(page), loading = async (url: string, title: string) => { await page.goto(url); await expect(page.getByRole('heading', { name: title })).toBeVisible(); await a11y(page, `${title} cargando`); };
  await page.route(/\/api\/v1\/(admin|groups\/[^/]+\/history)/, () => {}); /* no contesta nunca */ await loading(`${g.url}/historial`, 'Historial'); await asAdmin(page); await loading('/admin', 'Administración');
});
test('fuera de casa, la administración explica por qué no se abre', async ({ page }) => {
  await asAdmin(page); await page.route('**/api/v1/admin', (r) => r.fulfill({ status: 403, json: { error: 'La administración solo funciona desde la red de casa' } })); await page.goto('/admin'); await expect(page.getByRole('alert')).toHaveText('La administración solo funciona desde la red de casa');
});
