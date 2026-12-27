import crypto from 'node:crypto';
import { promisify } from 'node:util';
import type { Vault } from '../../../../core/application/ports.ts';

const scrypt = promisify<string, Buffer, number, crypto.ScryptOptions, Buffer>(crypto.scrypt);
const OPTS = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const derive = (password: string, salt: Buffer) => scrypt(password.normalize('NFKC'), salt, 32, OPTS);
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
};
