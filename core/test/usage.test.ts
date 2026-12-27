import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Viewer } from '../application/access.ts';
import { TooManyError } from '../application/errors.ts';
import type { StoredTrip } from '../application/ports.ts';
import { ShapeError } from '../application/shape.ts';
import { usageQueue, type Shelf } from '../application/usage-queue.ts';
import { JOURNEYS, MAX_MS, MAX_STEPS, recorder, tapsOf, trip, usageReport, usageService, type Head, type Trip, type UsageReport } from '../application/usage.ts';
import { memoryUsage } from './memory.ts';
import { TRIP, usageSuite } from './suite.ts';

usageSuite('memoria', memoryUsage);
const HEAD: Head = { id: TRIP.id, day: '2026-12-27', device: 'phone', theme: 'auto', version: '2026.12.27', online: true }, NOW = Date.UTC(2026, 11, 27, 12), id = (n: number) => `recorrido-de-prueba-${String(n).padStart(2, '0')}`;
const ANA = { user: { prefs: {} } } as unknown as Viewer, GUEST = { user: null } as unknown as Viewer, OFF = { user: { prefs: { usage: false } } } as unknown as Viewer;

test('graba los pasos, junta los seguidos y distingue rellenar, corregir y vaciar', () => {
  let now = 100; const r = recorder('expense', HEAD, () => now); assert.equal(r.touched, false); now = 150; r.tap('digit'); now = 160; r.tap('digit'); now = 200; r.field('title'); now = 210; r.error('save'); now = 220; r.field('title'); r.field('title', true); r.tap('digit'); assert.equal(r.touched, true);
  const t = r.end('saved', 'mouse'); assert.deepEqual(t, { type: 'expense', ...HEAD, input: 'mouse', ms: 120, result: 'saved', steps: [{ c: 'digit', a: 'tap', t: 50, n: 2 }, { c: 'title', a: 'fill', t: 100, n: 1 }, { c: 'save', a: 'error', t: 110, n: 1 }, { c: 'title', a: 'fix', t: 120, n: 1 }, { c: 'title', a: 'clear', t: 120, n: 1 }, { c: 'digit', a: 'tap', t: 120, n: 1 }] });
  assert.deepEqual(trip.parse(t, ''), t, 'lo que graba es lo que admite el servidor'); assert.equal(tapsOf(t), 6, 'un aviso de error no es un toque'); r.tap('note'); assert.equal(t.steps.length, 6, 'lo ya entregado no cambia');
});
test('el tiempo se detiene en segundo plano, y nada se sale de los límites', () => {
  let now = 0; const r = recorder('ticket', HEAD, () => now), ms = () => r.end('looked', 'touch').ms; now = 10; r.pause(); now = 1000; r.pause(); assert.equal(ms(), 10); r.resume(); now = 1005; r.resume(); assert.equal(ms(), 15); now = 1e9; assert.equal(ms(), MAX_MS); now = -5000; assert.equal(ms(), 0, 'un reloj que retrocede');
  now = 1005; for (let i = 0; i < 1100; i++) r.tap('join'); for (let i = 0; i < 100; i++) r.tap(i % 2 ? 'join' : 'leave'); const t = r.end('settled', 'touch'); assert.equal(t.steps.length, MAX_STEPS); assert.equal(t.steps[0]!.n, 1000); trip.parse(t, '');
});
test('un importe, un nombre o cualquier dato fuera de la lista se rechaza', () => {
  const ok = (x: object) => trip.parse({ ...TRIP, ...x }, ''), step = { c: 'digit', a: 'tap', t: 1, n: 1 };
  for (const x of [{ amount: 1800 }, { name: 'Ana' }, { group: 'g' }, { theme: 'ana' }, { version: 'Ana' }, { version: '12,50' }, { result: 'Cena' }, { result: 'settled' }, { type: 'otro' }, { id: 'Ana' }, { day: 'hoy' }, { device: 'iPhone de Ana' }, { input: 'voz' }, { ms: -1 }, { ms: MAX_MS + 1 }, { ms: 1.5 }, { online: 'sí' }, { steps: [{ ...step, c: 'Vino' }] }, { steps: [{ ...step, c: 'join' }] }, { steps: [{ ...step, a: '1800' }] }, { steps: [{ ...step, v: 1800 }] }, { steps: [{ ...step, n: 0 }] }, { steps: Array(MAX_STEPS + 1).fill(step) }]) assert.throws(() => ok(x), ShapeError, JSON.stringify(x));
  for (const [type, j] of Object.entries(JOURNEYS)) for (const result of j.results) ok({ type, result, steps: j.controls.map((c) => ({ ...step, c })) }); ok({ version: 'desarrollo', theme: 'noche' });
  const r = (x: object) => usageReport.parse({ trips: [], sequels: [], ...x }, ''); r({ sequels: [{ id: TRIP.id, after: 'undone' }] }); assert.throws(() => r({ sequels: [{ id: TRIP.id, after: 'Ana' }] }), ShapeError); assert.throws(() => r({ trips: Array(21).fill(TRIP) }), ShapeError);
});
test('quién puede enviar, y con qué límites', async () => {
  let now = NOW; const log = memoryUsage(), s = usageService({ log, clock: { now: () => now }, perHour: 7, maxKept: 5 }), send = (v: Viewer | null, trips: Trip[], sequels: UsageReport['sequels'] = []) => s.record('casa', v, { trips, sequels }), door = (n: number, x = {}) => ({ ...TRIP, id: id(n), type: 'enter', result: 'abandoned', steps: [], ...x }) as Trip;
  assert.deepEqual(await send(null, [TRIP, door(2)], [{ id: id(2), after: 'undone' }]), { stored: 1 }, 'sin haber entrado, solo cómo se intenta entrar'); assert.deepEqual(await send(OFF, [TRIP]), { stored: 0 }, 'quien lo ha desactivado'); assert.deepEqual(await send(GUEST, [TRIP], [{ id: TRIP.id, after: 'undone' }]), { stored: 2 });
  await send(ANA, [door(3, { day: '2020-01-01' }), door(4, { day: '2030-01-01' }), door(5, { day: '2026-12-28' }), door(6, { day: '2026-06-30' })]); const days = Object.fromEntries((await log.trips('0')).map((t: StoredTrip) => [t.id, t.day])); assert.deepEqual([3, 4, 5, 6].map((n) => days[id(n)]), ['2026-12-27', '2026-12-27', '2026-12-28', '2026-06-30'], 'una fecha imposible es la de hoy');
  assert.equal(await log.count(), 6); assert.deepEqual(await send(ANA, [door(7)]), { stored: 0 }, 'lleno'); assert.equal(await s.purge(), 0, 'a los 180 días justos, sigue'); now += 864e5; assert.equal(await s.purge(), 1); assert.equal(await log.count(), 5); now += 400 * 864e5; assert.equal(await s.purge(), 5); assert.equal((await log.totals()).reduce((a, t) => a + t.n, 0), 6);
  for (let i = 0; i < 7; i++) await s.record('otra', ANA, { trips: [], sequels: [] }); await assert.rejects(s.record('otra', ANA, { trips: [], sequels: [] }), TooManyError); await s.record('tercera', ANA, { trips: [], sequels: [] });
});

const shelf = (m = new Map<string, string>()): Shelf & { m: Map<string, string> } => ({ m, get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) });
test('la cola envía por tandas y en orden, y lo que no llega se repite', async () => {
  let now = NOW, up = false; const sent: UsageReport[] = [], box = shelf(new Map([['otra.cosa', 'x']])), q = usageQueue({ shelf: box, prefix: 'p', now: () => now, send: async (r) => { if (up) sent.push(r); return up; } }), at = (n: number) => ({ ...TRIP, id: id(n) }) as Trip;
  for (let i = 1; i <= 25; i++) q.push(at(i)); q.follow({ id: id(25), after: 'undone' }); await q.flush(); assert.equal(q.size, 26); up = true; await Promise.all([q.flush(), q.flush()]); assert.deepEqual(sent.map((r) => [r.trips.length, r.sequels.length]), [[20, 0], [5, 1]]); assert.equal(sent[0]!.trips[0]!.id, id(1)); assert.deepEqual([...box.m.keys()], ['otra.cosa']);
  await q.flush(); assert.equal(sent.length, 2, 'sin nada, no molesta'); now++; box.m.set('p.listo.000', '{"trip":{"amount":5}}'); box.m.set('p.listo.001', 'roto'); await q.flush(); assert.equal(q.size, 0); assert.equal(sent.length, 2, 'lo que no vale se descarta sin enviarlo');
});
test('un recorrido a medias se recoge al rato, y desactivarla lo borra todo', () => {
  let now = NOW; const box = shelf(), q = usageQueue({ shelf: box, prefix: 'p', now: () => now, send: async () => true, max: 3 }); q.keep(TRIP); q.keep({ ...TRIP, ms: 6000 } as Trip); q.collect(); assert.equal(q.size, 0, 'puede seguir abierto en otra pestaña'); now += 31 * 60_000; q.collect(); assert.equal(q.size, 1); assert.match([...box.m.values()][0]!, /6000/); assert.equal(box.m.size, 1);
  q.keep({ ...TRIP, id: id(2) } as Trip); q.push({ ...TRIP, id: id(2) } as Trip); assert.equal(box.m.size, 2, 'al terminar deja de estar a medias'); for (let i = 3; i < 9; i++) q.push({ ...TRIP, id: id(i) } as Trip); assert.equal(q.size, 3, 'llena: fuera lo más antiguo'); assert.ok([...box.m.keys()].every((k) => /0[678]$/.test(k))); q.keep(TRIP); q.clear(); assert.equal(box.m.size, 0);
});
test('un almacén que falla no estorba a nadie', async () => {
  const no = (): never => { throw new Error('lleno'); }, sent: unknown[] = [], q = (s: Partial<Shelf>, send = async (r: UsageReport) => { sent.push(r); return true; }) => usageQueue({ shelf: { ...shelf(new Map([['p.listo.1', JSON.stringify({ trip: TRIP })], ['p.borrador.1', 'roto']])), length: 2, key: (i) => ['p.listo.1', 'p.borrador.1'][i]!, ...s }, prefix: 'p', now: () => NOW, send });
  const a = q({ setItem: no }); a.keep(TRIP); a.push(TRIP); a.follow({ id: TRIP.id, after: 'undone' }); a.collect(); const b = q({ key: no }); assert.equal(b.size, 0); b.clear(); await b.flush(); const c = q({ removeItem: no }); await c.flush(); assert.equal(sent.length, 1, 'si no se deja borrar, no lo envía sin fin'); await q({}, no).flush(); await q({ getItem: no }).flush(); assert.equal(sent.length, 1);
});
