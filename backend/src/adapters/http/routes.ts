/** Rutas de la API. De esta tabla salen las rutas reales y su descripción: no puede haber una sin la otra. */
import type { Router } from 'express';
import * as c from '../../../../core/application/contract.ts';
import type { Groups } from '../../../../core/application/groups.ts';
import type { Actor } from '../../../../core/application/ports.ts';
import { digits, object, oneOf, optional, text, type Shape } from '../../../../core/application/shape.ts';
import type { Access } from './access.ts';

const MAX = Number.MAX_SAFE_INTEGER;
interface Input { params: Record<string, string>; query: any; body: any; }
export interface Route {
  method: 'get' | 'post'; path: string; summary: string;
  query?: Shape<any>; body?: Shape<any>; response: Shape<any>; status?: number;
  /** `null`: la puede llamar cualquiera. */
  run: ((x: Input, actor: Actor) => unknown) | null; open?: (x: Input) => unknown;
}
const id = text({ max: 64 });

export function routes(groups: Groups, { version, healthy, describe }: { version: string; healthy: () => void; describe: () => unknown }): Route[] {
  return [
    { method: 'get', path: '/health', summary: 'Estado del servicio', response: object({ status: oneOf('ok'), version: text({ max: 20 }) }), run: null, open: () => { healthy(); return { status: 'ok', version }; } },
    { method: 'get', path: '/openapi.json', summary: 'Esta descripción', response: { schema: { type: 'object' }, parse: (v) => v }, run: null, open: describe },
    { method: 'post', path: '/groups', summary: 'Crear un grupo', body: c.newGroup, response: c.group, status: 201, run: ({ body }, actor) => groups.create(actor, body) },
    { method: 'get', path: '/groups/{group}', summary: 'El grupo y los gastos que han cambiado después de `since`', query: object({ since: optional(digits(0, MAX)) }), response: c.snapshot, run: ({ params, query }) => groups.read(params['group']!, query.since) },
    { method: 'post', path: '/groups/{group}/commands', summary: 'Aplicar una orden. Repetirla con el mismo `id` no la aplica dos veces', body: c.command, response: c.result, run: ({ params, body }, actor) => groups.execute(params['group']!, actor, body) },
    { method: 'get', path: '/groups/{group}/history', summary: 'Historial, del más reciente al más antiguo', query: object({ before: optional(digits(1, MAX)), expense: optional(id), limit: optional(digits(1, 100)) }), response: c.history, run: ({ params, query }) => groups.history(params['group']!, query) },
    { method: 'get', path: '/groups/{group}/balances', summary: 'Saldos y pagos para quedar en paz', response: c.balanceSheet, run: ({ params }) => groups.balances(params['group']!) },
    { method: 'get', path: '/groups/{group}/balances/{member}', summary: 'Los gastos que forman el saldo de alguien', response: c.statementOf, run: ({ params }) => groups.statement(params['group']!, params['member']!) },
  ];
}

export function mount(router: Router, list: readonly Route[], access: Access): void {
  for (const r of list) router[r.method](r.path.replace(/\{(\w+)\}/g, ':$1'), async (req, res) => {
    const params = req.params as Record<string, string>;
    // Primero, quién es. Así, quien no puede entrar no aprende nada de los mensajes de error.
    const actor = r.run ? await access(req, params['group'] ?? null) : null;
    const input = { params, query: r.query?.parse({ ...req.query }, '') ?? {}, body: r.body?.parse(req.body, '') };
    res.status(r.status ?? 200).json(await (actor ? r.run!(input, actor) : r.open!(input)));
  });
}
