import http, { type Agent, type OutgoingHttpHeaders, type RequestListener } from 'node:http';

/** Cabeceras que son de cada tramo, y no de la petición. */
const HOP = ['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'proxy-connection', 'te', 'trailer', 'transfer-encoding', 'upgrade'];
/** De dónde viene se escribe aquí: lo que traiga puesto lo ha podido inventar cualquiera. */
const ORIGIN = /^(x-forwarded-|x-real-ip$|forwarded$)/;

/** Reenvía tal cual a `host:port`, también los avisos en vivo, que no terminan. */
export function forward(agent: Agent, host: string, port: number): RequestListener {
  return (req, res) => {
    const named = (req.headers.connection ?? '').toLowerCase().split(',').map((x) => x.trim());
    const headers: OutgoingHttpHeaders = Object.fromEntries(Object.entries(req.headers).filter(([k]) => !HOP.includes(k) && !named.includes(k) && !ORIGIN.test(k)));
    headers['x-forwarded-for'] = req.socket.remoteAddress ?? '';
    const out = http.request({ agent, host, port, method: req.method, path: req.url, headers }, (r) => {
      res.writeHead(r.statusCode!, Object.fromEntries(Object.entries(r.headers).filter(([k]) => !HOP.includes(k))));
      res.flushHeaders(); r.pipe(res); r.on('error', () => res.destroy());
    });
    out.on('error', () => { if (res.headersSent) res.destroy(); else res.writeHead(502, { 'content-type': 'application/json; charset=utf-8' }).end('{"error":"Ogacount se está reiniciando. Prueba dentro de unos segundos"}'); });
    res.on('close', () => out.destroy()); // quien pedía se ha ido
    req.pipe(out);
  };
}
