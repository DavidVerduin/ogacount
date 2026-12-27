import type { Request, Response } from 'express';

/** Nombre propio: las cookies se comparten entre todos los puertos de una misma máquina. */
const COOKIE = 'ogacount_session';
export const tokenOf = (req: Pick<Request, 'headers'>): string | null => new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]+)`).exec(req.headers.cookie ?? '')?.[1] ?? null;
/** Guarda la llave de la sesión, o la borra con `null`. `Secure` solo si llegó por HTTPS: en la red local también se puede entrar. */
export function keepToken(req: Pick<Request, 'secure'>, res: Pick<Response, 'setHeader'>, token: string | null, ms: number): void {
  res.setHeader('Set-Cookie', `${COOKIE}=${token ?? ''}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${token ? Math.floor(ms / 1000) : 0}${req.secure ? '; Secure' : ''}`);
}
/** De dónde viene, para limitar intentos. En IPv6 cada casa tiene un bloque /64 entero: contar por dirección no serviría. */
export const originOf = (ip = ''): string => (ip.includes(':') && !ip.startsWith('::ffff:') ? expand(ip).slice(0, 4).join(':') : ip.replace('::ffff:', ''));
function expand(ip: string): string[] {
  const [a = '', b = ''] = ip.split('::'), head = a ? a.split(':') : [], tail = b ? b.split(':') : [];
  return ip.includes('::') ? [...head, ...Array<string>(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail] : head;
}
