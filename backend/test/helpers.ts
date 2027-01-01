import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { TestContext } from 'node:test';
import { accessService } from '../../core/application/access.ts';
import { foreignService } from '../../core/application/foreign.ts';
import { groupService } from '../../core/application/groups.ts';
import { hookService } from '../../core/application/hooks.ts';
import { liveService, type LiveEvent } from '../../core/application/live.ts';
import { rateService } from '../../core/application/rates.ts';
import { usageService } from '../../core/application/usage.ts';
import { doorCourier } from '../src/adapters/hooks/courier.ts';
import { createApp } from '../src/adapters/http/app.ts';
import { listener } from '../src/adapters/http/listener.ts';
import { rateSource } from '../src/adapters/rates/source.ts';
import { openDb } from '../src/adapters/sqlite/db.ts';
import { sqliteStore } from '../src/adapters/sqlite/store.ts';
import { sqliteUsage } from '../src/adapters/sqlite/usage.ts';
import { randomIds, systemCalendar, systemClock } from '../src/adapters/system/system.ts';
import { nodeVault } from '../src/adapters/system/vault.ts';
import { tricountSource } from '../src/adapters/tricount/source.ts';
import { loadConfig } from '../src/config.ts';

/** Servidor real en un puerto libre con base temporal. Cada cliente guarda sus cookies. */
export async function start(t: TestContext, env: Record<string, string> = {}, pingMs?: number, remote = false) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ogc-'));
  const config = loadConfig({ DATA_DIR: dir, STATIC_DIR: '/nonexistent', ...env });
  const db = openDb(path.join(dir, 'ogacount.db'), { maxMb: config.maxDbMb }), errors: unknown[][] = [], warnings: string[] = [];
  const store = sqliteStore(db), clock = systemClock, access = accessService({ store, clock, ids: randomIds, vault: nodeVault });
  const live = liveService(), groups = groupService({ store, clock, calendar: systemCalendar, publisher: live }), log = sqliteUsage(db), usage = usageService({ log, clock, perHour: config.usagePerHour });
  const foreign = foreignService({ store, clock, publisher: live, source: tricountSource(config.tricountUrl), access });
  const hooks = hookService({ store, clock, ids: randomIds, vault: nodeVault, courier: doorCourier(config.hooksUrl, config.hooksTo) });
  const rates = rateService({ source: rateSource(config.ratesUrl), clock, calendar: systemCalendar }), app = createApp({ config, groups, foreign, hooks, rates, live, access, usage, ...(pingMs ? { pingMs } : {}), healthy: () => void db.get('SELECT 1'), remote, log: { error: (...a: unknown[]) => void errors.push(a), warn: (...a: unknown[]) => void warnings.push(a.join(' ')) } }), server = listener(app);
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
    /** Avisos en vivo. `next` espera al siguiente; `null` si el servidor ha cerrado. */
    const listen = async (url: string) => {
      const stop = new AbortController(), r = await fetch(base + url, { headers: { cookie: [...jar].map((x) => x.join('=')).join('; ') }, signal: stop.signal }), reader = r.body!.pipeThrough(new TextDecoderStream()).getReader(); let rest = '';
      const next = async (): Promise<LiveEvent | null> => { for (;;) { const end = rest.indexOf('\n\n'); if (end >= 0) { const e = JSON.parse(rest.slice(6, end)); rest = rest.slice(end + 2); return e; } const { value, done } = await reader.read(); if (done) return null; rest += value; } };
      t.after(() => stop.abort()); return { status: r.status, type: r.headers.get('content-type'), next, close: () => stop.abort() };
    };
    return { jar, req, listen, get: (u: string, h?: Record<string, string>) => req('GET', u, undefined, h), post: (u: string, b: unknown = {}, h?: Record<string, string>) => req('POST', u, b, h), patch: (u: string, b: unknown, h?: Record<string, string>) => req('PATCH', u, b, h), del: (u: string) => req('DELETE', u) };
  };
  return { app, log, access, groups, hooks, live, base, db, dir, config, client, errors, warnings };
}
