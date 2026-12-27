import http, { type RequestListener, type Server } from 'node:http';

/** Servidor que no espera para siempre: abrir muchas conexiones y enviar la petición letra a letra es una forma clásica de tumbarlo. */
export function listener(app: RequestListener, { headersMs = 15_000, requestMs = 180_000 } = {}): Server {
  // Una copia de 20 MB desde un móvil con mala cobertura tarda: por eso la petición entera tiene más margen que sus cabeceras.
  const server = http.createServer({ headersTimeout: headersMs, requestTimeout: requestMs, connectionsCheckingInterval: Math.min(5000, headersMs), maxHeaderSize: 16_384 }, app);
  server.maxConnections = 2000;
  return server;
}
