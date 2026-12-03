// Gestión de usuarios del sistema (RF-2.6 a RF-2.8, RB-2, NFR-SEG-4).
// v2.0: se eliminó la lógica heredada de "empresas" (otro caso) y el control de acceso se resuelve
// con la matriz de permisos. Las contraseñas se guardan con bcrypt y la eliminación es lógica.
const express = require("express");
const { pool } = require("../db");
const validate = require("../middleware/validate");
const { validarIds } = require("../middleware/validarId");
const { ruta, ErrorHttp } = require("../middleware/errores");
const { autenticar, autorizar, esAdmin } = require("../middleware/auth");
const { createUserSchema, updateUserSchema } = require("../validations/users");
const contrasenas = require("../seguridad/contrasenas");
const { revocarSesionesDeUsuario } = require("../seguridad/sesiones");
const { registrarAuditoria, registrarAlerta } = require("../auditoria");

const router = express.Router();
validarIds(router, "id");
router.use(autenticar);

const SELECT_USUARIO = `
  SELECT u.id, u.nombre_usuario, u.correo, u.created_at,
         EXISTS (SELECT 1 FROM intentos_login il WHERE il.usuario_id = u.id AND il.bloqueado_hasta > NOW()) AS bloqueado,
         r.id AS rol_id, r.nombre AS rol_nombre, r.nombre AS rol
    FROM usuarios u
    LEFT JOIN LATERAL (
      SELECT ro.id, ro.nombre FROM usuario_roles ur JOIN roles ro ON ro.id = ur.rol_id
       WHERE ur.usuario_id = u.id ORDER BY ro.id LIMIT 1
    ) r ON TRUE
   WHERE u.eliminado_en IS NULL`;

async function existeRol(rolId, cliente = pool) {
  const { rows } = await cliente.query("SELECT nombre FROM roles WHERE id = $1", [rolId]);
  if (rows.length === 0) throw new ErrorHttp(400, "Rol inválido", "El rol indicado no existe");
  return rows[0].nombre;
}

async function cantidadAdmins(cliente = pool) {
  const { rows } = await cliente.query(
    `SELECT COUNT(DISTINCT u.id)::int AS n FROM usuarios u
       JOIN usuario_roles ur ON ur.usuario_id = u.id JOIN roles r ON r.id = ur.rol_id
      WHERE r.nombre = 'admin' AND u.eliminado_en IS NULL`
  );
  return rows[0].n;
}

async function rolesDe(usuarioId, cliente = pool) {
  const { rows } = await cliente.query("SELECT r.nombre FROM usuario_roles ur JOIN roles r ON r.id = ur.rol_id WHERE ur.usuario_id = $1", [usuarioId]);
  return rows.map((r) => r.nombre);
}

router.get(
  "/",
  autorizar("USUARIOS_LISTAR"),
  ruta(async (req, res) => {
    const { rows } = await pool.query(`${SELECT_USUARIO} ORDER BY u.id DESC`);
    res.json(rows);
  })
);

router.post(
  "/",
  autorizar("USUARIOS_CREAR"),
  validate(createUserSchema),
  ruta(async (req, res) => {
    const { nombre_usuario, contrasena_hash, correo, rol_id } = req.body;
    const nombreRol = await existeRol(rol_id);
    const duplicado = await pool.query(
      "SELECT 1 FROM usuarios WHERE (lower(nombre_usuario) = lower($1) OR lower(correo) = lower($2)) AND eliminado_en IS NULL",
      [nombre_usuario, correo]
    );
    if (duplicado.rows.length > 0) throw new ErrorHttp(409, "Usuario o correo duplicado", "El nombre de usuario o el correo electrónico ya están en uso");

    const hash = await contrasenas.hashear(contrasena_hash);
    const cliente = await pool.connect();
    try {
      await cliente.query("BEGIN");
      const { rows } = await cliente.query(
        "INSERT INTO usuarios (nombre_usuario, contrasena, correo) VALUES ($1, $2, $3) RETURNING id, nombre_usuario, correo, created_at",
        [nombre_usuario, hash, correo]
      );
      await cliente.query("INSERT INTO usuario_roles (usuario_id, rol_id) VALUES ($1, $2)", [rows[0].id, rol_id]);
      await registrarAuditoria({ usuarioId: req.usuario.id, accion: `USUARIOS_CREAR: creó usuario ID ${rows[0].id} (${nombre_usuario}) con rol ${nombreRol}`, req }, cliente);
      await cliente.query("COMMIT");
      res.status(201).json({ ...rows[0], rol_id, rol_nombre: nombreRol });
    } catch (err) {
      await cliente.query("ROLLBACK");
      throw err;
    } finally {
      cliente.release();
    }
  })
);

// Ver un usuario: el administrador ve cualquiera; los demás, solo su propia cuenta
router.get(
  "/:id",
  ruta(async (req, res) => {
    const id = Number(req.params.id);
    if (!esAdmin(req.usuario) && req.usuario.id !== id) {
      await registrarAlerta({ usuarioId: req.usuario.id, accion: `ACCESO_DENEGADO: ver usuario ID ${id}`, req });
      throw new ErrorHttp(403, "Acceso denegado", "Solo puede ver los datos de su propia cuenta");
    }
    const { rows } = await pool.query(`${SELECT_USUARIO} AND u.id = $1`, [id]);
    if (rows.length === 0) throw new ErrorHttp(404, "No encontrado", "El usuario no existe");
    res.json({ ...rows[0], es_unico_administrador: rows[0].rol_nombre === "admin" && (await cantidadAdmins()) === 1 });
  })
);

// Editar un usuario.
// - Administrador: puede editar cualquier cuenta y asignar roles, salvo cambiar su propio rol o
//   dejar el sistema sin administradores.
// - Médico y paciente: solo su propia cuenta (correo, nombre de usuario y contraseña) y NUNCA su rol (INC-23).
router.put(
  "/:id",
  validate(updateUserSchema),
  ruta(async (req, res) => {
    const id = Number(req.params.id);
    const admin = esAdmin(req.usuario);
    const { nombre_usuario, contrasena_hash, correo, rol_id } = req.body;

    if (!admin && req.usuario.id !== id) {
      await registrarAlerta({ usuarioId: req.usuario.id, accion: `ACCESO_DENEGADO: editar usuario ID ${id}`, req });
      throw new ErrorHttp(403, "Acceso denegado", "Solo los administradores pueden editar otras cuentas");
    }
    if (rol_id !== undefined && !admin) {
      await registrarAlerta({ usuarioId: req.usuario.id, accion: `ESCALAMIENTO_PRIVILEGIOS: intentó cambiar el rol del usuario ID ${id} a ${rol_id}`, req });
      throw new ErrorHttp(403, "Acceso denegado", "No tiene permisos para cambiar roles");
    }

    const actual = await pool.query("SELECT id, nombre_usuario, correo FROM usuarios WHERE id = $1 AND eliminado_en IS NULL", [id]);
    if (actual.rows.length === 0) throw new ErrorHttp(404, "No encontrado", "El usuario no existe");

    let nombreRolNuevo = null;
    if (rol_id !== undefined) {
      nombreRolNuevo = await existeRol(rol_id);
      const rolesActuales = await rolesDe(id);
      const cambiaRol = !(rolesActuales.length === 1 && rolesActuales[0] === nombreRolNuevo);
      if (cambiaRol && req.usuario.id === id) throw new ErrorHttp(400, "No se puede cambiar el rol", "No puede cambiar su propio rol");
      if (cambiaRol && rolesActuales.includes("admin") && nombreRolNuevo !== "admin" && (await cantidadAdmins()) <= 1) {
        throw new ErrorHttp(400, "No se puede cambiar el rol", "No se puede quitar el rol al único administrador del sistema");
      }
      if (!cambiaRol) nombreRolNuevo = null;
    }

    if (nombre_usuario !== undefined || correo !== undefined) {
      const dup = await pool.query(
        "SELECT 1 FROM usuarios WHERE id <> $1 AND eliminado_en IS NULL AND (lower(nombre_usuario) = lower($2) OR lower(correo) = lower($3))",
        [id, nombre_usuario ?? "", correo ?? ""]
      );
      if (dup.rows.length > 0) throw new ErrorHttp(409, "Usuario o correo duplicado", "El nombre de usuario o el correo electrónico ya están en uso");
    }

    const cliente = await pool.connect();
    try {
      await cliente.query("BEGIN");
      const sets = [];
      const valores = [];
      const asignar = (columna, valor) => {
        valores.push(valor);
        sets.push(`${columna} = $${valores.length}`);
      };
      // Solo se actualiza (y se audita) lo que realmente cambió
      const cambiaNombre = nombre_usuario !== undefined && nombre_usuario !== actual.rows[0].nombre_usuario;
      const cambiaCorreo = correo !== undefined && correo !== actual.rows[0].correo;
      if (cambiaNombre) asignar("nombre_usuario", nombre_usuario);
      if (cambiaCorreo) asignar("correo", correo);
      if (contrasena_hash !== undefined) asignar("contrasena", await contrasenas.hashear(contrasena_hash));
      if (sets.length > 0) {
        valores.push(id);
        await cliente.query(`UPDATE usuarios SET ${sets.join(", ")} WHERE id = $${valores.length}`, valores);
      }
      if (nombreRolNuevo) {
        await cliente.query("DELETE FROM usuario_roles WHERE usuario_id = $1", [id]);
        await cliente.query("INSERT INTO usuario_roles (usuario_id, rol_id) VALUES ($1, $2)", [id, rol_id]);
      }
      // Un cambio de rol o de contraseña cierra las sesiones abiertas de esa cuenta (salvo la actual)
      if (nombreRolNuevo || contrasena_hash !== undefined) {
        await cliente.query("UPDATE sesiones SET revocada_en = NOW() WHERE usuario_id = $1 AND revocada_en IS NULL AND id <> $2", [id, req.usuario.sesionId]);
      }
      const detalle = [
        cambiaNombre && "nombre de usuario",
        cambiaCorreo && "correo",
        contrasena_hash !== undefined && "contraseña",
        nombreRolNuevo && `rol a ${nombreRolNuevo}`,
      ].filter(Boolean);
      await registrarAuditoria({ usuarioId: req.usuario.id, accion: `USUARIOS_ACTUALIZAR: actualizó usuario ID ${id} (${actual.rows[0].nombre_usuario}): ${detalle.join(", ") || "sin cambios"}`, req }, cliente);
      await cliente.query("COMMIT");
    } catch (err) {
      await cliente.query("ROLLBACK");
      throw err;
    } finally {
      cliente.release();
    }

    const { rows } = await pool.query(`${SELECT_USUARIO} AND u.id = $1`, [id]);
    res.json(rows[0]);
  })
);

// Eliminar un usuario: eliminación lógica, auditada y con revocación de sus sesiones (INC-06, INC-13)
router.delete(
  "/:id",
  autorizar("USUARIOS_ELIMINAR"),
  ruta(async (req, res) => {
    const id = Number(req.params.id);
    if (id === req.usuario.id) throw new ErrorHttp(400, "Operación no permitida", "No puede eliminar su propia cuenta");

    const cliente = await pool.connect();
    try {
      await cliente.query("BEGIN");
      const { rows } = await cliente.query("SELECT id, nombre_usuario FROM usuarios WHERE id = $1 AND eliminado_en IS NULL FOR UPDATE", [id]);
      if (rows.length === 0) throw new ErrorHttp(404, "No encontrado", "El usuario no existe");
      if ((await rolesDe(id, cliente)).includes("admin") && (await cantidadAdmins(cliente)) <= 1) {
        throw new ErrorHttp(400, "Operación no permitida", "No se puede eliminar al único administrador del sistema");
      }
      await cliente.query("UPDATE usuarios SET eliminado_en = NOW() WHERE id = $1", [id]);
      await cliente.query("UPDATE pacientes SET usuario_id = NULL WHERE usuario_id = $1", [id]);
      await revocarSesionesDeUsuario(id, cliente);
      await registrarAuditoria({ usuarioId: req.usuario.id, accion: `USUARIOS_ELIMINAR: eliminó (lógicamente) usuario ID ${id} (${rows[0].nombre_usuario})`, req }, cliente);
      await cliente.query("COMMIT");
      res.json({ deleted: true });
    } catch (err) {
      await cliente.query("ROLLBACK");
      throw err;
    } finally {
      cliente.release();
    }
  })
);

module.exports = router;
