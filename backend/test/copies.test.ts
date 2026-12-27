/** Las copias diarias: coherentes con la aplicación en marcha, comprobadas y restaurables. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { dailyCopy, listCopies, restoreCopy, takeCopy } from '../src/adapters/sqlite/copies.ts';
import { openDb } from '../src/adapters/sqlite/db.ts';

function setup(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'copias-')), dir = path.join(root, 'copias'), file = path.join(root, 'data', 'ogacount.db'); fs.mkdirSync(dir); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const names = (f: string) => { const db = openDb(f), r = db.all('SELECT key FROM settings ORDER BY key').map((x) => x['key']); db.close(); return r; };
  return { root, dir, file, names, copy: (day: string) => path.join(dir, `ogacount-${day}.db`) };
}
const add = (db: ReturnType<typeof openDb>, key: string) => db.run('INSERT INTO settings (key, value) VALUES (?, ?)', key, '1');
/** Estropea el centro del fichero, como haría un disco que falla. */
const damage = (file: string) => { const b = fs.readFileSync(file); b.fill(0xff, 4096, b.length - 4096); fs.writeFileSync(file, b); };

test('copia sin parar la aplicación: lleva lo confirmado y nada de lo que está a medias', (t) => {
  const s = setup(t), db = openDb(s.file); add(db, 'confirmado'); db.raw.exec('BEGIN IMMEDIATE'); add(db, 'a medias');
  takeCopy(s.file, s.dir, '2026-03-01'); db.raw.exec('ROLLBACK'); add(db, 'después'); db.close();
  assert.deepEqual(fs.readdirSync(s.dir), ['ogacount-2026-03-01.db']); assert.deepEqual(s.names(s.copy('2026-03-01')), ['confirmado']);
});
test('conserva las últimas y repetir el mismo día la sustituye', (t) => {
  const s = setup(t), db = openDb(s.file); for (const d of ['01', '02', '03', '04']) takeCopy(s.file, s.dir, `2026-03-${d}`, 3);
  assert.deepEqual(listCopies(s.dir), ['2026-03-04', '2026-03-03', '2026-03-02']); add(db, 'nuevo'); takeCopy(s.file, s.dir, '2026-03-04', 3); db.close(); assert.equal(listCopies(s.dir).length, 3); assert.deepEqual(s.names(s.copy('2026-03-04')), ['nuevo']);
});
test('la del día se hace una vez, y al arrancar se repite si un corte de luz la dejó dañada', (t) => {
  const s = setup(t), db = openDb(s.file), day = '2026-03-01', daily = (check: boolean) => dailyCopy(s.file, s.dir, day, 14, check); for (let i = 0; i < 400; i++) add(db, `clave-${i}-${'x'.repeat(200)}`);
  assert.equal(daily(false), true); assert.equal(daily(false), false); assert.equal(daily(true), false); damage(s.copy(day)); assert.equal(daily(true), true); fs.truncateSync(s.copy(day), 0); assert.equal(daily(true), true); db.close(); assert.equal(s.names(s.copy(day)).length, 400);
});
test('si la base está dañada o no está, avisa y no toca las copias buenas', (t) => {
  const s = setup(t), db = openDb(s.file); for (let i = 0; i < 400; i++) add(db, `clave-${i}-${'x'.repeat(200)}`); takeCopy(s.file, s.dir, '2026-03-01', 1); const good = fs.readFileSync(s.copy('2026-03-01')); db.flush(); db.close();
  damage(s.file); assert.throws(() => takeCopy(s.file, s.dir, '2026-03-02', 1), /malformed|dañada/); fs.writeFileSync(s.file, ''); assert.throws(() => takeCopy(s.file, s.dir, '2026-03-02', 1)); fs.rmSync(s.file); assert.throws(() => takeCopy(s.file, s.dir, '2026-03-02', 1));
  assert.deepEqual(fs.readdirSync(s.dir), ['ogacount-2026-03-01.db']); assert.deepEqual(fs.readFileSync(s.copy('2026-03-01')), good);
});
test('restaurar: vuelve lo de ese día, lo que había se aparta entero y sirve en una carpeta vacía', (t) => {
  const s = setup(t), aside = path.join(s.root, 'aparte'), db = openDb(s.file); add(db, 'antes'); takeCopy(s.file, s.dir, '2026-03-01'); add(db, 'después'); // sin cerrar: queda diario de escritura, como tras un apagón
  assert.equal(restoreCopy(s.dir, '2026-03-01', s.file, aside), true); db.close(); assert.deepEqual(s.names(s.file), ['antes']); assert.deepEqual(s.names(path.join(aside, 'ogacount.db')), ['antes', 'después']);
  const empty = path.join(s.root, 'vacía'); fs.mkdirSync(empty); assert.equal(restoreCopy(s.dir, '2026-03-01', path.join(empty, 'ogacount.db'), path.join(empty, 'aparte')), false); assert.deepEqual(s.names(path.join(empty, 'ogacount.db')), ['antes']); assert.ok(!fs.existsSync(path.join(empty, 'aparte')));
});
test('una copia dañada o que no existe no se restaura, y la base se queda como estaba', (t) => {
  const s = setup(t), aside = path.join(s.root, 'aparte'), db = openDb(s.file); for (let i = 0; i < 400; i++) add(db, `clave-${i}-${'x'.repeat(200)}`); takeCopy(s.file, s.dir, '2026-03-01'); db.close(); damage(s.copy('2026-03-01'));
  assert.throws(() => restoreCopy(s.dir, '2026-03-01', s.file, aside), /malformed|dañada/); for (const d of ['2026-03-02', '', '../../data/ogacount']) assert.throws(() => restoreCopy(s.dir, d, s.file, aside), /no hay copia/);
  assert.equal(s.names(s.file).length, 400); assert.ok(!fs.existsSync(aside));
});
