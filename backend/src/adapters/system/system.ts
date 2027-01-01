import crypto from 'node:crypto';
import type { Calendar, Clock, Ids } from '../../../../core/application/ports.ts';

export const systemClock: Clock = { now: () => Date.now() };
/** El día de donde vive el servidor: la variable `TZ`. El sueco escribe las fechas `AAAA-MM-DD`. */
export const systemCalendar: Calendar = { today: () => new Date().toLocaleDateString('sv') };
/** 128 bits aleatorios: los identificadores no se pueden adivinar. */
export const randomIds: Ids = { next: () => crypto.randomBytes(16).toString('base64url') };
