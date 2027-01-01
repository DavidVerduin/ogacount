import { inject } from '@angular/core';
import type { NavigationError } from '@angular/router';
import { native } from './native';
import { Toast } from './toast';

const KEY = 'ogacount.recarga', AGAIN = 10_000;
let leaving = false;
addEventListener('beforeunload', () => (leaving = true));

/** Un trozo de la aplicación no ha llegado: casi siempre porque se ha publicado otra versión con la pestaña abierta. Se abre la página de nuevo, que trae la actual. */
export async function lost(e: NavigationError) {
  // Al recargar a media carga, Safari da por fallidos los trozos de la página que se abandona.
  if (leaving) return;
  if (!(e.error instanceof TypeError) || !/module/i.test(e.error.message)) return console.error(e.error);
  const toast = inject(Toast), recent = Date.now() - Number(sessionStorage.getItem(KEY)) < AGAIN;
  // Sin servidor, recargar dejaría la página de error del navegador en lugar de lo que ya se ve.
  if (recent || native || !(await fetch('api/v1/health').then((r) => r.ok, () => false))) return toast.show('No se ha podido abrir. Comprueba la conexión y vuelve a intentarlo.', true);
  sessionStorage.setItem(KEY, String(Date.now())); location.assign(e.url);
}
