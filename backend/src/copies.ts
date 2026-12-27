/**
 * Copias de seguridad, en su propio contenedor: sin red, y con los datos en solo lectura salvo para restaurar.
 * Órdenes: diario (la que se queda en marcha), lista, estado y restaurar <día | ultima>.
 */
import fs from 'node:fs';
import path from 'node:path';
import { dailyCopy, listCopies, restoreCopy } from './adapters/sqlite/copies.ts';

const source = path.join(process.env['DATA_DIR'] ?? '/data', 'ogacount.db'), dir = process.env['COPIES_DIR'] ?? '/copias', keep = Number(process.env['COPIES_KEPT'] ?? 14);
const today = () => new Date().toLocaleDateString('sv-SE'); // AAAA-MM-DD, en la hora de TZ
const [order = 'diario', which = ''] = process.argv.slice(2), days = listCopies(dir);
process.umask(0o077);

/** Una al día. Si falla, se conserva lo anterior y se reintenta al minuto: al encender el servidor, la aplicación puede tardar más que esto. */
function tick(check = false): void {
  let wait = 900_000;
  try { if (dailyCopy(source, dir, today(), keep, check)) console.log(`[copias] hecha y comprobada la del ${today()}; hay ${listCopies(dir).length}`); }
  catch (e) { console.error('[copias] FALLO, se reintenta en un minuto:', (e as Error).message); wait = 60_000; }
  setTimeout(() => tick(), wait);
}

if (order === 'diario') { tick(true); for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => process.exit(0)); }
else if (order === 'lista') console.log(days.join('\n') || 'Todavía no hay copias');
else if (order === 'estado') { const last = days[0]; process.exitCode = last && Date.now() - fs.statSync(path.join(dir, `ogacount-${last}.db`)).mtimeMs < 26 * 3_600_000 ? 0 : 1; }
else if (order === 'restaurar') {
  const day = which === 'ultima' ? days[0] ?? '' : which, aside = path.join(path.dirname(source), 'antes-de-restaurar', new Date().toISOString().replace(/[:.]/g, '-'));
  const had = restoreCopy(dir, day, source, aside); console.log(`[copias] restaurada la del ${day}.${had ? ` Lo que había queda en ${aside}` : ''}`);
} else { console.error(`orden desconocida: ${order}`); process.exitCode = 1; }
