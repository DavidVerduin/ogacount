#!/usr/bin/env bash
# Pruebas de navegador en móvil, PC y WebKit, de uno en uno: los tres a la vez no acaban antes y, con el equipo ahogado, fallan avisos que duran pocos segundos. Uso: scripts/e2e.sh [-n] [fichero o filtro ...]
# Detalla solo el primero que falla. Cada prueba tiene el doble de tiempo que en el CI.
# -n: no compila antes. El filtro va delante de --project: detrás, Playwright lo toma por otro proyecto.
set -uo pipefail
cd "$(dirname "$0")/.." || exit
mkdir -p test-results
if [ "${1:-}" = -n ]; then shift; else scripts/dev.sh frontend sh -c 'npm run -s lint && npm run -s build' >test-results/web.log 2>&1 || { tail -40 test-results/web.log; exit 1; }; fi
bad=0
for p in movil pc webkit; do
  workers=3; [ $p = webkit ] && workers=2 # gasta más memoria, y sin ella el equipo se para
  if DEV_ARGS="-e PW_OUT=test-results/$p -e PW_TIMEOUT=90000 -e PW_WORKERS=$workers" scripts/dev.sh frontend npm run -s e2e -- "$@" --project "$p" >"test-results/$p.log" 2>&1; then echo "bien  $p: $(grep -E ' passed' "test-results/$p.log" | tr -s ' ')"
  else echo "FALLA $p"; grep -E '✘| passed' "test-results/$p.log"; [ $bad = 1 ] || grep -A16 -E '^  +[0-9]+\) |^Error' "test-results/$p.log" | cut -c1-260 | head -80; bad=1; fi
done
exit $bad
