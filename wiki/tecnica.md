# Ogacount — Técnica
- **Interfaz:** Angular 22, para móvil y ordenador.
- **Servidor:** Node 22, Express 5 y SQLite, en un solo contenedor. TypeScript sin paso de compilación.
- **CI:** tipos, tests de núcleo y servidor, de navegador (Chromium y WebKit), accesibilidad y prueba de la imagen antes de publicarla.

## Arquitectura hexagonal
Las reglas viven en `core/`, que no conoce ni la web ni la base de datos. Lo que necesita del exterior lo pide a través de puertos, y cada adaptador del servidor cumple uno. Un test recorre los ficheros de `core/` y falla si alguno importa algo de fuera.

## Reparto
- Los importes son céntimos enteros y se reparten sin decimales: la suma de las partes siempre es el importe.
- El céntimo suelto va a quien más se acerca. En caso de empate decide el identificador del gasto: no le toca siempre a la misma persona y no cambia al volver a guardar.
- Lo que nadie se ha asignado corre a cargo de quien pagó, y así los saldos siempre suman cero.
- Los pagos sugeridos se emparejan en un orden fijo: al hacer uno, los demás no cambian.
- Se comprueba con miles de casos aleatorios en cada PR. Cada noche se prueban muchos más y se introducen errores a propósito para ver si algún test los detecta.

## Accesibilidad
Cada pantalla se comprueba en cada PR: reglas WCAG 2.2 AA, contraste en los seis temas, botones de al menos 44 píxeles y texto al 200 % sin que nada se salga.
