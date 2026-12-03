# Etapa 1: Construcción
FROM node:20-alpine AS builder

WORKDIR /app

# La API se consume a través del mismo origen (Nginx la publica en /api por HTTPS)
ARG VITE_API_URL=/api

COPY package*.json ./

# Instalación reproducible: versiones exactas del package-lock.json
# y sin ejecutar scripts de instalación de terceros
RUN npm ci --ignore-scripts

COPY . .

ENV VITE_API_URL=${VITE_API_URL}

RUN npm run build

# Etapa 2: Producción (Nginx con versión fija y soporte vigente, INC-52)
FROM nginx:1.29-alpine

ENV PUERTO_HTTPS_PUBLICO=443
ENV NGINX_ENVSUBST_FILTER=PUERTO_HTTPS_PUBLICO

COPY --from=builder /app/dist /usr/share/nginx/html
# La plantilla se procesa al iniciar (envsubst) para conocer el puerto HTTPS publicado
COPY nginx.conf /etc/nginx/templates/default.conf.template

EXPOSE 80 443

HEALTHCHECK --interval=10s --timeout=3s --retries=5 CMD wget -q -O /dev/null http://127.0.0.1/salud || exit 1

CMD ["nginx", "-g", "daemon off;"]
