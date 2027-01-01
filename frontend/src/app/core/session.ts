import { inject, Injectable, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { serverUrl } from '@core/application/address';
import type { Account } from '@core/application/contract';
import { accessOf, api, ApiError, del, keepAccess, patch } from './api';
import { native } from './native';
import { Queue } from './queue';
import { forget, latest, remember } from './seen';

/** La cuenta con la que se ha entrado, si hay. Sin cuenta también se puede usar la aplicación. */
@Injectable({ providedIn: 'root' })
export class Session {
  private readonly queue = inject(Queue);
  readonly user = signal<Account | null>(null);
  /** Ya se sabe si hay cuenta o no. */
  readonly known = signal(false);
  readonly canRegister = signal(false);
  private loaded?: Promise<void>;

  load() { if (native && !accessOf()) { this.known.set(true); return Promise.resolve(); } return (this.loaded ??= this.refresh().catch((e) => { this.loaded = undefined; throw e; })); }
  async refresh() { const s = await latest<{ user: Account | null; canRegister: boolean }>('sesion', '/session'); this.user.set(s.user); this.canRegister.set(s.canRegister); this.known.set(true); }
  private set(user: Account) { this.user.set(user); void remember('sesion', { user, canRegister: this.canRegister() }); }
  /** `server`: la dirección escrita en la aplicación de Android. Hasta que contesta bien no se toca nada de lo que había. */
  private async join(url: string, body: object, server = '') {
    const old = accessOf(), to = native ? serverUrl(server) : '', moved = native && !!old && old.server !== to;
    if (moved && this.queue.count()) throw new Error(`Hay cambios sin enviar a ${old.server}. Entra ahí antes de cambiar de servidor`);
    const u = await api<Account>('POST', url, body, native ? { to: moved || !old ? { server: to, key: '' } : old } : {});
    if (native && (!u.id || accessOf()?.server !== to || !accessOf()?.key)) throw new ApiError(502, 'Ahí no contesta Ogacount. Revisa la dirección');
    if (moved) await forget(); this.set(u); this.known.set(true);
  }
  login(username: string, password: string, server?: string) { return this.join('/session', { username, password }, server); }
  register(b: { username: string; displayName: string; password: string }, server?: string) { return this.join('/accounts', b, server); }
  async update(b: object) { this.set(await patch<Account>('/me', b)); }
  /** En el dispositivo no queda nada de lo que se ha visto. */
  async logout() { await del('/session'); if (native) keepAccess({ ...accessOf()!, key: '' }); await forget(); this.user.set(null); await this.refresh(); }
}
const role = (ok: (u: Account) => boolean): CanActivateFn => async (_r, state) => {
  const s = inject(Session), router = inject(Router);
  await s.load().catch(() => {});
  const u = s.user();
  return u ? ok(u) || router.createUrlTree(['/']) : router.createUrlTree(['/entrar'], { queryParams: { volver: state.url } });
};
export const userGuard = role(() => true), adminGuard = role((u) => u.role === 'admin');
