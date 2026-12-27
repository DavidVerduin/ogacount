import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { TestContext } from 'node:test';
import { groupService } from '../../core/application/groups.ts';
import type { Access } from '../src/adapters/http/access.ts';
import { createApp } from '../src/adapters/http/app.ts';
import { fail } from '../src/adapters/http/errors.ts';
import { openDb } from '../src/adapters/sqlite/db.ts';
import { sqliteStore } from '../src/adapters/sqlite/store.ts';
import { systemClock } from '../src/adapters/system/system.ts';
import { loadConfig } from '../src/config.ts';

/** Acceso de prueba: la cabecera `x-quien` dice quién es. */
export const byHeader: Access = (req) => { const id = req.get('x-quien'); return id ? { id, name: id, member: id } : fail(401, 'Entra primero'); };

/** Servidor real en un puerto libre con base temporal. Cada cliente guarda sus cookies. */
export async function start(t: TestContext, env: Record<string, string> = {}, access: Access = byHeader) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ogc-'));
  const config = loadConfig({ DATA_DIR: dir, STATIC_DIR: '/nonexistent', ...env });
  const db = openDb(path.join(dir, 'ogacount.db')), errors: unknown[][] = [];
  const groups = groupService({ store: sqliteStore(db), clock: systemClock, publisher: { changed: () => {} } });
  const app = createApp({ config, groups, access, healthy: () => void db.get('SELECT 1'), log: { error: (...a: unknown[]) => void errors.push(a) } }), server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  t.after(() => { server.closeAllConnections(); server.close(); db.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const client = () => {
    const jar = new Map<string, string>();
    const req = async (method: string, url: string, body?: unknown, headers: Record<string, string> = {}) => {
      const r = await fetch(base + url, {
        method, headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), cookie: [...jar].map((x) => x.join('=')).join('; '), ...headers },
        ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
      });
      const cookies = r.headers.getSetCookie();
      for (const c of cookies) { const [k, v] = c.split(';')[0]!.split('=') as [string, string]; if (v) jar.set(k, v); else jar.delete(k); }
      const raw = await r.text();
      let json: any = null; try { json = JSON.parse(raw); } catch { /* no es JSON */ }
      return { status: r.status, body: json, raw, headers: r.headers, cookies };
    };
    return { jar, req, get: (u: string, h?: Record<string, string>) => req('GET', u, undefined, h), post: (u: string, b: unknown = {}, h?: Record<string, string>) => req('POST', u, b, h), patch: (u: string, b: unknown, h?: Record<string, string>) => req('PATCH', u, b, h), del: (u: string) => req('DELETE', u) };
  };
  return { app, base, db, dir, config, client, errors };
}
