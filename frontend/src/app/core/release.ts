import { computed, inject, Injectable, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { accessOf, get } from './api';
import { APK, native, Version } from './native';
import { Toast } from './toast';

const HOUR = 3600_000, DAY = 24 * HOUR, TOLD = 'ogacount.version.aviso';
/** La versión de la aplicación de Android y la última que anuncia su servidor. En el navegador no hace nada: ahí siempre se abre la última. */
@Injectable({ providedIn: 'root' })
export class Release {
  private readonly router = inject(Router); private readonly toast = inject(Toast); private last = 0;
  /** La instalada. Cero si no se sabe. */ readonly code = signal(0); private readonly latest = signal(0);
  /** Una más nueva. */ readonly fresh = computed(() => (this.code() && this.latest() > this.code() ? this.latest() : 0));

  async start() {
    if (!native) return; this.code.set((await Version.get()).code);
    document.addEventListener('visibilitychange', () => void this.ask()); this.router.events.subscribe((e) => { if (e instanceof NavigationEnd) void this.ask(); }); await this.ask();
  }
  /** Como mucho una vez cada hora. Sin conexión, otra vez será. */
  private async ask() {
    if (document.hidden || !accessOf() || Date.now() - this.last < HOUR) return; this.last = Date.now();
    try { this.latest.set((await get<{ apk: number }>('/version')).apk); } catch { this.last = 0; return; }
    // Una vez al día, abajo y sin mover nada. En los ajustes sigue hasta que se instala.
    if (!this.fresh() || Date.now() - Number(localStorage.getItem(TOLD)) < DAY) return;
    localStorage.setItem(TOLD, String(Date.now())); this.toast.show(`Hay una versión nueva, la 1.0.${this.fresh()}`, false, { name: 'Descargar', run: () => void open(APK, '_blank') });
  }
}
