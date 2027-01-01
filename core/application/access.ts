/** Quién entra y en qué grupos: cuentas, invitados con contraseña y administración. */
import { settle, sumOf } from '../domain/balance.ts';
import { fold, together, type Group } from '../domain/group.ts';
import { rule } from '../domain/rule.ts';
import { unpack } from './backup.ts';
import type { Account, Backup, Lobby, NewGroup, Signup } from './contract.ts';
import { AccessError, ConflictError, ForbiddenError, found, NotFoundError } from './errors.ts';
import { balancesOf, buildGroup } from './groups.ts';
import { limiter } from './limiter.ts';
import { weakness } from './password.ts';
import type { Actor, Clock, Grant, Ids, Key, Prefs, Session, Store, Tx, User, Vault } from './ports.ts';
import { newPassword, tidy } from './words.ts';

export interface Policy { sessionMs: number; attempts: number; windowMs: number; signupsPerHour: number; importsPerHour: number; }
export const POLICY: Policy = { sessionMs: 180 * 864e5, attempts: 10, windowMs: 15 * 60_000, signupsPerHour: 10, importsPerHour: 20 };
export interface AccessDeps { store: Store; clock: Clock; ids: Ids; vault: Vault; policy?: Partial<Policy>; }
/** Quien hace la petición: una cuenta o un invitado. `renewed`: la sesión se ha alargado. `key`: es otra aplicación, con una llave de esa cuenta. */
export interface Viewer { session: Session; user: User | null; subject: string; renewed: boolean; key?: Key; }
export type AccessControl = ReturnType<typeof accessService>;

export const SIGN_IN = 'Inicia sesión para continuar';
const NOT_IN = 'Entra con el enlace y la contraseña del grupo', NO_MEMBER = 'Esa persona no está en el grupo', GONE = 'Quien creó este grupo lo ha borrado';
/** Lo que no puede hacer una llave, sea de lectura o de escritura. */
export const NOT_FOR_KEYS = 'Eso no se puede hacer con una llave de acceso', MAX_KEYS = 20;
/** Cada cuánto se anota que una llave se usa: escribirlo en cada petición sería de más. */
const USED_EVERY = 3600_000;
/** Días para recuperar un grupo borrado. */
export const RECOVER_DAYS = 30;
const REGISTRATION = 'registrationOpen';
const strong = (password: string, ...names: string[]): void => { const why = weakness(password, ...names); rule(why === null, why ?? ''); };
export const publicUser = ({ id, username, displayName, role, prefs }: User): Account => ({ id, username, displayName, role, prefs });

export function accessService({ store, clock, ids, vault, policy }: AccessDeps) {
  const p = { ...POLICY, ...policy };
  const tries = limiter(clock, p.attempts, p.windowMs), wide = limiter(clock, p.attempts * 10, p.windowMs), signups = limiter(clock, p.signupsPerHour, 3600_000), imports = limiter(clock, p.importsPerHour, 3600_000);
  /** Por origen y, con más margen, por lo que se intenta abrir: un tercero no deja fuera a nadie con unos pocos fallos. */
  const attempt = (origin: string, kind: 'cuenta' | 'grupo', name: string) => {
    const near = `${origin}|${kind}`, target = `${kind}:${name}`;
    tries.hit(near); wide.hit(target);
    return () => { tries.forgive(near); wide.forgive(target); };
  };

  async function viewerIn(tx: Tx, token: string | null, extend = true): Promise<Viewer | null> {
    const digest = token ? vault.digest(token) : '', s = token ? await tx.session(digest) : null;
    if (token && !s) return byKey(tx, digest);
    if (!s || s.expiresAt <= clock.now()) return null;
    const user = s.user ? await tx.user(s.user) : null;
    if (s.user && (!user || user.disabled)) return null;
    // Con uso, la sesión se alarga: una aplicación instalada no debe pedir la contraseña cada poco.
    const renewed = extend && s.expiresAt - clock.now() < p.sessionMs / 2, session = renewed ? { ...s, expiresAt: clock.now() + p.sessionMs } : s;
    if (renewed) await tx.saveSession(session);
    return { session, user, subject: user ? `u:${user.id}` : `s:${s.id}`, renewed };
  }
  async function byKey(tx: Tx, digest: string): Promise<Viewer | null> {
    const key = await tx.key(digest), user = key && (await tx.user(key.user)), now = clock.now();
    if (!user || user.disabled) return null;
    if (now - (key.usedAt ?? 0) > USED_EVERY) await tx.saveKey({ ...key, usedAt: now });
    return { session: { id: key.id, digest, user: user.id, expiresAt: Infinity }, user, subject: `u:${user.id}`, renewed: false, key };
  }
  async function openSession(tx: Tx, user: string | null): Promise<{ token: string; session: Session }> {
    await tx.purgeSessions(clock.now());
    const token = ids.next() + ids.next(), session = { id: ids.next(), digest: vault.digest(token), user, expiresAt: clock.now() + p.sessionMs };
    await tx.saveSession(session);
    return { token, session };
  }
  /** Lo que tenía el invitado pasa a su cuenta: sigue siendo la misma persona en cada grupo. */
  async function signIn(tx: Tx, before: Viewer | null, user: User): Promise<{ token: string; user: Account }> {
    if (before && !before.user) for (const g of await tx.grantsOf(before.subject)) {
      const own = await tx.grant(`u:${user.id}`, g.group);
      if (g.open) await tx.saveGrant({ ...g, subject: `u:${user.id}`, member: own?.member ?? g.member });
      await tx.deleteGrant(before.subject, g.group);
    }
    if (before) await tx.deleteSession(before.session.digest);
    return { token: (await openSession(tx, user.id)).token, user: publicUser(user) };
  }
  /** La persona, no una aplicación con su llave: la cuenta, las llaves y crear o borrar grupos son cosa suya. */
  const account = (v: Viewer | null): User => { if (!v?.user) throw new AccessError(SIGN_IN); if (v.key) throw new ForbiddenError(NOT_FOR_KEYS); return v.user; };
  const isGone = async (tx: Tx, group: string) => ((await tx.gate(group))?.deletedAt ?? null) !== null;
  const openGrant = async (tx: Tx, v: Viewer | null, group: string): Promise<Grant> => {
    const g = v && (await tx.grant(v.subject, group));
    if (!g?.open) throw new AccessError(NOT_IN);
    if (await isGone(tx, group)) throw new NotFoundError(GONE); // ya había entrado: puede saberlo
    return g;
  };
  const isOwner = async (tx: Tx, v: Viewer, group: string) => v.user !== null && (await tx.gate(group))?.owner === v.user.id;
  const onlyOwner = async (tx: Tx, v: Viewer | null, group: string) => { await openGrant(tx, v, group); if (!(await isOwner(tx, v!, group))) throw new ForbiddenError('Solo puede hacerlo quien creó el grupo'); };
  async function lobbyOf(tx: Tx, v: Viewer, group: string): Promise<Lobby> {
    const g = found(await tx.group(group), NOT_IN), all = await tx.grantsIn(group), taken = new Set(all.filter((x) => x.open && x.subject !== v.subject).map((x) => x.member));
    return { id: g.id, name: g.name, me: all.find((x) => x.subject === v.subject)!.member, owner: await isOwner(tx, v, group), imported: (await tx.source(group)) !== null, members: g.members.filter((m) => m.active).map((m) => ({ id: m.id, name: m.name, taken: taken.has(m.id) })) };
  }
  /** Guarda un grupo nuevo, su puerta y a quien lo crea dentro de él. */
  async function own(tx: Tx, v: Viewer, user: User, group: Group, member: string | null, fill: () => Promise<void>): Promise<Lobby> {
    const gate = await tx.gate(group.id);
    if (gate) { if (gate.owner !== user.id || gate.deletedAt !== null) throw new ConflictError('Ese grupo ya existe'); return lobbyOf(tx, v, group.id); } // el mismo envío, repetido
    await tx.saveGroup(group); await fill();
    await tx.saveGate({ group: group.id, owner: user.id, password: newPassword(vault.int), deletedAt: null });
    await tx.saveGrant({ subject: v.subject, group: group.id, member, open: true });
    return lobbyOf(tx, v, group.id);
  }
  const registrationOpen = async (tx: Tx) => (await tx.setting(REGISTRATION)) === true;
  const canRegister = async (tx: Tx, v: Viewer | null) => (await registrationOpen(tx)) || (v !== null && !v.user && (await tx.grantsOf(v.subject)).some((g) => g.open));

  return {
    viewer: (token: string | null) => store.atomic((tx) => viewerIn(tx, token)),
    /** Si todavía puede ver el grupo. No alarga la sesión: quien solo escucha no recibe respuestas en las que renovar la cookie. */
    allowed: (token: string | null, group: string): Promise<boolean> => store.atomic(async (tx) => { const v = await viewerIn(tx, token, false); return v !== null && (await tx.grant(v.subject, group))?.open === true && !(await isGone(tx, group)); }),
    /** Quién hace un cambio en un grupo, si ha entrado. El mismo error si no existe: no se aprende nada probando enlaces. */
    actor: (v: Viewer | null, group: string): Promise<Actor> => store.atomic(async (tx) => {
      const g = await openGrant(tx, v, group), name = (await tx.group(group))?.members.find((m) => m.id === g.member)?.name;
      return { id: g.subject, member: g.member, name: name ?? v!.user?.displayName ?? 'Invitado' };
    }),

    // Cuentas
    info: (v: Viewer | null) => store.atomic(async (tx) => ({ user: v?.user ? publicUser(v.user) : null, canRegister: await canRegister(tx, v) })),
    async login(origin: string, v: Viewer | null, input: { username: string; password: string }) {
      const username = input.username.trim().toLowerCase(), forgive = attempt(origin, 'cuenta', username);
      const user = await store.atomic((tx) => tx.userByName(username));
      if (!(await vault.verify(input.password, user?.passwordHash ?? null))) throw new AccessError('Usuario o contraseña incorrectos');
      if (user!.disabled) throw new ForbiddenError('Esta cuenta está desactivada');
      forgive();
      return store.atomic((tx) => signIn(tx, v, user!));
    },
    async register(origin: string, v: Viewer | null, input: Signup) {
      if (!(await store.atomic((tx) => canRegister(tx, v)))) throw new ForbiddenError('El registro está cerrado. Puedes crear tu cuenta desde un grupo en el que hayas entrado');
      strong(input.password, input.username, input.displayName); signups.hit(origin);
      const passwordHash = await vault.hash(input.password), username = input.username.toLowerCase();
      return store.atomic(async (tx) => {
        if (await tx.userByName(username)) throw new ConflictError('Ese nombre de usuario ya existe');
        const user: User = { id: ids.next(), username, displayName: input.displayName, passwordHash, role: 'user', disabled: false, createdAt: clock.now(), prefs: {} };
        await tx.saveUser(user);
        return signIn(tx, v, user);
      });
    },
    logout: (v: Viewer | null) => store.atomic(async (tx) => { if (v) await tx.deleteSession(v.session.digest); return { ok: true }; }),
    /** Cambiar la contraseña cierra las demás sesiones, y devuelve la llave de una nueva. */
    async update(origin: string, v: Viewer | null, input: { displayName?: string | undefined; prefs?: Prefs | undefined; password?: string | undefined; currentPassword?: string | undefined }): Promise<{ token: string | null; user: Account }> {
      const now = account(v); let passwordHash = now.passwordHash;
      if (input.password !== undefined) {
        const forgive = attempt(origin, 'cuenta', now.username);
        if (!(await vault.verify(input.currentPassword ?? '', now.passwordHash))) throw new ForbiddenError('La contraseña actual no es correcta');
        forgive(); strong(input.password, now.username, now.displayName); passwordHash = await vault.hash(input.password);
      }
      return store.atomic(async (tx) => {
        const saved = found(await tx.user(now.id), SIGN_IN), user = { ...saved, displayName: input.displayName ?? saved.displayName, passwordHash, prefs: { ...saved.prefs, ...input.prefs } };
        await tx.saveUser(user);
        if (input.password === undefined) return { token: null, user: publicUser(user) };
        await tx.deleteSessionsOf(user.id);
        return { token: (await openSession(tx, user.id)).token, user: publicUser(user) };
      });
    },

    // Llaves para otras aplicaciones
    keys: (v: Viewer | null) => store.atomic(async (tx) => ({ keys: (await tx.keysOf(account(v).id)).map(({ id, name, write, createdAt, usedAt }) => ({ id, name, write, createdAt, usedAt })) })),
    /** La llave se dice una vez. Cambiar la contraseña no la anula: se anula aparte. */
    addKey: (v: Viewer | null, { name, write }: { name: string; write: boolean }) => store.atomic(async (tx) => {
      const user = account(v).id, token = `ogc_${ids.next()}${ids.next()}`, id = ids.next(); rule((await tx.keysOf(user)).length < MAX_KEYS, `Como mucho, ${MAX_KEYS} llaves`);
      await tx.saveKey({ id, digest: vault.digest(token), user, name, write, createdAt: clock.now(), usedAt: null }); return { id, key: token };
    }),
    dropKey: (v: Viewer | null, id: string) => store.atomic(async (tx) => { found((await tx.keysOf(account(v).id)).find((k) => k.id === id), 'Esa llave ya no existe'); await tx.deleteKey(id); return { ok: true }; }),

    // Grupos
    createGroup: (v: Viewer | null, { me, ...input }: NewGroup): Promise<Lobby> => store.atomic(async (tx) => {
      const user = account(v), group = buildGroup(input, clock.now());
      rule(group.members.some((m) => m.id === me), 'Indica quién eres tú');
      return own(tx, v!, user, group, me, async () => {});
    }),
    /** Antes de leer el fichero: puede ser grande y comprobarlo cuesta, así que hace falta cuenta y hay un tope. */
    startImport: (v: Viewer | null): void => imports.hit(account(v).id),
    /** Un grupo a partir de una copia. Es de quien la importa, con contraseña nueva. Si alguien se llama igual, se da por hecho que es esa persona. */
    importGroup: async (v: Viewer | null, { id, file }: { id: string; file: Backup }): Promise<Lobby> => {
      const user = account(v), { group, expenses, changes } = unpack(file, id), me = group.members.filter((m) => m.active && fold(m.name) === fold(user.displayName))[0]?.id ?? null;
      return store.atomic((tx) => own(tx, v!, user, group, me, async () => { for (const e of expenses) await tx.saveExpense(id, e); for (const c of changes) await tx.addChange(id, c); }));
    },
    /** Guarda un grupo traído de otra aplicación, con lo que `fill` ponga dentro. */
    adopt: (v: Viewer | null, group: Group, me: string, fill: (tx: Tx) => Promise<void>): Promise<Lobby> => store.atomic(async (tx) => { const user = account(v); rule(group.members.some((m) => m.active && m.id === me), 'Indica quién eres tú'); return own(tx, v!, user, group, me, () => fill(tx)); }),
    myGroups: (v: Viewer | null) => store.atomic(async (tx) => {
      const out = [], deleted = [];
      for (const { group, member } of v ? (await tx.grantsOf(v.subject)).filter((g) => g.open) : []) {
        const g = found(await tx.group(group), NOT_IN), gate = await tx.gate(group);
        if (gate?.deletedAt != null) { if (gate.owner === v!.user?.id) deleted.push({ id: g.id, name: g.name, until: gate.deletedAt + RECOVER_DAYS * 864e5 }); continue; }
        const us = member ? together(g.members, member) : [], balance = us.length ? sumOf(await balancesOf(tx, g), us) : 0;
        out.push({ id: g.id, name: g.name, currency: g.currency as 'EUR', me: member, owner: await isOwner(tx, v!, group), archived: g.archived, people: g.members.filter((m) => m.active).length, balance, joint: us.length > 1 });
      }
      return { groups: out, deleted };
    }),
    /** Lo pendiente con cada persona con quien comparto más de un grupo. A los demás se les reconoce por su cuenta: dos que se llaman igual pueden no ser la misma persona. */
    people: (v: Viewer | null) => store.atomic(async (tx) => {
      const met = new Map<string, { called: string; id: string; name: string; currency: 'EUR'; amount: number }[]>(), abc = new Intl.Collator('es').compare;
      for (const { group, member: me } of v ? (await tx.grantsOf(v.subject)).filter((g) => g.open && g.member) : []) {
        const g = found(await tx.group(group), NOT_IN); if ((await tx.gate(group))?.deletedAt != null) continue;
        const due = settle(await balancesOf(tx, g), g.members), grants = (await tx.grantsIn(group)).filter((x) => x.open && x.subject.startsWith('u:')), us = together(g.members, me!);
        /** De quienes pagan juntos responde el primero que tiene cuenta: así una deuda no sale dos veces. */
        const face = (id: string) => together(g.members, id).find((x) => grants.some((y) => y.member === x));
        for (const { subject, member } of grants) {
          const called = member !== me ? g.members.find((m) => m.id === member)?.name : undefined; if (!called) continue;
          const amount = due.reduce((a, t) => a + (us.includes(t.to) && face(t.from) === member ? t.amount : us.includes(t.from) && face(t.to) === member ? -t.amount : 0), 0);
          met.set(subject, [...(met.get(subject) ?? []), { called, id: g.id, name: g.name, currency: g.currency as 'EUR', amount }]);
        }
      }
      return { people: [...met.values()].filter((l) => l.length > 1).map((l) => { l.sort((a, b) => abc(a.name, b.name)); return { name: l[0]!.called, groups: l.map(({ called: _, ...g }) => g) }; }).sort((a, b) => abc(a.name, b.name)) };
    }),
    /** Entrar con la contraseña. Si es alguien nuevo, `token` es la llave de su sesión. */
    async enter(origin: string, v: Viewer | null, group: string, password: string): Promise<{ token: string | null; lobby: Lobby }> {
      const forgive = attempt(origin, 'grupo', group);
      return store.atomic(async (tx) => {
        const gate = await tx.gate(group), ok = vault.digest(tidy(password)) === vault.digest(gate?.password ?? '');
        if (!gate || !ok || gate.deletedAt !== null) throw new ForbiddenError('El enlace o la contraseña no son correctos');
        forgive();
        const fresh = v ? null : await openSession(tx, null), who: Viewer = v ?? { session: fresh!.session, user: null, subject: `s:${fresh!.session.id}`, renewed: false };
        const known = await tx.grant(who.subject, group);
        await tx.saveGrant({ subject: who.subject, group, member: known?.member ?? null, open: true });
        return { token: fresh?.token ?? null, lobby: await lobbyOf(tx, who, group) };
      });
    },
    lobby: (v: Viewer | null, group: string) => store.atomic(async (tx) => { await openGrant(tx, v, group); return lobbyOf(tx, v!, group); }),
    choose: (v: Viewer | null, group: string, member: string) => store.atomic(async (tx) => {
      const g = await openGrant(tx, v, group);
      found((await tx.group(group))?.members.find((m) => m.id === member && m.active), NO_MEMBER);
      await tx.saveGrant({ ...g, member });
      return lobbyOf(tx, v!, group);
    }),
    /** Quitar el grupo de la lista propia. No cambia nada para los demás. */
    leave: (v: Viewer | null, group: string) => store.atomic(async (tx) => {
      await openGrant(tx, v, group); rule(!(await isOwner(tx, v!, group)), 'Has creado este grupo: no puedes quitarlo de tu lista');
      await tx.deleteGrant(v!.subject, group); return { ok: true };
    }),
    invitation: (v: Viewer | null, group: string) => store.atomic(async (tx) => { await openGrant(tx, v, group); return { password: (await tx.gate(group))!.password }; }),
    /** Contraseña nueva. Con `closeSessions`, todos los demás tienen que volver a entrar con ella; se recuerda quién era cada uno. */
    renewPassword: (v: Viewer | null, group: string, { closeSessions }: { closeSessions: boolean }) => store.atomic(async (tx) => {
      await onlyOwner(tx, v, group);
      const password = newPassword(vault.int);
      await tx.saveGate({ group, owner: v!.user!.id, password, deletedAt: null });
      if (closeSessions) for (const g of await tx.grantsIn(group)) if (g.subject !== v!.subject) await tx.saveGrant({ ...g, open: false });
      return { password };
    }),

    /** Desaparece para todos. Quien lo creó puede recuperarlo durante un tiempo, con todos dentro como estaban. */
    deleteGroup: (v: Viewer | null, group: string) => store.atomic(async (tx) => { await onlyOwner(tx, v, group); await tx.saveGate({ ...(await tx.gate(group))!, deletedAt: clock.now() }); return { ok: true }; }),
    recoverGroup: (v: Viewer | null, group: string) => store.atomic(async (tx) => {
      const gate = await tx.gate(group); if (!gate || gate.owner !== v?.user?.id) throw new AccessError(NOT_IN);
      await tx.saveGate({ ...gate, deletedAt: null }); return { ok: true };
    }),
    /** Borra de verdad los grupos cuyo plazo ha pasado. Devuelve cuántos. */
    purgeGroups: () => store.atomic(async (tx) => { const l = await tx.gone(clock.now() - RECOVER_DAYS * 864e5); for (const g of l) await tx.dropGroup(g); return l.length; }),

    // Administración
    admin: (v: Viewer | null) => { if (account(v).role !== 'admin') throw new ForbiddenError('Solo para administradores'); },
    overview: () => store.atomic(async (tx) => ({ registrationOpen: await registrationOpen(tx), users: (await tx.users()).map((u) => ({ ...publicUser(u), disabled: u.disabled, createdAt: u.createdAt })) })),
    setRegistration: (open: boolean) => store.atomic(async (tx) => { await tx.saveSetting(REGISTRATION, open); return { registrationOpen: open }; }),
    async editUser(v: Viewer, id: string, input: { disabled?: boolean | undefined; password?: string | undefined }) {
      if (input.password !== undefined) { const u = await store.atomic((tx) => tx.user(id)); strong(input.password, ...(u ? [u.username, u.displayName] : [])); }
      const passwordHash = input.password === undefined ? null : await vault.hash(input.password);
      return store.atomic(async (tx) => {
        const u = found(await tx.user(id), 'Esa cuenta no existe');
        rule(!input.disabled || id !== v.user!.id, 'No puedes desactivar tu propia cuenta');
        await tx.saveUser({ ...u, disabled: input.disabled ?? u.disabled, passwordHash: passwordHash ?? u.passwordHash });
        if (input.disabled || passwordHash) await tx.deleteSessionsOf(id);
        return { ok: true };
      });
    },
    /** Crea el administrador en el primer arranque. Devuelve la contraseña si la ha tenido que inventar. */
    async ensureAdmin(username: string, password: string): Promise<string | null> {
      if ((await store.atomic((tx) => tx.users())).some((u) => u.role === 'admin')) return null;
      const chosen = password || ids.next().slice(0, 12), passwordHash = await vault.hash(chosen);
      await store.atomic((tx) => tx.saveUser({ id: ids.next(), username: username.toLowerCase(), displayName: username, passwordHash, role: 'admin', disabled: false, createdAt: clock.now(), prefs: {} }));
      return password ? null : chosen;
    },
  };
}
