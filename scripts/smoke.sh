#!/usr/bin/env bash
# Prueba la imagen tal como se despliega (compose, sistema de ficheros de solo lectura). Uso: scripts/smoke.sh <imagen>
set -euo pipefail
cd "$(dirname "$0")/.."
export OGC_IMAGE="${1:?imagen}" OGC_NAME=ogacount-humo OGC_PORT=4599 OGC_VOLUME=ogacount-humo-data OGC_COPIES_VOLUME=ogacount-humo-copias OGC_ADMIN_PASSWORD=clave-de-la-prueba COMPOSE_PROJECT_NAME=ogacount-humo
B=http://127.0.0.1:$OGC_PORT
end() { local c=$?; [ $c = 0 ] || { docker logs "$OGC_NAME" 2>&1; docker logs "$OGC_NAME-puerta" 2>&1; docker logs "$OGC_NAME-copias" 2>&1; } | tail -40; docker rm -f "$OGC_NAME-testigo" >/dev/null 2>&1; docker compose down -v >/dev/null 2>&1; exit $c; }
trap end EXIT
docker compose down -v --remove-orphans >/dev/null 2>&1 || true # restos de una prueba cortada
docker compose up -d --no-build
ready() { for _ in $(seq 40); do curl -sf "$B/api/v1/health" >/dev/null && return; sleep .5; done; echo "no arranca"; return 1; }
has() { local t=$1; shift; local out; out=$(curl -sSf "$@"); [[ $out == *"$t"* ]] || { echo "falta $t en: ${out:0:300}"; return 1; }; }
ready
has '<app-root>' "$B/"
has '"status":"ok"' "$B/api/v1/health"
docker compose restart >/dev/null; ready
for c in "$OGC_NAME" "$OGC_NAME-puerta" "$OGC_NAME-copias"; do
  [ "$(docker inspect -f '{{.Config.User}} {{.HostConfig.ReadonlyRootfs}} {{.HostConfig.CapDrop}} {{gt .HostConfig.Memory 0}}' "$c")" = 'node true [ALL] true' ] || { echo "$c: faltan restricciones"; exit 1; }
done

[ "$(docker port "$OGC_NAME-puerta")" = "4500/tcp -> 0.0.0.0:$OGC_PORT" ] || { echo "publicado fuera de IPv4: $(docker port "$OGC_NAME-puerta")"; exit 1; }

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

# Lo único que puede pedir fuera es un grupo de Tricount, y se lo lee la puerta. Aquí no se llama a Tricount: basta con que conteste que eso no es un código.
asks() { docker exec "$OGC_NAME" node -e "fetch('http://puerta:4501$1').then((r) => console.log(r.status), () => console.log('no contesta'))"; }
[ "$(asks /tricount/x)" = 404 ] && [ "$(asks /v1/user)" = 404 ] || { echo "la puerta no lee para la aplicación, o lee de más"; exit 1; }

# Modo restringido: ni programas ni ficheros ajenos.
[[ $(docker exec "$OGC_NAME" sh -c 'tr "\\0" " " </proc/1/cmdline') == *--permission* ]] || { echo "Node no está en modo restringido"; exit 1; }

# Copias: la aplicación no las ve, y con una se recupera todo aunque se pierda el volumen de datos.
[ -z "$(docker exec "$OGC_NAME" ls -A /copias)" ] && [[ $(docker inspect -f '{{range .Mounts}}{{.Destination}} {{end}}' "$OGC_NAME") == '/data ' ]] || { echo "la aplicación ve las copias"; exit 1; }
[ "$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$OGC_NAME-copias")" = none ] || { echo "las copias tienen red"; exit 1; }
jar=$(mktemp); api() { curl -sS -b "$jar" -c "$jar" -H 'content-type: application/json' "$@"; }
login() { api -o /dev/null -w '%{http_code}' -d '{"username":"admin","password":"clave-de-la-prueba"}' "$B/api/v1/session"; }
make() { api -o /dev/null -w '%{http_code}' -d "{\"id\":\"$1\",\"name\":\"Prueba\",\"members\":[{\"id\":\"ana\",\"name\":\"Ana\"}],\"me\":\"ana\"}" "$B/api/v1/groups"; }
[[ $(login) == 20? ]] && [ "$(make grupo-de-la-copia-0000001)" = 201 ] || { echo "no se puede crear el grupo de la prueba"; exit 1; }
# La copia la tiene que hacer el propio contenedor al arrancar, con sus restricciones: pedida con una orden suelta no las tendría.
copied() { local state; for _ in $(seq 40); do state=$(docker inspect -f '{{.State.Health.Status}}' "$OGC_NAME-copias"); [ "$state" = healthy ] && return; sleep .5; done; echo "no hay copia del día ($state)"; return 1; }
docker exec "$OGC_NAME-copias" sh -c 'rm -f /copias/*.db'; docker restart "$OGC_NAME-copias" >/dev/null; copied
[ "$(make grupo-posterior-00000001)" = 201 ]
docker compose down >/dev/null 2>&1; docker volume rm "$OGC_VOLUME" >/dev/null
scripts/restaurar.sh ultima; ready
[[ $(login) == 20? ]] || { echo "tras restaurar no se puede entrar"; exit 1; }
has grupo-de-la-copia-0000001 -b "$jar" "$B/api/v1/groups"
[[ $(api "$B/api/v1/groups") != *grupo-posterior* ]] || { echo "la prueba no ha restaurado nada"; exit 1; }
copied
rm -f "$jar"

# Los límites distinguen de dónde viene cada uno, aunque pase por la puerta, y no se dejan engañar.
for i in $(seq 11); do code=$(curl -s -o /dev/null -w '%{http_code}' -H "X-Forwarded-For: 10.1.1.$i" -H 'content-type: application/json' -d "{\"username\":\"x$i\",\"password\":\"x\"}" "$B/api/v1/session"); done
[ "$code" = 429 ] || { echo "falsificar la dirección salta los límites ($code)"; exit 1; }
echo "imagen correcta"
