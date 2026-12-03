# Genera los certificados TLS del entorno local (NFR-SEG-1, INC-27 e INC-28).
# Se ejecuta una sola vez al levantar el sistema y deja los certificados en un volumen compartido.
FROM alpine:3.22
RUN apk add --no-cache "openssl~=3.5"
COPY generar.sh /usr/local/bin/generar-certificados
RUN chmod 0755 /usr/local/bin/generar-certificados && mkdir -p /certificados && chown 70:70 /certificados
# Se ejecuta sin privilegios, con el uid 70 (el usuario postgres de la imagen alpine): PostgreSQL exige
# ser dueño de su llave privada y Nginx (proceso maestro) puede leer la suya.
USER 70:70
ENTRYPOINT ["/usr/local/bin/generar-certificados"]
