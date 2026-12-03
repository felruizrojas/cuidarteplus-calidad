#!/bin/bash
# Se ejecuta UNA vez, al crear la base de datos: exige TLS en TODA conexión TCP (hostssl), incluso
# desde 127.0.0.1. Las conexiones locales por socket dentro del contenedor (healthcheck y psql de
# administración) no cambian.
set -e
sed -i -E 's/^host(\s)/hostssl\1/' "$PGDATA/pg_hba.conf"
echo "pg_hba.conf: conexiones TCP solo con TLS (hostssl)"
grep -E '^(hostssl|host)\s' "$PGDATA/pg_hba.conf" || true
