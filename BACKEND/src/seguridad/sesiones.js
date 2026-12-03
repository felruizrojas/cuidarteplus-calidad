// Sesiones con token de acceso de corta vigencia + refresh token revocable (RF-1.2, NFR-SEG-9; corrige INC-18).
// - El token de acceso (JWT, 15 min por defecto) identifica la sesión con "sid".
// - El refresh token es un valor aleatorio de 256 bits; en la base de datos solo se guarda su hash SHA-256.
// - Cada refresh rota el token (el anterior deja de servir) y el logout revoca la sesión completa,
//   por lo que un token de acceso robado deja de ser válido inmediatamente después de cerrar sesión.
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const config = require("../config");
const { pool } = require("../db");

const sha256 = (valor) => crypto.createHash("sha256").update(valor).digest("hex");
const nuevoRefresh = () => crypto.randomBytes(32).toString("base64url");

async function datosDeUsuario(usuarioId, cliente = pool) {
  const roles = await cliente.query(
    `SELECT r.id, r.nombre FROM usuario_roles ur JOIN roles r ON r.id = ur.rol_id
     WHERE ur.usuario_id = $1 ORDER BY r.id`,
    [usuarioId]
  );
  const paciente = await cliente.query("SELECT id FROM pacientes WHERE usuario_id = $1 AND eliminado_en IS NULL", [usuarioId]);
  return { roles: roles.rows.map((r) => ({ id: Number(r.id), nombre: r.nombre })), pacienteId: paciente.rows[0]?.id ?? null };
}

function firmarAcceso(usuario, sesionId, { roles, pacienteId }) {
  const principal = roles[0] || null;
  return jwt.sign(
    {
      usuarioId: Number(usuario.id),
      nombreUsuario: usuario.nombre_usuario,
      rolId: principal?.id ?? null,
      rolNombre: principal?.nombre ?? null,
      roles,
      pacienteId: pacienteId === null ? null : Number(pacienteId),
    },
    config.jwt.secreto,
    { expiresIn: `${config.jwt.minutosAcceso}m`, subject: String(usuario.id), jwtid: sesionId, algorithm: "HS256" }
  );
}

const respuestaTokens = (token, refresh) => ({
  token,
  refresh_token: refresh,
  token_type: "Bearer",
  expires_in: config.jwt.minutosAcceso * 60,
});

async function crearSesion(usuario, req) {
  const refresh = nuevoRefresh();
  const { rows } = await pool.query(
    `INSERT INTO sesiones (usuario_id, refresh_hash, expira_en, ip, user_agent)
     VALUES ($1, $2, NOW() + make_interval(hours => $3), $4, $5) RETURNING id`,
    [usuario.id, sha256(refresh), config.jwt.horasRefresh, req.ip || null, (req.get("user-agent") || "").slice(0, 200)]
  );
  const datos = await datosDeUsuario(usuario.id);
  return respuestaTokens(firmarAcceso(usuario, rows[0].id, datos), refresh);
}

// Rota el refresh token. Devuelve null si el token no existe, expiró, fue revocado o ya se usó.
async function renovarSesion(refresh) {
  if (typeof refresh !== "string" || refresh.length < 20) return null;
  const nuevo = nuevoRefresh();
  const { rows } = await pool.query(
    `UPDATE sesiones s SET refresh_hash = $2, renovada_en = NOW()
       FROM usuarios u
      WHERE s.refresh_hash = $1 AND s.revocada_en IS NULL AND s.expira_en > NOW()
        AND u.id = s.usuario_id AND u.eliminado_en IS NULL
      RETURNING s.id, u.id AS usuario_id, u.nombre_usuario`,
    [sha256(refresh), sha256(nuevo)]
  );
  if (rows.length === 0) return null;
  const usuario = { id: rows[0].usuario_id, nombre_usuario: rows[0].nombre_usuario };
  const datos = await datosDeUsuario(usuario.id);
  return { usuarioId: Number(usuario.id), tokens: respuestaTokens(firmarAcceso(usuario, rows[0].id, datos), nuevo) };
}

const revocarSesion = (sesionId) =>
  pool.query("UPDATE sesiones SET revocada_en = NOW() WHERE id = $1 AND revocada_en IS NULL", [sesionId]);

// Revoca todas las sesiones de un usuario (al eliminarlo, cambiar su rol o su contraseña)
const revocarSesionesDeUsuario = (usuarioId, cliente = pool) =>
  cliente.query("UPDATE sesiones SET revocada_en = NOW() WHERE usuario_id = $1 AND revocada_en IS NULL", [usuarioId]);

module.exports = { crearSesion, renovarSesion, revocarSesion, revocarSesionesDeUsuario, datosDeUsuario };
