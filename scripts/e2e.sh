#!/usr/bin/env bash
# Pruebas de navegador en móvil, PC y WebKit a la vez. Detalla solo el primero que falla. Uso: scripts/e2e.sh [-n] [fichero o filtro ...]
# Aquí van tres navegadores a la vez en una sola máquina: cada prueba tiene el doble de tiempo que en el CI.
# -n: no compila antes. El filtro va delante de --project: detrás, Playwright lo toma por otro proyecto.
set -uo pipefail
cd "$(dirname "$0")/.." || exit
mkdir -p test-results
if [ "${1:-}" = -n ]; then shift; else scripts/dev.sh frontend sh -c 'npm run -s lint && npm run -s build' >test-results/web.log 2>&1 || { tail -40 test-results/web.log; exit 1; }; fi
pids=()
for p in movil pc webkit; do DEV_ARGS="-e PW_OUT=test-results/$p -e PW_TIMEOUT=90000" scripts/dev.sh frontend npm run -s e2e -- "$@" --project "$p" >"test-results/$p.log" 2>&1 & pids+=("$!"); done
bad=0; i=0
for p in movil pc webkit; do
  if wait "${pids[$i]}"; then echo "bien  $p: $(grep -E ' passed' "test-results/$p.log" | tr -s ' ')"
  else echo "FALLA $p"; grep -E '✘| passed' "test-results/$p.log"; [ $bad = 1 ] || grep -A16 -E '^  +[0-9]+\) |^Error' "test-results/$p.log" | cut -c1-260 | head -80; bad=1; fi
  i=$((i + 1))
done
exit $bad
