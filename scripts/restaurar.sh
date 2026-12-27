#!/usr/bin/env bash
# Vuelve a una copia diaria. Lo que hubiera se aparta, no se borra. Uso: scripts/restaurar.sh <AAAA-MM-DD | ultima>. Sin día, enseña las que hay.
set -euo pipefail
cd "$(dirname "$0")/.."
job() { docker compose run --rm -T restaurar "$@"; }
[ $# = 1 ] || { job lista; exit; }
trap 'docker compose up -d --no-build' EXIT # la aplicación vuelve también si la copia no sirve
docker compose stop ogacount copias
job restaurar "$1"
