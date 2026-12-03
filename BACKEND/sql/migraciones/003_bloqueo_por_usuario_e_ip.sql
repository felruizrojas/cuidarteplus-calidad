-- =====================================================================
-- Cuidarte+ v2.0 · Migración 003: bloqueo por intentos fallidos por USUARIO + IP
-- Hallazgo de la iteración (OWASP ZAP): con el bloqueo por cuenta, cualquiera que conozca un nombre de
-- usuario puede dejarlo sin acceso enviando 5 contraseñas erróneas (denegación de servicio, CWE-645).
-- Ahora los intentos se cuentan por combinación usuario + IP de origen: un atacante bloquea solo sus
-- propios intentos y el usuario legítimo sigue entrando desde su conexión. El límite de intentos
-- fallidos por IP (express-rate-limit) sigue frenando los ataques distribuidos en varias cuentas.
-- =====================================================================
CREATE TABLE intentos_login (
  usuario_id BIGINT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  ip TEXT NOT NULL,
  intentos INTEGER NOT NULL DEFAULT 0,
  bloqueado_hasta TIMESTAMPTZ,
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (usuario_id, ip)
);

-- Las columnas por cuenta de la migración 001 dejan de usarse
ALTER TABLE usuarios DROP COLUMN intentos_fallidos, DROP COLUMN bloqueado_hasta;
