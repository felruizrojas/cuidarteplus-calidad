#!/usr/bin/env bash
# =====================================================================
#  Cuidarte+ · Ejecuta todas las pruebas y genera un reporte HTML por herramienta
#  en la carpeta reportes/ (índice: reportes/index.html).
#
#  Uso:  ./ejecutar-pruebas.sh            (todas las etapas)
#        ./ejecutar-pruebas.sh --rapido   (omite la carga de 200 usuarios de k6, CP-15)
#  Requisitos: Docker, Node.js 20+, Python 3 y la CLI gh (para CodeQL y Dependabot).
# =====================================================================
set -uo pipefail
cd "$(dirname "$0")"
RAIZ="$PWD"
R="$RAIZ/reportes"
G="python3 $RAIZ/scripts/reportes/generar_html.py"
REPO="${REPO:-felruizrojas/cuidarteplus-calidad}"
RAPIDO="${1:-}"
declare -a RESUMEN=()

# En Docker Desktop (Mac/Windows) los contenedores llegan al equipo por host.docker.internal; en Linux, por --network host
if [[ "$(uname)" == "Linux" ]]; then RED="--network host"; HOST="localhost"; else RED=""; HOST="host.docker.internal"; fi

etapa() { echo; echo "=================== $1 ==================="; }
registrar() { RESUMEN+=("$(printf '%-34s %s' "$1" "$2")"); }

mkdir -p "$R"/{gitleaks,hadolint,jest,sonarqube,codeql,dependabot,zap,k6}

# v2.0: todo el tráfico pasa por Nginx con TLS (la API en /api). Durante las pruebas automatizadas todas
# las peticiones salen de la misma IP, por lo que se amplían los límites por IP (el bloqueo por cuenta
# tras 5 intentos fallidos sigue activo y se prueba en CP-13).
WEB="https://localhost:3334"
export RATE_LIMIT_MAX=100000 LOGIN_RATE_LIMIT_MAX=100000
[[ -f .env ]] || { cp .env.example .env; sed -i.bak "s/^JWT_SECRET=.*/JWT_SECRET=$(openssl rand -hex 32)/; s/^DOCUMENTOS_CLAVE=.*/DOCUMENTOS_CLAVE=$(openssl rand -hex 32)/" .env && rm -f .env.bak; }

etapa "1/9 Gitleaks: secretos en el historial"
docker run --rm -v "$RAIZ:/repo" -e GIT_CONFIG_COUNT=1 -e GIT_CONFIG_KEY_0=safe.directory -e GIT_CONFIG_VALUE_0="*" \
  zricethezav/gitleaks:v8.21.2 git /repo --redact -v --report-format json --report-path /repo/reportes/gitleaks/gitleaks.json
registrar "Gitleaks" "exit $?"
$G gitleaks

etapa "2/9 Hadolint: Dockerfiles"
rc=0
for d in BACKEND FRONTEND infra/certificados; do
  docker run --rm -i hadolint/hadolint:v2.12.0 hadolint --format json - < "$d/Dockerfile" > "$R/hadolint/$(basename "$d").json" || rc=1
done
registrar "Hadolint" "exit $rc"
$G hadolint

etapa "3/9 Cuidarte+ desde cero con Docker Compose"
docker compose down -v >/dev/null 2>&1
docker compose up -d --build --wait >/dev/null 2>&1 || docker compose up -d --wait
for _ in $(seq 1 60); do
  curl -sfk "$WEB/api/salud" >/dev/null && curl -sfk "$WEB/login" >/dev/null && break
  sleep 2
done
docker compose ps

etapa "4/9 Jest + Supertest: unitarias, integración y seguridad de la API"
(cd BACKEND && npm ci --ignore-scripts --silent && npm test -- --silent --json --outputFile=../reportes/jest/resultados.json)
registrar "Jest + Supertest" "exit $?"
rm -rf "$R/jest/cobertura" && cp -R BACKEND/coverage/lcov-report "$R/jest/cobertura"

etapa "5/9 SonarQube (local y Cloud)"
if curl -s http://localhost:9000/api/system/status | grep -q '"status":"UP"'; then
  ./sonar.sh scan-backend >/dev/null 2>&1; sleep 10
  set -a; . ./.env.sonar; set +a
  $G sonarqube local
  registrar "SonarQube local" "generado"
else
  registrar "SonarQube local" "omitido (encienda con ./sonar.sh up)"
fi
$G sonarqube cloud \
  && registrar "SonarQube Cloud" "generado"

etapa "6/9 OWASP ZAP: seguridad dinámica del sitio y de la API"
chmod 777 "$R/zap"
docker run --rm $RED -v "$R/zap:/zap/wrk:rw" ghcr.io/zaproxy/zaproxy:stable \
  zap-baseline.py -t "https://$HOST:3334" -r zap-web.html -J zap-web.json -I
registrar "OWASP ZAP (web)" "exit $?"
docker run --rm $RED -v "$R/zap:/zap/wrk:rw" ghcr.io/zaproxy/zaproxy:stable \
  zap-api-scan.py -t "https://$HOST:3334/api/openapi.json" -f openapi -O "https://$HOST:3334/api" -r zap-api.html -J zap-api.json -I
registrar "OWASP ZAP (API)" "exit $?"

etapa "7/9 Playwright + axe-core: sistema, aceptación, seguridad, usabilidad y resiliencia"
(cd pruebas-e2e && npm ci --ignore-scripts --silent && ./node_modules/.bin/playwright install chromium firefox webkit >/dev/null && ./node_modules/.bin/playwright test)
registrar "Playwright + axe-core" "exit $?"

etapa "8/9 k6: rendimiento (CP-06 y CP-15)"
for s in cp06-crud cp15-concurrencia; do
  [[ "$s" == cp15-concurrencia && "$RAPIDO" == "--rapido" ]] && { registrar "k6 $s" "omitido (--rapido)"; continue; }
  # k6 se conecta a la red interna de Docker: mide la aplicación y no el reenvío de puertos de Docker Desktop
  docker run --rm -i --network cuidarteplus-network -u "$(id -u):$(id -g)" -e BASE_URL="https://cuidarteplus-frontend-et/api" -e WEB_URL="https://cuidarteplus-frontend-et" \
    -e K6_WEB_DASHBOARD=true -e K6_WEB_DASHBOARD_EXPORT="/resultados/$s.html" -e RESUMEN="/resultados/$s-resumen.json" \
    -v "$RAIZ/pruebas-rendimiento:/scripts" -v "$R/k6:/resultados" grafana/k6:1.3.0 run --quiet "/scripts/$s.js" | tee "$R/k6/$s.txt"
  registrar "k6 $s" "exit ${PIPESTATUS[0]}"
done

etapa "9/9 npm audit, CodeQL y Dependabot (GitHub) + índice"
mkdir -p "$R/npm-audit"
for p in BACKEND FRONTEND pruebas-e2e; do (cd "$p" && npm audit --package-lock-only --json > "$R/npm-audit/$p.json"); done
$G npm-audit && registrar "npm audit" "generado"
$G codeql && registrar "CodeQL" "generado"
$G dependabot && registrar "Dependabot" "generado"
$G indice

etapa "Resumen"
printf '%s\n' "${RESUMEN[@]}"
echo "Índice de reportes: $R/index.html"
