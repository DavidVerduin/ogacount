/**
 * Descripción de los datos que entran y salen. De una sola definición salen el tipo, la validación y el esquema de OpenAPI:
 * no pueden contradecirse.
 */
export type Schema = Record<string, unknown>;
export interface Shape<T> { readonly parse: (v: unknown, at: string) => T; readonly schema: Schema; }
export interface Optional<T> extends Shape<T> { readonly optional: true; }
export type Infer<S> = S extends Shape<infer T> ? T : never;
/** El dato no tiene la forma esperada. Es un error de quien programa el cliente, no de quien usa la aplicación. */
export class ShapeError extends Error {}

const bad = (at: string, what: string): never => { throw new ShapeError(`${at || 'cuerpo'}: ${what}`); };

export const text = ({ min = 0, max, pattern }: { min?: number; max: number; pattern?: RegExp }): Shape<string> => ({
  schema: { type: 'string', ...(min ? { minLength: min } : {}), maxLength: max, ...(pattern ? { pattern: pattern.source } : {}) },
  parse: (v, at) => {
    if (typeof v !== 'string') return bad(at, 'debe ser un texto');
    const s = pattern ? v : v.trim();
    if (s.length > max) return bad(at, `admite ${max} caracteres como máximo`);
    return s.length < min || (pattern && !pattern.test(s)) ? bad(at, 'formato no válido') : s;
  },
});
export const integer = (minimum: number, maximum: number): Shape<number> => ({
  schema: { type: 'integer', minimum, maximum },
  parse: (v, at) => (Number.isSafeInteger(v) && (v as number) >= minimum && (v as number) <= maximum ? (v as number) : bad(at, `debe ser un número entero entre ${minimum} y ${maximum}`)),
});
/** Un entero que llega como texto, en la dirección. */
export const digits = (minimum: number, maximum: number): Shape<number> => {
  const n = integer(minimum, maximum);
  return { schema: n.schema, parse: (v, at) => n.parse(typeof v === 'string' && /^\d{1,15}$/.test(v) ? Number(v) : v, at) };
};
export const flag: Shape<boolean> = { schema: { type: 'boolean' }, parse: (v, at) => (typeof v === 'boolean' ? v : bad(at, 'debe ser verdadero o falso')) };
export const anything: Shape<unknown> = { schema: {}, parse: (v) => v };
export const oneOf = <const T extends string>(...values: T[]): Shape<T> => ({ schema: { type: 'string', enum: values }, parse: (v, at) => (values.includes(v as T) ? (v as T) : bad(at, `debe ser uno de: ${values.join(', ')}`)) });
export const nullable = <T>(s: Shape<T>): Shape<T | null> => ({ schema: { anyOf: [s.schema, { type: 'null' }] }, parse: (v, at) => (v === null ? null : s.parse(v, at)) });
export const optional = <T>(s: Shape<T>): Optional<T> => ({ ...s, optional: true });
export const list = <T>(s: Shape<T>, maxItems: number, minItems = 0): Shape<T[]> => ({
  schema: { type: 'array', items: s.schema, maxItems, ...(minItems ? { minItems } : {}) },
  parse: (v, at) => {
    if (!Array.isArray(v)) return bad(at, 'debe ser una lista');
    return v.length > maxItems || v.length < minItems ? bad(at, `debe tener entre ${minItems} y ${maxItems} elementos`) : v.map((x, i) => s.parse(x, `${at}[${i}]`));
  },
});

type Fields = Record<string, Shape<any>>;
type OptionalKeys<F> = { [K in keyof F]: F[K] extends { optional: true } ? K : never }[keyof F];
type Flat<T> = { [K in keyof T]: T[K] };
export type ObjectOf<F> = Flat<{ [K in Exclude<keyof F, OptionalKeys<F>>]: Infer<F[K]> } & { [K in OptionalKeys<F>]?: Infer<F[K]> }>;
const isOptional = (s: Shape<unknown>) => 'optional' in s;

/** Un campo desconocido se rechaza: suele ser una errata, y callarla haría perder datos. */
export function object<F extends Fields>(fields: F): Shape<ObjectOf<F>> {
  const entries = Object.entries(fields), required = entries.filter(([, s]) => !isOptional(s)).map(([k]) => k);
  return {
    schema: { type: 'object', properties: Object.fromEntries(entries.map(([k, s]) => [k, s.schema])), ...(required.length ? { required } : {}), additionalProperties: false },
    parse: (v, at) => {
      if (typeof v !== 'object' || v === null || Array.isArray(v)) return bad(at, 'debe ser un objeto');
      const o = v as Record<string, unknown>, dot = at ? `${at}.` : '';
      for (const k of Object.keys(o)) if (!Object.hasOwn(fields, k)) bad(dot + k, 'campo desconocido');
      const out: Record<string, unknown> = {};
      for (const [k, s] of entries) if (o[k] !== undefined) out[k] = s.parse(o[k], dot + k); else if (!isOptional(s)) bad(dot + k, 'falta');
      return out as ObjectOf<F>;
    },
  };
}
/** Varias formas posibles, distinguidas por el campo `type`. `common` son los campos de todas. */
export function tagged<C extends Fields, V extends Record<string, Fields>>(common: C, variants: V): Shape<{ [K in keyof V & string]: Flat<{ type: K } & ObjectOf<C> & ObjectOf<V[K]>> }[keyof V & string]> {
  const shapes = new Map(Object.entries(variants).map(([name, fields]) => [name, object({ type: oneOf(name), ...common, ...fields })]));
  return {
    schema: { oneOf: [...shapes.values()].map((s) => s.schema) },
    parse: (v, at) => {
      const type = typeof v === 'object' && v !== null ? (v as { type?: unknown }).type : undefined, shape = shapes.get(type as string);
      return (shape ?? bad(at ? `${at}.type` : 'type', `debe ser uno de: ${[...shapes.keys()].join(', ')}`)).parse(v, at) as never;
    },
  };
}
