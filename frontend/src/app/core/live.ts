import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import type { LiveEvent } from '@core/application/live';
import type { ExpenseRecord } from '@core/application/ports';
import { money } from '@core/domain/money';
import { coinOf } from './amount';
import { ApiError } from './api';
import { Data } from './data';
import { Here } from './here';
import { stream } from './stream';
import { Toast } from './toast';

/** El servidor dice algo cada 25 s como mucho: con más silencio, la conexión está muerta aunque no lo parezca. */
const SILENCE = 60_000, GLOW = 1600;
/** Avisos en vivo del grupo abierto: trae lo que cambian los demás y dice quién más mira el mismo gasto. */
@Injectable({ providedIn: 'root' })
export class Live {
  private readonly data = inject(Data); private readonly here = inject(Here); private readonly router = inject(Router); private readonly toast = inject(Toast);
  private readonly url = signal(''); private readonly watching = signal<readonly string[]>([]); private readonly me = computed(() => this.here.lobby()?.me ?? '');
  /** Quién más tiene abierto este gasto. */ readonly others = computed(() => this.watching().filter((m) => m !== this.me()));
  /** Líneas que otra persona acaba de cambiar. */ readonly recent = signal<ReadonlySet<string>>(new Set());
  /** Qué se mira: grupo, gasto y quién soy. Vacío fuera de un grupo. */
  private readonly target = computed(() => {
    const [, group, expense] = /^\/g\/([^/?#]+)(?:\/(?:ticket|gasto)\/([^/?#]+))?/.exec(this.url()) ?? [];
    return group && this.me() && this.here.lobby()?.id === group && this.data.group()?.id === group ? `${group}|${expense && expense !== 'nuevo' ? expense : ''}|${this.me()}` : '';
  });
  private source?: { close(): void } | undefined; private timer = 0; private tries = 0; private known = { group: '', expenses: new Map<string, ExpenseRecord>() };

  constructor() {
    this.router.events.subscribe((e) => { if (e instanceof NavigationEnd) this.url.set(e.urlAfterRedirects); });
    const again = () => { this.tries = 0; this.connect(); };
    effect(() => { this.target(); untracked(again); });
    addEventListener('online', again); addEventListener('offline', () => this.stop()); document.addEventListener('visibilitychange', again);
    effect(() => { const l = this.data.expenses(); untracked(() => this.compare(l)); });
  }
  private stop() { this.source?.close(); this.source = undefined; clearTimeout(this.timer); this.watching.set([]); }
  /** Al conectar, lo primero que llega es por dónde va el grupo: así se recupera lo que pasó mientras tanto. En segundo plano no se mira. */
  private connect() {
    this.stop(); const [group, expense] = this.target().split('|'); if (!group || document.hidden) return;
    const listen = () => { clearTimeout(this.timer); this.timer = window.setTimeout(() => this.retry(), SILENCE); }; listen();
    const s = (this.source = stream(`/groups/${group}/live${expense ? `?expense=${expense}` : ''}`, { cut: () => this.retry(), data: (text) => {
      const e = JSON.parse(text) as LiveEvent; this.tries = 0; listen();
      if (e.type === 'watching') this.watching.set(e.members); else if (e.type === 'changed') this.data.catchUp(group, e.seq).catch(() => this.source === s && this.retry());
    } }));
  }
  /** Se ha cortado. Lo nuevo se pide por la vía normal, y así también funciona donde los avisos no llegan. Después, vuelve a conectarse. */
  private retry() {
    this.stop(); const target = this.target(), group = target.split('|')[0]!;
    this.timer = window.setTimeout(async () => {
      const e = await this.data.catchUp(group).catch((x) => x); if (this.target() !== target || this.source) return;
      if (e instanceof ApiError && (e.status === 401 || e.status === 404)) location.assign(`/g/${group}?volver=${encodeURIComponent(this.url())}`); // ya no está dentro, o el grupo se ha borrado: a la puerta
      else this.connect();
    }, Math.min(30_000, 500 * 2 ** this.tries++));
  }
  /** Qué ha cambiado que no sea de quien mira: se resalta y, si es el precio de algo en lo que pone un importe fijo, se avisa. */
  private compare(now: readonly ExpenseRecord[]) {
    const group = this.data.group(), { expenses: before } = this.known, same = this.known.group === group?.id; this.known = { group: group?.id ?? '', expenses: new Map(now.map((e) => [e.id, e])) }; if (!same || !group) return;
    const changed: string[] = [];
    for (const e of now) {
      const old = before.get(e.id); if (!old || old === e) continue; const cash = (c: number) => money(c, coinOf(e, group.currency));
      for (const i of e.items) {
        const was = old.items.find((x) => x.id === i.id); if (JSON.stringify(was) === JSON.stringify(i) || this.data.busy(e.id, i.id)) continue;
        changed.push(i.id); const mine = i.shares.find((s) => s.member === this.me() && s.mode === 'fixed');
        if (was && was.amount !== i.amount && mine && coinOf(old, group.currency) === coinOf(e, group.currency)) this.toast.show(`${this.url().includes(e.id) ? '' : `${e.title}: `}«${i.name}» ha pasado de ${cash(was.amount)} a ${cash(i.amount)}. Tú sigues poniendo ${cash(mine.value)}`);
      }
    }
    if (!changed.length) return;
    this.recent.update((s) => new Set([...s, ...changed])); setTimeout(() => this.recent.update((s) => new Set([...s].filter((x) => !changed.includes(x)))), GLOW);
  }
}
