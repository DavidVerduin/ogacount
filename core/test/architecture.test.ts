import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { violations } from './architecture.ts';

const root = path.resolve(import.meta.dirname, '..');

test('el núcleo no depende de nada de fuera', () => {
  const files = ['domain', 'application'].flatMap((d) => fs.readdirSync(path.join(root, d), { recursive: true }).map((f) => `${d}/${String(f).replaceAll('\\', '/')}`)).filter((f) => f.endsWith('.ts'));
  assert.ok(files.length > 2, 'debe haber ficheros que comprobar');
  assert.deepEqual(files.flatMap((f) => violations(f, fs.readFileSync(path.join(root, f), 'utf8'))), []);
});

test('un import o un global prohibido se detecta', () => {
  const bad: [string, string][] = [
    ['domain/a.ts', "import fs from 'node:fs';"], ['domain/a.ts', "import express from 'express';"], ['domain/a.ts', "import { x } from '../application/ports.ts';"],
    ['domain/a.ts', "export { y } from '../../backend/src/db.ts';"], ['application/a.ts', "const x = await import('../../frontend/src/x.ts');"], ['application/a.ts', "import '../test/x.ts';"],
    ['application/a.ts', 'const t = Date.now();'], ['domain/a.ts', 'const r = Math.random();'], ['domain/a.ts', "fetch('/x')"], ['domain/a.ts', 'process.env'], ['otra/a.ts', ''],
  ];
  for (const [file, code] of bad) assert.equal(violations(file, code).length, 1, code);
});

test('lo permitido no molesta', () => {
  const ok: [string, string][] = [
    ['domain/a.ts', "import { x } from './money.ts'; // import fs from 'node:fs'"], ['application/a.ts', "import type { x } from '../domain/money.ts';\nimport { y } from './ports.ts';"],
    ['application/a.ts', "/** usa process.env y Date.now fuera */ const documento = 'fetch de datos';"],
  ];
  for (const [file, code] of ok) assert.deepEqual(violations(file, code), [], code);
});
