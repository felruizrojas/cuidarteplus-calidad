// Autenticación y autorización centralizadas (NFR-SEG-4, NFR-SEG-9).
// v2.0: antes cada archivo de rutas tenía su propia copia de getUserFromAuthHeader/requireRole y
// algunas rutas no la usaban (INC-23, INC-24, INC-25, INC-26). Ahora toda ruta protegida pasa por
// "autenticar" (token válido + sesión no revocada + usuario activo, roles leídos de la BD en cada
// petición) y por "autorizar" (matriz de permisos de src/seguridad/permisos.js).
const jwt = require("jsonwebtoken");
const config = require("../config");
const { pool } = require("../db");
const { PERMISOS, ROLES } = require("../seguridad/permisos");
const { registrarAlerta } = require("../auditoria");

const noAutenticado = (res, glosa = "Debe iniciar sesión para acceder a este recurso") =>
  res.status(401).json({ error: "No autenticado", glosa });

async function autenticar(req, res, next) {
  try {
    const cabecera = req.get("authorization") || "";
    if (!cabecera.startsWith("Bearer ")) return noAutenticado(res);

    let carga;
    try {
      carga = jwt.verify(cabecera.slice(7), config.jwt.secreto, { algorithms: ["HS256"] });
    } catch {
      return noAutenticado(res, "La sesión no es válida o expiró. Inicie sesión nuevamente.");
    }

    // La sesión debe seguir vigente (logout la revoca) y el usuario no debe estar eliminado
    const { rows } = await pool.query(
      `SELECT u.id, u.nombre_usuario,
              COALESCE(array_agg(r.nombre) FILTER (WHERE r.nombre IS NOT NULL), '{}') AS roles,
              (SELECT p.id FROM pacientes p WHERE p.usuario_id = u.id AND p.eliminado_en IS NULL LIMIT 1) AS paciente_id
         FROM sesiones s
         JOIN usuarios u ON u.id = s.usuario_id AND u.eliminado_en IS NULL
         LEFT JOIN usuario_roles ur ON ur.usuario_id = u.id
         LEFT JOIN roles r ON r.id = ur.rol_id
        WHERE s.id = $1 AND s.usuario_id = $2 AND s.revocada_en IS NULL AND s.expira_en > NOW()
        GROUP BY u.id`,
      [carga.jti, carga.usuarioId]
    );
    if (rows.length === 0) {
      await registrarAlerta({ usuarioId: carga.usuarioId, accion: "SESION_REVOCADA_REUTILIZADA: uso de un token de una sesión cerrada", req });
      return noAutenticado(res, "La sesión fue cerrada. Inicie sesión nuevamente.");
    }

    const u = rows[0];
    req.usuario = {
      id: Number(u.id),
      nombreUsuario: u.nombre_usuario,
      roles: u.roles,
      pacienteId: u.paciente_id === null ? null : Number(u.paciente_id),
      sesionId: carga.jti,
    };
    next();
  } catch (err) {
    next(err);
  }
}

const tieneAlguno = (usuario, roles) => usuario.roles.some((r) => roles.includes(r));
const esAdmin = (usuario) => usuario.roles.includes(ROLES.ADMIN);
const esMedico = (usuario) => usuario.roles.includes(ROLES.MEDICO);
// Un usuario es "solo paciente" si no tiene además un rol clínico o administrativo
const esSoloPaciente = (usuario) => usuario.roles.includes(ROLES.PACIENTE) && !esAdmin(usuario) && !esMedico(usuario);

// Autoriza según una acción de la matriz de permisos. Cada denegación queda como alerta en la auditoría.
function autorizar(accion) {
  const permitidos = PERMISOS[accion];
  if (!permitidos) throw new Error(`Acción sin permisos definidos: ${accion}`);
  return async (req, res, next) => {
    if (req.usuario && tieneAlguno(req.usuario, permitidos)) return next();
    await registrarAlerta({
      usuarioId: req.usuario?.id ?? null,
      accion: `ACCESO_DENEGADO: ${accion} (${req.method} ${req.baseUrl}${req.path})`,
      req,
    });
    return res.status(403).json({ error: "Acceso denegado", glosa: "No tiene permisos para realizar esta acción" });
  };
}

module.exports = { autenticar, autorizar, esAdmin, esMedico, esSoloPaciente };
