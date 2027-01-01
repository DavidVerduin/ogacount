/** Composición: el único sitio donde se eligen los adaptadores. */
import fs from 'node:fs';
import path from 'node:path';
import { accessService } from '../../core/application/access.ts';
import { foreignService } from '../../core/application/foreign.ts';
import { groupService } from '../../core/application/groups.ts';
import { hookService } from '../../core/application/hooks.ts';
import { liveService } from '../../core/application/live.ts';
import { rateService } from '../../core/application/rates.ts';
import { usageService } from '../../core/application/usage.ts';
import { doorCourier } from './adapters/hooks/courier.ts';
import { createApp } from './adapters/http/app.ts';
import { listener } from './adapters/http/listener.ts';
import { rateSource } from './adapters/rates/source.ts';
import { openDb } from './adapters/sqlite/db.ts';
import { sqliteStore } from './adapters/sqlite/store.ts';
import { sqliteUsage } from './adapters/sqlite/usage.ts';
import { randomIds, systemCalendar, systemClock } from './adapters/system/system.ts';
import { nodeVault } from './adapters/system/vault.ts';
import { tricountSource } from './adapters/tricount/source.ts';
import { loadConfig } from './config.ts';

const config = loadConfig();
const db = openDb(path.join(config.dataDir, 'ogacount.db'), { backups: config.backupsKept, maxMb: config.maxDbMb });
const store = sqliteStore(db), clock = systemClock, live = liveService();
const hooks = hookService({ store, clock, ids: randomIds, vault: nodeVault, courier: doorCourier(config.hooksUrl, config.hooksTo), log: (x) => console.warn(`[avisos] ${x}`) });
const deliver = () => hooks.deliver().catch((e: unknown) => console.error('[avisos]', e));
/** Un cambio se cuenta a quien mira el grupo y a las otras aplicaciones. */
const publisher = { changed: (group: string, seq: number) => { live.changed(group, seq); void deliver(); } };
const groups = groupService({ store, clock, calendar: systemCalendar, publisher }), access = accessService({ store, clock, ids: randomIds, vault: nodeVault, policy: { signupsPerHour: config.signupsPerHour } }), usage = usageService({ log: sqliteUsage(db), clock, perHour: config.usagePerHour });
const foreign = foreignService({ store, clock, publisher, source: tricountSource(config.tricountUrl), access });
const rates = rateService({ source: rateSource(config.ratesUrl), clock, calendar: systemCalendar });
const invented = await access.ensureAdmin(config.adminUsername, config.adminPassword);
if (invented) {
  fs.writeFileSync(path.join(config.dataDir, 'admin-password'), invented + '\n', { mode: 0o600 });
  console.log('[server] administrador creado; su contraseña está en admin-password, en la carpeta de datos');
}
/** Una entrada para la red de casa y, si se pide, otra para el túnel de internet, con menos permisos. */
const open = (port: number, remote: boolean) => { const s = listener(createApp({ config, groups, foreign, hooks, rates, live, access, usage, remote, healthy: () => void db.get('SELECT 1') })); s.listen(port, () => console.log(`[server] escuchando en el puerto ${port}${remote ? ' (internet)' : ''}`)); return s; };
const servers = [open(config.port, false), ...(config.publicPort ? [open(config.publicPort, true)] : [])];
const tidy = () => Promise.all([usage.purge(), access.purgeGroups()]).then(() => db.flush()).catch((e: unknown) => console.error('[limpieza]', e));
void tidy(); setInterval(tidy, 864e5).unref();
/** Los gastos que se repiten. Cada diez minutos: el día empieza a las doce, y el servidor pudo estar apagado. */
const repeat = () => groups.repeat().catch((e: unknown) => console.error('[repetidos]', e));
void repeat(); setInterval(repeat, 6e5).unref();
/** Los avisos que no llegaron. También al arrancar: pudo apagarse con alguno a medias. */
void deliver(); setInterval(deliver, 6e4).unref();
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => {
  void Promise.all(servers.map((x) => new Promise((r) => { x.close(r); x.closeIdleConnections(); }))).then(() => { db.close(); process.exit(0); });
  setTimeout(() => { for (const x of servers) x.closeAllConnections(); }, 1500).unref();
});
