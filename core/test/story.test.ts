import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Command, Result } from '../application/contract.ts';
import { ConflictError } from '../application/errors.ts';
import { disputes, isGuest, tell, undone, type Cast } from '../application/story.ts';
import { memoryStore } from './memory.ts';
import { GROUP, LUIS, scene } from './suite.ts';

const nb = (s: string) => s.replace(/[\u202f\u00a0]/g, ' ');
/** Grupo con un gasto y un atajo que ejecuta una orden y la cuenta. */
async function start() {
  const t = await scene(memoryStore()); await t.dinner(); await t.run({ type: 'expense.create', expense: { id: 'luz', title: 'Luz', date: '2026-12-01', payers: [{ member: 'ana', amount: null }], items: [{ id: 'luz-l', name: '', amount: 3000, shares: [{ member: 'ana', mode: 'weight', value: 1 }] }] } });
  const cast = async (r: Result): Promise<Cast> => ({ members: (await t.app.read(GROUP)).group.members, expense: r.expense, currency: 'EUR', day: (d) => d.slice(8) });
  const say = async (...a: Parameters<typeof t.run>) => { const r = await t.run(...a), s = tell(r.change!, await cast(r)); return [s.head, ...s.details].map(nb); };
  return { ...t, say, cast };
}
test('un gasto nuevo se cuenta con su importe y quién pagó', async () => {
  const t = await start(), make = (x: object) => t.say({ type: 'expense.create', expense: { id: `g${Math.random()}`.replace('.', ''), title: 'Algo', date: '2026-12-27', payers: [{ member: 'luis', amount: null }], items: [{ id: `l${Math.random()}`.replace('.', ''), name: '', amount: 1250 }], ...x } } as Omit<Command, 'id'> as never);
  assert.deepEqual(await make({}), ['Gasto nuevo: «Algo»', '12,50 €, pagó Luis']); assert.deepEqual(await make({ kind: 'income' }), ['Ingreso nuevo: «Algo»', '12,50 €, cobró Luis']);
  assert.deepEqual(await make({ payers: [{ member: 'ana', amount: 1000 }, { member: 'luis', amount: 250 }] }), ['Gasto nuevo: «Algo»', '12,50 €, pagó Ana 10,00 € y Luis 2,50 €']);
  assert.deepEqual(await make({ items: [{ id: 'x1', name: 'Vino', amount: 100 }], payers: [{ member: 'ana', amount: 900 }] }), ['Ticket nuevo: «Algo»', '9,00 €, pagó Ana', '1 línea']); assert.deepEqual(await make({ items: [], payers: [{ member: 'ana', amount: 900 }] }), ['Ticket nuevo: «Algo»', '9,00 €, pagó Ana']); assert.deepEqual((await make({ items: [{ id: 'y1', name: 'Vino', amount: 100 }, { id: 'y2', name: 'Pan', amount: 100 }] })).at(-1), '2 líneas');
  assert.deepEqual(await make({ kind: 'transfer', title: 'Pago', items: [{ id: 'p1', name: '', amount: 500, shares: [{ member: 'ana', mode: 'weight', value: 1 }] }] }), ['Pago nuevo', 'Luis a Ana, 5,00 €']);
});
test('cada campo se cuenta con lo de antes y lo de ahora', async () => {
  const t = await start(), edit = (changes: object, expense = 'cena') => t.say({ type: 'expense.edit', expense, changes } as never);
  assert.deepEqual(await edit({ title: 'Comida', date: '2026-12-24', note: 'Con postre' }), ['Cambio en «Comida»', 'Nombre: «Comida» (antes, «Cena»)', 'Fecha: 24 (antes, 27)', 'Nota: «Con postre»']); assert.deepEqual(await edit({ note: '' }), ['Cambio en «Comida»', 'Nota: sin nota']); assert.deepEqual(await edit({ kind: 'income' }), ['Cambio en «Comida»', 'Tipo: ingreso (antes, gasto)']);
  assert.deepEqual(await edit({ payers: [{ member: 'ana', amount: 1000 }, { member: 'luis', amount: 2100 }] }), ['Cambio en «Comida»', 'Pagó: Ana 10,00 € y Luis 21,00 € (antes, Ana)']); assert.deepEqual(await edit({ items: [{ id: 'cena-vino', name: 'Vino tinto', amount: 2100 }] }), ['Cambio en «Comida»', 'Nombre de la línea: «Vino tinto» (antes, «Vino»)', 'Vino tinto: 21,00 € (antes, 18,00 €)']);
  assert.deepEqual(await edit({ items: [{ id: 'luz-l', amount: 4000 }] }, 'luz'), ['Cambio en «Luz»', 'Importe: 40,00 € (antes, 30,00 €)']);
});
test('apuntarse y quitarse, juntos por línea', async () => {
  const t = await start(), at = (item: string, member: string, x: object = {}, expense = 'cena') => ({ type: 'item.join', expense, item, member, ...x }) as never;
  assert.deepEqual(await t.say(at('cena-vino', 'luis')), ['Cambio en «Cena»', 'Se apunta Luis a Vino']); assert.deepEqual(await t.say({ type: 'expense.everyone', expense: 'cena', items: ['cena-vino', 'cena-carne'] }), ['Cambio en «Cena»', 'Se apuntan Ana y Marta a Vino', 'Se apuntan Ana, Luis y Marta a Carne']); assert.deepEqual(await t.say(at('cena-vino', 'luis', { mode: 'fixed', value: 500 })), ['Cambio en «Cena»', 'Luis en Vino: 5,00 € fijos (antes, 1 parte)']); assert.deepEqual(await t.say(at('cena-vino', 'ana', { mode: 'weight', value: 6000 })), ['Cambio en «Cena»', 'Ana en Vino: 60 % (antes, 1 parte)']); assert.deepEqual(await t.say(at('cena-vino', 'ana', { mode: 'weight', value: 2 })), ['Cambio en «Cena»', 'Ana en Vino: 2 partes (antes, 60 %)']);
  assert.deepEqual(await t.say({ type: 'item.leave', expense: 'cena', item: 'cena-vino', member: 'ana' }), ['Cambio en «Cena»', 'Se quita Ana de Vino']); assert.deepEqual(await t.say(at('cena-vino', 'ana', { mode: 'fixed', value: 300 })), ['Cambio en «Cena»', 'Ana en Vino: 3,00 € fijos']); const shares = (...l: string[]) => ({ type: 'expense.edit', expense: 'luz', changes: { items: [{ id: 'luz-l', shares: l.map((member) => ({ member, mode: 'weight', value: 1 })) }] } }) as never;
  assert.deepEqual(await t.say(shares('luis', 'marta')), ['Cambio en «Luz»', 'Participan Luis y Marta', 'Ya no participa Ana']); assert.deepEqual(await t.say(shares('ana')), ['Cambio en «Luz»', 'Participa Ana', 'Ya no participan Luis y Marta']); assert.deepEqual(await t.say(at('luz-l', 'ana', { mode: 'fixed', value: 100 }, 'luz')), ['Cambio en «Luz»', 'Ana: 1,00 € fijos (antes, 1 parte)']);
  assert.deepEqual(await t.say({ type: 'expense.edit', expense: 'cena', changes: { items: [{ id: 'cena-vino', shares: [] }] } } as never), ['Cambio en «Cena»', 'Se quitan Ana, Luis y Marta de Vino'].map((x) => x.replace('Ana, Luis y Marta', 'Luis, Marta y Ana')));
});
test('líneas, propinas y tipo de gasto', async () => {
  const t = await start(), extra = (x: object) => t.say({ type: 'extra.set', expense: 'cena', extra: { id: 'p', kind: 'tip', amount: 300, shares: null, ...x } } as never), ana = { member: 'ana', mode: 'weight', value: 1 };
  assert.deepEqual(await t.say({ type: 'item.add', expense: 'cena', items: [{ id: 'pan', name: 'Pan', amount: 150, shares: [] }] }), ['Cambio en «Cena»', 'Línea nueva: Pan, 1,50 €']); assert.deepEqual(await t.say({ type: 'item.remove', expense: 'cena', item: 'pan' }), ['Cambio en «Cena»', 'Se quita la línea Pan, 1,50 €']); assert.deepEqual(await t.say({ type: 'item.split', expense: 'cena', item: 'cena-vino', ids: ['a', 'b'] }), ['Cambio en «Cena»', 'Se quita la línea Vino, 18,00 €', 'Línea nueva: Vino, 9,00 €', 'Línea nueva: Vino, 9,00 €']);
  assert.deepEqual(await extra({}), ['Cambio en «Cena»', 'Propina: 3,00 €']); assert.deepEqual(await extra({ amount: 400, shares: [ana] }), ['Cambio en «Cena»', 'Propina: 4,00 € (antes, 3,00 €)', 'Reparto de la propina: a medida']); assert.deepEqual(await extra({ amount: 400, shares: [{ ...ana, member: 'luis' }] }), ['Cambio en «Cena»', 'Se apunta Luis a la propina', 'Se quita Ana de la propina']); assert.deepEqual(await extra({ amount: 400, shares: [{ ...ana, member: 'luis', value: 2 }] }), ['Cambio en «Cena»', 'Luis en la propina: 2 partes (antes, 1 parte)']);
  assert.deepEqual(await extra({ kind: 'discount', amount: 400 }), ['Cambio en «Cena»', 'Tipo: Descuento (antes, Propina)', 'Reparto del descuento: según lo que toma cada uno']); assert.deepEqual(await extra({ kind: 'discount', amount: 400, shares: [] }), ['Cambio en «Cena»', 'Reparto del descuento: a medida']); assert.deepEqual(await extra({ kind: 'discount', amount: 400, shares: [ana] }), ['Cambio en «Cena»', 'Se apunta Ana al descuento']); assert.deepEqual(await t.say({ type: 'extra.remove', expense: 'cena', extra: 'p' }), ['Cambio en «Cena»', 'Se quita el descuento, 4,00 €']);
  assert.deepEqual(await t.say({ type: 'expense.simplify', expense: 'cena', item: 'uno' }).catch((e) => e.message), ['«Cena» pasa a tener un solo importe']); assert.deepEqual(await t.say({ type: 'expense.itemize', expense: 'luz' }), ['«Luz» pasa a ser un ticket']);
});
test('borrar, recuperar, deshacer y los pagos', async () => {
  const t = await start(), pay = await t.run({ type: 'expense.create', expense: { id: 'pago', kind: 'transfer', title: 'Pago', date: '2026-12-27', payers: [{ member: 'luis', amount: null }], items: [{ id: 'pl', name: '', amount: 500, shares: [{ member: 'ana', mode: 'weight', value: 1 }] }] } });
  assert.deepEqual(await t.say({ type: 'expense.delete', expense: 'cena' }), ['Borrado: «Cena»']); assert.deepEqual(await t.say({ type: 'expense.restore', expense: 'cena' }), ['Recuperado: «Cena»']); const a = await t.run({ type: 'expense.edit', expense: 'cena', changes: { title: 'Comida' } }); assert.deepEqual(await t.say({ type: 'change.undo', change: a.change!.id }), ['Deshecho un cambio en «Cena»', 'Nombre: «Cena» (antes, «Comida»)']); assert.deepEqual(await t.say({ type: 'change.undo', change: pay.change!.id }), ['Borrado: «Pago»']); await t.run({ type: 'expense.restore', expense: 'pago' });
  assert.deepEqual(await t.say({ type: 'expense.edit', expense: 'pago', changes: { items: [{ id: 'pl', amount: 700, shares: [{ member: 'marta', mode: 'weight', value: 1 }] }] } }), ['Cambio en «Pago»', 'Importe: 7,00 € (antes, 5,00 €)', 'Cobra Marta']);
});
test('los cambios del grupo', async () => {
  const t = await start(), members = (...l: object[]) => t.say({ type: 'group.edit', changes: { members: l } } as never); assert.deepEqual(await t.say({ type: 'member.add', member: { id: 'zoe', name: 'Zoe' } }), ['Persona nueva: Zoe']);
  assert.deepEqual(await members({ id: 'ana', weight: 6000 }, { id: 'luis', weight: 2, active: false, name: 'Lucho' }), ['Cambio en el grupo', 'Reparto habitual de Ana: 60 % (antes, 1 parte)', 'Nombre: «Lucho» (antes, «Luis»)', 'Reparto habitual de Lucho: 2 partes (antes, 1 parte)', 'Lucho ya no participa']); assert.deepEqual(await members({ id: 'luis', active: true }), ['Cambio en el grupo', 'Lucho vuelve a participar']); const r = await t.run({ type: 'group.edit', changes: { name: 'Casa' } }); assert.deepEqual(await t.say({ type: 'change.undo', change: r.change!.id }), ['Deshecho un cambio en el grupo', 'Nombre: «Piso» (antes, «Casa»)']);
});
test('al deshacer algo que otro cambió después, se dice cómo está y cómo volvería a estar', async () => {
  const t = await start(), clash = async (first: Omit<Command, 'id'>, then: Omit<Command, 'id'>) => { const a = await t.run(first as never), b = await t.run(then as never, LUIS); return t.run({ type: 'change.undo', change: a.change!.id }).then(() => assert.fail('debía chocar'), async (e) => { assert.ok(e instanceof ConflictError); return disputes(a.change!, e.clashes, await t.cast(b)).map((x) => [x.what, x.now, x.back].map(nb)); }); };
  const title = (v: string) => ({ type: 'expense.edit', expense: 'cena', changes: { title: v } }) as never; assert.deepEqual(await clash(title('Comida'), title('Merienda')), [['Nombre', '«Merienda»', '«Cena»']]);
  const join = (value: number) => ({ type: 'item.join', expense: 'cena', item: 'cena-vino', member: 'luis', mode: 'fixed', value }) as never; assert.deepEqual(await clash(join(100), join(200)), [['Luis en Vino', '2,00 € fijos', 'no participa']]);
  assert.deepEqual(await clash({ type: 'item.add', expense: 'cena', items: [{ id: 'pan', name: 'Pan', amount: 100, shares: [] }] } as never, { type: 'item.join', expense: 'cena', item: 'pan', member: 'ana' } as never), [['Línea', 'Pan, 1,00 €', 'no está']]); assert.deepEqual(await clash({ type: 'expense.edit', expense: 'cena', changes: { items: [{ id: 'pan', amount: 200 }] } } as never, { type: 'item.remove', expense: 'cena', item: 'pan' } as never), [['una línea que ya no está', 'ya no está', '1,00 €']]);
});
test('qué cambios están deshechos ahora mismo, y quién entró sin cuenta', () => {
  const c = (id: string, undoes: string | null = null) => ({ id, undoes }); assert.deepEqual([...undone([c('d'), c('b', 'a'), c('a')])], ['a']); assert.deepEqual([...undone([c('c', 'b'), c('b', 'a'), c('a')])], ['b'], 'deshacer lo deshecho lo vuelve a poner'); assert.deepEqual([...undone([c('x', 'c'), c('c', 'b'), c('b', 'a'), c('a')])], ['c', 'a']);
  assert.ok(isGuest({ id: 's:1' })); assert.ok(!isGuest({ id: 'u:1' }));
});
