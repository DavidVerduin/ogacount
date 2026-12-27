/**
 * Lo único que se ve desde la red de casa. Pasa cada petición a la aplicación, que está en una red sin salida, y le dice de dónde viene.
 * Va en su propio contenedor y no sabe nada de gastos: si alguien tomara la aplicación, desde ella solo podría llegar hasta aquí.
 */
import http from 'node:http';
import { listener } from './adapters/http/listener.ts';
import { forward } from './adapters/http/forward.ts';

const [host, port] = (process.env['DOOR_TO'] ?? 'ogacount:4500').split(':'), at = Number(process.env['PORT'] ?? 4500);
const server = listener(forward(new http.Agent({ keepAlive: true, maxSockets: 1500 }), host!, Number(port)));
server.listen(at, () => console.log(`[puerta] escuchando en el puerto ${at}`));
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { server.close(() => process.exit(0)); setTimeout(() => server.closeAllConnections(), 1500).unref(); });
