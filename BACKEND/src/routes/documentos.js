// Documentos de exámenes médicos (RF-3.2, RF-3.3, RF-4.2 a RF-4.4, RF-5.1).
// v2.0:
// - Carga de VARIOS archivos por examen en una sola operación (ERS v2.0, apartado 2.2).
// - Formatos PDF, DOC/DOCX, PPT/PPTX, JPG y PNG verificados por su firma (INC-10); un formato no
//   permitido responde 415 con los formatos aceptados (INC-11), nunca un error 500.
// - Storage interno cifrado con referencia en la BD (INC-05) y descarga auditada (INC-07, INC-16).
// - Se eliminó la ruta pública /files/documentos que servía archivos sin autenticación.
const express = require("express");
const multer = require("multer");
const config = require("../config");
const { pool } = require("../db");
const { validarIds } = require("../middleware/validarId");
const { ruta, ErrorHttp } = require("../middleware/errores");
const { autenticar, autorizar } = require("../middleware/auth");
const almacen = require("../documentos/almacen");
const { obtenerExamen } = require("../servicios/clinico");
const { registrarAuditoria, registrarAlerta } = require("../auditoria");

const router = express.Router();
validarIds(router, "id", "examen_id");
router.use(autenticar);

const recibirArchivos = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.documentos.maxBytes, files: config.documentos.maxArchivos, fields: 10, parts: config.documentos.maxArchivos + 10 },
}).array("documentos", config.documentos.maxArchivos);

// Traduce los errores de multer (tamaño, cantidad de archivos) a respuestas claras
function cargarArchivos(req, res, next) {
  recibirArchivos(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      const mensajes = {
        LIMIT_FILE_SIZE: [413, "Archivo demasiado grande", `Cada archivo puede pesar como máximo ${config.documentos.maxBytes / 1024 / 1024} MB`],
        LIMIT_FILE_COUNT: [400, "Demasiados archivos", `Puede subir como máximo ${config.documentos.maxArchivos} archivos a la vez`],
        LIMIT_UNEXPECTED_FILE: [400, "Campo inesperado", `Los archivos deben enviarse en el campo "documentos" (máximo ${config.documentos.maxArchivos})`],
      };
      const [status, error, glosa] = mensajes[err.code] || [400, "Carga inválida", "No fue posible procesar los archivos enviados"];
      return res.status(status).json({ error, glosa });
    }
    next(err);
  });
}

const SELECT_DOC = `
  SELECT de.id, de.examen_medico_id, de.paciente_id, de.nombre_archivo, de.tipo_mime, de.tamano_bytes, de.created_at
    FROM documentos_examen de
    JOIN examen_medico em ON em.id = de.examen_medico_id AND em.eliminado_en IS NULL
    JOIN pacientes p ON p.id = em.paciente_id AND p.eliminado_en IS NULL
   WHERE de.eliminado_en IS NULL`;

// Subir uno o varios documentos a un examen (médico y administrador)
router.post(
  "/",
  autorizar("DOCUMENTOS_SUBIR"),
  cargarArchivos,
  ruta(async (req, res) => {
    const examenId = String(req.body.examen_medico_id ?? "");
    if (!/^[1-9]\d{0,17}$/.test(examenId)) throw new ErrorHttp(400, "Error de validación", "examen_medico_id es requerido y debe ser un número entero positivo");
    if (!req.files || req.files.length === 0) throw new ErrorHttp(400, "Error de validación", "Debe adjuntar al menos un documento");

    const examen = await obtenerExamen(req, examenId);
    // El paciente del documento siempre es el del examen (no se confía en un paciente_id enviado por el cliente)
    if (req.body.paciente_id !== undefined && String(req.body.paciente_id) !== String(examen.paciente_id)) {
      throw new ErrorHttp(400, "Error de validación", "El paciente indicado no corresponde al examen");
    }

    const rechazados = req.files.filter((f) => !almacen.detectarFormato(f.originalname, f.buffer)).map((f) => almacen.nombreSeguro(f.originalname));
    if (rechazados.length > 0) {
      await registrarAlerta({ usuarioId: req.usuario.id, accion: `DOCUMENTOS_RECHAZADOS: formato no permitido en examen ID ${examenId} (${rechazados.join(", ").slice(0, 200)})`, req });
      throw new ErrorHttp(415, "Formato no permitido", `Solo se aceptan documentos ${almacen.DESCRIPCION_FORMATOS}. Archivos rechazados: ${rechazados.join(", ")}`, {
        rechazados,
        formatos_permitidos: almacen.EXTENSIONES_PERMITIDAS,
      });
    }

    const guardados = [];
    const cliente = await pool.connect();
    try {
      await cliente.query("BEGIN");
      const documentos = [];
      for (const archivo of req.files) {
        const formato = almacen.detectarFormato(archivo.originalname, archivo.buffer);
        const archivoGuardado = await almacen.guardar(archivo.buffer);
        guardados.push(archivoGuardado.referencia);
        const { rows } = await cliente.query(
          `INSERT INTO documentos_examen (examen_medico_id, paciente_id, nombre_archivo, ruta_archivo, tipo_mime, tamano_bytes, hash_sha256, subido_por)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING id, examen_medico_id, paciente_id, nombre_archivo, tipo_mime, tamano_bytes, created_at`,
          [examen.id, examen.paciente_id, almacen.nombreSeguro(archivo.originalname), archivoGuardado.referencia, formato.mime, archivoGuardado.tamano, archivoGuardado.hash, req.usuario.id]
        );
        documentos.push(rows[0]);
      }
      await registrarAuditoria(
        { usuarioId: req.usuario.id, accion: `DOCUMENTOS_CREAR: subió ${documentos.length} documento(s) (${documentos.map((d) => `ID ${d.id}`).join(", ")}) al examen ID ${examen.id}`, req },
        cliente
      );
      await cliente.query("COMMIT");
      res.status(201).json({ documentos });
    } catch (err) {
      await cliente.query("ROLLBACK");
      await Promise.all(guardados.map((r) => almacen.eliminarArchivo(r))); // no quedan archivos huérfanos
      throw err;
    } finally {
      cliente.release();
    }
  })
);

// Listar los documentos de un examen (el paciente, solo de sus exámenes)
router.get(
  "/examen/:examen_id",
  autorizar("DOCUMENTOS_DESCARGAR"),
  ruta(async (req, res) => {
    await obtenerExamen(req, req.params.examen_id);
    const { rows } = await pool.query(`${SELECT_DOC} AND de.examen_medico_id = $1 ORDER BY de.created_at DESC, de.id DESC`, [req.params.examen_id]);
    res.json(rows);
  })
);

// Descargar un documento (auditado). El paciente solo puede descargar los de sus exámenes (RF-4.2)
router.get(
  "/:id",
  autorizar("DOCUMENTOS_DESCARGAR"),
  ruta(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT de.id, de.examen_medico_id, de.nombre_archivo, de.ruta_archivo, de.tipo_mime, de.hash_sha256
         FROM documentos_examen de
         JOIN examen_medico em ON em.id = de.examen_medico_id AND em.eliminado_en IS NULL
        WHERE de.id = $1 AND de.eliminado_en IS NULL`,
      [req.params.id]
    );
    if (rows.length === 0) throw new ErrorHttp(404, "No encontrado", "El documento no existe");
    const documento = rows[0];
    await obtenerExamen(req, documento.examen_medico_id); // aplica la regla de propiedad del paciente

    const contenido = await almacen.leer(documento.ruta_archivo);
    await registrarAuditoria({ usuarioId: req.usuario.id, accion: `DOCUMENTOS_DESCARGAR: descargó documento ID ${documento.id} del examen ID ${documento.examen_medico_id}`, req });

    res.setHeader("Content-Type", documento.tipo_mime || "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(documento.nombre_archivo)}`);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(contenido);
  })
);

// Eliminar un documento: lógica, auditada (médico y administrador, RF-3.3)
router.delete(
  "/:id",
  autorizar("DOCUMENTOS_ELIMINAR"),
  ruta(async (req, res) => {
    const { rows } = await pool.query(
      "UPDATE documentos_examen SET eliminado_en = NOW() WHERE id = $1 AND eliminado_en IS NULL RETURNING id, examen_medico_id",
      [req.params.id]
    );
    if (rows.length === 0) throw new ErrorHttp(404, "No encontrado", "El documento no existe");
    await registrarAuditoria({ usuarioId: req.usuario.id, accion: `DOCUMENTOS_ELIMINAR: eliminó (lógicamente) documento ID ${req.params.id} del examen ID ${rows[0].examen_medico_id}`, req });
    res.json({ deleted: true });
  })
);

module.exports = router;
