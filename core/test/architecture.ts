/**
 * Reglas de la arquitectura hexagonal. `domain/` solo conoce `domain/`; `application/`, además, a sí misma.
 * Ni Node, ni navegador, ni librerías: eso vive en los adaptadores.
 */
import path from 'node:path';

const LAYERS: Record<string, string[]> = { domain: ['domain'], application: ['domain', 'application'] };
const IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)(['"`])([^'"`]+)\1/g;
/** Nombres globales que atarían el núcleo a un entorno concreto. */
const GLOBALS = /\b(process|Buffer|window|document|localStorage|fetch|setTimeout|setInterval|require)\b(?=\s*[.(\[])|\bDate\.now\b|\bMath\.random\b|\bcrypto\b(?=\s*\.)/g;

/** Incumplimientos de un fichero. `file` es relativo a `core/`, p. ej. «domain/split.ts». */
export function violations(file: string, source: string): string[] {
  const allowed = LAYERS[file.split('/')[0] ?? ''];
  if (!allowed) return [`${file}: carpeta sin reglas`];
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
  const out: string[] = [];
  for (const m of code.matchAll(IMPORT)) {
    const target = m[2] ?? '';
    const layer = target.startsWith('.') ? path.posix.normalize(path.posix.join(path.posix.dirname(file), target)).split('/')[0] : null;
    if (!layer || !allowed.includes(layer)) out.push(`${file} no puede importar «${target}»`);
  }
  for (const m of code.matchAll(GLOBALS)) out.push(`${file} no puede usar «${m[0]}»`);
  return out;
}
