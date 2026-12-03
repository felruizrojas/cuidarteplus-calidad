// Antes de ejecutar las pruebas se aplican las migraciones pendientes de la base de datos (v2.0).
module.exports = async () => {
  require("./setup-env");
  const { migrar } = require("../src/migrar");
  const { pool } = require("../src/db");
  await migrar({ silencioso: true });
  await pool.end();
};
