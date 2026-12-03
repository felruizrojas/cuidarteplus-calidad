// Migraciones versionadas de la base de datos (NFR-DIS-2; corrige INC-34).
// Aplica en orden los archivos sql/migraciones/NNN_nombre.sql que aún no se han ejecutado.
// - Cada migración corre dentro de una transacción: si falla, la base queda como estaba.
// - Un bloqueo consultivo (pg_advisory_lock) impide que dos instancias migren a la vez.
// - Se guarda el hash SHA-256 de cada archivo: si alguien modifica una migración ya aplicada, la API
//   no arranca (las migraciones aplicadas son inmutables; los cambios van en una migración nueva).
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { pool } = require("./db");

const DIRECTORIO = path.resolve(__dirname, "..", "sql", "migraciones");
const LLAVE_BLOQUEO = 2026120201;

// Pasos de datos que se ejecutan después de una migración SQL concreta
const PASOS_DE_DATOS = {
  "001_v2_seguridad_y_datos.sql": migrarDocumentosLegados,
};

// v1 guardaba los documentos como binario en la BD (columna bytea): se cifran y se mueven al storage
async function migrarDocumentosLegados(cliente) {
  const almacen = require("./documentos/almacen");
  const { rows } = await cliente.query("SELECT id, nombre_archivo, documento FROM documentos_examen WHERE ruta_archivo IS NULL AND documento IS NOT NULL");
  for (const doc of rows) {
    const formato = almacen.detectarFormato(doc.nombre_archivo, doc.documento);
    const guardado = await almacen.guardar(doc.documento);
    await cliente.query(
      "UPDATE documentos_examen SET ruta_archivo = $2, tipo_mime = $3, tamano_bytes = $4, hash_sha256 = $5, documento = NULL WHERE id = $1",
      [doc.id, guardado.referencia, formato?.mime || "application/octet-stream", guardado.tamano, guardado.hash]
    );
  }
  return rows.length;
}

async function migrar({ silencioso = false } = {}) {
  const log = (...m) => !silencioso && console.log("[migraciones]", ...m);
  const cliente = await pool.connect();
  try {
    await cliente.query("SELECT pg_advisory_lock($1)", [LLAVE_BLOQUEO]);
    await cliente.query(
      `CREATE TABLE IF NOT EXISTS schema_migraciones (
         version TEXT PRIMARY KEY,
         sha256 TEXT NOT NULL,
         aplicada_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
       )`
    );
    const aplicadas = new Map((await cliente.query("SELECT version, sha256 FROM schema_migraciones")).rows.map((r) => [r.version, r.sha256]));
    const archivos = fs.readdirSync(DIRECTORIO).filter((a) => /^\d{3}_[\w-]+\.sql$/.test(a)).sort((a, b) => a.localeCompare(b));

    for (const archivo of archivos) {
      const sql = fs.readFileSync(path.join(DIRECTORIO, archivo), "utf8");
      const hash = crypto.createHash("sha256").update(sql).digest("hex");
      if (aplicadas.has(archivo)) {
        if (aplicadas.get(archivo) !== hash) throw new Error(`La migración ya aplicada ${archivo} fue modificada`);
        continue;
      }
      await cliente.query("BEGIN");
      try {
        await cliente.query(sql);
        if (PASOS_DE_DATOS[archivo]) log(`${archivo}: ${await PASOS_DE_DATOS[archivo](cliente)} registro(s) de datos migrados`);
        await cliente.query("INSERT INTO schema_migraciones (version, sha256) VALUES ($1, $2)", [archivo, hash]);
        await cliente.query("COMMIT");
        log(`aplicada ${archivo}`);
      } catch (err) {
        await cliente.query("ROLLBACK");
        throw new Error(`Falló la migración ${archivo}: ${err.message}`);
      }
    }
  } finally {
    await cliente.query("SELECT pg_advisory_unlock($1)", [LLAVE_BLOQUEO]).catch(() => {});
    cliente.release();
  }
}

module.exports = { migrar, migrarDocumentosLegados };

// Uso manual: node src/migrar.js
if (require.main === module) {
  migrar()
    .then(() => pool.end())
    .catch((err) => {
      console.error(err.message);
      process.exit(1);
    });
}
