/** Qué contraseñas de cuenta no se admiten. Quien ataca no prueba al azar: empieza por las más usadas y por las que llevan el nombre. */
export const MIN_PASSWORD = 10;

/** Lo que queda de las más usadas al quitarles números y signos de los lados. */
const COMMON = new Set(`password passwort contrasena contrasenya clave miclave secreto secreta acceso admin administrador administrator root usuario user invitado guest prueba test testing login entrar
qwerty qwertyuiop qwertyui asdfghjkl asdfgh zxcvbnm azerty qwerty123qwerty abcdefgh abcdefghij abcdefghijk abcd abcabc iloveyou teamo teamomucho tequiero tequieromucho tequieromuch amor miamor corazon
welcome bienvenido bienvenida hola holahola holamundo letmein changeme cambiame default monkey dragon master superman batman pokemon naruto princess princesa sunshine shadow football futbol baseball
barcelona barca fcbarcelona realmadrid madrid atleticomadrid athletic betis sevilla valencia espana chocolate estrella mariposa familia jesucristo diosesamor temporal primavera verano otono invierno
ogacount tricount gastos compartirgastos`.split(/\s+/));
const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', $: 's', '!': 'i' };
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** Sin los números y signos de los lados, que es donde se suelen añadir. */
const trimmed = (s: string) => s.replace(/^[^a-z]+|[^a-z]+$/g, ''), letters = (s: string) => s.replace(/[^a-z]/g, '');
const swapped = (s: string) => [...s].map((c) => LEET[c] ?? c).join('');
const RUNS = ['01234567890123456789', 'abcdefghijklmnopqrstuvwxyz', 'qwertyuiopasdfghjklzxcvbnm'], reversed = (s: string) => [...s].reverse().join('');

/** Por qué no se admite, o `null` si vale. Se usa igual en el servidor y en el formulario. */
export function weakness(password: string, ...names: string[]): string | null {
  if (password.length < MIN_PASSWORD) return `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres`;
  const p = plain(password), known = [p, swapped(p), swapped(trimmed(p))].some((x) => COMMON.has(letters(trimmed(x))));
  const flat = new Set(p).size < 5 || RUNS.some((r) => r.includes(p) || reversed(r).includes(p));
  if (known || flat) return 'Esa contraseña es de las primeras que se prueban en un ataque. Mejor tres o cuatro palabras sueltas';
  // Con el nombre dentro solo vale si además lleva algo que no sean números.
  const rest = names.flatMap((n) => plain(n).split(/\s+/)).filter((n) => n.length >= 3).reduce((x, n) => x.replaceAll(n, ''), p);
  return rest !== p && letters(rest).length < 5 ? 'La contraseña no puede ser tu nombre con algo más. Mejor tres o cuatro palabras sueltas' : null;
}
