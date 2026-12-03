const { Pool } = require("pg");
require("dotenv").config();

// La conexión SIEMPRE viene de una variable de entorno.
// Nunca se escribe una contraseña dentro del código.
const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("Falta la variable de entorno DATABASE_URL");
}

// DATABASE_SSL=true cifra la conexión con PostgreSQL (NFR-SEG-1). El certificado del servidor es
// autofirmado en el entorno local, por eso no se valida la cadena (en producción se usa una CA).
const ssl = process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : false;

const pool = new Pool({ connectionString, ssl, max: Number.parseInt(process.env.DATABASE_POOL_MAX || "20", 10) });

module.exports = { pool };
