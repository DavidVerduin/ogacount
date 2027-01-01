# Ogacount — Técnica
- **Interfaz:** Angular 22, para móvil y ordenador.
- **Servidor:** Node 22, Express 5 y SQLite. TypeScript sin paso de compilación.
- **Aislado:** el contenedor con los datos no tiene salida, ni a internet, ni a la red de casa, ni a la máquina donde está. Delante hay otro, mínimo, que solo le pasa las peticiones. Cada versión se prueba intentando salir.
- **CI:** tipos, tests de núcleo y servidor, de navegador (Chromium y WebKit), accesibilidad y prueba de la imagen antes de publicarla.
- **Construcción:** paquetes y acciones van a una versión exacta, con días de rodaje, y ninguno ejecuta nada al instalarse. La imagen se rehace cada semana con los últimos parches.

## Arquitectura hexagonal
Las reglas viven en `core/`, que no conoce ni la web ni la base de datos. Lo que necesita del exterior lo pide a través de puertos, y cada adaptador del servidor cumple uno. Un test recorre los ficheros de `core/` y falla si alguno importa algo de fuera.

## Reparto
- Los importes son céntimos enteros y se reparten sin decimales: la suma de las partes siempre es el importe.
- El céntimo suelto va a quien más se acerca. En caso de empate decide el identificador del gasto: no le toca siempre a la misma persona y no cambia al volver a guardar.
- Lo que nadie se ha asignado corre a cargo de quien pagó, y así los saldos siempre suman cero.
- Los pagos sugeridos se emparejan en un orden fijo: al hacer uno, los demás no cambian.
- Se comprueba con miles de casos aleatorios en cada PR. Cada noche se prueban muchos más y se introducen errores a propósito para ver si algún test los detecta.
- La interfaz enseña cómo queda un gasto con las mismas funciones que usa el servidor al guardarlo: no pueden dar resultados distintos.

## API para otras aplicaciones
La interfaz web no tiene privilegios: usa la misma API que podría usar un bot. Se describe sola en `/api/v1/openapi.json`, y un test compara esa descripción con las respuestas reales.

- **Órdenes pequeñas:** «Ana se apunta al vino» en vez de enviar el gasto entero. Dos personas a la vez no se pisan.
- **Respuesta inmediata:** la interfaz aplica la orden en pantalla con las reglas de `core` y la envía después, en orden. Si el servidor la rechaza, vuelve a como estaba y lo dice.
- **Repetir no duplica:** cada orden lleva un identificador creado por el cliente.
- **Historial campo a campo:** quién, cuándo, antes y después. Se puede deshacer un cambio sin perder lo que otros hicieron más tarde; si tocaron lo mismo, la aplicación enseña los dos valores.
- **Datos:** SQLite. Los mismos tests pasan con una base en memoria, y así se demuestra que las reglas no dependen de ella.

### Con una llave
Se crea en «Mi cuenta → Otras aplicaciones» y va en la cabecera `Authorization: Bearer ogc_…`. La descripción de la API marca con `security` lo que admite llave; lo demás (la cuenta, las contraseñas, otras llaves, la administración, crear o borrar grupos) contesta 403.

Apuntar un gasto con `curl`:

```sh
curl -H "Authorization: Bearer $LLAVE" http://SERVIDOR:4500/api/v1/groups          # el id de cada grupo y quién eres en él (`me`)
curl -H "Authorization: Bearer $LLAVE" -H 'Content-Type: application/json' http://SERVIDOR:4500/api/v1/groups/GRUPO/commands -d '{"id":"orden-unica-1","type":"expense.create","expense":{"id":"gasto-unico-1","title":"Luz","date":"2027-01-01","payers":[{"member":"ME","amount":null}],"items":[{"id":"linea-1","name":"","amount":4200}]}}'
```

Los identificadores los inventa quien llama: repetir la misma orden no apunta dos veces.

### Avisos
Con una llave de escritura, `PUT /hooks` con `{"name":"Mi programa","url":"http://…","groups":["…"]}` devuelve un `secret`. Desde entonces, cada vez que cambian gastos de esos grupos llega un `POST` con cómo está ahora cada uno (`deleted` si se ha borrado) y la parte de esa persona. Es el objeto `expenses` de `webhooks` en la descripción.

- **Firma:** `X-Ogacount-Signature: t=<segundos>,v1=<HMAC-SHA256 en hexadecimal de «t.cuerpo» con el secreto>`.
- **No se pierde nada:** solo se da por contado con una respuesta 2xx. Si no, se reintenta a los 1, 2, 4… minutos, hasta una vez por hora.
- **Puede llegar repetido:** como cada aviso lleva el estado actual, basta con guardar por el `id` del gasto.
- **Adónde:** solo a los servidores que quien administra ponga en `OGC_HOOKS_TO` (en `.env`, separados por comas; una aplicación de la misma máquina: `http://host.docker.internal:PUERTO`). Los lleva el contenedor de la puerta; el que tiene los datos sigue sin salida.

## Importar de Tricount
- **Quién sale a internet:** solo la puerta, para leer un grupo por su código y para preguntar el cambio de un día. La aplicación se lo pide y sigue sin salida. El código no se guarda en los registros ni se enseña: con él se abre el grupo original.
- **Cómo se traduce:** un adaptador convierte lo de Tricount en gastos normales, que pasan por las mismas reglas que lo apuntado a mano. Si algo no tiene la forma esperada, no adivina: lo dice y no guarda nada.
- **El céntimo suelto:** lo decide el identificador de la línea, así que se busca uno que se lo dé a quien ya lo tenía. Comprobado con repartos aleatorios y con un grupo real.
- **Un solo cambio:** la importación entera es un renglón del historial que nombra sus gastos. Deshacerla los borra, aunque alguien los haya corregido, y se puede volver atrás.

## Otras monedas
- **El cambio va dentro del gasto,** como dos enteros: «17211 yenes son 10000 céntimos». Vale igual para el cambio del día y para lo que cobró el banco, y no pierde decimales.
- **Los importes se guardan en la moneda en que se pagó.** Los saldos usan el mismo gasto convertido: se convierte el total y las líneas se ajustan a él, así que nunca falta ni sobra un céntimo. Lo repartido entero sigue repartido entero.
- **Cada moneda tiene sus decimales:** el yen ninguno y el dinar tunecino tres. Todo se calcula en la unidad más pequeña.
- **De dónde sale el cambio:** la puerta pregunta a [Frankfurter](https://frankfurter.dev), que reúne lo que publican los bancos centrales. Fuera solo se envía la fecha: se piden todas las monedas y no se dice cuál interesa. El de un día pasado se recuerda.
- **Al importar de Tricount** se usa el importe original si así todos quedan con lo que tenían. Si no, se queda en la moneda del grupo y el original va en la nota.

## Categorías y estadísticas
- El gasto solo guarda la categoría si alguien la elige. Si no, se deduce al mirarlo: primero, la que se eligió para otro gasto del grupo con el mismo nombre; si no, la primera palabra que esté en la lista de `core/domain/category.ts`. Mejorar esa lista mejora también los gastos viejos.
- `stats()` hace todas las cuentas a partir de los gastos, en el dispositivo y también sin conexión. Una prueba con miles de grupos al azar comprueba que cada total es la suma exacta de sus gastos.
- Lo pendiente con cada persona lo junta el servidor (`GET /people`): sale de los pagos que propone cada grupo, así que coincide con lo que dice cada uno. Se reconoce a la gente por su cuenta, nunca por el nombre, y solo se miran los grupos de quien pregunta.

## Lo que se repite
- **Una regla y gastos normales:** la regla vive en el grupo y dice cuándo toca la próxima vez. Cada vez que toca, el servidor apunta un gasto como cualquier otro. Por eso cambiarla no altera lo que ya hay.
- **Una sola vez:** el identificador del gasto sale de la regla y de la fecha. Aunque el servidor haya estado apagado, se reinicie a la mitad o lo intente dos veces, el de un día no se duplica. Si alguien lo borró, no vuelve.
- **Cuándo mira:** al arrancar, cada diez minutos y al guardar una regla. El día es el de la zona horaria del servidor (`TZ`).
- **Las fechas se cuentan desde la primera,** no desde la anterior: así un 31 no se queda en 28 después de febrero.
- **Las copias llegan en pausa:** si el grupo sigue abierto en el otro servidor, cada gasto se apuntaría en los dos.

## Pagar juntos
Cada persona puede llevar una `unit`; quienes tienen la misma se liquidan como uno. Los saldos siguen siendo de cada persona y no saben nada de esto: solo `settle()`, que propone los pagos, suma los de cada unión antes de emparejar. Por eso separar no tiene que recalcular nada. En los pagos propuestos va el primero de la unión, pero vale que pague cualquiera.

## Historial
- Cada cambio guarda quién lo hizo, con qué nombre y si tenía cuenta, y los valores de antes y de después. Un gasto borrado se conserva, para poder recuperarlo.
- Las frases que explican un cambio se escriben en `core`: otra aplicación puede usar las mismas.
- «Desde tu última visita» se recuerda en cada dispositivo, sin enviarlo al servidor.

## Copias y borrado
- **Un fichero importado no se da por bueno:** pasa por las mismas reglas que lo que se apunta a mano. El historial se recorre hacia atrás y se conserva hasta donde cuadra.
- **La copia no identifica a nadie de más:** lleva los nombres del grupo, pero no el enlace, la contraseña ni qué cuenta hizo cada cambio.
- **Hoja de cálculo:** punto y coma, coma decimal y tildes correctas en un Excel en español. Un nombre que empieza por «=» se queda en texto y no se ejecuta.
- **Borrar de verdad:** a los 30 días se elimina el grupo con todo lo suyo, sin dejar restos en el fichero de la base. Lo comprueba un test.
- **Copia diaria:** la hace otro contenedor, sin red, en un sitio que la aplicación no ve. Se comprueba antes de darla por buena y se conservan 14 días. En cada versión se borran los datos de prueba y se restauran.
- **Excepción:** un grupo borrado puede seguir en esas copias 14 días más, y en las cinco que se guardan al cambiar la estructura de la base.

## En vivo
- El servidor avisa por una conexión abierta (SSE) de que el grupo va por el cambio número tal. El aviso no lleva datos: la aplicación pide solo lo que le falta, por la vía normal.
- **Tras un corte,** lo primero que recibe es el número actual, y así recupera lo que ocurrió mientras tanto. Si los avisos no llegan, pregunta cada poco.
- **Con la aplicación en segundo plano** se cierra la conexión, y se abre al volver.
- **Antes de cada aviso** se comprueba que quien escucha sigue dentro del grupo. Si no, se le corta y vuelve a la puerta.

## Sin conexión
- **Cada cambio de un gasto pasa por una cola** en el dispositivo (`core/application/outbox.ts`) y sale de ella cuando el servidor lo confirma. Va con su identificador, así que repetirlo no lo duplica.
- **Lo que se ve** es lo último del servidor con la cola aplicada encima, con las mismas funciones que usa él: lo que el móvil da por bueno, el servidor lo admite si nadie ha cambiado nada.
- **Con 3 segundos sin respuesta** la orden queda pendiente y se sigue. Se reintenta cada vez más espaciado, hasta 30 segundos, y al volver la red.
- **Lo que el servidor rechaza** se aparta con su motivo y no detiene lo demás. Si es el alta de un gasto, se aparta con ella lo que se hizo después con él.
- **Los grupos abiertos** se guardan en IndexedDB, y la cola en el almacén local, que escribe en el momento. Los dos se borran al cerrar la sesión.
- **Las pruebas** simulan cortes al enviar y al responder, cierres y dos personas a la vez: cada orden acaba guardada una sola vez o apartada con su motivo.

## Aplicación de Android
La misma interfaz, construida una vez, va dentro de la aplicación con Capacitor. Así se abre sin conexión aunque el servidor no tenga https. Lo propio de Android son seis complementos pequeños en `android/app/src/main/kotlin`, y en el navegador no se usan.

- **Dirección:** la escribe cada persona o llega con el enlace. Sin cifrar, solo se admiten direcciones de casa o de Tailscale (`core/application/address.ts`).
- **Peticiones y avisos en vivo** salen por la parte nativa. El servidor no abre nada a otros orígenes.
- **Sesión:** una llave en `Authorization: Bearer`, también para quien entra sin cuenta. Para recibirla, la aplicación envía `X-Ogacount-App` y el servidor contesta con `X-Ogacount-Key`, nunca a un navegador.
- **Lo que no se puede perder** (lo apuntado sin enviar, la llave y los borradores) lo escribe la parte nativa al momento. El almacén de la web tarda unos segundos en llegar al disco, y Android puede cerrar la aplicación antes.
- **Otra dirección del mismo servidor:** `/version` da un número que cambia en cada arranque. Si dos direcciones dicen el mismo, son el mismo servidor y el enlace se abre sin más.
- **Publicación:** el CI la prueba en un móvil emulado, la firma y la deja en «Releases» antes de publicar la imagen, que lleva su número. Con él avisa de que hay versión nueva.
- **Compilarla y probarla aquí:** `scripts/android.sh scripts/apk.sh debug 1`, lo mismo con `2`, `scripts/android.sh movil` y `scripts/android.sh android/pruebas/correr.sh`. Las herramientas van en un contenedor.

## Quién puede entrar
- Sin la contraseña no se obtiene ningún dato del grupo, ni siquiera si existe: el error es siempre el mismo. Un test lo comprueba en todas las rutas.
- Diez intentos fallidos cada 15 minutos por origen, y cien por grupo. A quien ya había entrado no le afecta.
- **Límites para todo:** peticiones, cambios, avisos abiertos e importaciones tienen un tope. Una mesa entera en la misma red no lo nota, y un test lo comprueba.
- **Entrada aparte para internet:** por ella no se puede administrar, ni con la contraseña. Qué ataques se cubren y cuáles no está en la página «Seguridad».
- Al cambiar la contraseña, quien creó el grupo puede obligar a todos a volver a entrar.
- La sesión va en una cookie que la página no puede leer; en la aplicación de Android, en una llave propia. En la base solo se guarda un resumen de ella.
- Administrador: se crea en el primer arranque, con su contraseña en el fichero `admin-password` del volumen de datos.

## Medición de uso
- **Cuatro recorridos:** apuntar un gasto, repartir un ticket, entrar por primera vez y liquidar.
- **Lista cerrada:** el servidor solo acepta controles, tiempos y resultados que conoce. Un importe, un nombre o un campo de más hacen que se rechace el envío.
- **Sin dueño:** no se guarda de quién es cada recorrido ni en qué grupo ocurrió.
- **No puede estorbar:** tiene su propia cola en el dispositivo y su propia tabla. Con ella caída, apuntar un gasto funciona igual, y un test lo comprueba.
- **También lo que se deja a medias:** al pasar a segundo plano se envía cómo va. Si se vuelve y se termina, la versión completa sustituye a esa.
- El detalle se borra a los 180 días y quedan totales por día.

## Tutoriales
Los pasos son datos (`frontend/src/app/tour/steps.ts`) y señalan los controles de verdad. Al practicar, el ticket se calcula con las mismas funciones que un cambio real, pero la orden no se envía; en un gasto, se recupera lo que había. Una prueba recorre todos los pasos en móvil y ordenador: **al cambiar el nombre de un control o un `data-tour`, hay que revisarlos**.

## El fondo
Repite los tickets del icono: tres tiras que cuelgan de arriba y se apagan. Son CSS, sin ficheros aparte, y no se mueven con la página. Mezclan dos colores que cada tema ya tenía (`--raised` y `--bg`), así que un tema nuevo no tiene que definir nada. Una prueba calcula el contraste AA de todos los textos sobre los dos.

![El grupo y los saldos, de día y de noche](capturas/T30-retoque.png)

## Accesibilidad
Cada pantalla se comprueba en cada PR: reglas WCAG 2.2 AA, contraste en los seis temas, botones de al menos 44 píxeles y texto al 200 % sin que nada se salga.
