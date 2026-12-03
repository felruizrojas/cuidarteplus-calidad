-- =====================================================================
-- Cuidarte+ v2.0 · Migración 001: seguridad y modelo de datos
-- Se aplica una sola vez sobre la base v1 (dump-cuidarteplus.sql), dentro de una transacción.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------
-- Usuarios: contraseñas con hash bcrypt (NFR-SEG-2, INC-29), bloqueo por intentos fallidos (INC-31),
-- eliminación lógica (INC-13) y consentimiento informado del registro (Ley 19.628 / 21.719, INC-35)
-- ---------------------------------------------------------------------
-- Migración de datos: toda contraseña que aún esté en texto plano se reemplaza por su hash bcrypt
UPDATE usuarios SET contrasena = crypt(contrasena, gen_salt('bf', 10)) WHERE contrasena NOT LIKE '$2%';

ALTER TABLE usuarios
  ADD COLUMN intentos_fallidos INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN bloqueado_hasta TIMESTAMPTZ,
  ADD COLUMN consentimiento_en TIMESTAMPTZ,
  ADD COLUMN eliminado_en TIMESTAMPTZ;

-- El nombre de usuario y el correo son únicos solo entre las cuentas activas
ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_nombre_usuario_key;
ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_correo_key;
CREATE UNIQUE INDEX usuarios_nombre_usuario_activo ON usuarios (lower(nombre_usuario)) WHERE eliminado_en IS NULL;
CREATE UNIQUE INDEX usuarios_correo_activo ON usuarios (lower(correo)) WHERE eliminado_en IS NULL;

-- ---------------------------------------------------------------------
-- Sesiones: refresh token revocable (RF-1.2, NFR-SEG-9, INC-18). Solo se guarda el hash del token.
-- ---------------------------------------------------------------------
CREATE TABLE sesiones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id BIGINT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  refresh_hash TEXT NOT NULL UNIQUE,
  creada_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  renovada_en TIMESTAMPTZ,
  expira_en TIMESTAMPTZ NOT NULL,
  revocada_en TIMESTAMPTZ,
  ip TEXT,
  user_agent TEXT
);
CREATE INDEX idx_sesiones_usuario ON sesiones (usuario_id) WHERE revocada_en IS NULL;

-- ---------------------------------------------------------------------
-- Pacientes y exámenes: eliminación lógica (criterio de aceptación de RF-3, INC-15)
-- ---------------------------------------------------------------------
ALTER TABLE pacientes ADD COLUMN eliminado_en TIMESTAMPTZ;
ALTER TABLE pacientes DROP CONSTRAINT IF EXISTS pacientes_rut_key;
CREATE UNIQUE INDEX pacientes_rut_activo ON pacientes (upper(rut)) WHERE eliminado_en IS NULL;
-- Búsqueda de pacientes por nombre (RF-2.2)
CREATE INDEX idx_pacientes_nombre ON pacientes (lower(primer_nombre || ' ' || apellido_paterno || ' ' || coalesce(apellido_materno, '')));

ALTER TABLE examen_medico
  ADD COLUMN creado_por BIGINT REFERENCES usuarios(id),
  ADD COLUMN eliminado_en TIMESTAMPTZ;

-- ---------------------------------------------------------------------
-- Documentos: storage interno cifrado con referencia en la BD (RF-4.4, NFR-SEG-3, INC-05),
-- varios archivos por examen (ERS v2.0) y eliminación lógica
-- ---------------------------------------------------------------------
ALTER TABLE documentos_examen
  ALTER COLUMN documento DROP NOT NULL,
  ADD COLUMN ruta_archivo TEXT,
  ADD COLUMN tipo_mime TEXT,
  ADD COLUMN tamano_bytes BIGINT,
  ADD COLUMN hash_sha256 TEXT,
  ADD COLUMN subido_por BIGINT REFERENCES usuarios(id),
  ADD COLUMN eliminado_en TIMESTAMPTZ;

-- ---------------------------------------------------------------------
-- Auditoría: nivel (acción o alerta de seguridad), IP de origen e inmutabilidad (NFR-SEG-6, RF-5.1)
-- ---------------------------------------------------------------------
ALTER TABLE auditoria
  ADD COLUMN nivel TEXT NOT NULL DEFAULT 'info' CHECK (nivel IN ('info', 'alerta')),
  ADD COLUMN ip TEXT;

-- Los usuarios ya no se eliminan físicamente: la auditoría conserva siempre a su autor
ALTER TABLE auditoria DROP CONSTRAINT IF EXISTS auditoria_usuario_id_fkey;
ALTER TABLE auditoria ADD CONSTRAINT auditoria_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE RESTRICT;

CREATE FUNCTION auditoria_inmutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Los registros de auditoría no se pueden modificar ni eliminar';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_auditoria_inmutable
  BEFORE UPDATE OR DELETE ON auditoria
  FOR EACH ROW EXECUTE FUNCTION auditoria_inmutable();
