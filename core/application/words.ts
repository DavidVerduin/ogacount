/** Contraseñas de grupo fáciles de dictar: cuatro palabras. Sin tildes ni letras que se confunden al oírlas (b/v, h, ll/y, z). */
export const WORDS = `agua ajo ala alga alma amigo ancla apio arco arena arpa arte asno astro atlas aroma
calma calor cama camino campana campo canal canasta canela canoa canto capa carro carta casa casco castor cola coco codo colina color columna cometa copa coral corona corcho correo costa cromo cuadro cuarto cuento cuerda cuerno cuna curso
dado dama dardo dedo delta diente disco drama ducha duende duna eco enano enero entrada espada espejo espiga esponja espuma esquina estufa
falda farol faro fecha feria ficha fiesta fila filtro final finca flan flauta flecha flor foca foco fondo foro foto fresa freno fruta fuego fuente funda
gancho ganso garra gato gaita golfo goma gorila gorra gota grano grapa gris grupo guante guiso guitarra gusano gusto idea isla jarra jaula juego jugo junco junio
lado ladera lago laguna lana lancha lata laurel leche lechuga lente letra lima limonada lino lirio lista litro loma loro lugar luna lunar lunes lupa
madera maestro mago maleta mango mano manta mapa marco marea marino martes masa menta mercado merienda mesa meta metal metro miga mina minuto mirlo mochila molino mono monte mora moto mosca motor mula mundo muro museo musgo
nata nido nieto nota noria norte nudo nuca nutria oca ola olmo onda oreja oro orquesta oso ostra oruga
pala palma paloma panda panal panel pantera papel paquete parque pasta pasto pastel pata pato patio patata pausa pedal peine pelo pelota pera perla perro persiana pesca pico piedra pierna pila piloto pimiento pino pipa pirata piso pista placa plancha planeta planta plata plato pluma poema polea polo pomelo poncho poste postal postre potro prado premio primo prisma puente puerta puerto pulga pulpo puma punta punto queso quinta
rama rana radio ramo raqueta rastro regalo regla reina remo rima risa ritmo roca romero ropa rosa rosca rueda ruta sala salsa salto sapo sardina sastre semana senda seda seta siesta siete sirena soga solapa sopa sorpresa sonrisa suelo suerte surco
taco talco tango tapa tapia tarde tarea tarro tarta tela tejado teatro tecla tema templo tenedor tesoro tierra tigre tinta tomate tono toro torre tortuga trapo tren trigo trineo trompa trompeta tronco tropa trote trucha trueno turno turista urna urraca`.split(/\s+/);

export const newPassword = (int: (max: number) => number): string => Array.from({ length: 4 }, () => WORDS[int(WORDS.length)]!).join('-');
/** «Mesa  Tigre, LUNA faro» y «mesa-tigre-luna-faro» son la misma contraseña. */
export const tidy = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
