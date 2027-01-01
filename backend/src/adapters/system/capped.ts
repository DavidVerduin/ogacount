/** Lee una respuesta de fuera sin dejar que llene la memoria. */
export async function capped(r: Response, max: number): Promise<string> {
  let size = 0; const parts: Uint8Array[] = [];
  for await (const part of r.body ?? []) { if ((size += part.length) > max) throw new Error('respuesta demasiado grande'); parts.push(part); }
  return Buffer.concat(parts).toString('utf8');
}
