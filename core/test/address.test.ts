import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { appLink, isPrivate, linkIn, serverUrl } from '../application/address.ts';

test('completa la dirección: sin cifrar solo en casa', () => {
  for (const [text, url] of [
    ['192.0.2.7', 'https://192.0.2.7'], [' 10.0.2.2:4600 ', 'http://10.0.2.2:4600'], ['http://10.0.2.2:4600/g/x?x=1', 'http://10.0.2.2:4600'], ['casa:4600', 'http://casa:4600'], ['CASA.local', 'http://casa.local'],
    ['casa.red.ts.net', 'https://casa.red.ts.net'], ['casa.red.ts.net:4600', 'http://casa.red.ts.net:4600'], ['https://10.0.2.2', 'https://10.0.2.2'], ['gastos.example.com', 'https://gastos.example.com'],
  ] as const) assert.equal(serverUrl(text), url, text);
});
test('rechaza lo que no vale, y sin cifrar fuera de casa', () => {
  for (const t of ['', '   ']) assert.throws(() => serverUrl(t), /Escribe/);
  for (const t of ['no vale', 'ftp://casa', 'xhttp://casa', 'https-x://casa', 'javascript://casa/%0aalert(1)', 'http://yo:clave@casa', 'http://yo@casa', 'http://:clave@casa', 'https://', '10.0.2.2:99999']) assert.throws(() => serverUrl(t), /no es válida/, t);
  for (const t of ['http://gastos.example.com', 'http://10.example.com', 'http://192.168.0.0.example.com', 'http://203.0.113.7', 'http://[2001:db8::1]']) assert.throws(() => serverUrl(t), /https/, t);
});
test('qué direcciones son de casa o de Tailscale', () => {
  for (const h of ['localhost', '127.0.0.1', '10.0.0.0', '192.168.0.0', '172.16.0.0', '172.31.0.0', '100.64.0.0', '100.127.0.0', 'x.ts.net', 'x.local']) assert.ok(isPrivate(h), h);
  for (const h of ['172.15.0.0', '172.32.0.0', '100.63.0.0', '100.128.0.0', '101.64.0.0', '173.16.0.0', '192.0.2.7', '193.168.0.0', 'xts.net', 'x.local.com', 'x.ts.net.com', 'a.b', '[::1]']) assert.ok(!isPrivate(h), h);
});

const G = { to: 'group', server: 'http://10.0.2.2:4500', group: 'aB_-9', path: '/g/aB_-9' };
test('encuentra el enlace de un grupo, suelto o dentro de la invitación', () => {
  for (const t of ['http://10.0.2.2:4500/g/aB_-9', ' http://10.0.2.2:4500/g/aB_-9/ ', 'Entra en «Piso» para compartir gastos:\nhttp://10.0.2.2:4500/g/aB_-9\nContraseña: una dos', 'Mira (http://10.0.2.2:4500/g/aB_-9).', 'http://10.0.2.2:4500/g/aB_-9?volver=x#y', 'https://example.com/ y http://10.0.2.2:4500/g/aB_-9', 'HTTP://10.0.2.2:4500/g/aB_-9']) assert.deepEqual(linkIn(t), G, t);
  assert.deepEqual(linkIn('https://casa.red.ts.net/g/x/ticket/y-1'), { to: 'group', server: 'https://casa.red.ts.net', group: 'x', path: '/g/x/ticket/y-1' });
});
test('encuentra el de Tricount', () => {
  for (const t of ['https://tricount.com/tAbC', 'Únete a mi tricount: https://tricount.com/tAbC.', 'https://www.tricount.com/tAbC']) assert.match(JSON.stringify(linkIn(t)), /^\{"to":"tricount","url":"https:\/\/(www\.)?tricount\.com\/tAbC"\}$/, t);
});
test('lo demás no se abre', () => {
  for (const t of ['', 'hola', 'https://tricount.com', 'https://tricount.com/', 'https://notricount.com/tAbC', 'https://tricount.com.example.com/tAbC', 'http://10.0.2.2:4500/', 'http://10.0.2.2:4500/ajustes', 'http://10.0.2.2:4500/g/', 'http://10.0.2.2:4500/x/g/a', 'http://10.0.2.2:4500/g/a/ajustes', 'http://10.0.2.2:4500/g/a/ticket/', `http://10.0.2.2:4500/g/${'a'.repeat(65)}`, 'http://gastos.example.com/g/a', 'http://yo@10.0.2.2/g/a', 'http://10.0.2.2:99999/g/a', 'javascript:alert(1)', 'ogacount://abrir', 'ogacount://abrir?url=%', 'ogacount://otra?url=http%3A%2F%2F10.0.2.2%2Fg%2Fa']) assert.equal(linkIn(t), null, t);
});
test('el enlace para la aplicación lleva dentro el de la web, y con cualquier texto no falla', () => {
  assert.deepEqual(linkIn(appLink('http://10.0.2.2:4500/g/aB_-9?a=1&b=2')), G); assert.deepEqual(linkIn(appLink('http://10.0.2.2:4500/g/aB_-9').replace('abrir', 'abrir/')), G);
  fc.assert(fc.property(fc.oneof(fc.string(), fc.webUrl({ withFragments: true, withQueryParameters: true }), fc.string().map((s) => `ogacount://abrir?url=${s}`)), (t) => { const l = linkIn(t); return l === null || l.to === 'tricount' || /^https?:\/\/[^/]+$/.test(l.server); }));
});
