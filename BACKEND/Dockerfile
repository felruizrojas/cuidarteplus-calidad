# Imagen base Node 24 LTS (soporte de largo plazo; las versiones impares como Node 25 no son LTS)
FROM node:24-alpine

WORKDIR /app
ENV NODE_ENV=production

# 1) Primero solo los archivos de dependencias (aprovecha la caché de Docker)
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

# 2) Luego el código de la aplicación y las migraciones (sin copiar documentos de uploads/)
COPY src/ ./src/
COPY sql/ ./sql/

# 3) Carpeta de documentos con permisos solo para el usuario sin privilegios
RUN mkdir -p uploads/documentos && chown -R node:node /app/uploads && chmod 0700 /app/uploads/documentos

# 4) No ejecutar como administrador (root)
USER node

# 5) El puerto real en que escucha la API (solo dentro de la red de Docker)
EXPOSE 4000

# 6) Healthcheck: la API responde y tiene conexión con la base de datos (INC-41)
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:4000/salud').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "src/app.js"]
