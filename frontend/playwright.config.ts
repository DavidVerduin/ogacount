import { defineConfig } from '@playwright/test';

/** Servidor real con base temporal y el build de Angular. Cada prueba corre en móvil y PC con Chromium, y en móvil con WebKit. */
const PORT = 4710;
const size = (width: number, height: number, touch: boolean) => ({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
export default defineConfig({
  testDir: './e2e', outputDir: process.env['PW_OUT'] ?? 'test-results/run', timeout: 45_000, workers: process.env['PW_WORKERS'] ? Number(process.env['PW_WORKERS']) : 2, fullyParallel: true, retries: 0, reporter: [['list']],
  snapshotPathTemplate: '{testDir}/capturas/{arg}-{projectName}{ext}',
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: 'disabled' } },
  use: { baseURL: `http://localhost:${PORT}`, trace: 'off', locale: 'es-ES', timezoneId: 'Europe/Madrid' },
  projects: [
    { name: 'movil', use: { browserName: 'chromium', ...size(390, 844, true) } },
    { name: 'pc', use: { browserName: 'chromium', ...size(1280, 800, false) } },
    { name: 'webkit', use: { browserName: 'webkit', ...size(390, 844, true) } },
  ],
  webServer: {
    command: 'rm -rf /tmp/ogacount-e2e && node --disable-warning=ExperimentalWarning ../backend/src/server.ts',
    url: `http://localhost:${PORT}/api/v1/health`, reuseExistingServer: false,
    env: { PORT: String(PORT), DATA_DIR: '/tmp/ogacount-e2e', STATIC_DIR: 'dist/frontend/browser', ADMIN_PASSWORD: 'clave-de-pruebas', SIGNUPS_PER_HOUR: '1000' },
  },
});
