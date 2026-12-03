#!/bin/sh
# Restaura un respaldo (NFR-SEG-7). Uso, desde la raíz del proyecto:
#   docker compose exec cuidarteplus-respaldo restaurar <AAAAMMDDTHHMMSSZ>
# Sin argumento, lista los respaldos disponibles. Verifica la suma SHA-256 antes de restaurar.
set -eu
export PGSSLMODE=require
if [ $# -eq 0 ]; then ls -1 /respaldos; exit 0; fi
carpeta="/respaldos/$1"
[ -d "$carpeta" ] || { echo "No existe el respaldo $1" >&2; exit 1; }
(cd "$carpeta" && sha256sum -c SHA256SUMS)
pg_restore --clean --if-exists --no-owner --dbname="$PGDATABASE" "$carpeta/cuidarteplus.dump"
tar -xzf "$carpeta/documentos.tar.gz" -C /documentos
echo "Respaldo $1 restaurado. Reinicie el backend: docker compose restart cuidarteplus-backend-et"
