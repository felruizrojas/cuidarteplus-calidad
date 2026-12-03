// Auditoría (RF-5.1, NFR-SEG-6). Solo lectura y solo para el administrador.
// v2.0: se eliminó POST /auditoria, que permitía a cualquier usuario autenticado (incluso un paciente)
// insertar registros falsos (INC-08). Los registros los genera exclusivamente el backend.
const express = require("express");
const yup = require("yup");
const { pool } = require("../db");
const validate = require("../middleware/validate");
const { ruta } = require("../middleware/errores");
const { autenticar, autorizar } = require("../middleware/auth");

const router = express.Router();
router.use(autenticar);

const filtroSchema = yup.object({
  nivel: yup.string().oneOf(["info", "alerta"], "El nivel debe ser info o alerta").optional(),
  limite: yup.number().integer().min(1).max(5000).default(1000),
});

router.get(
  "/",
  autorizar("AUDITORIA_VER"),
  validate(filtroSchema, "query"),
  ruta(async (req, res) => {
    const { nivel, limite } = req.query;
    const { rows } = await pool.query(
      `SELECT a.id, a.usuario_id, a.accion, a.nivel, a.ip, a.fecha_hora, u.nombre_usuario
         FROM auditoria a
         LEFT JOIN usuarios u ON u.id = a.usuario_id
        WHERE ($1::text IS NULL OR a.nivel = $1)
        ORDER BY a.id DESC
        LIMIT $2`,
      [nivel ?? null, limite]
    );
    res.json(rows);
  })
);

module.exports = router;
