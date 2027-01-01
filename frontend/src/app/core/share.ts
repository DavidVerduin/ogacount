import { Files, Link, native } from './native';

/** Copia un texto. Sin HTTPS (la red local) el portapapeles moderno no existe y se usa el de siempre. */
export async function copy(text: string): Promise<void> {
  if (navigator.clipboard) return navigator.clipboard.writeText(text);
  const box = document.createElement('textarea'), focus = document.activeElement as HTMLElement | null;
  box.value = text; box.style.cssText = 'position:fixed;opacity:0'; document.body.append(box); box.select();
  const ok = document.execCommand('copy'); box.remove(); focus?.focus();
  if (!ok) throw new Error('No se ha podido copiar. Selecciona el texto a mano');
}
/** Guarda un fichero en las descargas, o donde se elija en la aplicación de Android. `false` si se ha cancelado. */
export async function saveFile(name: string, text: string, type: string): Promise<boolean> {
  name = name.replace(/[\\/:*?"<>|\s\u0000-\u001f]+/g, ' ').trim(); if (native) return (await Files.save({ name, text, type: type.split(';')[0]! })).saved;
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type })); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60_000); return true;
}
export const canShare = native || typeof navigator.share === 'function';
/** Abre el menú de compartir del móvil. `false` si no hay, o si se ha cerrado sin compartir. */
export async function share(text: string): Promise<boolean> {
  if (native) { await Link.share({ text }); return true; }
  if (!navigator.share) return false;
  try { await navigator.share({ text }); return true; } catch { return false; }
}
