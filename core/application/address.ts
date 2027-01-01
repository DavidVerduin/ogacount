/** Direcciones que escribe o comparte una persona. Las usa la aplicación de Android, que no sabe de antemano a qué servidor habla. */
import { RuleError } from '../domain/rule.ts';

/** Direcciones de una red de casa o de Tailscale, donde se admite un servidor sin cifrar. El resto viaja por internet y exige https. */
export function isPrivate(host: string): boolean {
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    const [a = 0, b = 0] = host.split('.').map(Number);
    return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b < 32) || (a === 100 && b >= 64 && b < 128);
  }
  return /^[a-z0-9-]+$/.test(host) || /\.(local|ts\.net)$/.test(host);
}

/** Completa y comprueba la dirección de un servidor. Sin `http` ni `https` delante, elige: cifrada salvo en casa. El error se puede enseñar. */
export function serverUrl(text: string): string {
  const raw = text.trim(), typed = raw.includes('://'), bad = () => new RuleError('Esa dirección no es válida');
  if (!raw) throw new RuleError('Escribe la dirección del servidor');
  let u: URL;
  try { u = new URL(typed ? raw : `https://${raw}`); if (!typed && isPrivate(u.hostname) && (u.port || !u.hostname.endsWith('.ts.net'))) u = new URL(`http://${raw}`); } catch { throw bad(); }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) throw bad();
  if (u.protocol === 'http:' && !isPrivate(u.hostname)) throw new RuleError('Fuera de tu red, la dirección tiene que empezar por https://');
  return u.origin;
}

/** Lo que se puede abrir: un grupo de un servidor, con la página, o un grupo de Tricount. */
export type Link = { to: 'group'; server: string; group: string; path: string } | { to: 'tricount'; url: string };
/** El primer enlace que sirve dentro de un texto: una invitación entera, un mensaje o el propio enlace. `null` si no hay. */
export function linkIn(text: string): Link | null {
  const inner = /^ogacount:\/\/abrir\/?\?url=([^&\s]+)/.exec(text.trim())?.[1];
  for (const [raw] of (inner === undefined ? text : decode(inner)).matchAll(/https?:\/\/[^\s<>"'«»]+/gi)) {
    let u: URL, server: string; try { u = new URL(raw.replace(/[).,;:!?\]]+$/, '')); } catch { continue; }
    if (/^(www\.)?tricount\.com$/.test(u.hostname) && u.pathname.length > 1) return { to: 'tricount', url: u.href };
    const [path, group] = /^\/g\/([\w-]{1,64})(?:\/ticket\/[\w-]{1,64})?(?=\/?$)/.exec(u.pathname) ?? []; if (!path || !group) continue;
    try { server = serverUrl(u.href); } catch { continue; } // sin cifrar por internet, o con un usuario dentro
    return { to: 'group', server, group, path };
  }
  return null;
}
const decode = (s: string) => { try { return decodeURIComponent(s); } catch { return ''; } };
/** El mismo enlace, para que lo abra la aplicación. */
export const appLink = (url: string) => `ogacount://abrir?url=${encodeURIComponent(url)}`;
