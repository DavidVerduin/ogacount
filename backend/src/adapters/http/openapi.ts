/** Descripción OpenAPI 3.1 a partir de la tabla de rutas. */
import { clash, hookEvent } from '../../../../core/application/contract.ts';
import { list, object, optional, text } from '../../../../core/application/shape.ts';
import type { Route } from './routes.ts';

export const problem = object({ error: text({ max: 500 }), clashes: optional(list(clash, 2000)) });
const json = (schema: unknown, type = 'application/json') => ({ content: { [type]: { schema } } });
const param = (name: string, where: 'path' | 'query', schema: unknown = { type: 'string' }) => ({ name, in: where, required: where === 'path', schema });

export function openapi(list: readonly Route[], version: string) {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const r of list) {
    const query = Object.entries((r.query?.schema['properties'] ?? {}) as Record<string, unknown>);
    (paths[r.path] ??= {})[r.method] = {
      summary: r.summary, ...(r.key ? { description: r.key === 'read' ? 'Vale cualquier llave de acceso.' : 'Con llave de acceso, tiene que ser de escritura.', security: [{ llave: [] }, {}] } : {}),
      parameters: [...[...r.path.matchAll(/\{(\w+)\}/g)].map((m) => param(m[1]!, 'path')), ...query.map(([k, s]) => param(k, 'query', s))],
      ...(r.body ? { requestBody: { required: true, ...json(r.body.schema) } } : {}),
      responses: { [r.status ?? 200]: { description: r.stream ? 'Un aviso en cada `data`, mientras la conexión siga abierta' : 'Correcto', ...json(r.response.schema, r.stream ? 'text/event-stream' : undefined) }, default: { description: 'No se ha podido hacer. `error` se puede enseñar a la persona', ...json(problem.schema) } },
    };
  }
  return { openapi: '3.1.0', info: { title: 'Ogacount', version, description: 'Importes en céntimos enteros y fechas `AAAA-MM-DD`. Los identificadores los crea el cliente.' }, servers: [{ url: '/api/v1' }], paths,
    components: { securitySchemes: { llave: { type: 'http', scheme: 'bearer', description: 'Una llave creada en «Mi cuenta». Sin ella, la sesión del navegador.' } } },
    webhooks: { expenses: { post: { summary: 'Han cambiado gastos de un grupo. Se envía a las direcciones pedidas en `/hooks`', parameters: [{ name: 'X-Ogacount-Signature', in: 'header', required: true, description: '`t=<segundos>,v1=<HMAC-SHA256 en hexadecimal de «t.cuerpo» con el secreto>`', schema: { type: 'string' } }], requestBody: { required: true, ...json(hookEvent.schema) }, responses: { '2XX': { description: 'Recibido. Con cualquier otra respuesta, o sin ella, se repite más tarde' } } } } },
  };
}
