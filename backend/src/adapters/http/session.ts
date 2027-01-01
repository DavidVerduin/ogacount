import type { Request, Response } from 'express';

/** Nombre propio: las cookies se comparten entre todos los puertos de una misma máquina. Desde internet, con `__Host-`: el navegador no deja que otra web del mismo dominio ponga una igual. */
const nameOf = (remote: boolean) => `${remote ? '__Host-' : ''}ogacount_session`;
/** La llave, de la cookie del navegador o de la cabecera de la aplicación de Android. Otra web no puede poner esa cabecera: el navegador pregunta antes al servidor, y aquí a nadie se le dice que sí. */
export const tokenOf = (req: Pick<Request, 'headers'>, remote = false): string | null => byHeader(req) ?? new RegExp(`(?:^|;\\s*)${nameOf(remote)}=([\\w-]+)`).exec(req.headers.cookie ?? '')?.[1] ?? null;
const byHeader = (req: Pick<Request, 'headers'>) => /^Bearer ([\w-]+)$/.exec(req.headers.authorization ?? '')?.[1];
/** La aplicación de Android. Un navegador siempre dice de qué página viene lo que cambia algo: así, ni una página nuestra puede pedir la llave para leerla. */
const isApp = (req: Pick<Request, 'headers' | 'method'>) => req.headers['x-ogacount-app'] !== undefined && req.headers.origin === undefined && req.method !== 'GET';
/** Guarda la llave de la sesión, o la borra con `null`. `Secure` siempre desde internet; en la red local, solo si llegó por HTTPS, porque también se puede entrar sin él. A la aplicación se le da en una cabecera, y la guarda ella. */
export function keepToken(req: Pick<Request, 'secure' | 'headers' | 'method'>, res: Pick<Response, 'setHeader'>, token: string | null, ms: number, remote = false): void {
  if (byHeader(req) || isApp(req)) { if (token && isApp(req)) res.setHeader('X-Ogacount-Key', token); return; }
  res.setHeader('Set-Cookie', `${nameOf(remote)}=${token ?? ''}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${token ? Math.floor(ms / 1000) : 0}${remote || req.secure ? '; Secure' : ''}`);
}
/** De dónde viene, para limitar intentos. En IPv6 cada casa tiene un bloque /64 entero: contar por dirección no serviría. */
export const originOf = (ip = ''): string => (ip.includes(':') && !ip.startsWith('::ffff:') ? expand(ip).slice(0, 4).join(':') : ip.replace('::ffff:', ''));
function expand(ip: string): string[] {
  const [a = '', b = ''] = ip.split('::'), head = a ? a.split(':') : [], tail = b ? b.split(':') : [];
  return ip.includes('::') ? [...head, ...Array<string>(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail] : head;
}
