// Los colores salen siempre de la paleta: un color escrito a mano dejaría de cumplir el contraste en algún tema.
import fs from 'node:fs';
let bad = 0;
for (const f of fs.readdirSync('src/app', { recursive: true }).map(String).filter((x) => x.endsWith('.ts') && !x.endsWith('themes.ts'))) {
  fs.readFileSync(`src/app/${f}`, 'utf8').split('\n').forEach((l, i) => { if (/(?:color|background|border[\w-]*|fill|stroke)\s*:[^;}'"`]*#[0-9a-f]{3,8}\b/i.test(l)) { console.error(`color fijo en src/app/${f}:${i + 1}`); bad++; } });
}
process.exit(bad ? 1 : 0);
