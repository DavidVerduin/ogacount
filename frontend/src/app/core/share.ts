/** Copia un texto. Sin HTTPS (la red local) el portapapeles moderno no existe y se usa el de siempre. */
export async function copy(text: string): Promise<void> {
  if (navigator.clipboard) return navigator.clipboard.writeText(text);
  const box = document.createElement('textarea'), focus = document.activeElement as HTMLElement | null;
  box.value = text; box.style.cssText = 'position:fixed;opacity:0'; document.body.append(box); box.select();
  const ok = document.execCommand('copy'); box.remove(); focus?.focus();
  if (!ok) throw new Error('No se ha podido copiar. Selecciona el texto a mano');
}
/** Abre el menú de compartir del móvil. `false` si no hay, o si se ha cerrado sin compartir. */
export async function share(text: string): Promise<boolean> {
  if (!navigator.share) return false;
  try { await navigator.share({ text }); return true; } catch { return false; }
}
