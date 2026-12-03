// Exámenes médicos (RF-3.1 a RF-3.3, RF-4.1).
// v2.0: el flujo principal es por paciente (GET/POST /pacientes/:id/examenes); estas rutas operan
// sobre un examen concreto. El médico puede eliminar exámenes (RF-3.3, INC-14) y la eliminación es
// lógica (criterio de aceptación de RF-3, INC-15).
const express = require("express");
const { pool } = require("../db");
const validate = require("../middleware/validate");
const { validarIds } = require("../middleware/validarId");
const { ruta, ErrorHttp } = require("../middleware/errores");
const { autenticar, autorizar, esSoloPaciente } = require("../middleware/auth");
const { examenMedicoSchema, updateExamenMedicoSchema } = require("../validations/examenes");
const { SELECT_EXAMEN, GROUP_EXAMEN, obtenerExamen, listarExamenesDePaciente, crearExamen, exigirAccesoPaciente } = require("../servicios/clinico");
const { registrarAuditoria } = require("../auditoria");

const router = express.Router();
validarIds(router, "id", "paciente_id");
router.use(autenticar);

// Listado general: el paciente ve solo los suyos; médico y administrador, todos
router.get(
  "/",
  autorizar("EXAMENES_VER"),
  ruta(async (req, res) => {
    if (esSoloPaciente(req.usuario)) {
      if (!req.usuario.pacienteId) throw new ErrorHttp(404, "Paciente no encontrado", "No se encontró información de paciente asociada a su cuenta");
      return res.json(await listarExamenesDePaciente(req.usuario.pacienteId));
    }
    const { rows } = await pool.query(`${SELECT_EXAMEN} ${GROUP_EXAMEN} ORDER BY em.created_at DESC, em.id DESC LIMIT 500`);
    res.json(rows);
  })
);

// Compatibilidad con v1: equivale a POST /pacientes/:id/examenes
router.post(
  "/",
  autorizar("EXAMENES_CREAR"),
  validate(examenMedicoSchema),
  ruta(async (req, res) => {
    const { paciente_id, ...datos } = req.body;
    res.status(201).json(await crearExamen(req, paciente_id, datos));
  })
);

// Compatibilidad con v1: equivale a GET /pacientes/:id/examenes
router.get(
  "/paciente/:paciente_id",
  autorizar("EXAMENES_VER"),
  ruta(async (req, res) => {
    await exigirAccesoPaciente(req, req.params.paciente_id);
    res.json(await listarExamenesDePaciente(req.params.paciente_id));
  })
);

router.get(
  "/:id",
  autorizar("EXAMENES_VER"),
  ruta(async (req, res) => {
    res.json(await obtenerExamen(req, req.params.id));
  })
);

router.put(
  "/:id",
  autorizar("EXAMENES_EDITAR"),
  validate(updateExamenMedicoSchema),
  ruta(async (req, res) => {
    const columnas = ["tipo_examen_medico_id", "diagnosis", "tratamiento", "observaciones", "notas"].filter((c) => req.body[c] !== undefined);
    if (columnas.length === 0) throw new ErrorHttp(400, "Error de validación", "Debe proporcionar al menos un campo para actualizar");
    if (req.body.tipo_examen_medico_id !== undefined) {
      const tipo = await pool.query("SELECT 1 FROM tipo_examen_medico WHERE id = $1", [req.body.tipo_examen_medico_id]);
      if (tipo.rows.length === 0) throw new ErrorHttp(400, "Tipo de examen inválido", "El tipo de examen indicado no existe");
    }
    const valores = columnas.map((c) => req.body[c]);
    valores.push(req.params.id);
    const { rows } = await pool.query(
      `UPDATE examen_medico SET ${columnas.map((c, i) => `${c} = $${i + 1}`).join(", ")}
        WHERE id = $${valores.length} AND eliminado_en IS NULL RETURNING *`,
      valores
    );
    if (rows.length === 0) throw new ErrorHttp(404, "No encontrado", "El examen no existe");
    await registrarAuditoria({ usuarioId: req.usuario.id, accion: `EXAMENES_ACTUALIZAR: actualizó examen médico ID ${req.params.id}`, req });
    res.json(rows[0]);
  })
);

// Eliminación lógica del examen y de sus documentos (médico y administrador, RF-3.3)
router.delete(
  "/:id",
  autorizar("EXAMENES_ELIMINAR"),
  ruta(async (req, res) => {
    const cliente = await pool.connect();
    try {
      await cliente.query("BEGIN");
      const { rows } = await cliente.query("UPDATE examen_medico SET eliminado_en = NOW() WHERE id = $1 AND eliminado_en IS NULL RETURNING id, paciente_id", [req.params.id]);
      if (rows.length === 0) throw new ErrorHttp(404, "No encontrado", "El examen no existe");
      const docs = await cliente.query("UPDATE documentos_examen SET eliminado_en = NOW() WHERE examen_medico_id = $1 AND eliminado_en IS NULL", [req.params.id]);
      await registrarAuditoria(
        { usuarioId: req.usuario.id, accion: `EXAMENES_ELIMINAR: eliminó (lógicamente) examen médico ID ${req.params.id} del paciente ID ${rows[0].paciente_id} y ${docs.rowCount} documento(s)`, req },
        cliente
      );
      await cliente.query("COMMIT");
      res.json({ deleted: true });
    } catch (err) {
      await cliente.query("ROLLBACK");
      throw err;
    } finally {
      cliente.release();
    }
  })
);

module.exports = router;
