#!/usr/bin/env bash
# Prueba la imagen tal como se despliega (compose, sistema de ficheros de solo lectura). Uso: scripts/smoke.sh <imagen>
set -euo pipefail
cd "$(dirname "$0")/.."
export OGC_IMAGE="${1:?imagen}" OGC_NAME=ogacount-humo OGC_PORT=4599 OGC_VOLUME=ogacount-humo-data COMPOSE_PROJECT_NAME=ogacount-humo
B=http://127.0.0.1:$OGC_PORT
end() { local c=$?; [ $c = 0 ] || { docker logs "$OGC_NAME" 2>&1; docker logs "$OGC_NAME-puerta" 2>&1; } | tail -40; docker rm -f "$OGC_NAME-testigo" >/dev/null 2>&1; docker compose down -v >/dev/null 2>&1; exit $c; }
trap end EXIT
docker compose down -v --remove-orphans >/dev/null 2>&1 || true # restos de una prueba cortada
docker compose up -d --no-build
ready() { for _ in $(seq 40); do curl -sf "$B/api/v1/health" >/dev/null && return; sleep .5; done; echo "no arranca"; return 1; }
has() { local t=$1; shift; local out; out=$(curl -sSf "$@"); [[ $out == *"$t"* ]] || { echo "falta $t en: ${out:0:300}"; return 1; }; }
ready
has '<app-root>' "$B/"
has '"status":"ok"' "$B/api/v1/health"
docker compose restart >/dev/null; ready
for c in "$OGC_NAME" "$OGC_NAME-puerta"; do
  [ "$(docker inspect -f '{{.Config.User}} {{.HostConfig.ReadonlyRootfs}} {{.HostConfig.CapDrop}} {{gt .HostConfig.Memory 0}}' "$c")" = 'node true [ALL] true' ] || { echo "$c: faltan restricciones"; exit 1; }
done

# Sin salida: ni a internet, ni a este equipo. Se prueba con otro servicio publicado aquí, como lo estaría cualquier otra aplicación.
docker run -d --rm --name "$OGC_NAME-testigo" -p 4598:4598 "$OGC_IMAGE" node -e "require('net').createServer((s)=>s.end('x')).listen(4598,'0.0.0.0')" >/dev/null
here=$(docker network inspect bridge -f '{{(index .IPAM.Config 0).Gateway}}')
reach() { docker exec "$1" node -e "
  const net = require('net'), os = require('os'), own = Object.values(os.networkInterfaces()).flat().filter((x) => x.family === 'IPv4' && !x.internal).map((x) => x.address.replace(/\\d+\$/, '1'));
  let left = 0, open = []; const end = () => { if (!--left) { console.log(open.join(' ') || 'nada'); process.exit(); } };
  for (const [h, p] of [['$here', 4598], ...own.map((h) => [h, 4598]), ['1.1.1.1', 443]]) { left++; const s = net.connect({ host: h, port: p, timeout: 1500 }); s.once('connect', () => { open.push(p === 443 ? 'internet' : 'equipo'); s.destroy(); }); s.once('timeout', () => s.destroy()); s.once('error', () => {}); s.once('close', end); }"; }
for _ in $(seq 10); do seen=$(reach "$OGC_NAME-puerta"); [[ $seen == *equipo* ]] && break; sleep 1; done # el testigo tarda en arrancar
[[ $seen == *equipo* ]] || { echo "el testigo no funciona: la prueba no valdría"; exit 1; }
# Este equipo no puede tener dirección en esa red: con «internal» a secas la tendría, y por ella se llegaría a su SSH.
net=$(docker network inspect "${COMPOSE_PROJECT_NAME}_dentro" -f '{{.Id}}'); own=$(ip -4 -o addr show dev "br-${net:0:12}")
[ -z "$own" ] || { echo "este equipo es alcanzable desde la red de la aplicación"; exit 1; }
[ "$(reach "$OGC_NAME")" = nada ] || { echo "la aplicación llega fuera: $(reach "$OGC_NAME")"; exit 1; }

# Modo restringido: ni programas ni ficheros ajenos.
[[ $(docker exec "$OGC_NAME" sh -c 'tr "\\0" " " </proc/1/cmdline') == *--permission* ]] || { echo "Node no está en modo restringido"; exit 1; }

# Los límites distinguen de dónde viene cada uno, aunque pase por la puerta, y no se dejan engañar.
for i in $(seq 11); do code=$(curl -s -o /dev/null -w '%{http_code}' -H "X-Forwarded-For: 10.1.1.$i" -H 'content-type: application/json' -d "{\"username\":\"x$i\",\"password\":\"x\"}" "$B/api/v1/session"); done
[ "$code" = 429 ] || { echo "falsificar la dirección salta los límites ($code)"; exit 1; }
echo "imagen correcta"
