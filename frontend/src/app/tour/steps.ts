export type TourId = 'grupo' | 'gasto' | 'ticket' | 'saldos' | 'ajustes';
export interface Step {
  title: string; text: string;
  /** Lo que se señala. Sin él, el paso va centrado. Si no está en pantalla, el paso se salta. */
  at?: string;
  /** Para practicar: valor que cambia cuando la persona lo consigue. Que no baste con pasar el ratón por encima. */
  goal?: () => unknown; done?: string;
}
const text = (s: string) => document.querySelector(s)?.textContent ?? '', attr = (s: string, name: string) => document.querySelector(s)?.getAttribute(name);

export const PLACES: Record<TourId, string> = { grupo: 'El grupo', gasto: 'Añadir gasto', ticket: 'Ticket', saldos: 'Saldos', ajustes: 'Ajustes del grupo' };
export const IDS = Object.keys(PLACES) as TourId[];

/** El primer paso de cada tutorial es la invitación a seguirlo. Practicar nunca guarda nada. */
export const TOURS: Record<TourId, Step[]> = {
  grupo: [
    { title: 'Las cuentas del grupo', text: 'Cada uno apunta lo que paga, y aquí se ve quién debe a quién. ¿Te lo enseño? Es un momento.' },
    { title: 'Apunta lo que pagues', text: 'Con el importe y un nombre basta. Se reparte entre todos, salvo que digas otra cosa.', at: 'ui-expenses .add' },
    { title: 'Invita a los demás', text: 'Envíales el enlace y la contraseña. No necesitan crear una cuenta.', at: 'page-group ui-invite' },
    { title: 'Cómo vas tú', text: 'Lo que te deben o lo que debes. Tócalo para ver cómo quedar en paz.', at: 'ui-expenses .sum' },
    { title: 'Los gastos', text: 'Toca uno para verlo o cambiarlo. Si es un ticket, ahí marcas lo que has tomado.', at: 'ui-expenses li' },
    { title: 'Busca', text: 'Por nombre, por persona, por importe o por lo que hay dentro de un ticket.', at: 'ui-expenses .search' },
    { title: 'En qué se va', text: 'Cuánto lleváis en comida, en transporte… Por meses y por personas.', at: 'ui-expenses [aria-label="En qué se va"]' },
    { title: 'Todo se puede deshacer', text: 'En el historial está quién ha cambiado qué, también lo borrado.', at: 'page-group .hist' },
    { title: 'Ajustes del grupo', text: 'El reparto, las personas y la invitación. Ahí puedes repetir los tutoriales.', at: '[aria-label="Ajustes del grupo"]' },
  ],
  gasto: [
    { title: 'Añadir un gasto', text: 'Con el importe y un nombre basta. ¿Lo pruebas? No se guarda nada.' },
    { title: 'Escribe el importe', text: 'Toca unas cifras. También suma: 12 + 8. Es una prueba: al terminar se borra.', at: 'ui-keypad', goal: () => text('page-expense .amount'), done: 'Eso es.' },
    { title: 'Ponle un nombre', text: 'El que entiendan los demás: «Cena», «Taxi»…', at: 'page-expense [aria-label=Nombre]' },
    { title: 'Quién ha pagado', text: 'Si no has sido tú, o habéis sido varios, cámbialo aquí.', at: 'page-expense .opts .btn' },
    { title: 'Cómo se reparte', text: 'Quita a quien no participe, o di cuánto le toca a cada uno.', at: 'page-expense .split' },
    { title: 'Si es algo fijo', text: 'El alquiler, internet… Di cada cuánto y se apuntará solo.', at: 'page-expense [data-tour=repite]' },
    { title: 'Si es un ticket', text: 'Apuntas las líneas, y cada uno marca desde su móvil lo que ha tomado.', at: 'page-expense [data-tour=lineas]' },
  ],
  ticket: [
    { title: 'Cada uno, lo suyo', text: 'Cada persona marca lo que ha tomado y las cuentas salen solas. ¿Lo pruebas? No se guarda nada.' },
    { title: 'Toca una línea', text: 'Prueba con esta. Si la tocan varios, se divide entre ellos.', at: 'page-ticket .line:not(.still)', goal: () => attr('page-ticket .line:not(.still)', 'aria-pressed'), done: 'Eso es. Tocándola otra vez, vuelve a como estaba.' },
    { title: 'Lo que te toca', text: 'Cambia con cada línea que marcas. En «Ver a todos» está lo de cada uno.', at: 'page-ticket footer' },
    { title: 'Corrige una línea', text: 'Cambia el precio, apunta a otra persona o sepárala en unidades.', at: 'page-ticket [aria-label^="Opciones de"]' },
    { title: 'Añade lo que falte', text: 'Escribe qué es y cuánto cuesta.', at: 'page-ticket form .new' },
    { title: 'Propina o descuento', text: 'Se reparte según lo que toma cada uno, o entre todos por igual.', at: 'page-ticket [data-tour=propina]' },
    { title: 'Compártelo', text: 'Podéis tocar todos a la vez: lo que marcan los demás aparece al momento.', at: '[aria-label="Compartir el ticket"]' },
  ],
  saldos: [
    { title: 'Quedar en paz', text: 'Aquí se ve quién tiene que pagar a quién. ¿Te lo enseño? Es un momento.' },
    { title: 'Los pagos que faltan', text: 'Cuando alguien pague, márcalo aquí. Los saldos se ajustan solos.', at: 'page-balances [data-tour=pagos] li' },
    { title: 'Cuéntaselo al grupo', text: 'Un mensaje con los pagos que faltan, para enviarlo donde quieras.', at: 'page-balances [data-tour=resumen]' },
    { title: 'De dónde sale', text: 'Toca a alguien para ver qué gastos forman su saldo.', at: 'page-balances [data-tour=personas] li' },
    { title: 'Otro pago', text: 'Para apuntar uno distinto de los de arriba, o solo una parte.', at: 'page-balances [data-tour=otro]' },
  ],
  ajustes: [
    { title: 'A vuestra manera', text: 'El reparto, las personas y la invitación. ¿Lo repasamos?' },
    { title: 'Reparto habitual', text: 'Si no pagáis todos lo mismo, dilo aquí y los gastos nuevos saldrán así.', at: 'ui-weights fieldset' },
    { title: 'Personas', text: 'Añade a quien falte. Quien ya no participe se puede quitar, y sus gastos se conservan.', at: 'page-group-settings .add' },
    { title: 'Parejas y familias', text: 'Si dos pagan de la misma cuenta, únelos: se liquidan como uno y cada cual ve lo suyo.', at: 'page-group-settings [data-tour=juntos]' },
    { title: 'Invitar', text: 'El enlace y la contraseña. Se pueden enviar tantas veces como haga falta.', at: 'page-group-settings ui-invite' },
    { title: 'Descargar', text: 'Una hoja de cálculo con los gastos, para mirarlos en otro sitio.', at: 'page-group-settings [data-tour=hoja]' },
    { title: 'Archivar', text: 'Para cuando acabe el viaje: se puede consultar, pero no cambiar. Se reabre cuando queráis.', at: 'page-group-settings [data-tour=archivar]' },
    { title: 'Tutoriales', text: 'Aquí puedes volver a ver cualquiera.', at: '[data-tour=tutoriales]' },
  ],
};
