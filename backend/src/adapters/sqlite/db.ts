import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite';

const MIGRATIONS = path.resolve(import.meta.dirname, '../../../migrations');
export type Row = Record<string, any>;
export type Db = ReturnType<typeof openDb>;

/** La base ha llegado a su tamaño máximo (SQLITE_FULL). */
export const isFull = (e: unknown): boolean => (e as { errcode?: number } | null)?.errcode === 13;

/**
 * Abre la base y aplica las migraciones pendientes, cada una en su transacción.
 * Si ya había datos, antes guarda una copia: Watchtower actualiza de madrugada, sin nadie delante.
 */
export function openDb(file: string, { backups = 5, migrations = MIGRATIONS, maxMb = 1024 } = {}) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const raw = new DatabaseSync(file);
  raw.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA secure_delete = ON;');
  raw.exec(`PRAGMA max_page_count = ${Math.max(1, Math.floor((maxMb * 1_048_576) / (raw.prepare('PRAGMA page_size').get() as Row)['page_size']))}`);
  if (file !== ':memory:') raw.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
  const cache = new Map<string, StatementSync>();
  const stmt = (sql: string) => { let s = cache.get(sql); if (!s) cache.set(sql, (s = raw.prepare(sql))); return s; };
  /** node:sqlite comparte una única conexión: se atiende de uno en uno, en orden de llegada. */
  let queue: Promise<unknown> = Promise.resolve(); const turn = <T>(fn: () => Promise<T> | T): Promise<T> => { const next = queue.then(fn); queue = next.catch(() => {}); return next; };
  const db = {
    raw,
    get: (sql: string, ...a: SQLInputValue[]) => stmt(sql).get(...a) as Row | undefined,
    all: (sql: string, ...a: SQLInputValue[]) => stmt(sql).all(...a) as Row[],
    run: (sql: string, ...a: SQLInputValue[]) => stmt(sql).run(...a),
    /** Transacción. */
    tx: <T>(fn: () => Promise<T> | T): Promise<T> => turn(async () => {
      raw.exec('BEGIN IMMEDIATE');
      try { const r = await fn(); raw.exec('COMMIT'); return r; }
      catch (e) { if (raw.isTransaction) raw.exec('ROLLBACK'); throw e; } // sin sitio en el disco, SQLite ya lo ha deshecho por su cuenta
    }),
    /** Vacía el diario de escritura, que puede conservar páginas de lo ya borrado. Con una transacción a medias no se puede: espera su turno. */
    flush: () => turn(() => raw.exec('PRAGMA wal_checkpoint(TRUNCATE)')),
    close: () => raw.close(),
  };
  raw.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  const done = new Set(db.all('SELECT version FROM schema_migrations').map((r) => r['version']));
  const pending = fs.readdirSync(migrations).filter((x) => /^\d{3}_.+\.sql$/.test(x) && !done.has(x)).sort();
  if (pending.length && done.size && file !== ':memory:') backup(raw, file, pending[0]!, backups);
  for (const f of pending) {
    raw.exec('BEGIN IMMEDIATE');
    try {
      raw.exec(fs.readFileSync(path.join(migrations, f), 'utf8'));
      db.run('INSERT INTO schema_migrations VALUES (?,?)', f, new Date().toISOString());
      raw.exec('COMMIT');
    } catch (e) { raw.exec('ROLLBACK'); raw.close(); throw e; }
  }
  return db;
}

/** Copia coherente aunque haya WAL. Conserva las `keep` más recientes. */
function backup(raw: DatabaseSync, file: string, next: string, keep: number) {
  const dir = path.join(path.dirname(file), 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const name = `${new Date().toISOString().replace(/[:.]/g, '-')}-antes-de-${next.slice(0, 3)}.db`;
  raw.exec(`VACUUM INTO '${path.join(dir, name).replaceAll("'", "''")}'`);
  for (const old of fs.readdirSync(dir).filter((x) => x.endsWith('.db')).sort().reverse().slice(keep)) fs.rmSync(path.join(dir, old));
}
