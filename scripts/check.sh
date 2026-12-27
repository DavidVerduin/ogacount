#!/usr/bin/env bash
# Todo lo que exige el CI, en local. Lo que no depende entre sí va en paralelo. Uso: scripts/check.sh [filtro e2e]
# La salida completa de cada parte queda en test-results/, que git ignora.
set -uo pipefail
cd "$(dirname "$0")/.." || exit
mkdir -p test-results
names=(); pids=()
start() { local name=$1; shift; "$@" >"test-results/$name.log" 2>&1 & names+=("$name"); pids+=($!); }
finish() { # espera al grupo y enseña solo lo que falla
  local bad=0 i log
  for i in "${!pids[@]}"; do
    log="test-results/${names[$i]}.log"
    if wait "${pids[$i]}"; then echo "bien  ${names[$i]}: $(grep -E '^# pass|passed|all files|^OK' "$log" | tr -s ' \n' ' ')"
    else bad=1; echo "FALLA ${names[$i]}"; grep -vE '^ok |^# Subtest|^  (---|\.\.\.|duration|type)' "$log" | tail -60; fi
  done
  names=(); pids=(); [ $bad = 0 ] || exit 1
}
start scripts python3 -m unittest discover -s scripts/test
start shellcheck docker run --rm -v "$PWD/scripts:/mnt:ro" koalaman/shellcheck:stable check.sh dev.sh instalar-wiki.sh pr.sh smoke.sh
start core scripts/dev.sh core sh -c 'npm run lint && npm test'
start backend scripts/dev.sh backend sh -c 'npm run lint && npm test'
start web scripts/dev.sh frontend sh -c 'npm run lint && npm run build'
finish
for p in movil pc webkit; do DEV_ARGS="-e PW_OUT=test-results/$p" start "$p" scripts/dev.sh frontend npm run e2e -- --project "$p" "$@"; done
finish
