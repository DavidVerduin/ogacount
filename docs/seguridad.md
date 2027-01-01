# Seguridad: ataques conocidos y cómo se protege Ogacount

Hecho el 2026-12-27, antes de abrir la aplicación a internet. Cada protección responde a un ataque que ya ha ocurrido o a una medición hecha aquí.

**Alcance real.** No existe una lista de todos los ataques que ha habido. Se han buscado los de aplicaciones parecidas (gastos compartidos y programas instalados en casa), los de la vía de acceso prevista y los de las piezas que se usan para construirla. No he encontrado ningún ataque publicado contra Tricount, Splitwise ni Spliit; eso no demuestra que no haya habido.

## Qué ha pasado en otros sitios
| Qué ocurrió | Fuente | Qué enseña |
|---|---|---|
| SplitPro, otra aplicación de gastos: con el identificador de un gasto se obtenían sus datos sin ser del grupo | [Análisis](https://hackmd.io/@hieund/splitpro-trpc-idor-user-expense-disclosure) | Comprobar el permiso en cada petición. CISA avisa de que estos fallos [se pueden explotar a gran escala](https://www.cisa.gov/news-events/cybersecurity-advisories/aa23-208a) |
| Un Forgejo casero sin actualizar y con el registro abierto: alguien se creó una cuenta, aprovechó un fallo y ejecutó programas en la máquina | [Relato, septiembre de 2026](https://dev.to/schiff_heimlich/that-time-someone-exploited-a-git-hook-to-root-your-homelab-h13) | Registro cerrado, versiones al día y que entrar en una aplicación no dé acceso a la máquina |
| HFS, para compartir ficheros: se podía falsificar la sesión del administrador. Los servidores tomados se usaron para atacar a otros | [Resumen, diciembre de 2026](https://blog.elest.io/self-hosted-weekly-week-49-2026-hfs-on-cisas-list-wireguard-v2-peertube-9/) | Sesiones al azar, no calculadas. Administración fuera de internet |
| Direcciones de Tailscale Funnel: se sacaron miles de un registro público y se examinaron una a una | [Prueba de 2023](https://tprynn.github.io/2023/07/10/tailscale-funnel-scanning.html) | La dirección no es un secreto. Las primeras visitas llegan [a los pocos minutos](https://layerv.ai/research/localhost-exposure-2026/) |
| Acciones de GitHub: se cambió el contenido de versiones ya publicadas para robar claves. `tj-actions` en 2025 y `trivy-action`, 75 de 76 versiones, en 2026 | [Unit 42](https://unit42.paloaltonetworks.com/github-actions-supply-chain-attack/), [Snyk](https://snyk.io/articles/trivy-github-actions-supply-chain-compromise/) | Fijar el código exacto, no el nombre de la versión |
| Paquetes de npm: un programa que roba claves y se propaga solo; más de 1.300 versiones infectadas | [CSA de Singapur, 2026](https://www.csa.gov.sg/alerts-and-advisories/advisories/ad-2026-009/), [Unit 42](https://unit42.paloaltonetworks.com/monitoring-npm-supply-chain-attacks/) | Pocas dependencias, sin programas de instalación y sin versiones recién publicadas |
| Node: 17 fallos corregidos en diciembre de 2026 | [Aviso oficial](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases) | Reconstruir la imagen con frecuencia. El fallo crítico de `JSON.parse` de esos días [no afecta a Node 22](https://nodejs.org/en/blog/vulnerability/december-2026-json-parse-vulnerability) |

## Qué se ha encontrado aquí
| Comprobado | Gravedad | Arreglo |
|---|---|---|
| Desde el contenedor se llegaba al SSH del servidor y a las demás aplicaciones | Alta si alguien explota un fallo | T24 |
| Un fichero de copia de 1,8 MB, preparado para ello, bloqueaba el servidor 67 segundos, y se admitían 20 MB. Hacía falta una cuenta | Alta | T23 |
| La dirección de origen se creía si llegaba desde la red de Docker. Algunas conexiones de la red local llegan así, y podían falsificarla para saltarse el límite por origen | Media | T23 |
| Sin tope de peticiones, de avisos en vivo ni de tamaño de la base | Media | T23 |
| Con la base llena, el error verdadero se perdía | Baja | T23 |
| Las acciones del CI no estaban fijadas, y lo que se fusiona se instala solo en el servidor | Media | T25 |
| Ogacount no estaba en la copia de seguridad semanal | Media | T26 |
| El puerto se publicaba también en IPv6, donde un equipo puede tener dirección pública sin router por delante | Media | T27 |

El acceso a datos de otro grupo ya estaba cubierto: un test recorre todas las rutas.

## Protecciones
| Ataque | Protección | Tarea |
|---|---|---|
| Ver o cambiar lo de otro grupo | El permiso se comprueba antes que nada en cada ruta. Los identificadores solo se buscan dentro de su grupo | T04, T23 |
| Adivinar el enlace de un grupo | 128 bits al azar, y además contraseña. El error no dice si el grupo existe | T04 |
| Probar contraseñas | 10 fallos por origen y 100 por cuenta o grupo cada 15 minutos. No se admiten las más usadas ni las que son el nombre | T04, T23 |
| Falsificar la dirección para saltarse los límites | No se cree a nadie. Por el túnel vale solo la última, que es la que pone él | T23 |
| Robar o falsificar la sesión | Llave al azar en una cookie que la página no puede leer, atada a la dirección y solo por HTTPS desde internet. En la base solo hay un resumen | T04, T23 |
| Robar la sesión de la aplicación de Android | La llave va en una cabecera y la guarda la aplicación, que no entra en las copias de Google. El servidor solo la entrega a quien no es un navegador: una página, ni siquiera una nuestra, no puede pedirla para leerla | T28 |
| Un enlace que lleve la aplicación a un servidor ajeno | Cambiar de servidor siempre se pregunta, con las dos direcciones a la vista. La llave nunca se envía a otro servidor, y sin cifrar solo se habla con direcciones de casa o de Tailscale | T28 |
| Una actualización falsa de la aplicación | Android solo instala encima la que lleva la misma firma. La clave no está en el repositorio, y el CI se niega a publicar con otra | T28 |
| Tomar el control con la cuenta de administración | La administración no se atiende por la entrada de internet, ni con la contraseña | T23 |
| Saturar el servidor | Topes de peticiones por origen, de cambios por persona, de avisos abiertos, de contraseñas a la vez y de tiempo para enviar una petición | T23 |
| Llenar el disco | La base no pasa de 1 GB y los registros se limitan | T23, T24 |
| Fichero de copia manipulado | Pasa por las mismas reglas que lo escrito a mano, con un tope de trabajo y 20 a la hora por cuenta | T14, T23 |
| Meter código en un nombre o una nota | Angular lo trata como texto, y la página solo ejecuta código propio. En la hoja de cálculo, las fórmulas se quedan en texto | T04, T14 |
| Que otra web actúe en tu nombre | Cookie que no viaja desde otras webs y comprobación del origen | T04 |
| Usar la importación de Tricount para sacar datos o llegar a otro sitio | La aplicación sigue sin salida. Solo puede pedir a la puerta «léeme este código», que se comprueba letra a letra; la puerta llama siempre a la misma dirección y no registra el código, que abre el grupo. Exige cuenta, con 20 lecturas a la hora | T12 |
| Robar o abusar de una llave de otra aplicación | En la base solo hay un resumen. No llega a la cuenta, las contraseñas, otras llaves, la administración ni a crear o borrar grupos; puede ser de solo lectura y al anularla deja de valer al momento | T15 |
| Usar los avisos para llamar a lo que hay en la red de casa | Solo salen hacia los servidores de `OGC_HOOKS_TO`, vacía de serie. Lo comprueban la aplicación y la puerta, no se siguen desvíos y de la respuesta solo se mira el código | T15 |
| Saber qué se gasta y dónde por las consultas del cambio de moneda | Fuera solo se envía una fecha, sin decir qué moneda interesa. La puerta comprueba que es una fecha y llama siempre a la misma dirección. Como mucho, 60 consultas a la hora | T18 |
| Mirar los gastos en un móvil prestado o perdido | Para poder usarse sin conexión, el dispositivo guarda los grupos abiertos. Cerrar la sesión o quitar un grupo de la lista lo borra, y también que el servidor diga que esa persona ya no está dentro | T16 |
| Saltar del contenedor al servidor o a la red | Red sin salida, sin privilegios, disco de solo lectura, tope de memoria y procesos, y Node en modo restringido. Una red «interna» de Docker no basta: tiene que ser además «aislada», y la prueba de la imagen lo distingue | T24 |
| Paquete o acción infectados | Una sola dependencia directa en producción y versiones exactas. Nada se ejecuta al instalar, y una versión nueva solo entra si lleva 7 días publicada. Cada noche se comparan con las vulnerabilidades conocidas y se comprueban las firmas | T25 |
| Un fallo nuevo en Node o en el sistema de la imagen | La imagen se reconstruye cada lunes con los últimos parches, y el servidor la instala solo | T25 |
| Borrar o secuestrar los datos | Copia diaria en un sitio que la aplicación no ve, comprobada antes de darla por buena. Se guardan 14 días, y cada versión se prueba borrando los datos y restaurándolos | T26 |
| Órdenes escondidas para el asistente que programa, en una issue o un comentario del repositorio, que es público | Solo se atiende lo que pide el propietario. Los cambios de desconocidos necesitan aprobación para ejecutar el CI | T25 |

## Cómo se actualiza sin abrir la puerta
- **Paquetes:** se cambian con `scripts/dev.sh <carpeta> npm install …`. El CI rechaza lo publicado hace menos de 7 días; si es un arreglo de seguridad que no puede esperar, se anota con su motivo en `URGENT`, en `scripts/deps.py`.
- **Acciones del CI:** van fijadas al commit completo, con la versión al lado. Un test falla si se añade una por su nombre, que se puede cambiar por detrás.
- **Aplicación de Android:** cada cambio en `main` la compila, la firma y la publica. Ese trabajo y el de la imagen son los únicos que pueden escribir en GitHub. Si se pierde la clave de firma, hay que desinstalar la aplicación para poner otra: conviene tener una copia fuera del servidor.
- **Avisos:** GitHub avisa por correo si falla la revisión de cada noche o si aparece una vulnerabilidad en un paquete. También cuando apaga las tareas programadas, que es lo que hace tras 60 días sin cambios en el repositorio: hay que volver a encenderlas en la pestaña «Actions».
- **Node 22** deja de recibir parches en abril de 2027: antes hay que pasar a la siguiente versión estable.

## Copias y qué hacer tras un ataque
El contenedor `ogacount-copias` no tiene red y lee los datos sin poder cambiarlos. Hace una copia al empezar el día y conserva las 14 últimas en el volumen `ogacount-copias`. Si una falla, no retira ninguna de las buenas y lo reintenta cada minuto. Pasadas 26 horas sin copia, `docker ps` lo muestra como `unhealthy`.

1. Cerrar la entrada de internet, si está abierta.
2. `scripts/restaurar.sh` enseña los días que hay, y `scripts/restaurar.sh 2026-03-01` vuelve a uno. Lo que hubiera se aparta en la carpeta de datos, no se borra.
3. Cambiar la contraseña de administración y las de los grupos: las sesiones de ese día vuelven a valer.

**No cubre** que se rompa el disco o se pierda el servidor entero: las copias están en la misma máquina.

## Límites por defecto
Se cambian con variables de entorno.

| Variable | Valor | Qué limita |
|---|---|---|
| `REQUESTS_PER_MINUTE` | 3000 | Peticiones por origen. En un restaurante, toda la mesa puede compartir el mismo |
| `WRITES_PER_MINUTE` | 240 | Cambios por persona |
| `MAX_DB_MB` | 1024 | Tamaño de la base |
| `SIGNUPS_PER_HOUR` | 10 | Cuentas nuevas por origen |
| `OGC_COPIES_KEPT` | 14 | Días de copias que se conservan |
| `TRUST_PROXY` | nadie | De quién se cree la dirección de origen |
| `PUBLIC_PORT` | cerrado | Entrada aparte para el túnel de internet |

## Lo que sigue siendo posible
- **Una avalancha desde muchos sitios a la vez** puede dejar la aplicación lenta. Los límites protegen el servidor, no la conexión de casa.
- **Quien tiene la contraseña de un grupo** ve todos sus gastos y puede cambiarlos. Queda en el historial y se deshace; quien creó el grupo puede cambiar la contraseña y echar a todos.
- **Un fallo aún desconocido** en Node o en Express. Por eso el contenedor se aísla.
- **La cuenta de Tailscale, la de GitHub y la propia máquina** quedan fuera de este repositorio. Las tres necesitan verificación en dos pasos o llave.

## Cómo saber si están atacando
`docker logs ogacount | grep seguridad` enseña quién ha chocado con un límite: una línea por minuto y origen, sin contraseñas ni enlaces de grupos.
