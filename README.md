# Cuidarte+ v2.0

Proyecto de la asignatura ISY1102 - Seguridad y Calidad en el Desarrollo de Software (Caso B, Evaluación Final Transversal).

Cuidarte+ (CreaLab SpA) permite a médicos buscar y registrar pacientes y sus exámenes médicos, a pacientes consultar y descargar sus resultados y a administradores gestionar usuarios y revisar la auditoría, cumpliendo la normativa de protección de datos de salud (Ley 19.628, Ley 21.719 y Ley 20.584).

## Novedades de la v2.0 (ERS v2.0)

| Tipo | Cambio |
|---|---|
| Nuevas funcionalidades | Búsqueda de pacientes por RUT o nombre (RF-2.2) · exámenes accesibles y registrables solo desde la ficha del paciente (NFR-USAB-4) · carga de varios documentos por examen (PDF, DOC/DOCX, PPT/PPTX, JPG, PNG) |
| Control de acceso por roles | Middleware único de autenticación y autorización con matriz de permisos (`BACKEND/src/seguridad/permisos.js`) · roles leídos desde la BD en cada petición · alertas de seguridad en la auditoría ante accesos denegados |
| Corrección de vulnerabilidades | Contraseñas con bcrypt y política de 12 caracteres · JWT de 15 min + refresh token rotativo y logout con revocación · bloqueo tras 5 intentos fallidos · errores sin detalles internos · TLS en todas las comunicaciones · documentos cifrados (AES-256-GCM) en storage interno · eliminación lógica · auditoría inmutable · respaldos programados · migraciones versionadas |

## Estructura

```
root
  |/BACKEND               API REST (Express + PostgreSQL)
  |   |/src/seguridad     permisos, sesiones y contraseñas
  |   |/src/documentos    storage interno cifrado
  |   |/sql/migraciones   migraciones versionadas (se aplican al iniciar la API)
  |/FRONTEND              cliente React + Nginx (HTTPS y proxy /api)
  |/infra                 certificados TLS, TLS de PostgreSQL y respaldos
  |/pruebas-e2e           Playwright + axe-core
  |/pruebas-rendimiento   k6
  |/scripts/reportes      generador de reportes HTML
  |docker-compose.yml
  |ejecutar-pruebas.sh
```

## Inicialización con Docker

```bash
cp .env.example .env
# completar JWT_SECRET y DOCUMENTOS_CLAVE con:  openssl rand -hex 32
docker compose up -d --build --wait
```

| Servicio | Dirección |
|---|---|
| Aplicación (HTTPS) | https://localhost:3334 |
| API (HTTPS, mismo origen) | https://localhost:3334/api · Swagger: https://localhost:3334/api/docs |
| HTTP | http://localhost:3333 (redirige a HTTPS) |
| PostgreSQL (solo desde el propio equipo, con TLS obligatorio) | `localhost:15443`, base `cuidarteplus`, usuario `postgres` |

Los certificados los emite una CA local que se genera en el primer arranque (contenedor `cuidarteplus-certificados`). El navegador mostrará una advertencia hasta que se confíe en esa CA:
`docker compose cp cuidarteplus-frontend-et:/certificados/web/ca.crt ./ca-cuidarteplus.crt`

### Cuentas de demostración (datos ficticios)

| Usuario | Contraseña | Rol |
|---|---|---|
| `admin` | `Admin.Cuidarte2026!` | Administrador |
| `medico` | `Medico.Cuidarte2026!` | Médico |
| `paciente` | `Paciente.Cuidarte2026!` | Paciente (ficha de Juan Pérez, RUT 11.111.111-1) |

En la base solo se guardan sus hashes bcrypt (migración `002_cuentas_demo.sql`). Cambie estas contraseñas antes de cualquier uso real.

### Respaldos

El servicio `cuidarteplus-respaldo` genera un respaldo completo (base de datos + documentos cifrados, con SHA-256) al iniciar y cada 24 horas, y conserva los últimos 7.

```bash
docker compose exec cuidarteplus-respaldo restaurar                    # lista los respaldos
docker compose exec cuidarteplus-respaldo restaurar 20261203T024850Z   # restaura uno
```

## Aseguramiento de calidad y seguridad

| Etapa | Herramienta | Qué verifica | Reporte HTML |
|---|---|---|---|
| Secretos | Gitleaks | Contraseñas y tokens en todo el historial de Git | `reportes/gitleaks/index.html` |
| Contenedores | Hadolint | Buenas prácticas en los Dockerfiles | `reportes/hadolint/index.html` |
| Dependencias | Dependabot | Librerías e imágenes con vulnerabilidades | `reportes/dependabot/index.html` |
| Código | SonarQube (local y Cloud) | Análisis estático, cobertura y Quality Gate | `reportes/sonarqube/*.html` |
| Código | CodeQL | Vulnerabilidades por flujo de datos | `reportes/codeql/index.html` |
| Unitarias, integración y API | Jest + Supertest | CP-04, 05, 11, 13, 14, 23, 24, 29–31 y los nuevos CP-35 a CP-42 | `reportes/jest/index.html` y `reportes/jest/cobertura/` |
| Sistema, aceptación, usabilidad | Playwright + axe-core | CP-01–03, 07–10, 12, 15–22, 25, 26, 28, 32–34 y CP-35 a CP-39 en la interfaz | `reportes/playwright/index.html` |
| Rendimiento | k6 | CP-06 (CRUD) y CP-15 (200 usuarios) | `reportes/k6/*.html` |
| Seguridad dinámica | OWASP ZAP | Sitio web y API (OpenAPI) por HTTPS | `reportes/zap/*.html` |

**Ejecutar todo en local** (requiere Docker, Node.js 20+, Python 3 y la CLI `gh`):

```bash
./sonar.sh up                   # opcional: SonarQube local en http://localhost:9000
./ejecutar-pruebas.sh           # genera reportes/index.html con todos los reportes
```

Durante las pruebas automatizadas todas las peticiones salen de la misma IP, por eso el script y el pipeline amplían los límites de peticiones por IP (`RATE_LIMIT_MAX`, `LOGIN_RATE_LIMIT_MAX`). El bloqueo de cuenta tras 5 intentos fallidos sigue activo y el límite por IP se prueba aparte (CP-13 V07).

**Pipeline CI/CD** (`.github/workflows/ci.yml`): en cada push y Pull Request ejecuta Gitleaks y Hadolint → Jest + SonarQube Cloud → ZAP, Playwright y k6 sobre el sistema en Docker con TLS → publica las imágenes en GHCR (solo en `main`) y reúne todos los reportes en el artefacto `reportes-html`. La rama `main` está protegida: exige Pull Request y que todos los checks aprueben.

Los defectos que aún persisten se registran como pruebas de *falla esperada* con su identificador (INC-xx): el pipeline sigue en verde mientras el defecto exista y avisa cuando alguien lo corrige.

## Flujo de cambios

La rama `main` está protegida: todo cambio se integra mediante un Pull Request desde una rama propia y solo después de que el pipeline completo (Gitleaks, Hadolint, Jest + SonarQube, ZAP, Playwright, k6 y CodeQL) termine en verde. Al integrarse en `main`, el pipeline vuelve a ejecutarse y publica las imágenes Docker en GitHub Container Registry.
