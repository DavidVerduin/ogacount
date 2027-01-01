# Investigación: qué hace Tricount y de qué se queja la gente

Hecha el 2026-12-27. Las decisiones que salen de aquí están en `plan.md`.

**Alcance real de las fuentes.** Reddit no apareció en las búsquedas y dos agregadores de reseñas bloquean la lectura automática. Lo que sí se ha leído: la ayuda oficial de Tricount, unas 14 reseñas críticas o con peticiones de la App Store francesa y Trustpilot, y las issues públicas de [Spliit](https://github.com/spliit-app/spliit/issues), la alternativa libre, que llevan votos (👍). Es una muestra pequeña: sirve para ver qué molesta, no para medir cuánto.

## Qué ofrece Tricount hoy
| Función | Estado | Fuente |
|---|---|---|
| Grupos por enlace, gastos, ingresos y transferencias | Sí, hasta 50 personas | [Ayuda](https://help.tricount.com/articles/how-can-i-manage-my-tricounts-and-expenses) |
| Reparto desigual en cada gasto: importe, porcentaje o partes | Sí | [Repartos](https://tricount.com/en-us/features/custom-split-expenses) |
| **Guardar un reparto para reutilizarlo** | **Eliminado.** «Previsto para una futura actualización» | [Ayuda](https://help.tricount.com/articles/what-happened-with-tricount-premium) |
| **Exportar a CSV y PDF** | **Eliminado** | La misma |
| Modo personal | Eliminado | La misma |
| Estadísticas | La ayuda las da por eliminadas; la web anuncia «Spending insights» | La misma y [Funciones](https://tricount.com/en-us/expense-tracker-features) |
| Varias monedas, calculadora, uso sin conexión, importar de Splitwise | Sí | [Funciones](https://tricount.com/en-us/expense-tracker-features) |
| Repartir por líneas de un ticket | No aparece en ninguna página leída | — |
| Leer la foto de un ticket | No aparece en la lista de funciones | — |
| Contraseña de grupo, gastos recurrentes | No aparecen | — |

## Quejas y peticiones, y qué hacemos con ellas
| Qué piden o denuncian | Dónde | Respuesta en Ogacount | Tarea |
|---|---|---|---|
| Repartir por líneas, con impuestos y propina | Spliit [#395](https://github.com/spliit-app/spliit/issues/395) (10 👍) | Ticket por líneas al que cada uno se apunta | T07, T08 |
| No repetir el mismo porcentaje en cada gasto. Un usuario cuenta 12 toques por gasto | Spliit [#98](https://github.com/spliit-app/spliit/issues/98); función eliminada en Tricount | Coeficientes en los ajustes del grupo | T05 |
| «Los saldos estaban mal»: dos reseñas de 1 estrella en 2026 | [Trustpilot](https://ie.trustpilot.com/review/tricount.com) | «¿Por qué debo esto?»: desglose gasto a gasto. Reparto exacto al céntimo | T02, T09 |
| Al pagar una deuda sugerida, cambian las demás | Spliit [#178](https://github.com/spliit-app/spliit/issues/178) | Método de liquidación estable | T02 |
| El reparto cambia un céntimo al guardar, o se pierde al editar | Spliit [#646](https://github.com/spliit-app/spliit/issues/646), [#621](https://github.com/spliit-app/spliit/issues/621), [#423](https://github.com/spliit-app/spliit/issues/423) | La vista previa y el guardado usan el mismo código | T02 |
| Marcar como pagado por error no se puede deshacer | Trustpilot, abril de 2025 | Todo se deshace | T10 |
| Ver quién cambió qué | Spliit [#15](https://github.com/spliit-app/spliit/issues/15) (4 👍); App Store, 2021 | Historial del grupo | T10 |
| Cuentas opcionales que reúnan los grupos | Spliit [#76](https://github.com/spliit-app/spliit/issues/76) (23 👍), [#257](https://github.com/spliit-app/spliit/issues/257) (26 👍) | Con o sin cuenta | T04 |
| PIN para entrar en un grupo | Spliit [#373](https://github.com/spliit-app/spliit/issues/373) (5 👍) | Enlace y contraseña | T04 |
| Que un desconocido no pueda crear grupos en tu servidor | Spliit [#336](https://github.com/spliit-app/spliit/issues/336) (14 👍) | Crear un grupo exige cuenta | T04 |
| Varios pagadores en un gasto | Spliit [#14](https://github.com/spliit-app/spliit/issues/14) (12 👍); App Store, 2018 | Sí | T06 |
| Un gesto accidental borra lo que estabas escribiendo | App Store, 2024 | Borrador guardado en el dispositivo | T06 |
| Ver mi parte de cada gasto en la lista | App Store, 2024; Spliit [#97](https://github.com/spliit-app/spliit/issues/97) | «Tu parte» en cada fila | T06 |
| Duplicar un gasto | App Store, 2020; Spliit [#286](https://github.com/spliit-app/spliit/issues/286) (5 👍) | Sí | T06 |
| Calculadora en el importe | App Store, 2020; Spliit [#489](https://github.com/spliit-app/spliit/issues/489) (8 👍) | La de Ogaspendio | T06 |
| Quitar a todos de golpe | App Store, 2024 | Botones «Todos» y «Ninguno» | T06 |
| No se puede usar desde el ordenador ni sin instalar | Trustpilot, julio de 2026 | Web para móvil y ordenador | T05 |
| Importar de otra aplicación | Spliit [#22](https://github.com/spliit-app/spliit/issues/22) (12 👍) | Importar desde el enlace de Tricount | T12 |
| Exportar mis datos | App Store, 2023; función eliminada | CSV y JSON | T14 |
| Borrar o archivar grupos | Spliit [#9](https://github.com/spliit-app/spliit/issues/9) (11 👍); App Store, 2019 | Sí | T14 |
| API abierta | Spliit [#117](https://github.com/spliit-app/spliit/issues/117) (23 👍) | API pública desde el principio; llaves en T15 | T03, T15 |
| Gastos recurrentes | Spliit [#5](https://github.com/spliit-app/spliit/issues/5) (34 👍) | Sí | T17 |
| Moneda distinta por gasto | Spliit [#53](https://github.com/spliit-app/spliit/issues/53) (26 👍) | Sí | T18 |
| Saldo con una persona sumando varios grupos | Spliit [#170](https://github.com/spliit-app/spliit/issues/170) (5 👍) | Sí, con cuenta | T19 |
| Una pareja que cuente como una sola a la hora de pagar | App Store, 2022 | Liquidar juntos | T20 |
| El banco propietario usa los datos | Trustpilot, agosto de 2026 | Servidor propio | — |

**Descartado:** cifrar los datos en la base (Spliit [#34](https://github.com/spliit-app/spliit/issues/34), 18 👍). En un servidor propio la clave estaría al lado de los datos y no protegería de nada real.

## Sacar los datos de Tricount
No hay API oficial. Existe una descrita por terceros mediante ingeniería inversa de la aplicación Android: [API.md de `tricount-api`](https://github.com/elrandar/tricount-api/blob/main/API.md) (licencia MIT, comprobada por su autor el 2026-12-22). **Probada el 2027-01-01 con un grupo real del propietario:** todos los repartos iguales persona a persona y los mismos saldos.

- Con el código del enlace (`tricount.com/tXXXX`) y una sesión anónima se leen participantes, gastos, repartos e importes por persona.
- Cada gasto indica si se repartió por proporción (`RATIO` y `share_ratio`) o por importe (`AMOUNT`), así que se conserva el reparto original.
- **Cómo se pregunta:** solo contesta a quien se presenta como su aplicación de Android; con otro nombre responde «Invalid client request». Ogacount usa ese nombre, entra sin cuenta y solo llama a dos direcciones: la que abre la sesión y la que lee el grupo. No envía ningún dato de quien importa.
- **Condiciones de uso** ([aplicación, 17 de diciembre de 2024](https://tricount.com/documents/terms-conditions), leídas el 2027-01-01): limitan el uso a lo personal, con familia y amigos, y prohíben explotarlo o estorbar al servicio. No mencionan el acceso automático ni las API no oficiales. Conclusión: se acepta para leer un grupo propio, de vez en cuando y a petición de una persona. No es asesoramiento legal.
- **Riesgos:** puede dejar de funcionar sin aviso, porque Tricount rechaza versiones antiguas de su aplicación. En ese caso se dice y no se guarda nada.
- **Céntimo suelto:** aquí lo decide el identificador de la línea, así que al importar se busca uno que se lo dé a quien ya lo tenía. El reparto sigue siendo por partes y los importes no cambian.
