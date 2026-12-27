/** Regla de negocio incumplida. El mensaje está escrito para la persona que usa la aplicación. */
export class RuleError extends Error {}
export function rule(ok: unknown, message: string): asserts ok { if (!ok) throw new RuleError(message); }
