import { effect, inject, Injectable, signal, untracked } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import type { Change } from '@core/application/ports';
import type { Group } from '@core/domain/group';
import { get } from './api';
import { Data } from './data';
import { Here } from './here';

const KEY = 'ogacount.visto';
export interface News { group: string; /** Último cambio que se había visto. */ since: number; count: number; more: boolean; }
/** Lo que han cambiado otros desde la última vez que se abrió cada grupo en este dispositivo. */
@Injectable({ providedIn: 'root' })
export class Visits {
  private readonly data = inject(Data); private readonly here = inject(Here); readonly news = signal<News | null>(null);
  /** El grupo que se está viendo. Al salir de él o pasar a segundo plano se vacía: volver es otra visita. */ private current = '';
  constructor() {
    inject(Router).events.subscribe((e) => { if (e instanceof NavigationEnd && !e.urlAfterRedirects.startsWith('/g/')) this.current = ''; });
    // Lo que tarda en ponerse al día. Lo que llegue después ya se ve en directo.
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.current = ''; else setTimeout(() => { if (!document.hidden) this.current = this.data.group()?.id ?? ''; }, 3000); });
    effect(() => { const g = this.data.group(); if (g && this.here.lobby()?.id === g.id) untracked(() => this.look(g)); });
  }
  private read(): Record<string, number> { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; } }
  private look(g: Group) {
    if (document.hidden) return; const all = this.read(), last = all[g.id], arriving = this.current !== g.id, old = this.news(); this.current = g.id;
    if (last !== g.seq) try { localStorage.setItem(KEY, JSON.stringify({ ...all, [g.id]: g.seq })); } catch { /* no es imprescindible */ }
    if (arriving && last !== undefined && last < g.seq) void this.count(g.id, old?.group === g.id ? old.since : last);
  }
  private async count(group: string, since: number) {
    const r = await get<{ changes: Change[]; more: boolean }>(`/groups/${group}/history?limit=100`).catch(() => null), l = r?.changes.filter((c) => c.seq > since) ?? [], me = this.here.lobby()?.me, count = l.filter((c) => c.actor.member !== me).length;
    if (count && this.current === group) this.news.set({ group, since, count, more: r!.more && l.length === r!.changes.length });
  }
  seen() { this.news.set(null); }
  forget(group: string) { const { [group]: _, ...rest } = this.read(); this.current = ''; this.seen(); localStorage.setItem(KEY, JSON.stringify(rest)); }
}
