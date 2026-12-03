// Catálogo de tipos de examen. v2.0: requiere sesión iniciada (INC-26).
const express = require("express");
const { pool } = require("../db");
const { validarIds } = require("../middleware/validarId");
const { ruta, ErrorHttp } = require("../middleware/errores");
const { autenticar, autorizar } = require("../middleware/auth");

const router = express.Router();
validarIds(router, "id");
router.use(autenticar, autorizar("TIPOS_EXAMEN_VER"));

router.get(
  "/",
  ruta(async (req, res) => {
    const { rows } = await pool.query("SELECT id, nombre FROM tipo_examen_medico ORDER BY nombre ASC");
    res.json(rows);
  })
);

router.get(
  "/:id",
  ruta(async (req, res) => {
    const { rows } = await pool.query("SELECT id, nombre FROM tipo_examen_medico WHERE id = $1", [req.params.id]);
    if (rows.length === 0) throw new ErrorHttp(404, "No encontrado", "El tipo de examen no existe");
    res.json(rows[0]);
  })
);

module.exports = router;
