// Autenticación y sesión (RF-1.1, RF-1.2, RF-2.1, NFR-SEG-2, NFR-SEG-9).
const express = require("express");
const rateLimit = require("express-rate-limit");
const config = require("../config");
const { pool } = require("../db");
const validate = require("../middleware/validate");
const { ruta, ErrorHttp } = require("../middleware/errores");
const { autenticar } = require("../middleware/auth");
const { loginSchema, registerSchema, refreshSchema } = require("../validations/auth");
const { normalizeRut } = require("../utils/rut");
const contrasenas = require("../seguridad/contrasenas");
const sesiones = require("../seguridad/sesiones");
const { registrarAuditoria, registrarAlerta } = require("../auditoria");

const router = express.Router();

// IP de origen (con TRUST_PROXY, la IP real del cliente detrás de Nginx)
const ipOrigen = (req) => req.ip || req.socket?.remoteAddress || "desconocida";

// Limitación por IP de los intentos FALLIDOS de inicio de sesión (fuerza bruta distribuida en cuentas, CWE-307)
const limiteLogin = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.limites.loginFallidosPorVentana,
  skipSuccessfulRequests: true,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Demasiados intentos", glosa: "Se registraron demasiados intentos fallidos desde su conexión. Espere 15 minutos e inténtelo nuevamente." },
});

const CREDENCIALES_INVALIDAS = new ErrorHttp(
  401,
  "Credenciales inválidas",
  "El nombre de usuario o la contraseña no son correctos. Revise que no tenga activadas las mayúsculas e inténtelo nuevamente. Si olvidó su contraseña, use la opción «¿Olvidó su contraseña?»."
);

router.post(
  "/login",
  limiteLogin,
  validate(loginSchema),
  ruta(async (req, res) => {
    const { nombre_usuario, password } = req.body;
    const { rows } = await pool.query(
      `SELECT u.id, u.nombre_usuario, u.contrasena, il.bloqueado_hasta
         FROM usuarios u
         LEFT JOIN intentos_login il ON il.usuario_id = u.id AND il.ip = $2
        WHERE lower(u.nombre_usuario) = lower($1) AND u.eliminado_en IS NULL`,
      [nombre_usuario, ipOrigen(req)]
    );
    const usuario = rows[0];

    if (!usuario) {
      await contrasenas.verificar(password, contrasenas.HASH_FICTICIO); // mismo tiempo de respuesta que un usuario real
      await registrarAlerta({ accion: `LOGIN_FALLIDO: usuario inexistente "${String(nombre_usuario).slice(0, 50)}"`, req });
      throw CREDENCIALES_INVALIDAS;
    }

    // Cuenta bloqueada temporalmente para ESTA conexión por intentos fallidos (INC-31; por usuario + IP)
    if (usuario.bloqueado_hasta && new Date(usuario.bloqueado_hasta) > new Date()) {
      await registrarAlerta({ usuarioId: usuario.id, accion: "LOGIN_RECHAZADO: cuenta bloqueada temporalmente", req });
      const minutos = Math.ceil((new Date(usuario.bloqueado_hasta) - new Date()) / 60000);
      throw new ErrorHttp(
        423,
        "Cuenta bloqueada temporalmente",
        `Por su seguridad, el acceso a esta cuenta desde su conexión se bloqueó tras ${config.bloqueo.intentos} intentos fallidos. Inténtelo nuevamente en ${minutos} minuto(s) o contacte al administrador.`
      );
    }

    if (!(await contrasenas.verificar(password, usuario.contrasena))) {
      // Un bloqueo ya vencido reinicia el conteo
      const { rows: act } = await pool.query(
        `INSERT INTO intentos_login AS il (usuario_id, ip, intentos) VALUES ($1, $2, 1)
         ON CONFLICT (usuario_id, ip) DO UPDATE
            SET intentos = CASE WHEN il.bloqueado_hasta IS NOT NULL AND il.bloqueado_hasta <= NOW() THEN 1 ELSE il.intentos + 1 END,
                bloqueado_hasta = CASE WHEN il.bloqueado_hasta IS NOT NULL AND il.bloqueado_hasta <= NOW() THEN NULL ELSE il.bloqueado_hasta END,
                actualizado_en = NOW()
         RETURNING intentos`,
        [usuario.id, ipOrigen(req)]
      );
      const intentos = act[0].intentos;
      if (intentos >= config.bloqueo.intentos) {
        await pool.query("UPDATE intentos_login SET bloqueado_hasta = NOW() + make_interval(mins => $3) WHERE usuario_id = $1 AND ip = $2", [
          usuario.id,
          ipOrigen(req),
          config.bloqueo.minutos,
        ]);
      }
      await registrarAlerta({ usuarioId: usuario.id, accion: `LOGIN_FALLIDO: contraseña incorrecta (intento ${intentos})`, req });
      if (intentos >= config.bloqueo.intentos) {
        await registrarAlerta({ usuarioId: usuario.id, accion: `CUENTA_BLOQUEADA: ${intentos} intentos fallidos consecutivos desde la IP ${ipOrigen(req)}`, req });
      }
      throw CREDENCIALES_INVALIDAS;
    }

    await pool.query("DELETE FROM intentos_login WHERE usuario_id = $1 AND ip = $2", [usuario.id, ipOrigen(req)]);
    const tokens = await sesiones.crearSesion(usuario, req);
    await registrarAuditoria({ usuarioId: usuario.id, accion: "LOGIN: usuario inició sesión", req });
    res.json(tokens);
  })
);

// Renovación del token de acceso con rotación del refresh token (RF-1.2)
router.post(
  "/refresh",
  limiteLogin,
  validate(refreshSchema),
  ruta(async (req, res) => {
    const resultado = await sesiones.renovarSesion(req.body.refresh_token);
    if (!resultado) {
      await registrarAlerta({ accion: "REFRESH_RECHAZADO: refresh token inválido, revocado o reutilizado", req });
      return res.status(401).json({ error: "Sesión expirada", glosa: "Su sesión expiró. Inicie sesión nuevamente." });
    }
    res.json(resultado.tokens);
  })
);

// Cierre de sesión con revocación (RF-1.2, INC-18): el token de acceso y el refresh dejan de servir
router.post(
  "/logout",
  autenticar,
  ruta(async (req, res) => {
    await sesiones.revocarSesion(req.usuario.sesionId);
    await registrarAuditoria({ usuarioId: req.usuario.id, accion: "LOGOUT: usuario cerró sesión", req });
    res.json({ message: "Sesión cerrada correctamente" });
  })
);

// Datos de la sesión actual (roles leídos desde la base de datos)
router.get(
  "/sesion",
  autenticar,
  ruta(async (req, res) => {
    res.json({ usuarioId: req.usuario.id, nombreUsuario: req.usuario.nombreUsuario, roles: req.usuario.roles, pacienteId: req.usuario.pacienteId });
  })
);

// Registro de visitantes: quedan con rol paciente (RF-2.1). Exige consentimiento informado (INC-35).
router.post(
  "/registro",
  validate(registerSchema),
  ruta(async (req, res) => {
    const { nombre_usuario, password, correo, rut, acepta_privacidad } = req.body;
    if (acepta_privacidad !== true) {
      throw new ErrorHttp(400, "Consentimiento requerido", "Para crear su cuenta debe aceptar la Política de Privacidad y el tratamiento de sus datos de salud.");
    }
    const rutNormalizado = rut ? normalizeRut(rut) : null;

    const cliente = await pool.connect();
    try {
      await cliente.query("BEGIN");
      let paciente = null;
      if (rutNormalizado) {
        const r = await cliente.query("SELECT id, usuario_id FROM pacientes WHERE upper(rut) = $1 AND eliminado_en IS NULL FOR UPDATE", [rutNormalizado]);
        paciente = r.rows[0] || null;
        if (paciente?.usuario_id) {
          throw new ErrorHttp(409, "RUT ya registrado", "Este RUT ya tiene una cuenta de usuario asociada. Si no recuerda su contraseña, use «¿Olvidó su contraseña?».");
        }
      }

      const duplicado = await cliente.query(
        "SELECT 1 FROM usuarios WHERE (lower(nombre_usuario) = lower($1) OR lower(correo) = lower($2)) AND eliminado_en IS NULL",
        [nombre_usuario, correo]
      );
      if (duplicado.rows.length > 0) {
        throw new ErrorHttp(409, "Usuario o correo duplicado", "El nombre de usuario o el correo electrónico ya están en uso");
      }

      const hash = await contrasenas.hashear(password);
      const { rows } = await cliente.query(
        "INSERT INTO usuarios (nombre_usuario, contrasena, correo, consentimiento_en) VALUES ($1, $2, $3, NOW()) RETURNING id, nombre_usuario, correo, created_at",
        [nombre_usuario, hash, correo]
      );
      const usuario = rows[0];
      await cliente.query("INSERT INTO usuario_roles (usuario_id, rol_id) SELECT $1, id FROM roles WHERE nombre = 'paciente'", [usuario.id]);

      if (rutNormalizado) {
        if (paciente) {
          await cliente.query("UPDATE pacientes SET usuario_id = $1 WHERE id = $2", [usuario.id, paciente.id]);
        } else {
          // Ficha básica que el médico completará después
          await cliente.query(
            `INSERT INTO pacientes (rut, primer_nombre, apellido_paterno, email, fecha_nacimiento, sexo, usuario_id)
             VALUES ($1, $2, '', $3, '1900-01-01', 'O', $4)`,
            [rutNormalizado, nombre_usuario, correo, usuario.id]
          );
        }
      }

      await registrarAuditoria({ usuarioId: usuario.id, accion: "REGISTRO: nuevo usuario registrado con consentimiento informado", req }, cliente);
      await cliente.query("COMMIT");
      res.status(201).json({ message: "Usuario registrado exitosamente", usuario });
    } catch (err) {
      await cliente.query("ROLLBACK");
      throw err;
    } finally {
      cliente.release();
    }
  })
);

module.exports = router;
