import { inject, Injectable, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import type { Lobby } from '@core/application/contract';
import { ApiError, get, newId, post, put } from './api';
import { Data } from './data';
import { Session } from './session';

/** El grupo abierto y quién soy en él. */
@Injectable({ providedIn: 'root' })
export class Here {
  private readonly session = inject(Session);
  readonly lobby = signal<Lobby | null>(null);

  /** `null` si en este dispositivo aún no se ha entrado. */
  async load(group: string) {
    if (this.lobby()?.id !== group) this.lobby.set(null);
    try { this.lobby.set(await get<Lobby>(`/groups/${group}/me`)); } catch (e) { if (!(e instanceof ApiError) || e.status !== 401) throw e; this.lobby.set(null); }
    return this.lobby();
  }
  async enter(group: string, password: string) { this.lobby.set(await post<Lobby>(`/groups/${group}/enter`, { password })); await this.session.refresh(); }
  async choose(member: string) { this.lobby.set(await put<Lobby>(`/groups/${this.lobby()!.id}/me`, { member })); }
  /** Añadirse a la lista y elegirse. */
  async join(name: string) { const member = { id: newId(), name }; await post(`/groups/${this.lobby()!.id}/commands`, { id: newId(), type: 'member.add', member }); await this.choose(member.id); }
}
/** Páginas de dentro de un grupo. Quien aún no ha entrado pasa por la puerta y después sigue a donde iba. */
export const insideGuard: CanActivateFn = async (route, state) => {
  const here = inject(Here), data = inject(Data), router = inject(Router), group = route.paramMap.get('group')!, l = await here.load(group).catch(() => null);
  if (!l?.members.some((m) => m.id === l.me)) return router.createUrlTree(['/g', group], { queryParams: { volver: state.url } });
  return data.open(group).then(() => true, () => router.createUrlTree(['/g', group]));
};
