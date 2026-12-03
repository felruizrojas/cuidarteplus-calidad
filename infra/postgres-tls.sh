#!/bin/bash
# Se ejecuta UNA vez, al crear la base de datos: exige TLS en toda conexión TCP (hostssl).
# Las conexiones locales por socket dentro del contenedor (psql de las pruebas y respaldos) no cambian.
set -e
sed -i -E 's/^host(\s+all\s+all\s+all\s+)/hostssl\1/' "$PGDATA/pg_hba.conf"
echo "pg_hba.conf: conexiones TCP solo con TLS (hostssl)"
grep -E '^hostssl' "$PGDATA/pg_hba.conf" || true
