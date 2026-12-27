# Progreso
Punto de entrada para continuar si la sesión se corta. Se actualiza en cada PR.

| Tarea | Qué | Estado |
|---|---|---|
| T01 | Base: arquitectura, Docker, CI y wiki | Fusionada |
| T02 | Dominio: reparto, saldos y liquidación | Fusionada |
| T03 | Casos de uso, SQLite y API | Fusionada |
| T04 | Cuentas, enlace con contraseña y elegir quién eres | Siguiente |
| T05 | Grupos, temas y ajustes, con coeficientes | Pendiente |
| T06 | Gasto rápido | Pendiente |
| T07 | Ticket por líneas | Pendiente |
| T08 | Ticket en vivo | Pendiente |
| T09 | Saldos y liquidar | Pendiente |
| T10 | Historial y deshacer | Pendiente |
| T21 | Medición de uso | Pendiente |
| T11 | Publicar en internet e instalar | Espera al propietario |
| T12 | Importar de Tricount | Espera al propietario |
| T13 | Foto del ticket | Espera al propietario |

En ese orden. El hito 4 (T14–T20 y T22) está en `plan.md`.

## Pendiente del propietario
- Decidir cómo se accede desde internet (T11). Propuesta: Tailscale Funnel en el puerto 8443.
- Para T12, el enlace de un grupo real de Tricount. No se sube al repo, que es público.
- Para T13, una clave de la API de Claude y unos 10 tickets reales.

## Decisiones tomadas por defecto
- Hasta T04 el servidor desplegado rechaza todo salvo el estado y la descripción de la API: ya está en la red y no debe haber datos abiertos.
- Crear un grupo exige cuenta; participar, no. Se puede cambiar.
