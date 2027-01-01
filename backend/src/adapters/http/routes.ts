/** Rutas de la API. De esta tabla salen las rutas reales y su descripción: no puede haber una sin la otra. */
import type { Router } from 'express';
import { NOT_FOR_KEYS, type AccessControl, type Viewer } from '../../../../core/application/access.ts';
import { ForbiddenError, TooManyError } from '../../../../core/application/errors.ts';
import * as c from '../../../../core/application/contract.ts';
import type { ForeignGroups } from '../../../../core/application/foreign.ts';
import type { Groups } from '../../../../core/application/groups.ts';
import type { Hooks } from '../../../../core/application/hooks.ts';
import type { Rates } from '../../../../core/application/rates.ts';
import type { Live } from '../../../../core/application/live.ts';
import type { Actor } from '../../../../core/application/ports.ts';
import { digits, integer, object, oneOf, optional, text, type Shape } from '../../../../core/application/shape.ts';
import { usageReport, type UsageControl } from '../../../../core/application/usage.ts';
import { keepToken, originOf, tokenOf } from './session.ts';
import { channels, type Channel } from './stream.ts';

const MAX = Number.MAX_SAFE_INTEGER;
interface Input {
  params: Record<string, string>; query: any; body: any;
  viewer: Viewer | null; origin: string;
  /** Quién es dentro del grupo de la dirección. */
  actor: Actor;
  /** Cambia la llave de la sesión del navegador. */
  keep(token: string | null): void;
  /** Deja la conexión abierta para enviar avisos. Solo en las rutas con `stream`. */
  listen(): Channel;
}
export interface Route {
  method: 'get' | 'post' | 'put' | 'patch' | 'delete'; path: string; summary: string;
  query?: Shape<any>; body?: Shape<any>; response: Shape<any>; status?: number;
  /** Por defecto, en las rutas de un grupo hay que haber entrado en él. */
  open?: boolean;
  /** No contesta una vez, sino que va enviando avisos con la forma de `response`. */
  stream?: boolean;
  /** Admite un fichero entero, y por eso exige cuenta antes de leerlo. */
  upload?: boolean;
  /** Solo desde la red de casa: por la entrada de internet no se atiende, ni con la contraseña de quien administra. */
  local?: boolean;
  /** Otra aplicación puede usarla con una llave: de lectura, o solo de escritura. Sin decirlo, ninguna. */
  key?: 'read' | 'write';
  run(x: Input): unknown;
}
export interface RouteDeps { groups: Groups; foreign: ForeignGroups; hooks: Hooks; rates: Rates; live: Live; access: AccessControl; usage: UsageControl; version: string; /** Número de la última aplicación de Android publicada. Cero si no se sabe. */ apk: number; /** Distinto en cada arranque: si dos direcciones dicen el mismo, son el mismo servidor. */ run: string; healthy: () => void; describe: () => unknown; }
const id = text({ max: 64 });

export function routes({ groups, foreign, hooks, rates, live, access, usage, version, apk, run, healthy, describe }: RouteDeps): Route[] {
  const G = '/groups/{group}', group = (x: Input) => x.params['group']!;
  return [
    { method: 'get', path: '/health', key: 'read', summary: 'Estado del servicio', response: object({ status: oneOf('ok'), version: text({ max: 20 }) }), run: () => { healthy(); return { status: 'ok', version }; } },
    { method: 'get', path: '/version', key: 'read', summary: 'Última versión publicada de la aplicación de Android. `run` cambia en cada arranque: dos direcciones con el mismo son el mismo servidor', response: object({ apk: integer(0, MAX), run: id }), run: () => ({ apk, run }) },
    { method: 'get', path: '/openapi.json', key: 'read', summary: 'Esta descripción', response: { schema: { type: 'object' }, parse: (v) => v }, run: describe },

    { method: 'get', path: '/session', key: 'read', summary: 'Quién ha entrado', response: c.sessionInfo, run: (x) => access.info(x.viewer) },
    { method: 'post', path: '/session', summary: 'Entrar con una cuenta', body: c.credentials, response: c.account, run: async (x) => { const r = await access.login(x.origin, x.viewer, x.body); x.keep(r.token); return r.user; } },
    { method: 'delete', path: '/session', summary: 'Salir', response: c.done, run: async (x) => { x.keep(null); return access.logout(x.viewer); } },
    { method: 'post', path: '/accounts', summary: 'Crear una cuenta. Conserva los grupos en los que se había entrado sin ella', body: c.signup, response: c.account, status: 201, run: async (x) => { const r = await access.register(x.origin, x.viewer, x.body); x.keep(r.token); return r.user; } },
    { method: 'patch', path: '/me', summary: 'Cambiar el nombre o la contraseña de la cuenta', body: c.profile, response: c.account, run: async (x) => { const r = await access.update(x.origin, x.viewer, x.body); if (r.token) x.keep(r.token); return r.user; } },

    { method: 'get', path: '/keys', summary: 'Mis llaves para otras aplicaciones', response: c.keyList, run: (x) => access.keys(x.viewer) },
    { method: 'post', path: '/keys', summary: 'Crear una llave. Se dice solo esta vez, y se usa en la cabecera `Authorization: Bearer`', body: c.newKey, response: c.keyMade, status: 201, run: (x) => access.addKey(x.viewer, x.body) },
    { method: 'delete', path: '/keys/{key}', summary: 'Anular una llave. Deja de valer al momento', response: c.done, run: (x) => access.dropKey(x.viewer, x.params['key']!) },
    { method: 'get', path: '/hooks', key: 'read', summary: 'A qué direcciones se avisa cuando cambian gastos', response: c.hookList, run: (x) => hooks.list(x.viewer) },
    { method: 'put', path: '/hooks', key: 'write', summary: 'Pedir avisos en una dirección, desde ahora. Repetirlo con la misma cambia de qué grupos', body: c.newHook, response: c.hookMade, run: (x) => hooks.save(x.viewer, x.body) },
    { method: 'delete', path: '/hooks/{hook}', key: 'write', summary: 'Dejar de avisar a una dirección', response: c.done, run: (x) => hooks.remove(x.viewer, x.params['hook']!) },

    { method: 'get', path: '/groups', key: 'read', summary: 'Mis grupos, con mi saldo en cada uno', response: c.groupList, run: (x) => access.myGroups(x.viewer) },
    { method: 'get', path: '/people', key: 'read', summary: 'Lo pendiente con cada persona con quien comparto más de un grupo', response: c.debts, run: (x) => access.people(x.viewer) },
    { method: 'post', path: '/groups', summary: 'Crear un grupo. Exige cuenta', body: c.newGroup, response: c.lobby, status: 201, run: (x) => access.createGroup(x.viewer, x.body) },
    { method: 'post', path: '/groups/import', summary: 'Crear un grupo a partir de una copia. Exige cuenta', upload: true, body: c.restored, response: c.lobby, status: 201, run: (x) => access.importGroup(x.viewer, x.body) },
    { method: 'post', path: '/foreign', summary: 'Qué se traería de un enlace de Tricount. No guarda nada. Exige cuenta', body: c.foreignLink, response: c.foreignPreview, run: (x) => foreign.preview(x.viewer, x.body.link) },
    { method: 'post', path: '/foreign/groups', summary: 'Crear un grupo con lo que hay en un enlace de Tricount. Exige cuenta', body: c.foreignGroup, response: c.lobby, status: 201, run: (x) => foreign.create(x.viewer, x.body) },
    { method: 'get', path: `${G}/foreign`, summary: 'Qué hay nuevo en el grupo de Tricount del que viene este. Exige cuenta', response: c.foreignPreview, run: (x) => foreign.pending(x.viewer, group(x)) },
    { method: 'post', path: `${G}/foreign`, summary: 'Traer lo nuevo, en un solo cambio que se puede deshacer. Exige cuenta', body: c.foreignMore, response: c.result, run: (x) => foreign.bring(x.viewer, group(x), x.actor, x.body.id) },
    { method: 'post', path: `${G}/enter`, summary: 'Entrar en un grupo con su contraseña', open: true, body: c.entry, response: c.lobby, run: async (x) => { const r = await access.enter(x.origin, x.viewer, group(x), x.body.password); if (r.token) x.keep(r.token); return r.lobby; } },
    { method: 'get', path: `${G}/me`, key: 'read', summary: 'Quién soy en el grupo, y quiénes hay', response: c.lobby, run: (x) => access.lobby(x.viewer, group(x)) },
    { method: 'put', path: `${G}/me`, summary: 'Decir quién soy en el grupo', body: c.choice, response: c.lobby, run: (x) => access.choose(x.viewer, group(x), x.body.member) },
    { method: 'delete', path: `${G}/me`, summary: 'Quitar el grupo de mi lista', response: c.done, run: (x) => access.leave(x.viewer, group(x)) },
    { method: 'get', path: `${G}/invitation`, summary: 'Contraseña para invitar a otros', response: c.invitation, run: (x) => access.invitation(x.viewer, group(x)) },
    { method: 'post', path: `${G}/invitation`, summary: 'Contraseña nueva. Solo quien creó el grupo', body: c.newLock, response: c.invitation, run: (x) => access.renewPassword(x.viewer, group(x), x.body) },

    { method: 'get', path: G, key: 'read', summary: 'El grupo y los gastos que han cambiado después de `since`', query: object({ since: optional(digits(0, MAX)) }), response: c.snapshot, run: (x) => groups.read(group(x), x.query.since) },
    { method: 'delete', path: G, summary: 'Borrar el grupo para todos. Solo quien lo creó, que puede recuperarlo durante 30 días', response: c.done, run: (x) => access.deleteGroup(x.viewer, group(x)) },
    { method: 'post', path: `${G}/recover`, summary: 'Recuperar un grupo borrado. Solo quien lo creó', open: true, response: c.done, run: (x) => access.recoverGroup(x.viewer, group(x)) },
    { method: 'get', path: `${G}/export`, key: 'read', summary: 'Copia completa: el grupo, los gastos y el historial', response: c.backup, run: (x) => groups.backup(group(x)) },
    {
      method: 'get', path: `${G}/live`, key: 'read', summary: 'Avisos en vivo (SSE). Con `expense`, también quién más tiene abierto ese gasto', query: object({ expense: optional(id) }), response: c.liveEvent, stream: true,
      // Primero se apunta y después dice por dónde va el grupo: así no se escapa lo que ocurra entre medias.
      run: async (x) => { const out = x.listen(); out.closed(live.watch(group(x), { member: x.actor.member, expense: x.query.expense ?? null, send: out.send })); out.send({ type: 'changed', seq: (await groups.read(group(x), MAX)).group.seq }); },
    },
    { method: 'post', path: `${G}/commands`, key: 'write', summary: 'Aplicar una orden. Repetirla con el mismo `id` no la aplica dos veces', body: c.command, response: c.result, run: (x) => groups.execute(group(x), x.actor, x.body) },
    { method: 'get', path: `${G}/rate`, key: 'read', summary: 'A cuánto estaba una moneda un día, para un gasto de este grupo. Es una ayuda: se guarda el que diga quien apunta el gasto', query: c.rateQuery, response: c.rate, run: async (x) => rates.on(x.query.currency, (await groups.read(group(x), MAX)).group.currency, x.query.date) },
    { method: 'get', path: `${G}/history`, key: 'read', summary: 'Historial, del más reciente al más antiguo', query: object({ before: optional(digits(1, MAX)), expense: optional(id), limit: optional(digits(1, 100)) }), response: c.history, run: (x) => groups.history(group(x), x.query) },
    { method: 'get', path: `${G}/balances`, key: 'read', summary: 'Saldos y pagos para quedar en paz', response: c.balanceSheet, run: (x) => groups.balances(group(x)) },
    { method: 'get', path: `${G}/balances/{member}`, key: 'read', summary: 'Los gastos que forman el saldo de alguien', response: c.statementOf, run: (x) => groups.statement(group(x), x.params['member']!) },

    { method: 'post', path: '/usage', summary: 'Medición de uso: recorridos, sin importes, nombres ni quién es', body: usageReport, response: c.stored, run: (x) => usage.record(x.origin, x.viewer, x.body) },

    { method: 'get', path: '/admin', local: true, summary: 'Cuentas y registro', response: c.adminView, run: (x) => { access.admin(x.viewer); return access.overview(); } },
    { method: 'put', path: '/admin/registration', local: true, summary: 'Abrir o cerrar el registro', body: c.registration, response: c.registration, run: (x) => { access.admin(x.viewer); return access.setRegistration(x.body.registrationOpen); } },
    { method: 'patch', path: '/admin/users/{user}', local: true, summary: 'Desactivar una cuenta o ponerle otra contraseña', body: c.userEdit, response: c.done, run: (x) => { access.admin(x.viewer); return access.editUser(x.viewer!, x.params['user']!, x.body); } },
  ];
}

const NOBODY: Actor = { id: '', name: '', member: null };
/** `remote`: es la entrada de internet. `mayWrite`: si esa persona puede hacer otro cambio ya. */
export interface MountOptions { sessionMs: number; remote: boolean; mayWrite(subject: string): boolean; pingMs?: number | undefined; }
export function mount(router: Router, list: readonly Route[], access: AccessControl, { sessionMs, remote, mayWrite, pingMs }: MountOptions): void {
  const open = channels();
  for (const r of list) router[r.method](r.path.replace(/\{(\w+)\}/g, ':$1'), async (req, res) => {
    res.locals['route'] = `${r.method.toUpperCase()} ${r.path}`; // la dirección real lleva el enlace del grupo: al registro solo va esto
    if (r.local && remote) throw new ForbiddenError('La administración solo funciona desde la red de casa');
    const params = req.params as Record<string, string>, token = tokenOf(req, remote), viewer = await access.viewer(token), keep = (t: string | null) => keepToken(req, res, t, sessionMs, remote);
    if (viewer?.key && (!r.key || (r.key === 'write' && !viewer.key.write))) throw new ForbiddenError(r.key ? 'Esta llave es solo de lectura' : NOT_FOR_KEYS);
    if (viewer && r.method !== 'get' && !mayWrite(viewer.subject)) throw new TooManyError('Vas demasiado deprisa. Espera un minuto');
    if (viewer?.renewed) keep(token);
    // Primero, quién es. Así, quien no puede entrar no aprende nada de los mensajes de error.
    const actor = params['group'] !== undefined && !r.open ? await access.actor(viewer, params['group']) : NOBODY;
    const query = r.query?.parse({ ...req.query }, '') ?? {}, body = r.body?.parse(req.body, '');
    const listen = () => open(viewer!.subject, res, () => access.allowed(token, params['group']!), pingMs), out = await r.run({ params, query, body, viewer, origin: originOf(req.ip), actor, keep, listen });
    if (!r.stream) res.status(r.status ?? 200).json(out);
  });
}
