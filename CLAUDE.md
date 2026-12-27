# Ogacount
Hereda `~/projects/CLAUDE.md` (convenciones del ecosistema). Aquí solo lo específico.
- **Para continuar, empieza por `docs/progreso.md`.** Diseño completo en `docs/plan.md`.
- **Arquitectura hexagonal:** `core/` (TypeScript puro: `domain/` y `application/`, con los puertos en `ports.ts`), `backend/src/adapters/` (HTTP, SQLite…; se eligen en `server.ts`) y `frontend/` (Angular 22, un cliente más de la API). `core/` no importa nada de fuera: lo comprueba un test.
- Las reglas de reparto y saldos viven solo en `core/domain`. Ni el servidor ni la interfaz las repiten.
- Node ejecuta el TypeScript sin compilar: solo sintaxis que se pueda borrar (sin `enum` ni propiedades en el constructor) e imports con `.ts`.
- Arranque: `docker compose up` (puerto 4500). Sin Node en el host: `scripts/dev.sh <carpeta> <comando>`. Todo lo del CI: `scripts/check.sh`. Solo navegador: `scripts/e2e.sh [filtro]`.
- Importes en céntimos (enteros), fechas `AAAA-MM-DD`. Los saldos se calculan, no se guardan.
- Interfaz: colores solo de la paleta (`core/themes.ts`), tamaños en `rem`, botones de 44 px como mínimo. Cada pantalla nueva pasa por `shot()` en los tests, que comprueba accesibilidad y desbordes.
- Todo cambio lleva tests; cada fallo corregido empieza por un test que lo reproduce.
- El repo es público: sin IPs, rutas del servidor, secretos ni datos reales de gastos.
- Cada PR se abre con `scripts/pr.sh`: exige «Resumen para la wiki» y **se fusiona solo con el CI en verde**.
