import { readdirSync, statSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

/** Servidor real con base temporal y el build de Angular. Cada prueba corre en móvil y PC con Chromium, y en móvil con WebKit. */
const PORT = 4710;
const size = (width: number, height: number, touch: boolean) => ({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
// Las pruebas usan lo ya compilado: si el código es más nuevo, se estaría probando otra cosa.
const newest = (dir: string): number => Math.max(0, ...readdirSync(dir, { withFileTypes: true }).map((e) => (e.isDirectory() ? newest(`${dir}/${e.name}`) : statSync(`${dir}/${e.name}`).mtimeMs)));
if (newest('src') > newest('dist')) throw new Error('El paquete compilado es anterior al código: ejecuta antes «npm run build».');

export default defineConfig({
  testDir: './e2e', outputDir: process.env['PW_OUT'] ?? 'test-results/run', timeout: Number(process.env['PW_TIMEOUT'] ?? 45_000), workers: process.env['PW_WORKERS'] ? Number(process.env['PW_WORKERS']) : 2, fullyParallel: true, retries: 0, reporter: [['list']],
  snapshotPathTemplate: '{testDir}/capturas/{arg}-{projectName}{ext}',
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: 'disabled' } },
  use: { baseURL: `http://localhost:${PORT}`, trace: 'off', locale: 'es-ES', timezoneId: 'Europe/Madrid' },
  projects: [
    { name: 'movil', use: { browserName: 'chromium', ...size(390, 844, true) } },
    { name: 'pc', use: { browserName: 'chromium', ...size(1280, 800, false) } },
    { name: 'webkit', use: { browserName: 'webkit', ...size(390, 844, true) } },
  ],
  webServer: [{ command: 'node --disable-warning=ExperimentalWarning ../backend/test/tricount-falso.ts', port: 4711, reuseExistingServer: false, env: { PORT: '4711' } }, {
    command: 'rm -rf /tmp/ogacount-e2e && node --disable-warning=ExperimentalWarning ../backend/src/server.ts',
    url: `http://localhost:${PORT}/api/v1/health`, reuseExistingServer: false,
    env: { PORT: String(PORT), DATA_DIR: '/tmp/ogacount-e2e', STATIC_DIR: 'dist/frontend/browser', ADMIN_PASSWORD: 'clave-de-pruebas', SIGNUPS_PER_HOUR: '1000', USAGE_PER_HOUR: '100000', REQUESTS_PER_MINUTE: '1000000', WRITES_PER_MINUTE: '1000000', TRICOUNT_URL: 'http://localhost:4711', HOOKS_TO: 'http://ogaspendio.example' },
  }],
});
