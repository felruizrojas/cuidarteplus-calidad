// Consultas clínicas compartidas por las rutas de pacientes, exámenes y documentos.
// Todas excluyen los registros eliminados lógicamente y aplican la regla de propiedad del paciente (RB-1).
const { pool } = require("../db");
const { ErrorHttp } = require("../middleware/errores");
const { esSoloPaciente } = require("../middleware/auth");
const { registrarAlerta, registrarAuditoria } = require("../auditoria");

const SELECT_EXAMEN = `
  SELECT em.id, em.tipo_examen_medico_id, em.paciente_id, em.diagnosis, em.tratamiento, em.observaciones, em.notas,
         em.created_at, em.creado_por,
         tem.nombre AS tipo_examen_nombre,
         p.rut AS paciente_rut, p.primer_nombre AS paciente_primer_nombre,
         p.apellido_paterno AS paciente_apellido_paterno, p.apellido_materno AS paciente_apellido_materno,
         COUNT(de.id)::int AS documentos_count,
         COUNT(de.id) > 0 AS tiene_documentos
    FROM examen_medico em
    JOIN tipo_examen_medico tem ON tem.id = em.tipo_examen_medico_id
    JOIN pacientes p ON p.id = em.paciente_id AND p.eliminado_en IS NULL
    LEFT JOIN documentos_examen de ON de.examen_medico_id = em.id AND de.eliminado_en IS NULL
   WHERE em.eliminado_en IS NULL`;
const GROUP_EXAMEN = " GROUP BY em.id, tem.nombre, p.rut, p.primer_nombre, p.apellido_paterno, p.apellido_materno";

// Verifica que el paciente exista (activo) y que el usuario pueda verlo:
// médico y administrador ven cualquier ficha (RB-3); el paciente, solo la propia (RB-1).
async function exigirAccesoPaciente(req, pacienteId) {
  const { rows } = await pool.query("SELECT id, usuario_id FROM pacientes WHERE id = $1 AND eliminado_en IS NULL", [pacienteId]);
  if (esSoloPaciente(req.usuario) && (rows.length === 0 || Number(rows[0].usuario_id) !== req.usuario.id)) {
    await registrarAlerta({ usuarioId: req.usuario.id, accion: `ACCESO_DENEGADO: ficha o exámenes del paciente ID ${pacienteId}`, req });
    throw new ErrorHttp(403, "Acceso denegado", "Solo puede ver su propia información clínica");
  }
  if (rows.length === 0) throw new ErrorHttp(404, "No encontrado", "El paciente no existe");
  return rows[0];
}

// Obtiene un examen activo verificando el acceso del usuario a su paciente
async function obtenerExamen(req, examenId) {
  const { rows } = await pool.query(`${SELECT_EXAMEN} AND em.id = $1 ${GROUP_EXAMEN}`, [examenId]);
  if (rows.length === 0) {
    if (esSoloPaciente(req.usuario)) throw new ErrorHttp(404, "No encontrado", "El examen no existe o no tiene permisos para verlo");
    throw new ErrorHttp(404, "No encontrado", "El examen no existe");
  }
  if (esSoloPaciente(req.usuario) && Number(rows[0].paciente_id) !== req.usuario.pacienteId) {
    await registrarAlerta({ usuarioId: req.usuario.id, accion: `ACCESO_DENEGADO: examen ID ${examenId} de otro paciente`, req });
    throw new ErrorHttp(403, "Acceso denegado", "Solo puede ver sus propios exámenes y documentos");
  }
  return rows[0];
}

// Exámenes de un paciente. Con incluirDocumentos, cada examen trae la lista de sus documentos (una sola
// consulta adicional en vez de una petición por examen desde el navegador).
async function listarExamenesDePaciente(pacienteId, { incluirDocumentos = false } = {}) {
  const { rows } = await pool.query(`${SELECT_EXAMEN} AND em.paciente_id = $1 ${GROUP_EXAMEN} ORDER BY em.created_at DESC, em.id DESC`, [pacienteId]);
  if (!incluirDocumentos || rows.length === 0) return rows;
  const docs = await pool.query(
    `SELECT id, examen_medico_id, nombre_archivo, tipo_mime, tamano_bytes, created_at
       FROM documentos_examen WHERE examen_medico_id = ANY($1::bigint[]) AND eliminado_en IS NULL
      ORDER BY created_at DESC, id DESC`,
    [rows.map((e) => e.id)]
  );
  const porExamen = new Map(rows.map((e) => [String(e.id), []]));
  for (const d of docs.rows) porExamen.get(String(d.examen_medico_id)).push(d);
  return rows.map((e) => ({ ...e, documentos: porExamen.get(String(e.id)) }));
}

async function crearExamen(req, pacienteId, datos) {
  const paciente = await pool.query("SELECT id FROM pacientes WHERE id = $1 AND eliminado_en IS NULL", [pacienteId]);
  if (paciente.rows.length === 0) throw new ErrorHttp(404, "No encontrado", "El paciente no existe");
  const tipo = await pool.query("SELECT id FROM tipo_examen_medico WHERE id = $1", [datos.tipo_examen_medico_id]);
  if (tipo.rows.length === 0) throw new ErrorHttp(400, "Tipo de examen inválido", "El tipo de examen indicado no existe");

  const { rows } = await pool.query(
    `INSERT INTO examen_medico (tipo_examen_medico_id, paciente_id, diagnosis, tratamiento, observaciones, notas, creado_por)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [datos.tipo_examen_medico_id, pacienteId, datos.diagnosis ?? null, datos.tratamiento ?? null, datos.observaciones ?? null, datos.notas ?? null, req.usuario.id]
  );
  await registrarAuditoria({ usuarioId: req.usuario.id, accion: `EXAMENES_CREAR: creó examen médico ID ${rows[0].id} para paciente ID ${pacienteId}`, req });
  return rows[0];
}

module.exports = { SELECT_EXAMEN, GROUP_EXAMEN, exigirAccesoPaciente, obtenerExamen, listarExamenesDePaciente, crearExamen };
