import type { Request } from 'express';
import type { Actor } from '../../../../core/application/ports.ts';
import { fail } from './errors.ts';

/** Quién hace la petición. Lanza un error si no puede entrar en `group` (`null`: no pide ninguno en concreto). */
export type Access = (req: Request, group: string | null) => Promise<Actor> | Actor;
/** Hasta que haya cuentas y contraseñas (T04), nadie entra: el servidor ya está en la red y los datos no pueden quedar abiertos. */
export const closed: Access = () => fail(401, 'Todavía no se puede entrar');
