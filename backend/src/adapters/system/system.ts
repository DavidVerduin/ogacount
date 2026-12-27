import crypto from 'node:crypto';
import type { Clock, Ids } from '../../../../core/application/ports.ts';

export const systemClock: Clock = { now: () => Date.now() };
/** 128 bits aleatorios: los identificadores no se pueden adivinar. */
export const randomIds: Ids = { next: () => crypto.randomBytes(16).toString('base64url') };
