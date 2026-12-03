// Catálogo de roles (NFR-SEG-4).
// v2.0: los roles del sistema (admin, médico, paciente) son fijos y forman parte de la matriz de
// permisos; se eliminaron las rutas que permitían crearlos, modificarlos o borrarlos sin autenticación
// (INC-24). Solo el administrador puede consultar el catálogo para asignarlo a los usuarios.
const express = require("express");
const { pool } = require("../db");
const { validarIds } = require("../middleware/validarId");
const { ruta, ErrorHttp } = require("../middleware/errores");
const { autenticar, autorizar } = require("../middleware/auth");

const router = express.Router();
validarIds(router, "id");
router.use(autenticar, autorizar("ROLES_LISTAR"));

router.get(
  "/",
  ruta(async (req, res) => {
    const { rows } = await pool.query("SELECT id, nombre FROM roles ORDER BY id");
    res.json(rows);
  })
);

router.get(
  "/:id",
  ruta(async (req, res) => {
    const { rows } = await pool.query("SELECT id, nombre FROM roles WHERE id = $1", [req.params.id]);
    if (rows.length === 0) throw new ErrorHttp(404, "No encontrado", "El rol no existe");
    res.json(rows[0]);
  })
);

module.exports = router;
