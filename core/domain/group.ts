/** El grupo, sus participantes y el coeficiente habitual de cada uno. */
import { MAX_NAME } from './expense.ts';
import { CURRENCIES } from './money.ts';
import { checkRepeat, MAX_REPEATS, type Repeat } from './repeat.ts';
import { rule } from './rule.ts';
import { MAX_WEIGHT } from './split.ts';

/** `weight` a cero: está en el grupo pero no entra en «Entre todos». `active` a falso: ya no participa; sus gastos se conservan. `unit`: quienes tienen la misma pagan juntos y se liquidan como uno. */
export interface Member { id: string; name: string; weight: number; active: boolean; unit?: string | null | undefined; }
/** `seq` sube con cada cambio: con él se pide solo lo nuevo. `archived`: solo se puede consultar. `repeats`: los gastos que se repiten. */
export interface Group { id: string; name: string; currency: string; createdAt: number; seq: number; archived: boolean; members: Member[]; repeats?: Repeat[] | undefined; }
export interface Weight { member: string; weight: number; }

export const MAX_MEMBERS = 50, MAX_MEMBER_NAME = 40;

/** «Álex» y «alex» son la misma persona para quien lee la lista. */
export const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export function checkGroup(g: Group): void {
  rule(g.name.trim(), 'Ponle un nombre al grupo');
  rule(g.name.length <= MAX_NAME, `El nombre admite ${MAX_NAME} caracteres como máximo`);
  rule((CURRENCIES as readonly string[]).includes(g.currency), 'Esa moneda no está disponible');
  rule(g.members.length <= MAX_MEMBERS, `Un grupo admite ${MAX_MEMBERS} personas como máximo`);
  const ids = new Set<string>(), names = new Set<string>();
  for (const m of g.members) {
    rule(!ids.has(m.id), 'Hay dos personas con el mismo identificador'); ids.add(m.id);
    rule(m.name.trim(), 'Falta el nombre de alguien');
    rule(m.name.length <= MAX_MEMBER_NAME, `El nombre de una persona admite ${MAX_MEMBER_NAME} caracteres como máximo`);
    rule(Number.isSafeInteger(m.weight) && m.weight >= 0 && m.weight <= MAX_WEIGHT, `${m.name}: coeficiente no válido`);
    if (!m.active) continue;
    rule(!names.has(fold(m.name)), `Ya hay alguien que se llama ${m.name}`); names.add(fold(m.name));
  }
  rule(g.members.some((m) => m.active && m.weight > 0), 'Alguien tiene que participar en los repartos');
  const repeats = g.repeats ?? [], here = new Set(g.members.filter((m) => m.active).map((m) => m.id));
  rule(repeats.length <= MAX_REPEATS, `Un grupo admite ${MAX_REPEATS} gastos que se repiten como máximo`);
  rule(new Set(repeats.map((r) => r.id)).size === repeats.length, 'Hay dos gastos que se repiten con el mismo identificador');
  for (const r of repeats) if (r.next !== null) checkRepeat(r, here, g.currency); // los que han terminado ya no cuentan con nadie
}

/** Con quién paga alguien, también él. Quien va por su cuenta, solo él. */
export function together(members: readonly Pick<Member, 'id' | 'unit'>[], id: string): string[] {
  const unit = members.find((m) => m.id === id)?.unit; return unit ? members.filter((m) => m.unit === unit).map((m) => m.id) : [id];
}
/** Coeficientes de quienes participan ahora. Cada gasto se queda con los que había al crearlo. */
export const weightsOf = (g: Pick<Group, 'members'>): Weight[] => g.members.filter((m) => m.active).map((m) => ({ member: m.id, weight: m.weight }));

/** Coeficientes que valen para un gasto: los suyos y, para quien llegó después, los del grupo. */
export function weightsFor(g: Pick<Group, 'members'>, own: readonly Weight[]): Map<string, number> {
  const saved = new Map(own.map((w) => [w.member, w.weight]));
  return new Map(weightsOf(g).map((w) => [w.member, saved.get(w.member) ?? w.weight]));
}
/** Cuánto vale una «parte» al ajustar un reparto a mano: 60 y 40 se ven como 3 y 2. Así, quien se apunte después con su coeficiente guarda la proporción. */
export function partOf(weights: ReadonlyMap<string, number>): number {
  const l = [...weights.values()].filter((w) => w > 0); if (!l.length) return 1;
  const common = l.reduce((a, b) => { while (b) [a, b] = [b, a % b]; return a; });
  return Math.max(...l) / common > 20 ? Math.min(...l) : common;
}
/** Con qué peso se apunta alguien a una línea. Quien tiene cero en el grupo, si se apunta, cuenta como el que más. */
export const joinWeight = (weights: ReadonlyMap<string, number>, member: string): number => weights.get(member) || Math.max(1, ...weights.values());
/** En un grupo archivado, lo único que se puede hacer es reabrirlo. */
export function checkOpen(g: Pick<Group, 'archived'>): void { rule(!g.archived, 'Este grupo está archivado: solo se puede consultar'); }
