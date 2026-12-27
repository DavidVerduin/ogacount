#!/usr/bin/env bash
# Prueba la imagen tal como se despliega (compose, sistema de ficheros de solo lectura). Uso: scripts/smoke.sh <imagen>
set -euo pipefail
cd "$(dirname "$0")/.."
export OGC_IMAGE="${1:?imagen}" OGC_NAME=ogacount-humo OGC_PORT=4599 OGC_VOLUME=ogacount-humo-data COMPOSE_PROJECT_NAME=ogacount-humo
B=http://127.0.0.1:$OGC_PORT
end() { local c=$?; [ $c = 0 ] || docker logs "$OGC_NAME" 2>&1 | tail -30; docker compose down -v >/dev/null 2>&1; exit $c; }
trap end EXIT
docker compose up -d --no-build
ready() { for _ in $(seq 40); do curl -sf "$B/api/v1/health" >/dev/null && return; sleep .5; done; echo "no arranca"; return 1; }
has() { local t=$1; shift; local out; out=$(curl -sSf "$@"); [[ $out == *"$t"* ]] || { echo "falta $t en: ${out:0:300}"; return 1; }; }
ready
has '<app-root>' "$B/"
has '"status":"ok"' "$B/api/v1/health"
docker compose restart >/dev/null; ready
[ "$(docker inspect -f '{{.Config.User}}' "$OGC_NAME")" = node ]
echo "imagen correcta"
