#!/bin/sh
# Genera (solo si no existen) una autoridad certificadora local y los certificados de:
#   - web: Nginx, que publica el frontend y la API por HTTPS
#   - postgres: PostgreSQL, que exige conexiones cifradas (hostssl)
# En producción estos archivos se reemplazan por certificados emitidos por una CA reconocida.
set -eu
DIR=/certificados
DIAS=${CERT_DIAS:-365}
mkdir -p "$DIR/ca" "$DIR/web" "$DIR/postgres"

if [ ! -f "$DIR/ca/ca.crt" ]; then
  echo "Generando autoridad certificadora local..."
  openssl req -x509 -newkey rsa:3072 -nodes -sha256 -days "$DIAS" \
    -keyout "$DIR/ca/ca.key" -out "$DIR/ca/ca.crt" -subj "/O=Cuidarte Plus Local/CN=Cuidarte Plus CA local" 2>/dev/null
  chmod 0600 "$DIR/ca/ca.key"
fi

emitir() { # $1 = carpeta, $2 = CN, $3 = SAN
  if [ -f "$DIR/$1/servidor.crt" ]; then echo "Certificado $1 ya existe"; return; fi
  echo "Emitiendo certificado $1..."
  openssl req -newkey rsa:2048 -nodes -sha256 -keyout "$DIR/$1/servidor.key" -out "$DIR/$1/servidor.csr" \
    -subj "/O=Cuidarte Plus/CN=$2" 2>/dev/null
  printf 'subjectAltName=%s\nextendedKeyUsage=serverAuth\nkeyUsage=digitalSignature,keyEncipherment\n' "$3" > "$DIR/$1/ext.cnf"
  openssl x509 -req -in "$DIR/$1/servidor.csr" -CA "$DIR/ca/ca.crt" -CAkey "$DIR/ca/ca.key" -CAcreateserial \
    -days "$DIAS" -sha256 -extfile "$DIR/$1/ext.cnf" -out "$DIR/$1/servidor.crt" 2>/dev/null
  rm -f "$DIR/$1/servidor.csr" "$DIR/$1/ext.cnf"
  chmod 0600 "$DIR/$1/servidor.key"
}

emitir web localhost "DNS:localhost,DNS:cuidarteplus-web,DNS:host.docker.internal,IP:127.0.0.1"
emitir postgres cuidarteplus-postgres-et "DNS:cuidarteplus-postgres-et,DNS:localhost,IP:127.0.0.1"

# PostgreSQL exige que su llave privada pertenezca a su usuario (uid 70 en la imagen alpine) con permisos 0600
chown 70:70 "$DIR/postgres/servidor.key" "$DIR/postgres/servidor.crt"
cp "$DIR/ca/ca.crt" "$DIR/web/ca.crt"
echo "Certificados listos."
