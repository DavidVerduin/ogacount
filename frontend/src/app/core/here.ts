import { inject, Injectable, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import type { Lobby } from '@core/application/contract';
import { ApiError, newId, online, post, put } from './api';
import { Data } from './data';
import { forgetGroup, latest, lobbyKey, recall, remember } from './seen';
import { Session } from './session';

/** El grupo abierto y quién soy en él. */
@Injectable({ providedIn: 'root' })
export class Here {
  private readonly session = inject(Session);
  readonly lobby = signal<Lobby | null>(null);

  /** `null` si en este dispositivo aún no se ha entrado. */
  async load(group: string) {
    if (this.lobby()?.id !== group) this.lobby.set(null);
    try { this.lobby.set(await latest<Lobby>(lobbyKey(group), `/groups/${group}/me`)); }
    catch (e) { const status = e instanceof ApiError ? e.status : 0; if (status === 401 || status === 404) void forgetGroup(group); if (status !== 401) throw e; this.lobby.set(null); } // quien ya no está dentro tampoco lo ve sin conexión
    void this.listed(); return this.lobby();
  }
  private set(l: Lobby) { this.lobby.set(l); void remember(lobbyKey(l.id), l); void this.listed(); }
  /** A un grupo se puede llegar por su enlace, sin pasar por la lista. Se guarda también, para encontrarlo al abrir la aplicación sin conexión. */
  private async listed() {
    const l = this.lobby(); if (!l?.me || !online()) return;
    const old = await recall<{ groups: { id: string; me: string | null }[] }>('lista'); if (!old?.groups.some((g) => g.id === l.id && g.me === l.me)) await latest('lista', '/groups').catch(() => {});
  }
  async enter(group: string, password: string) { this.set(await post<Lobby>(`/groups/${group}/enter`, { password })); await this.session.refresh(); }
  async choose(member: string) { this.set(await put<Lobby>(`/groups/${this.lobby()!.id}/me`, { member })); }
  /** Añadirse a la lista y elegirse. */
  async join(name: string) { const member = { id: newId(), name }; await post(`/groups/${this.lobby()!.id}/commands`, { id: newId(), type: 'member.add', member }); await this.choose(member.id); }
}
/** Páginas de dentro de un grupo. Quien aún no ha entrado pasa por la puerta y después sigue a donde iba. */
export const insideGuard: CanActivateFn = async (route, state) => {
  const here = inject(Here), data = inject(Data), router = inject(Router), group = route.paramMap.get('group')!, l = await here.load(group).catch(() => null);
  if (!l?.members.some((m) => m.id === l.me)) return router.createUrlTree(['/g', group], { queryParams: { volver: state.url } });
  return data.enter(group).then(() => true, () => router.createUrlTree(['/g', group]));
};
