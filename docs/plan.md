# Plan de Ogacount

Gastos compartidos entre varias personas, al estilo de Tricount, con el reparto de tickets como punto fuerte. Estado: **aprobado el 2026-12-27**. El avance está en `progreso.md` y el origen de cada función, en `investigacion.md`.

## Objetivos
1. Repartir un ticket entre varios sin hacer cuentas: cada uno abre el enlace y toca lo suyo.
2. Un gasto normal se apunta con importe y «Guardar». El reparto habitual del grupo ya viene puesto.
3. Entrar sin cuenta, con enlace y contraseña. Con cuenta, tener todos los grupos juntos.
4. Saldos exactos al céntimo y explicados gasto a gasto.
5. Que cualquiera la entienda a la primera, en cualquier dispositivo y con cualquier forma de manejarlo.
6. Medir cómo se usa de verdad, para mejorarla con datos.
7. Arquitectura hexagonal: poder añadir otra interfaz u otra aplicación sin tocar las reglas.

**Fuera de alcance por ahora:** mover dinero de verdad, conexión con bancos y tiendas de aplicaciones.

## Vocabulario
- **Grupo:** lo que en Tricount es «un tricount».
- **Participante:** una persona del grupo, tenga cuenta o no.
- **Gasto:** lo que se pagó. Tiene una o más **líneas**.
- **Línea:** cada cosa del ticket. Un gasto normal es un gasto de una sola línea.
- **Coeficiente:** el peso de cada participante en el reparto. 60 y 40, o 1 y 1.

## Cómo se reparte

### La regla
En cada línea, primero se restan los **importes fijos** y lo que queda se divide entre los apuntados en **proporcional**, según su coeficiente.

> Carne, 30,00 €. Ana pone 10,00 € fijos; Luis y Marta van en proporcional. Quedan 20,00 €: 10,00 € cada uno. Si sus coeficientes fueran 60 y 40, serían 12,00 € y 8,00 €.

| Caso | Resultado |
|---|---|
| Nadie apuntado, o los fijos no cubren la línea | Lo que falta se ve como «sin asignar». Mientras tanto corre a cargo de quien pagó, y los saldos siguen cuadrando |
| Los fijos superan el importe de la línea | No se guarda y se explica por qué |
| Tres cañas en una línea | «Separar en unidades»: tres líneas de una, y cada uno se apunta a la suya |
| Propina o impuesto aparte | Se reparte según lo que ha consumido cada uno. Se puede cambiar a «entre todos» |
| Descuento | Igual que la propina, o como línea negativa si es de un producto |
| No sale exacto | El céntimo suelto va a quien más se acerca. En caso de empate decide el identificador del gasto: no le toca siempre al mismo y no cambia al guardar |

### Los dos botones
- **«Entre todos»**, en la pantalla del gasto: apunta a todo el grupo, con sus coeficientes, a las líneas que aún no tienen a nadie. También está dentro de cada línea.
- **Coeficientes**, en los ajustes del grupo: una pareja pone 60 y 40 una vez y no vuelve a verlo. Cambiarlos afecta solo a los gastos nuevos: cada gasto guarda los que se usaron.

### Pantalla del ticket
```
┌────────────────────────────────────────────┐
│ ‹  Cena · pagó Ana                 44,00 € │
│ ▓▓▓▓▓▓▓▓▓▓▓▓▓░░░░░          faltan 14,30 € │
├────────────────────────────────────────────┤
│ ✓ Croquetas   Ana, Luis, tú      9,00 €  › │
│ ✓ Vino        Luis, tú          18,00 €  › │
│   Carne       nadie             13,00 €  › │
│   Propina     según consumo      4,00 €  › │
│ [ + Línea ]                [ Entre todos ] │
├────────────────────────────────────────────┤
│ Tú: 13,20 €                    Ver a todos │
└────────────────────────────────────────────┘
```
- **Tocar una línea** te apunta o te quita, en proporcional. Es lo que se hace casi siempre.
- **«›»** abre la línea: importe fijo, otro coeficiente, apuntar a otra persona o separar en unidades.
- Varias personas a la vez: los cambios de los demás aparecen al momento.

### Liquidar
Se proponen como mucho *personas − 1* pagos. Se emparejan deudas y cobros siempre en el mismo orden, y así, al hacer un pago, los demás no cambian. Comprobado con 100.000 grupos aleatorios: ningún cambio, frente a 3.822 con el método habitual de «el que más debe paga al que más cobra».

## Quién puede entrar
| | Con cuenta | Sin cuenta |
|---|---|---|
| Crear grupos | Sí | No |
| Entrar con enlace y contraseña | Sí; el grupo queda guardado | Sí; se recuerda en ese dispositivo |
| Apuntar y editar gastos, apuntarse a líneas | Sí | Sí |
| Cambiar la contraseña, cerrar sesiones, borrar el grupo | Solo quien lo creó | No |

- Al entrar se elige quién eres en la lista, o te añades. Si alguien ya eligió ese nombre, avisa y deja continuar: puede ser tu otro móvil.
- La contraseña la genera la aplicación, fácil de dictar, y se puede cambiar. Un botón comparte un mensaje con el enlace y la contraseña. Nunca va dentro de la dirección, para que no quede en registros.
- Quien entra sin cuenta puede crearla después desde el grupo y conserva su participante. Fuera de ahí, el registro lo abre o lo cierra el administrador.
- **Límite asumido:** quien tiene la contraseña puede hacerse pasar por otro del grupo. Es el modelo de confianza de Tricount; a cambio, todo queda en el historial y se puede deshacer.

## Arquitectura hexagonal
```
core/       TypeScript puro, sin dependencias
  domain/       reparto, coeficientes, saldos, liquidación
  application/  casos de uso y puertos (interfaces)
backend/    adaptadores: API HTTP, avisos en vivo, SQLite, contraseñas, Tricount, lector de tickets
frontend/   Angular. Un cliente más de la API; usa core/domain para la vista previa
```

| Puerto | Primer adaptador | Podría ser después |
|---|---|---|
| Entrada: casos de uso | API HTTP `/api/v1` | Bot de Telegram, línea de comandos |
| Guardar grupos, gastos e historial | SQLite | PostgreSQL |
| Avisar de cambios | Eventos del servidor (SSE) | Webhooks (T15), notificaciones |
| Importar un grupo | Enlace de Tricount | Splitwise, CSV |
| Leer un ticket | Claude (T13) | Otro modelo, o uno local |
| Reloj, identificadores, contraseñas | Los de Node | — |

**Cómo se mantiene:** un test falla si `core/` importa algo de fuera, y cada puerto tiene una única batería de tests que pasan tanto el adaptador real como uno en memoria.

| Pieza | Decisión | Motivo |
|---|---|---|
| Lenguaje | TypeScript también en el servidor | Los puertos son interfaces y el compilador las comprueba. Node 22 lo ejecuta sin compilar. Es un cambio respecto a tus otros proyectos, que usan JavaScript |
| Resto | Node 22, Express 5, `node:sqlite`, Angular 22, contenedor | Como Ogaspendio. Se reutilizan usuarios, teclado con calculadora, temas, CI y publicador de la wiki |
| Puerto | 4500 | Libre |
| Importes | Céntimos enteros. Los saldos se calculan, no se guardan | Sin errores de redondeo |
| Cambios | Órdenes pequeñas («Ana se apunta al vino»), con identificador creado en el cliente | Dos personas a la vez no se pisan, repetir un envío no duplica y se puede apuntar sin conexión |

## Usabilidad
Cada punto tiene un test o una cifra, para que no se quede en buenas intenciones.

| Objetivo | Cómo se comprueba |
|---|---|
| Un gasto normal: importe, nombre y «Guardar» | Un test cuenta los toques |
| Apuntarse a una línea: un toque | Un test cuenta los toques |
| Quien recibe un enlace llega a su ticket en tres pasos: contraseña, quién eres, tocar | Test de extremo a extremo |
| Nada importante se pierde: borrador, «Deshacer» y ningún «¿Seguro?» si se puede deshacer | Tests de recarga y de deshacer |
| Se entiende sin manual: tutorial breve en cada pantalla, que se puede saltar | Prueba con personas en T11 |

### Temas
Los de Ogaspendio: Menta, Coral, Lavanda, Noche, Bosque y Ciruela, más «Automático», que sigue al sistema. Con cuenta se guardan en ella; sin cuenta, en el dispositivo. Los tests comprueban el contraste AA de todos.

### Accesibilidad
Nivel WCAG 2.2 AA, comprobado de forma automática en cada pantalla y en cada PR.
- Todo se maneja con teclado y con lector de pantalla. Los cambios que hacen otros en un ticket se anuncian sin mover el foco.
- Botones de 44 píxeles como mínimo y texto ampliable al 200 % sin que se corte nada.
- El color nunca es la única señal: a quién le falta pagar también se dice con palabras.
- Se respeta la preferencia de menos movimiento.

Los tests automáticos detectan solo una parte de los problemas: el lector de pantalla hay que probarlo a mano en un móvil real.

## Medición de uso
Como en Ogaspendio: propia, sin terceros, y pensada para sacar conclusiones después. Mide **recorridos**: apuntar un gasto, repartir un ticket, entrar por primera vez y liquidar.

- **Qué se registra:** controles tocados y en qué orden, tiempo, cómo acaba, si se deshace enseguida, tipo de dispositivo, forma de manejarlo (táctil, ratón o teclado), tema y versión.
- **Qué no:** importes, nombres, notas, ni quién comparte con quién. El servidor solo acepta una lista cerrada y rechaza el resto.
- Tiene su propia cola: un fallo suyo no puede estorbar a un gasto. Cada persona puede desactivarla, también sin cuenta. El detalle se borra a los 180 días y quedan totales.
- **Panel del administrador:** tiempo habitual y de los más lentos, recorridos, abandonos por paso y campos que casi nadie usa, por dispositivo, forma de manejo y versión.

## Docker, CI y wiki
Como el resto del ecosistema:
- **Docker:** `docker compose up` y listo. Imagen multietapa, usuario sin privilegios, sistema de ficheros de solo lectura y volumen `ogacount-data`. La aplicación va en una red sin salida, y una puerta le pasa las peticiones y le lee los grupos de Tricount. Watchtower instala cada versión.
- **CI en cada PR:** tipos, tests de `core/` y `backend/`, extremo a extremo en móvil y ordenador con Chromium y WebKit, accesibilidad y prueba de la imagen.
- **Fusión:** por decisión del propietario, **todos los PR se fusionan solos con el CI en verde**. `main` está protegida para que GitHub lo exija.
- **Wiki:** proyecto `ogacount` con explicación, técnica, plan, progreso e historial. Cada PR fusionado publica su entrada con capturas; el CI falla si falta el resumen.

## Publicarla en internet
Tus amigos no están en tu red, así que esta aplicación, a diferencia de las otras, tiene que ser accesible desde fuera. **Antes van las protecciones (T23–T26):** qué ataques cubren y cuáles no está en `seguridad.md`.

**Propuesta: [Tailscale Funnel](https://tailscale.com/docs/features/tailscale-funnel).** Da una dirección HTTPS pública sin dominio ni abrir puertos en el router. Tus amigos no instalan nada.
- Solo admite los puertos 443, 8443 y 10000. Con el **8443** para Ogacount, el 443 queda para Ogaspendio, que sigue siendo privado.
- El nombre de tu máquina y de tu red Tailscale serán visibles en el enlace.
- Sigue en fase beta y no he encontrado publicado su límite de tráfico.

**Alternativa:** Cloudflare Tunnel, con una dirección más bonita, si tienes o compras un dominio.

**Aparcado el 2027-01-01 por decisión del propietario:** de momento se usa en casa y con Tailscale normal. Ninguna otra tarea espera a esta.

## Tareas
Una rama, una issue y un PR por tarea. Cada una incluye sus tests, su accesibilidad y su resumen para la wiki.

### Hito 1 · Cimientos
| Tarea | Qué | Terminada cuando |
|---|---|---|
| T01 | Base: tres carpetas, Docker, CI, wiki y test de arquitectura | Un `import` prohibido en `core/` pone el CI en rojo |
| T02 | Dominio: reparto, saldos y liquidación | Miles de casos aleatorios: la suma siempre es exacta |
| T03 | Casos de uso, SQLite y API | Los mismos tests pasan en memoria y en SQLite |
| T04 | Cuentas, enlace con contraseña y elegir quién eres | Alguien sin cuenta entra y apunta; alguien sin contraseña no ve nada |

### Hito 2 · Uso diario
| Tarea | Qué | Terminada cuando |
|---|---|---|
| T05 | Grupos, temas y ajustes, con coeficientes | Con 60-40 puesto, un gasto de 100 € sale 60 y 40 sin tocar nada |
| T06 | Gasto rápido | Importe y «Guardar» bastan |
| T07 | Ticket por líneas | Un ticket de restaurante real se reparte y cuadra |
| T08 | Ticket en vivo | Dos móviles se apuntan a la vez y ninguno pierde su cambio |
| T09 | Saldos y liquidar | Cada saldo se explica gasto a gasto |
| T10 | Historial y deshacer | Un pago marcado por error se deshace |
| T21 | Medición de uso | Un recorrido grabado produce exactamente los pasos esperados; un importe o un nombre se rechazan |
| T23 | Protecciones de la aplicación frente a ataques conocidos (`seguridad.md`) | El fichero que bloqueaba el servidor un minuto se resuelve en segundos; desde internet no se administra |
| T24 | Contenedor aislado | Desde él no se llega ni al servidor ni a internet |
| T25 | Proteger cómo se construye y se actualiza | Nada se ejecuta al instalar y todo va a una versión exacta |
| T26 | Copias automáticas | Una copia se restaura en un contenedor nuevo con todos los datos |
| T11 | Publicar en internet e instalar | Un amigo entra desde su móvil con datos |

**Aquí ya puedes sustituir a Tricount para grupos nuevos.**

### Hito 3 · Traer datos
| Tarea | Qué | Terminada cuando |
|---|---|---|
| T12 | Importar de Tricount, y traer después lo nuevo | Los saldos coinciden al céntimo con los de Tricount |
| T13 | Foto del ticket | La foto se convierte en líneas y no se guarda nada sin revisarlo |
| T14 | Exportar, archivar y borrar | Lo exportado se vuelve a importar igual |

### Hito 4 · Completar
T22 va la primera: ordena el resto según lo que se vea.

| Tarea | Qué |
|---|---|
| T15 | Conectar otras aplicaciones: llaves, webhooks y tu parte de cada gasto en Ogaspendio |
| T16 | Uso sin conexión |
| T28 | Aplicación de Android: se abre sin conexión y sin https |
| T29 | Tutorial en cada pantalla |
| T30 | Retoque visual, como en Ogaspendio |
| T31 | Alertas de dependencias de Stryker |
| T17 | Gastos recurrentes |
| T18 | Varias monedas |
| T19 | Estadísticas y saldo entre grupos |
| T20 | Liquidar en pareja o familia |
| T22 | Panel de uso y mejoras según lo medido |

## Riesgos
| Riesgo | Cómo se reduce |
|---|---|
| Es la primera aplicación tuya abierta a internet | Antes de publicar van T23–T26: límites, contenedor aislado, versiones exactas y copias. Ver `seguridad.md` |
| La API de Tricount no es oficial y puede fallar | Es un adaptador aislado, probado con un grupo real. Conviene importar pronto lo que quieras conservar |
| Las fotos de tickets salen de tu servidor y cuestan dinero | Desactivado sin clave, con límite de fotos al mes. La foto se borra al guardar el gasto, salvo que elijas conservarla |
| Un corte de red mientras se apunta | Lo apuntado se guarda en el móvil y se envía al volver (T16). Un corte no pierde ni repite nada |
