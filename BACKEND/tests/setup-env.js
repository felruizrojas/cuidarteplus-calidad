// Datos de conexión y secretos que usan las pruebas cuando no se indican otros.
// Apuntan a la base de datos que levanta docker compose (puerto 15443, solo en 127.0.0.1).
// Los secretos se generan al azar en cada ejecución: no hay claves fijas en el repositorio.
const crypto = require("crypto");
process.env.NODE_ENV = process.env.NODE_ENV || "test";
process.env.DATABASE_SSL = process.env.DATABASE_SSL || "true"; // la BD exige TLS (hostssl)
process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://postgres:postgres@localhost:15443/cuidarteplus";
process.env.JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString("hex");
process.env.DOCUMENTOS_CLAVE = process.env.DOCUMENTOS_CLAVE || crypto.randomBytes(32).toString("hex");
// Las pruebas inician sesión muchas veces desde la misma IP: se amplía solo el límite general
process.env.RATE_LIMIT_MAX = process.env.RATE_LIMIT_MAX || "100000";
// Todas las pruebas salen de la misma IP: se amplía el límite de intentos fallidos por IP (el bloqueo
// por cuenta sigue activo). El limitador por IP se prueba aparte con un umbral bajo (CP-13 V07).
process.env.LOGIN_RATE_LIMIT_MAX = process.env.LOGIN_RATE_LIMIT_MAX || "100000";
