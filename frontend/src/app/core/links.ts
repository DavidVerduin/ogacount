import { inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { linkIn } from '@core/application/address';
import { accessOf, keepAccess, request } from './api';
import { Link, native } from './native';
import { Queue } from './queue';
import { forget } from './seen';
import { Session } from './session';
import { Toast } from './toast';

/** Otro servidor: a cuál, a qué página y si contesta. */
export interface Other { server: string; path: string; reached: boolean; }
/** Dirección para leerla: sin lo que no aporta. */
export const short = (server: string) => server.replace(/^https?:\/\//, '');

/** Enlaces que llegan a la aplicación de Android: los que se abren desde la web de un grupo, los que se comparten con ella y los que se pegan. Solo habla con un servidor a la vez. */
@Injectable({ providedIn: 'root' })
export class Links {
  private readonly router = inject(Router); private readonly session = inject(Session); private readonly queue = inject(Queue); private readonly toast = inject(Toast);
  /** Un enlace de otro servidor: hay que decidir qué se hace. */ readonly other = signal<Other | null>(null);
  start() { if (native) void Link.addListener('open', (x) => void this.toast.try(() => this.open(x.text))); }

  /** Falla con un motivo que se puede enseñar. */
  async open(text: string): Promise<void> {
    const l = linkIn(text), now = accessOf(); if (!l) throw new Error('Ahí no hay ningún enlace de un grupo de Ogacount ni de Tricount');
    if (l.to === 'tricount') { await this.router.navigate(['/nuevo/tricount'], { queryParams: { enlace: l.url } }); return; } // sin haber entrado, antes pasa por ahí
    if (now && now.server !== l.server) {
      const [mine, its] = await Promise.all([runOf(now.server), runOf(l.server)]);
      if (!mine || mine !== its) { this.other.set({ server: l.server, path: l.path, reached: !!its }); return; } // si no, es el mismo con otra dirección
    } else if (!now) {
      if (!(await runOf(l.server))) throw new Error(`No se llega a ${short(l.server)}. Comprueba que estás en su wifi o en su Tailscale`);
      keepAccess({ server: l.server, key: '' }); await this.session.refresh();
    }
    await this.router.navigateByUrl(l.path);
  }
  /** Deja el servidor de ahora, sin que quede nada suyo, y abre el enlace en el otro. */
  async move(o: Other) { await request('DELETE', '/session', undefined, { limit: 5000 }).catch(() => {}); this.queue.clear(); await forget(); keepAccess({ server: o.server, key: '' }); location.assign(o.path); }
}
/** Qué arranque de Ogacount contesta en esa dirección. Vacío si no contesta o no es Ogacount. */
async function runOf(server: string): Promise<string> {
  try { const r = await request('GET', '/version', undefined, { to: { server, key: '' }, limit: 8000 }); return r.status === 200 && typeof r.data.run === 'string' ? r.data.run : ''; } catch { return ''; }
}
