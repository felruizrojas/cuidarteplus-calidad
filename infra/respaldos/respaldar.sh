#!/bin/sh
# Política de respaldo de Cuidarte+ (NFR-SEG-7; corrige INC-33).
# - Respaldo completo de la base de datos (pg_dump, formato custom comprimido) y de los documentos
#   cifrados, al iniciar y luego cada RESPALDO_INTERVALO_HORAS horas (por defecto 24).
# - Se conservan los últimos RESPALDO_RETENCION respaldos (por defecto 7 = una semana).
# - Cada respaldo lleva su suma SHA-256 para verificar su integridad antes de restaurar.
# - La conexión con PostgreSQL es cifrada (sslmode=require).
# Restauración: ver infra/respaldos/restaurar.sh
set -eu
DESTINO=/respaldos
INTERVALO_HORAS=${RESPALDO_INTERVALO_HORAS:-24}
RETENCION=${RESPALDO_RETENCION:-7}
export PGSSLMODE=require

respaldar() {
  marca=$(date -u +%Y%m%dT%H%M%SZ)
  carpeta="$DESTINO/$marca"
  mkdir -p "$carpeta"
  pg_dump --format=custom --compress=9 --no-owner --file="$carpeta/cuidarteplus.dump"
  tar -czf "$carpeta/documentos.tar.gz" -C /documentos .
  (cd "$carpeta" && sha256sum cuidarteplus.dump documentos.tar.gz > SHA256SUMS)
  echo "$(date -u +%FT%TZ) respaldo $marca listo ($(du -sh "$carpeta" | cut -f1))"
  # Retención: elimina los respaldos más antiguos
  ls -1d "$DESTINO"/*/ 2>/dev/null | sort -r | tail -n +$((RETENCION + 1)) | xargs -r rm -rf
}

until pg_isready -q; do sleep 2; done
while true; do
  respaldar || echo "$(date -u +%FT%TZ) ERROR: el respaldo falló" >&2
  sleep $((INTERVALO_HORAS * 3600))
done
