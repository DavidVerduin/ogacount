/** Composición: el único sitio donde se eligen los adaptadores. */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { accessService } from '../../core/application/access.ts';
import { groupService } from '../../core/application/groups.ts';
import { liveService } from '../../core/application/live.ts';
import { usageService } from '../../core/application/usage.ts';
import { createApp } from './adapters/http/app.ts';
import { openDb } from './adapters/sqlite/db.ts';
import { sqliteStore } from './adapters/sqlite/store.ts';
import { sqliteUsage } from './adapters/sqlite/usage.ts';
import { randomIds, systemClock } from './adapters/system/system.ts';
import { nodeVault } from './adapters/system/vault.ts';
import { loadConfig } from './config.ts';

const config = loadConfig();
const db = openDb(path.join(config.dataDir, 'ogacount.db'), { backups: config.backupsKept });
const store = sqliteStore(db), clock = systemClock, live = liveService();
const groups = groupService({ store, clock, publisher: live }), access = accessService({ store, clock, ids: randomIds, vault: nodeVault, policy: { signupsPerHour: config.signupsPerHour } }), usage = usageService({ log: sqliteUsage(db), clock, perHour: config.usagePerHour });
const invented = await access.ensureAdmin(config.adminUsername, config.adminPassword);
if (invented) {
  fs.writeFileSync(path.join(config.dataDir, 'admin-password'), invented + '\n', { mode: 0o600 });
  console.log('[server] administrador creado; su contraseña está en admin-password, en la carpeta de datos');
}
const server = http.createServer(createApp({ config, groups, live, access, usage, healthy: () => void db.get('SELECT 1') }));
server.listen(config.port, () => console.log(`[server] escuchando en el puerto ${config.port}`));
const tidy = () => Promise.all([usage.purge(), access.purgeGroups()]).then(() => db.flush()).catch((e: unknown) => console.error('[limpieza]', e));
void tidy(); setInterval(tidy, 864e5).unref();
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => {
  server.close(() => { db.close(); process.exit(0); });
  server.closeIdleConnections();
  setTimeout(() => server.closeAllConnections(), 1500).unref();
});
