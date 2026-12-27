import fs from 'node:fs';
import path from 'node:path';
import express, { type ErrorRequestHandler, type Request } from 'express';
import { POLICY, SIGN_IN, type AccessControl } from '../../../../core/application/access.ts';
import { AccessError, ConflictError, ForbiddenError, NotFoundError, TooManyError } from '../../../../core/application/errors.ts';
import type { Groups } from '../../../../core/application/groups.ts';
import type { Live } from '../../../../core/application/live.ts';
import { ShapeError } from '../../../../core/application/shape.ts';
import type { UsageControl } from '../../../../core/application/usage.ts';
import { RuleError } from '../../../../core/domain/rule.ts';
import type { Config } from '../../config.ts';
import { fail } from './errors.ts';
import { openapi } from './openapi.ts';
import { mount, routes } from './routes.ts';
import { tokenOf } from './session.ts';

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

/** Cada error del núcleo tiene su código. Lo que no esté aquí es un fallo nuestro. */
const STATUS = [[ShapeError, 400], [AccessError, 401], [ForbiddenError, 403], [NotFoundError, 404], [ConflictError, 409], [RuleError, 422], [TooManyError, 429]] as const;
const statusOf = (e: any): number => STATUS.find(([type]) => e instanceof type)?.[1] ?? (e.status || e.statusCode || 500);

export interface AppDeps { config: Config; groups: Groups; live: Live; access: AccessControl; usage: UsageControl; healthy: () => void; log?: Pick<Console, 'error'>; pingMs?: number; }

/** Adaptador de entrada: traduce HTTP a casos de uso. No contiene reglas de negocio. */
export function createApp({ config, groups, live, access, usage, healthy, log = console, pingMs }: AppDeps) {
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
  const api = express.Router(), table = routes({ groups, live, access, usage, version: VERSION, healthy, describe: () => openapi(table, VERSION) });
  // Un fichero grande solo se lee si lo envía alguien con cuenta.
  for (const r of table.filter((x) => x.upload)) app.post(`/api/v1${r.path}`, async (req, _res, next) => { if (!(await access.viewer(tokenOf(req)))?.user) throw new AccessError(SIGN_IN); next(); }, express.json({ limit: '20mb' }));
  app.use(express.json({ limit: '256kb' }));
  app.use((req, _res, next) => { if (!req.body || typeof req.body !== 'object') req.body = {}; next(); });

  mount(api, table, access, POLICY.sessionMs, pingMs);
  app.use('/api/v1', api);
  app.use('/api', () => fail(404, 'No existe'));

  if (fs.existsSync(config.staticDir)) {
    const root = path.resolve(config.staticDir);
    // Los ficheros con hash no cambian; el resto se revalida siempre.
    app.use(express.static(root, { setHeaders: (res, f) => res.setHeader('Cache-Control', /-[\w-]{8}\.(js|css|woff2?)$/.test(f) ? 'public, max-age=31536000, immutable' : 'no-cache') }));
    app.get(/^\/(?!api\/)[^.]*$/, (_req, res) => res.sendFile('index.html', { root }));
  }
  const onError: ErrorRequestHandler = (err, _req, res, _next) => {
    const status = statusOf(err);
    if (status >= 500) log.error('[http]', err);
    if (res.headersSent) { res.destroy(); return; } // unos avisos en vivo a medias: el cliente vuelve a conectarse
    const message = err.type === 'entity.parse.failed' ? 'JSON inválido' : err.type === 'entity.too.large' ? 'Demasiado grande' : err.message;
    res.status(status).json({ error: status >= 500 ? 'Error interno' : message, ...(err instanceof ConflictError && err.clashes.length ? { clashes: err.clashes } : {}) });
  };
  app.use(onError);
  return app;
}
