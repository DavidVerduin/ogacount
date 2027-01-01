/**
 * Avisos a otras aplicaciones cuando cambian los gastos de un grupo.
 * De cada grupo se recuerda por qué cambio va la otra aplicación, y solo se avanza cuando contesta que lo tiene: si está apagada, no se pierde nada.
 * Cada aviso lleva cómo está ahora cada gasto, no lo que pasó: recibirlo dos veces o saltarse los intermedios da lo mismo.
 */
import { statement } from '../domain/balance.ts';
import { categorizer } from '../domain/category.ts';
import { rule } from '../domain/rule.ts';
import type { Viewer } from './access.ts';
import type { HookEvent } from './contract.ts';
import { AccessError, found } from './errors.ts';
import type { Clock, Courier, Hook, Ids, Store, Tx, Vault } from './ports.ts';

export const MAX_HOOKS = 10;
/** Gastos por aviso. Un grupo importado llega en varios. */
const AT_ONCE = 100, FIRST_WAIT = 60_000, LAST_WAIT = 3600_000;
/** Cuánto se espera tras varios fallos seguidos: 1, 2, 4… minutos, y como mucho una hora. */
export const waitAfter = (fails: number): number => Math.min(FIRST_WAIT * 2 ** (fails - 1), LAST_WAIT);

export interface HookDeps { store: Store; clock: Clock; ids: Ids; vault: Pick<Vault, 'sign'>; courier: Courier; log?: (line: string) => void; }
export type Hooks = ReturnType<typeof hookService>;
export function hookService({ store, clock, ids, vault, courier, log = () => {} }: HookDeps) {
  const mine = (v: Viewer | null): string => { if (!v?.user) throw new AccessError('Inicia sesión para continuar'); return v.user.id; };
  const own = async (tx: Tx, user: string, id: string): Promise<Hook> => found((await tx.hooks()).find((h) => h.id === id && h.user === user), 'Ese aviso ya no existe');

  /**
   * Lo que queda por contar de un grupo, en avisos. `upTo`: por qué cambio va la otra aplicación después de cada uno.
   * Los gastos de una importación son un solo cambio: si no caben en un aviso, no se da por contado hasta el último.
   */
  async function pending(tx: Tx, h: Hook, group: string): Promise<{ event: HookEvent; upTo: number }[]> {
    const g = await tx.group(group), grant = await tx.grant(`u:${h.user}`, group), me = grant?.open ? grant.member : null, sent = h.sent[group]!;
    if (!g || !me || (await tx.gate(group))?.deletedAt !== null || (await tx.user(h.user))?.disabled !== false) return []; // espera: puede volver a entrar, o a recuperarlo
    const fresh = await tx.expenses(group, sent), out: { event: HookEvent; upTo: number }[] = []; if (!fresh.length) return out;
    const category = categorizer((await tx.expenses(group)).filter((e) => !e.deleted));
    for (let i = 0; i < fresh.length; i += AT_ONCE) {
      const part = fresh.slice(i, i + AT_ONCE), last = part.at(-1)!.seq, upTo = fresh[i + AT_ONCE]?.seq === last ? last - 1 : last;
      out.push({ upTo: Math.max(sent, upTo), event: {
        group: { id: g.id, name: g.name, currency: g.currency as 'EUR' }, me,
        expenses: part.map((e) => { const l = e.deleted ? undefined : statement([e], me)[0]; return { id: e.id, deleted: e.deleted, title: e.title, date: e.date, kind: e.kind, category: category(e), credit: l?.credit ?? 0, share: l?.share ?? 0, net: l?.net ?? 0 }; }),
      } });
    }
    return out;
  }
  /** Guarda cómo ha ido, sobre lo que haya ahora: mientras se enviaba han podido quitarlo o cambiarlo. */
  const note = (id: string, edit: (h: Hook) => Partial<Hook>) => store.atomic(async (tx) => { const h = (await tx.hooks()).find((x) => x.id === id); if (h) await tx.saveHook({ ...h, ...edit(h) }); return h !== undefined; });
  async function send(h: Hook): Promise<void> {
    for (const group of Object.keys(h.sent)) for (const { event, upTo } of await store.atomic((tx) => pending(tx, h, group))) {
      const body = JSON.stringify(event), at = Math.floor(clock.now() / 1000);
      try { await courier.send(h.url, `t=${at},v1=${vault.sign(h.secret, `${at}.${body}`)}`, body); }
      catch (e) { if (!h.fails) log(`no se ha podido avisar: ${e instanceof Error ? e.message : e}`); await note(h.id, (x) => ({ fails: x.fails + 1, nextAt: clock.now() + waitAfter(x.fails + 1) })); return; }
      if (!(await note(h.id, (x) => ({ fails: 0, nextAt: 0, ...(group in x.sent ? { sent: { ...x.sent, [group]: upTo } } : {}) })))) return;
    }
  }
  let running: Promise<void> | null = null, again = false;

  return {
    list: (v: Viewer | null) => store.atomic(async (tx) => { const user = mine(v); return { hooks: (await tx.hooks()).filter((h) => h.user === user).map((h) => ({ id: h.id, name: h.name, url: h.url, groups: Object.keys(h.sent), retryAt: h.fails ? h.nextAt : null })) }; }),
    /** Pedir avisos en una dirección, desde ahora. Repetirlo con la misma cambia de qué grupos, y los que ya estaban siguen por donde iban. */
    save: (v: Viewer | null, { name, url, groups }: { name: string; url: string; groups: string[] }) => store.atomic(async (tx) => {
      const user = mine(v), all = (await tx.hooks()).filter((h) => h.user === user), old = all.find((h) => h.url === url), sent: Record<string, number> = {};
      rule(courier.allows(url), 'Quien administra Ogacount no ha permitido avisar a esa dirección'); rule(old || all.length < MAX_HOOKS, `Como mucho, ${MAX_HOOKS} direcciones`);
      for (const g of groups) { if (!(await tx.grant(`u:${user}`, g))?.open) throw new AccessError('Entra con el enlace y la contraseña del grupo'); sent[g] = old?.sent[g] ?? (await tx.group(g))!.seq; }
      const h: Hook = { id: old?.id ?? ids.next(), user, name, url, secret: old?.secret ?? ids.next() + ids.next(), sent, createdAt: old?.createdAt ?? clock.now(), fails: 0, nextAt: 0 };
      await tx.saveHook(h); return { id: h.id, secret: h.secret };
    }),
    remove: (v: Viewer | null, id: string) => store.atomic(async (tx) => { await own(tx, mine(v), id); await tx.deleteHook(id); return { ok: true }; }),
    /** Envía lo que haya pendiente. Si ya se está enviando, al terminar da otra vuelta. */
    deliver(): Promise<void> {
      if (running) { again = true; return running; }
      running = (async () => {
        do { again = false; const now = clock.now(); await Promise.all((await store.atomic((tx) => tx.hooks())).filter((h) => h.nextAt <= now).map(send)); } while (again);
      })().finally(() => { running = null; });
      return running;
    },
  };
}
