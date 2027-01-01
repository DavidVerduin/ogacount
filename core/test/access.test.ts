import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accessService } from '../application/access.ts';
import { profile } from '../application/contract.ts';
import { AccessError, ConflictError, ForbiddenError, NotFoundError, TooManyError } from '../application/errors.ts';
import { groupService } from '../application/groups.ts';
import { budget, limiter } from '../application/limiter.ts';
import { MIN_PASSWORD, weakness } from '../application/password.ts';
import type { Vault } from '../application/ports.ts';
import { newPassword, tidy, WORDS } from '../application/words.ts';
import { RuleError } from '../domain/rule.ts';
import { memoryStore } from './memory.ts';

const G = 'grupo-de-prueba-0000001', H = 'grupo-de-prueba-0000002', DAY = 864e5, HERE = '10.0.0.1';
/** Aplicación con administrador, cuenta de Ana y su grupo. */
async function scene() {
  let now = 1e12, n = 0; const store = memoryStore();
  const vault: Vault = { int: (max) => (n = (n * 31 + 7) % 9973) % max, digest: (t) => `#${t}`, hash: async (p) => `h:${p}`, verify: async (p, h) => h === `h:${p}`, sign: (k, t) => `${k}|${t}` };
  const app = accessService({ store, clock: { now: () => now }, ids: { next: () => `id-${++n}` }, vault });
  await app.ensureAdmin('Admin', 'clave-admin'); await app.setRegistration(true);
  const reg = async (name: string, token: string | null = null) => (await app.register(HERE, await app.viewer(token), { username: name, displayName: name.toUpperCase(), password: 'clave-larga' })).token;
  const ana = await reg('ana'), as = (t: string | null) => app.viewer(t);
  const make = async (id = G, token = ana) => app.createGroup(await as(token), { id, name: 'Piso', members: [{ id: 'ana', name: 'Ana' }, { id: 'luis', name: 'Luis' }, { id: 'marta', name: 'Marta' }], me: 'ana' });
  await make(); const password = async (id = G) => (await app.invitation(await as(ana), id)).password;
  const guest = async (member: string | null, id = G, token: string | null = null) => { const r = await app.enter(HERE, await as(token), id, await password(id)), t = r.token ?? token; if (member) await app.choose(await as(t), id, member); return t!; };
  return { app, store, ana, as, reg, make, password, guest, wait: (ms: number) => { now += ms; } };
}
const denied = (p: Promise<unknown>) => assert.rejects(p, (e) => e instanceof AccessError && /enlace y la contraseña/.test(e.message));

test('quien crea el grupo entra ya identificado; crear exige cuenta', async () => {
  const s = await scene(); const l = await s.app.lobby(await s.as(s.ana), G); assert.equal(l.me, 'ana'); assert.ok(l.owner); assert.deepEqual(l.members.map((m) => m.taken), [false, false, false]);
  await assert.rejects(s.make(H, await s.guest(null)), AccessError); await assert.rejects(s.app.createGroup(await s.as(s.ana), { id: H, name: 'x', members: [{ id: 'a', name: 'A' }], me: 'b' }), /quién eres/);
  assert.equal((await s.make()).me, 'ana', 'repetir el envío no falla ni duplica'); await assert.rejects(s.make(G, await s.reg('eva')), ConflictError); assert.equal((await s.app.myGroups(await s.as(s.ana))).groups.length, 1);
});
test('sin contraseña no se sabe ni si el grupo existe', async () => {
  const s = await scene(), v = await s.as(await s.reg('eva')); for (const id of [G, 'no-existe']) for (const who of [null, v]) { await denied(s.app.lobby(who, id)); await denied(s.app.actor(who, id)); await denied(s.app.invitation(who, id)); await denied(s.app.choose(who, id, 'ana')); await denied(s.app.renewPassword(who, id, { closeSessions: true })); await denied(s.app.leave(who, id)); }
  const wrong = async (id: string, p: string) => s.app.enter('x', null, id, p).then(() => assert.fail(), (e) => [e.constructor, e.message]); assert.deepEqual(await wrong(G, 'mala'), await wrong('no-existe', 'mala')); assert.deepEqual(await wrong('no-existe', ''), await wrong(G, ''));
});
test('entrar, elegir quién eres y seguir siéndolo; quien entra en un grupo no accede a otro', async () => {
  const s = await scene(); await s.make(H); const luis = await s.guest('luis'); const l = await s.app.lobby(await s.as(luis), G); assert.equal(l.me, 'luis'); assert.ok(!l.owner); assert.deepEqual(l.members.map((m) => m.taken), [true, false, false]); await denied(s.app.lobby(await s.as(luis), H));
  assert.deepEqual(await s.app.actor(await s.as(luis), G), { id: (await s.as(luis))!.subject, member: 'luis', name: 'Luis' }); assert.equal((await s.app.actor(await s.as(await s.guest(null)), G)).name, 'Invitado');
  const other = await s.guest(null); assert.ok((await s.app.lobby(await s.as(other), G)).members[1]!.taken, 'avisa'); assert.equal((await s.app.choose(await s.as(other), G, 'luis')).me, 'luis', 'pero deja: puede ser otro móvil'); await assert.rejects(s.app.choose(await s.as(other), G, 'nadie'), NotFoundError);
  assert.equal(await s.guest(null, H, luis), luis, 'la misma sesión sirve para otro grupo'); assert.deepEqual((await s.app.myGroups(await s.as(luis))).groups.map((g) => [g.id, g.me, g.owner, g.people, g.balance]), [[G, 'luis', false, 3, 0], [H, null, false, 3, 0]]); assert.equal((await s.app.enter(HERE, await s.as(luis), G, await s.password())).lobby.me, 'luis', 'volver a entrar no olvida quién eras');
  await s.app.leave(await s.as(luis), G); await denied(s.app.lobby(await s.as(luis), G)); await assert.rejects(s.app.leave(await s.as(s.ana), G), RuleError); assert.deepEqual((await s.app.myGroups(null)).groups, []);
});
test('un invitado crea su cuenta desde el grupo y sigue siendo la misma persona', async () => {
  const s = await scene(); await s.app.setRegistration(false); await assert.rejects(s.reg('luis'), ForbiddenError); const g = await s.guest('luis'); assert.ok((await s.app.info(await s.as(g))).canRegister); assert.ok(!(await s.app.info(null)).canRegister);
  const t = await s.reg('luis', g); assert.equal((await s.app.lobby(await s.as(t), G)).me, 'luis'); assert.equal(await s.as(g), null, 'la sesión de invitado se cierra'); assert.ok(!(await s.app.info(await s.as(t))).canRegister); assert.equal((await s.app.info(await s.as(t))).user!.username, 'luis');
  const g2 = await s.guest('marta'); const again = (await s.app.login(HERE, await s.as(g2), { username: ' LUIS ', password: 'clave-larga' })).token; assert.equal((await s.app.lobby(await s.as(again), G)).me, 'luis', 'lo que ya decía la cuenta manda'); await assert.rejects(s.reg('luis', await s.guest(null)), ConflictError);
});
test('contraseña nueva: quien la creó decide si los demás tienen que volver a entrar', async () => {
  const s = await scene(), luis = await s.guest('luis'), old = await s.password(); await assert.rejects(s.app.renewPassword(await s.as(luis), G, { closeSessions: false }), ForbiddenError);
  const a = await s.app.renewPassword(await s.as(s.ana), G, { closeSessions: false }); assert.notEqual(a.password, old); assert.equal((await s.app.lobby(await s.as(luis), G)).me, 'luis'); await assert.rejects(s.app.enter(HERE, null, G, old), ForbiddenError);
  await s.app.renewPassword(await s.as(s.ana), G, { closeSessions: true }); await denied(s.app.lobby(await s.as(luis), G)); assert.ok(await s.app.lobby(await s.as(s.ana), G)); assert.equal((await s.app.enter(HERE, await s.as(luis), G, await s.password())).lobby.me, 'luis', 'al volver, sigue siendo Luis');
});
test('muchos intentos se bloquean sin dejar fuera a quien ya estaba ni a quien acierta desde otro sitio', async () => {
  const s = await scene(), luis = await s.guest('luis'), good = await s.password(), bad = (from: string) => s.app.enter(from, null, G, 'mala'); for (let i = 0; i < 10; i++) await assert.rejects(bad('malo'), ForbiddenError); await assert.rejects(bad('malo'), (e) => e instanceof TooManyError && /15 min/.test(e.message)); await assert.rejects(s.app.enter('malo', null, G, good), TooManyError);
  assert.ok(await s.app.lobby(await s.as(luis), G)); assert.ok(await s.app.enter('otro', null, G, good)); for (let i = 0; i < 90; i++) await assert.rejects(bad(`red-${i}`), ForbiddenError); await assert.rejects(bad('red-x'), TooManyError, 'también hay un tope por grupo'); s.wait(16 * 60_000); assert.ok(await s.app.enter('malo', null, G, good));
  const login = (u: string, p = 'mala') => s.app.login('malo', null, { username: u, password: p }); for (let i = 0; i < 10; i++) await assert.rejects(login(`u${i}`), AccessError); await assert.rejects(login('ana', 'clave-larga'), TooManyError, 'probar muchos usuarios también cuenta'); assert.ok(await s.app.login(HERE, null, { username: 'ana', password: 'clave-larga' }));
});
test('quien solo escucha deja de poder al echarle, al salir o si se desactiva su cuenta, y escuchar no alarga la sesión', async () => {
  const s = await scene(), luis = await s.guest('luis'), eva = await s.reg('eva'); assert.deepEqual(await Promise.all([s.ana, luis, eva, 'inventada', null].map((x) => s.app.allowed(x, G))), [true, true, false, false, false]); assert.equal(await s.app.allowed(s.ana, H), false);
  await s.app.renewPassword(await s.as(s.ana), G, { closeSessions: true }); assert.equal(await s.app.allowed(luis, G), false); assert.equal(await s.app.allowed(s.ana, G), true);
  s.wait(100 * DAY); assert.equal(await s.app.allowed(s.ana, G), true); assert.ok((await s.as(s.ana))!.renewed, 'la alarga la siguiente petición'); await s.app.logout(await s.as(s.ana)); assert.equal(await s.app.allowed(s.ana, G), false);
});
test('borrar un grupo: solo quien lo creó, desaparece para todos y se recupera tal cual', async () => {
  const s = await scene(), luis = await s.guest('luis'), eva = await s.reg('eva'), own = await s.as(s.ana), gone = (t: string) => s.as(t).then((v) => assert.rejects(s.app.actor(v, G), (e) => e instanceof NotFoundError && /lo ha borrado/.test(e.message))); await s.guest(null, G, eva); const pass = await s.password();
  await assert.rejects(s.as(luis).then((v) => s.app.deleteGroup(v, G)), ForbiddenError); await assert.rejects(s.as(eva).then((v) => s.app.deleteGroup(v, G)), ForbiddenError); await denied(s.app.deleteGroup(null, G)); assert.equal(await s.app.allowed(luis, G), true);
  await s.app.deleteGroup(own, G); await gone(luis); await gone(s.ana); assert.equal(await s.app.allowed(luis, G), false); await denied(s.app.actor(null, G)); await assert.rejects(s.app.enter(HERE, null, G, pass), /no son correctos/); assert.deepEqual(await s.app.myGroups(await s.as(luis)), { groups: [], deleted: [] }); assert.deepEqual(await s.app.myGroups(own), { groups: [], deleted: [{ id: G, name: 'Piso', until: 1e12 + 30 * DAY }] });
  await assert.rejects(s.make(), ConflictError, 'el mismo identificador no lo recupera'); await assert.rejects(s.app.recoverGroup(await s.as(luis), G), AccessError); await denied(s.app.recoverGroup(await s.as(eva), G)); await denied(s.app.recoverGroup(own, H));
  s.wait(30 * DAY); assert.equal(await s.app.purgeGroups(), 0, 'el último día todavía se puede'); await s.app.recoverGroup(own, G); assert.equal((await s.app.lobby(await s.as(luis), G)).me, 'luis'); assert.equal(await s.password(), pass); s.wait(DAY); assert.equal(await s.app.purgeGroups(), 0);
});
test('pasado el plazo no queda nada del grupo', async () => {
  const s = await scene(); await s.make(H); await s.app.deleteGroup(await s.as(s.ana), G); s.wait(30 * DAY + 1); assert.equal(await s.app.purgeGroups(), 1); await denied(s.app.recoverGroup(await s.as(s.ana), G)); await denied(s.app.actor(await s.as(s.ana), G));
  await s.store.atomic(async (tx) => { assert.equal(await tx.group(G), null); assert.equal(await tx.gate(G), null); assert.deepEqual(await tx.grantsIn(G), []); assert.ok(await tx.group(H)); }); assert.deepEqual((await s.app.myGroups(await s.as(s.ana))).groups.map((g) => g.id), [H]);
});
test('importar una copia: exige cuenta, es de quien la trae y se dice quién es quién', async () => {
  const s = await scene(), groups = groupService({ store: s.store, clock: { now: () => 5 }, calendar: { today: () => '2026-12-28' }, publisher: { changed: () => {} } }), who = { id: 'u:x', name: 'Ana', member: 'ana' }; await groups.execute(G, who, { id: 'c1', type: 'expense.create', expense: { id: 'e1', title: 'Luz', date: '2026-12-01', payers: [{ member: 'ana', amount: null }], items: [{ id: 'l1', name: '', amount: 900 }] } }); const file = await groups.backup(G);
  await assert.rejects(s.app.importGroup(null, { id: H, file }), AccessError); await assert.rejects(s.app.importGroup(await s.as(await s.guest(null)), { id: H, file }), AccessError); const luis = await s.as(await s.reg('luis')), l = await s.app.importGroup(luis, { id: H, file }); assert.equal(l.me, 'luis', 'se llama igual'); assert.ok(l.owner); assert.equal((await s.app.importGroup(luis, { id: H, file })).id, H, 'repetir el envío no falla');
  assert.deepEqual(await groups.balances(H), await groups.balances(G)); assert.deepEqual((await groups.history(H)).changes.map((c) => c.id), ['c1']); assert.notEqual((await s.app.invitation(luis, H)).password, await s.password()); await groups.execute(H, who, { id: 'c2', type: 'change.undo', change: 'c1' }); assert.ok((await groups.read(H)).expenses[0]!.deleted); assert.ok(!(await groups.read(G)).expenses[0]!.deleted);
  await assert.rejects(s.app.importGroup(await s.as(s.ana), { id: H, file }), ConflictError); const eva = await s.as(await s.reg('eva')); assert.equal((await s.app.importGroup(eva, { id: 'grupo-de-prueba-0000003', file })).me, null); await assert.rejects(s.app.importGroup(eva, { id: 'grupo-de-prueba-0000004', file: { ...file, expenses: [...file.expenses, ...file.expenses] } }), RuleError);
});
test('la sesión se alarga con el uso y caduca sin él', async () => {
  const s = await scene(); assert.ok(!(await s.as(s.ana))!.renewed); s.wait(100 * DAY); assert.ok((await s.as(s.ana))!.renewed); s.wait(170 * DAY); assert.ok(await s.as(s.ana)); s.wait(181 * DAY); assert.equal(await s.as(s.ana), null); assert.equal(await s.as('inventada'), null); assert.equal(await s.as(null), null);
});
test('cuenta: cambiar nombre y contraseña, y salir', async () => {
  assert.throws(() => profile.parse({ prefs: { tours: ['Grupo 1'] } }, '')); assert.throws(() => profile.parse({ prefs: { tours: Array(31).fill('a') } }, '')); assert.deepEqual(profile.parse({ prefs: { tours: [] } }, ''), { prefs: { tours: [] } });
  const s = await scene(), other = (await s.app.login(HERE, null, { username: 'ana', password: 'clave-larga' })).token; const a = await s.app.update(HERE, await s.as(s.ana), { displayName: 'Ana María' }); assert.equal(a.user.displayName, 'Ana María'); await s.app.update(HERE, await s.as(s.ana), { prefs: { theme: 'noche' } }); assert.deepEqual((await s.app.update(HERE, await s.as(s.ana), { prefs: { tours: ['grupo'] } })).user, { ...a.user, prefs: { theme: 'noche', tours: ['grupo'] } }, 'solo cambia lo que viene'); assert.equal(a.token, null);
  await assert.rejects(s.app.update(HERE, await s.as(s.ana), { password: 'otra-clave' }), ForbiddenError); const b = await s.app.update(HERE, await s.as(s.ana), { password: 'otra-clave', currentPassword: 'clave-larga' }); assert.equal(await s.as(other), null, 'cierra las demás'); assert.ok(await s.as(b.token)); await assert.rejects(s.app.login(HERE, null, { username: 'ana', password: 'clave-larga' }), AccessError); await assert.rejects(s.app.update(HERE, null, {}), AccessError);
  await s.app.logout(await s.as(b.token)); assert.equal(await s.as(b.token), null); assert.ok(await s.app.logout(null));
});
test('administración: desactivar, cambiar la contraseña de otro y abrir el registro', async () => {
  const s = await scene(), v = (await s.as((await s.app.login(HERE, null, { username: 'admin', password: 'clave-admin' })).token))!; assert.throws(() => s.app.admin(null), AccessError); s.app.admin(v); const u = await s.as(s.ana); assert.throws(() => s.app.admin(u), ForbiddenError);
  const all = await s.app.overview(); assert.deepEqual(all.users.map((x) => [x.username, x.role]), [['admin', 'admin'], ['ana', 'user']]); const id = all.users[1]!.id; assert.ok(!JSON.stringify(all).includes('h:'), 'sin contraseñas');
  await s.app.editUser(v, id, { password: 'puesta-por-admin' }); assert.equal(await s.as(s.ana), null); const t = (await s.app.login(HERE, null, { username: 'ana', password: 'puesta-por-admin' })).token; await s.app.editUser(v, id, { disabled: true }); assert.equal(await s.as(t), null); await assert.rejects(s.app.login(HERE, null, { username: 'ana', password: 'puesta-por-admin' }), /desactivada/);
  await s.app.editUser(v, id, { disabled: false }); await assert.rejects(s.app.editUser(v, v.user!.id, { disabled: true }), RuleError); await assert.rejects(s.app.editUser(v, 'nadie', {}), NotFoundError); assert.equal(await s.app.ensureAdmin('otro', ''), null, 'solo hay uno');
  const empty = accessService({ store: memoryStore(), clock: { now: () => 1 }, ids: { next: () => 'abcdefghijklmnop' }, vault: { int: () => 0, digest: String, hash: async (p) => p, verify: async () => true, sign: String } }); assert.equal(await empty.ensureAdmin('admin', ''), 'abcdefghijkl');
});
test('las contraseñas de grupo se dictan bien y se perdona cómo se escriben', () => {
  assert.ok(WORDS.length >= 256, `${WORDS.length} palabras`); assert.equal(new Set(WORDS).size, WORDS.length); for (const w of WORDS) assert.match(w, /^(?!.*(?:ll|(?<!c)h|[bvyzñ]|[gj][ei]|c[ei]))[a-z]{2,9}$/, w); let i = 0; assert.equal(newPassword(() => i++), 'agua-ajo-ala-alga'); for (const x of ['Agua ajo  ala, ALGA ', 'água-ajo-ala-alga.', 'agua_ajo_ala_alga']) assert.equal(tidy(x), 'agua-ajo-ala-alga');
});
test('el límite olvida lo antiguo', () => {
  let now = 0; const l = limiter({ now: () => now }, 2, 60_000); l.hit('a'); now = 30_000; l.hit('a'); assert.throws(() => l.hit('a'), /dentro de 1 min/); now = 61_000; l.hit('a'); assert.throws(() => l.hit('a')); l.forgive('a'); l.hit('a'); l.hit('b'); l.forgive('b'); l.forgive('b'); for (let i = 0; i < 10_001; i++) l.hit(`k${i}`); now = 200_000; l.hit('z'); l.hit('a'); l.hit('a'); assert.throws(() => l.hit('a'));
});
test('el tope por tramo deja pasar justo lo que dice, por separado para cada uno, y empieza de nuevo', () => {
  let now = 0; const ok = budget({ now: () => now }, 2, 1000); assert.deepEqual([ok('a'), ok('a'), ok('a'), ok('b')], [true, true, false, true]); now = 999; assert.equal(ok('a'), false); now = 1000; assert.equal(ok('a'), true);
});
test('contraseñas: se rechazan las que se prueban primero, también disfrazadas, y las que son el nombre', () => {
  assert.match(weakness('a'.repeat(MIN_PASSWORD - 1))!, /al menos 10/);
  for (const p of ['password123', 'P@ssw0rd2026', 'contraseña1', 'Contraseña!!', '1234567890', '0987654321', 'qwertyuiop', 'poiuytrewq', 'aaaaaaaaaaaa', 'abababababab', '12qwerty3456', 'realmadrid1902', 'tequieromucho', '2026barcelona', 'ogacount2026', '19841984198']) assert.match(weakness(p, 'luis')!, /primeras que se prueban/, p);
  for (const p of ['luisgarcia', 'LuisGarcia1!', '2026luis2026', 'Lúis-lúis-99']) assert.match(weakness(p, 'luis', 'Luis García')!, /tu nombre/, p);
  for (const p of ['clave-larga', 'mesa tigre luna', 'tR7#kd92Lm', 'luis-come-tarta-de-limon', 'la password de casa']) assert.equal(weakness(p, 'luis', 'Li'), null, p);
});
test('una contraseña floja no entra por ningún sitio: ni al crear la cuenta, ni al cambiarla, ni si la pone quien administra', async () => {
  const s = await scene(), v = await s.as(s.ana), weak = (p: Promise<unknown>, re = /primeras/) => assert.rejects(p, (e) => e instanceof RuleError && re.test(e.message));
  await weak(s.app.register(HERE, null, { username: 'eva', displayName: 'Eva', password: 'password123' })); await weak(s.app.update(HERE, v, { password: 'qwertyuiop', currentPassword: 'clave-larga' })); await assert.rejects(s.app.update(HERE, v, { password: 'qwertyuiop', currentPassword: 'mala' }), ForbiddenError);
  const admin = await s.as((await s.app.login(HERE, null, { username: 'admin', password: 'clave-admin' })).token), id = (await s.app.overview()).users.find((u) => u.username === 'ana')!.id; await weak(s.app.editUser(admin!, id, { password: 'ana-2026-99' }), /tu nombre/); assert.ok(await s.as(s.ana), 'su sesión sigue');
});
test('importar tiene un tope por cuenta y hora, y sin cuenta no se empieza', async () => {
  const s = await scene(), v = await s.as(s.ana), eva = await s.as(await s.reg('eva')); assert.throws(() => s.app.startImport(null), AccessError); for (let i = 0; i < 20; i++) s.app.startImport(v); assert.throws(() => s.app.startImport(v), TooManyError); s.app.startImport(eva); s.wait(3600_001); s.app.startImport(v);
});
