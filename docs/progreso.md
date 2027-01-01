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
| T12 | Importar de Tricount | Fusionada |
| T16 | Uso sin conexión | Fusionada |
| T28 | Aplicación de Android | Fusionada |
| T29 | Tutoriales | Fusionada |
| T30 | Retoque visual | Fusionada |
| T17 | Gastos recurrentes | Fusionada |
| T18 | Varias monedas | Fusionada |
| T19 | Estadísticas y saldo entre grupos | Fusionada |
| T20 | Liquidar juntos: parejas y familias | Fusionada |
| T15 | Conectar otras aplicaciones: llaves y avisos | Fusionada |
| T11 | Publicar en internet e instalar | Aparcada por el propietario: de momento, Tailscale normal |
| T13 | Foto del ticket | Espera al propietario |

La T15 deja pendiente la parte de Ogaspendio, con su propia issue en ese repo. La T31 son las alertas de dependencias: queda la de `tar`, cuyo arreglo cumple los 7 días el 2027-01-03. El propietario dio el visto bueno a todas el 2027-01-01. Ninguna espera ya a la T11. La T22 pide al menos dos semanas de uso real.

## Pendiente del propietario
- Importar su grupo de Tricount desde «Grupo nuevo» (T12).
- Instalar la aplicación de Android (`wiki/instalar.md`) y guardar fuera del servidor una copia de su clave de firma (T28).
- Tailscale Funnel (T11) está aparcado. Si se retoma, irá en un contenedor propio que llame a la entrada `PUBLIC_PORT`.
- Para T13, una clave de la API de Claude y unos 10 tickets reales.

## Decisiones tomadas por defecto
- La contraseña de un grupo la ve cualquiera que esté dentro, para que pueda invitar. Cambiarla, solo quien lo creó.
- Se guarda sin cifrar en la base porque hay que poder enseñarla. Es aleatoria y solo protege datos que están en esa misma base. Las de las cuentas sí van con scrypt.
- El registro está cerrado, salvo para quien ya ha entrado en un grupo. Se abre en Administración.
- La aplicación no puede salir a internet (T24). La T12 y la T18 lo hacen por la puerta, que solo sabe leer un grupo de Tricount por su código y preguntar el cambio de un día. La T13 tendrá que hacer lo mismo con la suya.
- Lo que se importa de Tricount no se corrige después aunque allí cambie: solo entran gastos nuevos. Lo que se borra aquí no vuelve.
- De lo que trae Tricount, en la nota quedan las categorías que alguien se inventó allí, las monedas que no están en la lista y las de los pagos.
- El cambio de moneda se fija al apuntar. Liquidar en varias monedas a la vez no está previsto.
- Sin conexión, si dos personas cambian el mismo dato (el precio de una línea, por ejemplo), queda lo último que llega al servidor. Lo otro sigue en el historial y se puede recuperar.
- En el navegador, sin conexión se sigue con la aplicación ya abierta. Abrirla desde cero sin conexión solo funciona con la aplicación de Android: un navegador solo lo permite con HTTPS.
- La aplicación de Android habla con un solo servidor a la vez. Cambiar cierra la sesión anterior.
- Lo que se repite son gastos de una línea: un ticket no se repite. Nadie que cuente en uno se puede quitar del grupo sin cambiarlo antes.
- Crear un grupo exige cuenta; participar, no. Se puede cambiar.
