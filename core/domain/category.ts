/** En qué se va el dinero. La lista es corta a propósito: elegir tiene que ser un toque. */
import type { Expense } from './expense.ts';
import { fold } from './group.ts';

export const CATEGORIES = { eat: 'Bares y restaurantes', market: 'Supermercado', home: 'Casa y facturas', transport: 'Transporte', travel: 'Viajes y alojamiento', fun: 'Ocio', shopping: 'Compras', health: 'Salud', other: 'Otros' } as const;
export type Category = keyof typeof CATEGORIES;
export const CATEGORY_IDS = Object.keys(CATEGORIES) as Category[];

/** Las palabras que la delatan, sin tildes. Con asterisco, todas las que empiezan así. */
const WORDS: Record<Exclude<Category, 'other'>, string> = {
  eat: 'cena* comida* almuerzo* desayun* brunch merienda* aperitivo* restaurante* bar bares cafe* cafeteria* cana canas cerveza* copa* vino* tapa* racion* pizza* pizzeria* hamburgues* burger* sushi ramen kebab* tacos taqueria helado* heladeria churros chiringuito* taberna* asador marisqueria menu glovo mcdonald* telepizza dominos starbucks propina*',
  market: 'super supermercado* mercado* compra compras mercadona lidl aldi carrefour dia eroski alcampo hipercor consum ahorramas fruta* fruteria* verdura* carne carniceria* pescado pescaderia* pan panaderia* leche huevos hielo bodega*',
  home: 'alquiler* renta hipoteca luz agua gas internet fibra wifi telefono movil factura* comunidad limpieza muebles ikea seguro* basura* ibi calefaccion butano fontaner* electricista* reparacion* iberdrola endesa naturgy detergente lavadora ferreteria leroy',
  transport: 'taxi* uber cabify bolt metro bus autobus* tren* renfe ave ouigo iryo cercanias tranvia billete* gasolina gasoil diesel repostar repsol cepsa peaje* parking aparcamiento coche* moto* bici* patinete* ferry barco abono blablacar furgoneta itv',
  travel: 'hotel* hostal* hostel* airbnb booking apartamento* alojamiento* camping albergue* casa vuelo* avion* ryanair vueling iberia easyjet maleta* viaje* excursion* tour visado* noche noches crucero*',
  fun: 'cine* teatro* concierto* entrada* museo* festival* discoteca* fiesta* juego* bolos karaoke netflix spotify hbo disney prime partido* futbol padel tenis gimnasio* escape parque* esqui* surf buceo loteria',
  shopping: 'ropa zapat* regalo* amazon zara decathlon primark camiseta* libro* juguete* souvenir* recuerdos tienda* flores mochila* electronica mediamarkt fnac',
  health: 'farmacia* medic* dentista* hospital* clinica* gafas optica fisio* psicolog* vacuna* veterinari* crema* analisis',
};
const exact = new Map<string, Category>(), starts: [string, Category][] = [];
for (const [c, l] of Object.entries(WORDS) as [Category, string][]) for (const w of l.split(' ')) if (w.endsWith('*')) starts.push([w.slice(0, -1), c]); else exact.set(w, c);

/** La que sugiere un nombre. Manda la primera palabra que se reconoce: «Taxi al hotel» es transporte. */
export function suggest(title: string): Category | null {
  for (const w of fold(title).split(/[^a-z0-9]+/)) { const c = exact.get(w) ?? starts.find(([s]) => w.startsWith(s))?.[1]; if (c) return c; }
  return null;
}
type Named = Pick<Expense, 'title' | 'category'> & { seq?: number };
/** Dice la de cada gasto: la que se haya elegido; si no, la que se eligió para otro con el mismo nombre; si no, la que sugiere el nombre. */
export function categorizer(all: readonly Named[]): (e: Pick<Expense, 'title' | 'category'>) => Category {
  const learned = new Map<string, Category>(); for (const e of [...all].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))) if (e.category) learned.set(fold(e.title), e.category);
  return (e) => e.category ?? learned.get(fold(e.title)) ?? suggest(e.title) ?? 'other';
}
