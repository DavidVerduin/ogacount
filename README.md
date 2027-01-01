# Ogacount
Gastos compartidos para móvil y ordenador. En un ticket, cada uno se apunta a lo suyo. Se puede usar sin cuenta, con un enlace y una contraseña.

```bash
docker compose up   # http://localhost:4500
```
Necesita Docker 28 o posterior: la aplicación va en una red aislada, sin salida a internet ni a tu red. Por qué, en `docs/seguridad.md`.

Hace una copia al día y conserva 14. `scripts/restaurar.sh` las enseña y `scripts/restaurar.sh ultima` vuelve a la última.

En Android hay aplicación, que además se abre sin conexión: `wiki/instalar.md`.

- Diseño y tareas: `docs/plan.md`. Estado: `docs/progreso.md`. Por qué cada función: `docs/investigacion.md`.
- Desarrollo y tests: `CLAUDE.md`.
