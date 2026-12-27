import fs from 'node:fs';
import path from 'node:path';
import express, { type ErrorRequestHandler, type Request } from 'express';
import type { Config } from '../../config.ts';
import { fail } from './errors.ts';

const VERSION: string = JSON.parse(fs.readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')).version;
const CSP = Object.entries({
  'default-src': "'self'", 'script-src': "'self'", 'style-src': "'self' 'unsafe-inline'", 'img-src': "'self' data: blob:",
  'connect-src': "'self'", 'font-src': "'self' data:", 'worker-src': "'self'", 'manifest-src': "'self'", 'object-src': "'none'",
  'base-uri': "'self'", 'form-action': "'self'", 'frame-ancestors': "'none'",
}).map((x) => x.join(' ')).join('; ');

/** Rechaza peticiones que modifican datos lanzadas desde otra web (además de la cookie SameSite). */
export function sameOrigin(req: Pick<Request, 'headers'>): boolean {
  const o = req.headers.origin;
  if (!o) return true;
  try { return new URL(o).host === req.headers.host; } catch { return false; }
}

export interface AppDeps { config: Config; healthy: () => void; log?: Pick<Console, 'error'>; }

/** Adaptador de entrada: traduce HTTP a casos de uso. No contiene reglas de negocio. */
export function createApp({ config, healthy, log = console }: AppDeps) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.use((_req, res, next) => {
    // Los grupos se comparten por enlace: que ningún buscador los guarde.
    res.set({ 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()', 'X-Robots-Tag': 'noindex, nofollow' });
    next();
  });
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!['GET', 'HEAD'].includes(req.method) && !sameOrigin(req)) fail(403, 'Origen no permitido');
    next();
  });
  app.use(express.json({ limit: '256kb' }));
  app.use((req, _res, next) => { if (!req.body || typeof req.body !== 'object') req.body = {}; next(); });

  app.get('/api/v1/health', (_req, res) => { healthy(); res.json({ status: 'ok', version: VERSION }); });
  app.use('/api', () => fail(404, 'No existe'));

  if (fs.existsSync(config.staticDir)) {
    const root = path.resolve(config.staticDir);
    // Los ficheros con hash no cambian; el resto se revalida siempre.
    app.use(express.static(root, { setHeaders: (res, f) => res.setHeader('Cache-Control', /-[\w-]{8}\.(js|css|woff2?)$/.test(f) ? 'public, max-age=31536000, immutable' : 'no-cache') }));
    app.get(/^\/(?!api\/)[^.]*$/, (_req, res) => res.sendFile('index.html', { root }));
  }
  const onError: ErrorRequestHandler = (err, _req, res, _next) => {
    const status: number = err.status || err.statusCode || 500;
    if (status >= 500) log.error('[http]', err);
    const message = err.type === 'entity.parse.failed' ? 'JSON inválido' : err.type === 'entity.too.large' ? 'Demasiado grande' : err.message;
    res.status(status).json({ error: status >= 500 ? 'Error interno' : message });
  };
  app.use(onError);
  return app;
}
