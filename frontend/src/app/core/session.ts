import { inject, Injectable, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import type { Account } from '@core/application/contract';
import { del, get, patch, post } from './api';

/** La cuenta con la que se ha entrado, si hay. Sin cuenta también se puede usar la aplicación. */
@Injectable({ providedIn: 'root' })
export class Session {
  readonly user = signal<Account | null>(null);
  /** Ya se sabe si hay cuenta o no. */
  readonly known = signal(false);
  readonly canRegister = signal(false);
  private loaded?: Promise<void>;

  load() { return (this.loaded ??= this.refresh().catch((e) => { this.loaded = undefined; throw e; })); }
  async refresh() { const s = await get<{ user: Account | null; canRegister: boolean }>('/session'); this.user.set(s.user); this.canRegister.set(s.canRegister); this.known.set(true); }
  async login(username: string, password: string) { this.user.set(await post<Account>('/session', { username, password })); }
  async register(b: { username: string; displayName: string; password: string }) { this.user.set(await post<Account>('/accounts', b)); }
  async update(b: object) { this.user.set(await patch<Account>('/me', b)); }
  async logout() { await del('/session'); this.user.set(null); await this.refresh(); }
}
const role = (ok: (u: Account) => boolean): CanActivateFn => async (_r, state) => {
  const s = inject(Session), router = inject(Router);
  await s.load().catch(() => {});
  const u = s.user();
  return u ? ok(u) || router.createUrlTree(['/']) : router.createUrlTree(['/entrar'], { queryParams: { volver: state.url } });
};
export const userGuard = role(() => true), adminGuard = role((u) => u.role === 'admin');
