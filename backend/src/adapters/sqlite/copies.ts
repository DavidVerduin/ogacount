/** Copias diarias de la base, en una carpeta que la aplicación no ve. Por qué: docs/seguridad.md. */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const NAME = /^ogacount-(\d{4}-\d{2}-\d{2})\.db$/, at = (dir: string, day: string) => path.join(dir, `ogacount-${day}.db`);
const open = (file: string) => new DatabaseSync(file, { readOnly: true });

/** Los días con copia, del más reciente al más antiguo. */
export const listCopies = (dir: string): string[] => fs.readdirSync(dir).flatMap((f) => NAME.exec(f)?.[1] ?? []).sort().reverse();

/** Falla si el fichero está dañado o no es una base de Ogacount. */
export function verify(file: string): void {
  const db = open(file);
  try {
    const state = Object.values(db.prepare('PRAGMA integrity_check(1)').get() ?? {})[0];
    if (state !== 'ok') throw new Error(`la copia está dañada: ${String(state)}`);
    if (db.prepare('PRAGMA foreign_key_check').get()) throw new Error('la copia está dañada: hay datos sin su grupo');
    if (!(db.prepare('SELECT count(*) AS n FROM schema_migrations').get() as { n: number }).n) throw new Error('la copia está vacía');
  } finally { db.close(); }
}

/** Copia la base sin parar la aplicación. Solo retira las antiguas cuando la nueva ya está comprobada. */
export function takeCopy(source: string, dir: string, day: string, keep = 14): void {
  const part = path.join(dir, 'en-curso.db'), clean = () => fs.rmSync(part, { force: true });
  clean();
  try {
    const db = open(source);
    try { db.exec('PRAGMA busy_timeout = 5000'); db.exec(`VACUUM INTO '${part.replaceAll("'", "''")}'`); } finally { db.close(); }
    verify(part);
    fs.renameSync(part, at(dir, day));
  } finally { clean(); }
  for (const old of listCopies(dir).slice(Math.max(1, keep))) fs.rmSync(at(dir, old));
}

/** Hace la del día si falta. Con `check`, también si la que hay está dañada, como puede quedar tras un corte de luz. Devuelve si la ha hecho. */
export function dailyCopy(source: string, dir: string, day: string, keep: number, check: boolean): boolean {
  if (listCopies(dir).includes(day)) try { if (check) verify(at(dir, day)); return false; } catch { /* dañada: se repite */ }
  takeCopy(source, dir, day, keep); return true;
}

/** Pone una copia en el sitio de la base, con la aplicación parada. Lo que hubiera se aparta en `aside`, nunca se borra: devuelve si había algo. */
export function restoreCopy(dir: string, day: string, target: string, aside: string): boolean {
  if (!listCopies(dir).includes(day)) throw new Error(`no hay copia del ${day}`);
  const part = `${target}.nueva`;
  fs.rmSync(part, { force: true }); fs.copyFileSync(at(dir, day), part); verify(part);
  for (const end of ['', '-wal', '-shm']) if (fs.existsSync(target + end)) { fs.mkdirSync(aside, { recursive: true }); fs.renameSync(target + end, path.join(aside, path.basename(target) + end)); }
  fs.renameSync(part, target);
  return fs.existsSync(aside);
}
