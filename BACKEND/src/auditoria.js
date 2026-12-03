// Registro de auditoría (RF-5.1, NFR-SEG-6).
// Todas las rutas registran a través de esta función; el registro es inmutable en la base de datos
// (un trigger impide modificar o borrar filas) y nunca se escriben contraseñas ni tokens.
const { pool } = require("./db");

const NIVEL = Object.freeze({ INFO: "info", ALERTA: "alerta" });

// IP del cliente (con "trust proxy" activo, Express ya entrega la IP real detrás de Nginx)
const ipDe = (req) => (req && (req.ip || req.socket?.remoteAddress)) || null;

async function registrarAuditoria({ usuarioId = null, accion, nivel = NIVEL.INFO, req = null }, cliente = pool) {
  try {
    await cliente.query("INSERT INTO auditoria (usuario_id, accion, nivel, ip) VALUES ($1, $2, $3, $4)", [
      usuarioId,
      String(accion).slice(0, 500),
      nivel,
      ipDe(req),
    ]);
  } catch (err) {
    // Una falla de auditoría no debe exponer detalles al cliente, pero sí quedar en el log del servidor
    console.error("[auditoria] no se pudo registrar la acción:", err.code || err.message);
    if (cliente !== pool) throw err; // dentro de una transacción, la operación completa se revierte
  }
}

// Alerta de seguridad (acceso denegado, login fallido, bloqueo de cuenta, token revocado reutilizado...)
const registrarAlerta = (datos, cliente) => registrarAuditoria({ ...datos, nivel: NIVEL.ALERTA }, cliente);

module.exports = { NIVEL, registrarAuditoria, registrarAlerta };
