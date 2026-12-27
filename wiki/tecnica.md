# Ogacount — Técnica
- **Interfaz:** Angular 22, para móvil y ordenador.
- **Servidor:** Node 22, Express 5 y SQLite, en un solo contenedor. TypeScript sin paso de compilación.
- **CI:** tipos, tests de núcleo y servidor, de navegador (Chromium y WebKit), accesibilidad y prueba de la imagen antes de publicarla.

## Arquitectura hexagonal
Las reglas viven en `core/`, que no conoce ni la web ni la base de datos. Lo que necesita del exterior lo pide a través de puertos, y cada adaptador del servidor cumple uno. Un test recorre los ficheros de `core/` y falla si alguno importa algo de fuera.

## Accesibilidad
Cada pantalla se comprueba en cada PR: reglas WCAG 2.2 AA, contraste en los seis temas, botones de al menos 44 píxeles y texto al 200 % sin que nada se salga.
