#!/usr/bin/env bash
# Ejecuta un comando en un contenedor: el host no necesita Node. Uso: scripts/dev.sh <carpeta> <comando...>
# core y backend usan el Node de producción; frontend, la imagen de Playwright (la misma que el CI).
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"; dir="${1:?carpeta}"; shift
case "$dir" in frontend) img=mcr.microsoft.com/playwright:v1.66.0-noble@sha256:34fd38488e4367bb217f88795119f8f07eb2822ee8684d7f24d3430945319bbe ;; *) img=node:22-bookworm-slim ;; esac
img="${DEV_IMG:-$img}" # las pruebas de mutación necesitan `ps`: DEV_IMG=node:22-bookworm
read -ra extra <<<"${DEV_ARGS:-}"
# Si al equipo le falta memoria, que caiga esto y no los servicios que corren en él.
exec docker run --rm --init --ipc=host --memory 3500m --oom-score-adj 1000 -u "$(id -u):$(id -g)" -e HOME=/tmp -e CI=1 -e NG_CLI_ANALYTICS=false \
  -v "$root":/repo -w "/repo/$dir" "${extra[@]}" "$img" "$@"
