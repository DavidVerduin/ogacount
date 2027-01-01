import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { TooManyError } from '../../../../core/application/errors.ts';
import type { Vault } from '../../../../core/application/ports.ts';

/** Comprobar una contraseña cuesta a propósito unos 0,1 s y 32 MB. Van de dos en dos y con cola corta: una avalancha de intentos no deja sin sitio a lo demás. */
const AT_ONCE = 2, QUEUE = 30;
let busy = 0; const waiting: (() => void)[] = [];
async function inTurn<T>(fn: () => Promise<T>): Promise<T> {
  if (busy < AT_ONCE) busy++;
  else if (waiting.length >= QUEUE) throw new TooManyError('Hay demasiada gente entrando a la vez. Prueba dentro de unos segundos');
  else await new Promise<void>((go) => waiting.push(go)); // quien termina cede su sitio
  try { return await fn(); } finally { const next = waiting.shift(); if (next) next(); else busy--; }
}

const scrypt = promisify<string, Buffer, number, crypto.ScryptOptions, Buffer>(crypto.scrypt);
const OPTS = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const derive = (password: string, salt: Buffer) => inTurn(() => scrypt(password.normalize('NFKC'), salt, 32, OPTS));
/** Con quien comparar cuando el usuario no existe, para tardar lo mismo. */
const NOBODY = { salt: crypto.randomBytes(16), key: crypto.randomBytes(32) };

export const nodeVault: Vault = {
  int: (max) => crypto.randomInt(max),
  digest: (token) => crypto.createHash('sha256').update(token).digest('base64url'),
  async hash(password) { const salt = crypto.randomBytes(16); return `scrypt$${salt.toString('base64')}$${(await derive(password, salt)).toString('base64')}`; },
  async verify(password, hash) {
    const [, salt, key] = hash?.split('$').map((x) => Buffer.from(x, 'base64')) ?? [];
    const same = crypto.timingSafeEqual(await derive(password, salt ?? NOBODY.salt), key ?? NOBODY.key);
    return same && hash !== null;
  },
  sign: (secret, text) => crypto.createHmac('sha256', secret).update(text).digest('hex'),
};
