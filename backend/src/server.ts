/** Composición: el único sitio donde se eligen los adaptadores. */
import http from 'node:http';
import path from 'node:path';
import { groupService } from '../../core/application/groups.ts';
import { closed } from './adapters/http/access.ts';
import { createApp } from './adapters/http/app.ts';
import { openDb } from './adapters/sqlite/db.ts';
import { sqliteStore } from './adapters/sqlite/store.ts';
import { systemClock } from './adapters/system/system.ts';
import { loadConfig } from './config.ts';

const config = loadConfig();
const db = openDb(path.join(config.dataDir, 'ogacount.db'), { backups: config.backupsKept });
const groups = groupService({ store: sqliteStore(db), clock: systemClock, publisher: { changed: () => {} } });
const server = http.createServer(createApp({ config, groups, access: closed, healthy: () => void db.get('SELECT 1') }));
server.listen(config.port, () => console.log(`[server] escuchando en el puerto ${config.port}`));
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => {
  server.close(() => { db.close(); process.exit(0); });
  server.closeIdleConnections();
  setTimeout(() => server.closeAllConnections(), 1500).unref();
});
