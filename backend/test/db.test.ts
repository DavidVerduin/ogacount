import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { openDb } from '../src/adapters/sqlite/db.ts';

function folder(t: TestContext, files: Record<string, string>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mig-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const migrations = path.join(dir, 'm'); fs.mkdirSync(migrations);
  const add = (f: Record<string, string>) => { for (const [k, v] of Object.entries(f)) fs.writeFileSync(path.join(migrations, k), v); };
  add(files); return { file: path.join(dir, 'd', 'x.db'), migrations, add, copies: path.join(dir, 'd', 'backups') };
}
test('vaciar el diario espera a la transacción que esté a medias', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'diario-')), file = path.join(dir, 'a.db'), db = openDb(file); t.after(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  let open!: () => void; const gate = new Promise<void>((r) => (open = r)), half = db.tx(async () => { db.run("INSERT INTO settings (key, value) VALUES ('a', '1')"); await gate; }); await new Promise((r) => setImmediate(r)); assert.ok(db.raw.isTransaction); const flushed = db.flush(); open(); await Promise.all([half, flushed]); assert.equal(fs.statSync(`${file}-wal`).size, 0);
});
test('las transacciones van de una en una y un fallo lo deshace todo', async () => {
  const db = openDb(':memory:'), put = (k: string) => db.run('INSERT INTO settings VALUES (?,?)', k, '1'), log: string[] = [];
  const slow = db.tx(async () => { log.push('a'); put('a'); await new Promise((r) => setTimeout(r, 20)); log.push('b'); });
  const bad = db.tx(async () => { log.push('c'); put('c'); await Promise.resolve(); throw new Error('no'); });
  const last = db.tx(() => { log.push('d'); put('d'); return 7; });
  await slow; await assert.rejects(bad, /no/); assert.equal(await last, 7);
  assert.deepEqual(log, ['a', 'b', 'c', 'd']); assert.deepEqual(db.all('SELECT key FROM settings').map((r) => r['key']), ['a', 'd']); db.close();
});
test('una migración nueva conserva los datos y deja copia de antes', (t) => {
  const f = folder(t, { '001_a.sql': 'CREATE TABLE a (x TEXT);' }); let db = openDb(f.file, f); db.run('INSERT INTO a VALUES (?)', 'dato'); db.close(); assert.ok(!fs.existsSync(f.copies));
  f.add({ '002_b.sql': 'ALTER TABLE a ADD COLUMN y TEXT;' }); db = openDb(f.file, f); assert.deepEqual({ ...db.get('SELECT * FROM a') }, { x: 'dato', y: null }); db.close(); assert.equal(fs.readdirSync(f.copies).length, 1);
  openDb(f.file, f).close(); assert.equal(fs.readdirSync(f.copies).length, 1, 'sin cambios no hay copia');
});
test('una migración rota no deja nada a medias y solo se guardan las últimas copias', (t) => {
  const f = folder(t, { '001_a.sql': 'CREATE TABLE a (x TEXT);' }); openDb(f.file, f).close();
  f.add({ '002_b.sql': 'CREATE TABLE b (x TEXT); ESTO NO ES SQL;' }); assert.throws(() => openDb(f.file, f));
  for (const n of [2, 3, 4]) { f.add({ [`00${n}_b.sql`]: `CREATE TABLE t${n} (x TEXT);` }); const db = openDb(f.file, { ...f, backups: 2 }); assert.equal(db.all("SELECT name FROM sqlite_master WHERE name='b'").length, 0); db.close(); }
  assert.equal(fs.readdirSync(f.copies).length, 2);
});
test('los grupos de antes siguen abiertos y sin borrar', (t) => {
  const real = path.resolve(import.meta.dirname, '../migrations'), f = folder(t, Object.fromEntries(fs.readdirSync(real).filter((x) => x < '006').map((x) => [x, fs.readFileSync(path.join(real, x), 'utf8')])));
  let db = openDb(f.file, f); db.run('INSERT INTO groups VALUES (?,?)', 'g', '{"id":"g","name":"Piso ñ"}'); db.run("INSERT INTO users (id, username, display_name, password_hash, role, disabled, created_at) VALUES ('1','a','A','x','user',0,1)"); db.run('INSERT INTO gates VALUES (?,?,?)', 'g', '1', 'clave'); db.close();
  db = openDb(f.file, { migrations: real }); assert.deepEqual(JSON.parse(db.get('SELECT data FROM groups')!['data'] as string), { id: 'g', name: 'Piso ñ', archived: false }); assert.deepEqual({ ...db.get('SELECT * FROM gates') }, { group_id: 'g', owner: '1', password: 'clave', deleted_at: null }); db.close();
});
