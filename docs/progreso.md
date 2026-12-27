# Progreso
Punto de entrada para continuar si la sesión se corta. Se actualiza en cada PR.

| Tarea | Qué | Estado |
|---|---|---|
| T01 | Base: arquitectura, Docker, CI y wiki | Fusionada |
| T02 | Dominio: reparto, saldos y liquidación | Fusionada |
| T03 | Casos de uso, SQLite y API | Fusionada |
| T04 | Cuentas, enlace con contraseña y elegir quién eres | Fusionada |
| T05 | Grupos, temas y ajustes, con coeficientes | Fusionada |
| T06 | Gasto rápido | Fusionada |
| T07 | Ticket por líneas | Fusionada |
| T08 | Ticket en vivo | Fusionada |
| T09 | Saldos y liquidar | Fusionada |
| T10 | Historial y deshacer | Fusionada |
| T21 | Medición de uso | Fusionada |
| T14 | Exportar, archivar y borrar | Fusionada |
| T23 | Protecciones de la aplicación | Fusionada |
| T24 | Contenedor aislado | Fusionada |
| T25 | Proteger cómo se construye y se actualiza | Fusionada |
| T26 | Copias automáticas | Fusionada |
| T11 | Publicar en internet e instalar | Después de T23–T26, por decisión del propietario |
| T12 | Importar de Tricount | Espera al propietario |
| T13 | Foto del ticket | Espera al propietario |

En ese orden. El hito 4 (T15–T20 y T22) está en `plan.md`. La T22 pide al menos dos semanas de uso real, y T15 y T16 dependen de la T11.

## Pendiente del propietario
- Conectar Tailscale Funnel (T11): lo ha dejado pendiente hasta terminar las protecciones. Irá en un contenedor propio que llame a la entrada `PUBLIC_PORT`.
- Para T12, el enlace de un grupo real de Tricount. No se sube al repo, que es público.
- Para T13, una clave de la API de Claude y unos 10 tickets reales.

## Decisiones tomadas por defecto
- La contraseña de un grupo la ve cualquiera que esté dentro, para que pueda invitar. Cambiarla, solo quien lo creó.
- Se guarda sin cifrar en la base porque hay que poder enseñarla. Es aleatoria y solo protege datos que están en esa misma base. Las de las cuentas sí van con scrypt.
- El registro está cerrado, salvo para quien ya ha entrado en un grupo. Se abre en Administración.
- La aplicación no puede salir a internet (T24). La T12 y la T13 necesitan llamar fuera: tendrán que hacerlo por la puerta, solo a las direcciones que hagan falta.
- Crear un grupo exige cuenta; participar, no. Se puede cambiar.
