// Gestión de pacientes (RF-2.2 a RF-2.5, RB-1, RB-3, NFR-USAB-4).
// v2.0: búsqueda de pacientes por RUT o nombre (RF-2.2) y exámenes anidados en la ficha del paciente
// ("se debe navegar mediante el registro de un paciente para acceder o registrar nuevos exámenes").
const express = require("express");
const { pool } = require("../db");
const validate = require("../middleware/validate");
const { validarIds } = require("../middleware/validarId");
const { ruta, ErrorHttp } = require("../middleware/errores");
const { autenticar, autorizar } = require("../middleware/auth");
const { CAMPOS_PACIENTE, pacienteSchema, updatePacienteSchema, busquedaSchema, paginacionSchema } = require("../validations/pacientes");
const { examenDePacienteSchema } = require("../validations/examenes");
const { normalizeRut, rutValido } = require("../utils/rut");
const { exigirAccesoPaciente, listarExamenesDePaciente, crearExamen } = require("../servicios/clinico");
const { registrarAuditoria } = require("../auditoria");

const router = express.Router();
validarIds(router, "id");
router.use(autenticar);

// Listado general: sin conteos (es la consulta más frecuente y la de la prueba de 200 usuarios, CP-15)
const SELECT_PACIENTE_BASE = `
  SELECT p.*, u.nombre_usuario
    FROM pacientes p
    LEFT JOIN usuarios u ON u.id = p.usuario_id AND u.eliminado_en IS NULL
   WHERE p.eliminado_en IS NULL`;

// Ficha y búsqueda: incluyen la cantidad de exámenes del paciente
const SELECT_PACIENTE = `
  SELECT p.*, u.nombre_usuario,
         (SELECT COUNT(*)::int FROM examen_medico em WHERE em.paciente_id = p.id AND em.eliminado_en IS NULL) AS examenes_count
    FROM pacientes p
    LEFT JOIN usuarios u ON u.id = p.usuario_id AND u.eliminado_en IS NULL
   WHERE p.eliminado_en IS NULL`;

// Escapa los comodines de LIKE para que la búsqueda sea literal
const literalLike = (texto) => texto.replace(/[\\%_]/g, (c) => `\\${c}`);

// Listado de pacientes (médico y administrador), paginado: ?pagina=1&por_pagina=20 (máx. 200).
// La respuesta sigue siendo un arreglo (compatibilidad) y el total viaja en la cabecera X-Total-Count.
router.get(
  "/",
  autorizar("PACIENTES_LISTAR"),
  validate(paginacionSchema, "query"),
  ruta(async (req, res) => {
    const { pagina, por_pagina } = req.query;
    // Una sola consulta: el total se calcula con una función de ventana junto a la página pedida
    const { rows } = await pool.query(
      `SELECT * FROM (${SELECT_PACIENTE_BASE.replace("SELECT p.*,", "SELECT COUNT(*) OVER()::int AS total_registros, p.*,")}) t
        ORDER BY t.id DESC LIMIT $1 OFFSET $2`,
      [por_pagina, (pagina - 1) * por_pagina]
    );
    res.set("X-Total-Count", String(rows[0]?.total_registros ?? 0));
    res.set("X-Pagina", String(pagina));
    res.json(rows.map(({ total_registros, ...paciente }) => paciente));
  })
);

// RF-2.2 · Buscar pacientes por RUT (con o sin puntos) o por nombre y apellidos
router.get(
  "/buscar",
  autorizar("PACIENTES_BUSCAR"),
  validate(busquedaSchema, "query"),
  ruta(async (req, res) => {
    const q = req.query.q;
    let rows;
    if (/^[\d.]+-?[\dkK]?$/.test(q.replace(/\s/g, "")) && /\d{4,}/.test(q.replace(/\./g, ""))) {
      // Búsqueda por RUT: exacta si el RUT es válido, por prefijo del número si está incompleto
      const rut = normalizeRut(q);
      const numero = rut.split("-")[0];
      ({ rows } = await pool.query(
        `${SELECT_PACIENTE} AND (upper(p.rut) = $1 OR split_part(p.rut, '-', 1) LIKE $2) ORDER BY p.apellido_paterno, p.primer_nombre LIMIT 50`,
        [rutValido(q) ? rut : "", `${literalLike(numero)}%`]
      ));
    } else {
      const patron = `%${literalLike(q.toLowerCase())}%`;
      ({ rows } = await pool.query(
        `${SELECT_PACIENTE} AND lower(p.primer_nombre || ' ' || p.apellido_paterno || ' ' || coalesce(p.apellido_materno, '')) LIKE $1
          ORDER BY p.apellido_paterno, p.primer_nombre LIMIT 50`,
        [patron]
      ));
    }
    res.json({ total: rows.length, registrado: rows.length > 0, resultados: rows });
  })
);

// Buscar por RUT exacto (se mantiene por compatibilidad con la versión anterior del frontend)
router.get(
  "/buscar/rut/:rut",
  autorizar("PACIENTES_BUSCAR"),
  ruta(async (req, res) => {
    const rut = normalizeRut(String(req.params.rut).slice(0, 15));
    const { rows } = await pool.query(`${SELECT_PACIENTE} AND upper(p.rut) = $1`, [rut]);
    if (rows.length === 0) throw new ErrorHttp(404, "No encontrado", "No hay un paciente registrado con ese RUT");
    res.json(rows[0]);
  })
);

router.post(
  "/",
  autorizar("PACIENTES_CREAR"),
  validate(pacienteSchema),
  ruta(async (req, res) => {
    const datos = { ...req.body, rut: normalizeRut(req.body.rut) };
    const existe = await pool.query("SELECT 1 FROM pacientes WHERE upper(rut) = $1 AND eliminado_en IS NULL", [datos.rut]);
    if (existe.rows.length > 0) throw new ErrorHttp(409, "Paciente ya registrado", "Ya existe un paciente registrado con ese RUT");

    const columnas = CAMPOS_PACIENTE.filter((c) => datos[c] !== undefined);
    const { rows } = await pool.query(
      `INSERT INTO pacientes (${columnas.join(", ")}) VALUES (${columnas.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING *`,
      columnas.map((c) => datos[c])
    );
    await registrarAuditoria({ usuarioId: req.usuario.id, accion: `PACIENTES_CREAR: creó paciente ID ${rows[0].id}`, req });
    res.status(201).json(rows[0]);
  })
);

// Ver ficha: médico y administrador cualquiera; el paciente solo la propia
router.get(
  "/:id",
  autorizar("PACIENTES_VER"),
  ruta(async (req, res) => {
    await exigirAccesoPaciente(req, req.params.id);
    const { rows } = await pool.query(`${SELECT_PACIENTE} AND p.id = $1`, [req.params.id]);
    res.json(rows[0]);
  })
);

// Editar ficha: solo médico y administrador. El paciente tiene solo lectura (RB-1, corrige INC-25)
router.put(
  "/:id",
  autorizar("PACIENTES_EDITAR"),
  validate(updatePacienteSchema),
  ruta(async (req, res) => {
    const datos = { ...req.body };
    if (datos.rut !== undefined) {
      datos.rut = normalizeRut(datos.rut);
      const dup = await pool.query("SELECT 1 FROM pacientes WHERE upper(rut) = $1 AND id <> $2 AND eliminado_en IS NULL", [datos.rut, req.params.id]);
      if (dup.rows.length > 0) throw new ErrorHttp(409, "RUT duplicado", "Ya existe otro paciente registrado con ese RUT");
    }
    const columnas = CAMPOS_PACIENTE.filter((c) => datos[c] !== undefined);
    if (columnas.length === 0) throw new ErrorHttp(400, "Error de validación", "Debe proporcionar al menos un campo para actualizar");

    const valores = columnas.map((c) => datos[c]);
    valores.push(req.params.id);
    const { rows } = await pool.query(
      `UPDATE pacientes SET ${columnas.map((c, i) => `${c} = $${i + 1}`).join(", ")} WHERE id = $${valores.length} AND eliminado_en IS NULL RETURNING *`,
      valores
    );
    if (rows.length === 0) throw new ErrorHttp(404, "No encontrado", "El paciente no existe");
    await registrarAuditoria({ usuarioId: req.usuario.id, accion: `PACIENTES_ACTUALIZAR: actualizó paciente ID ${req.params.id} (${columnas.join(", ")})`, req });
    res.json(rows[0]);
  })
);

// Eliminar paciente: solo administrador, eliminación lógica (se conserva el historial clínico)
router.delete(
  "/:id",
  autorizar("PACIENTES_ELIMINAR"),
  ruta(async (req, res) => {
    const { rows } = await pool.query("UPDATE pacientes SET eliminado_en = NOW() WHERE id = $1 AND eliminado_en IS NULL RETURNING id", [req.params.id]);
    if (rows.length === 0) throw new ErrorHttp(404, "No encontrado", "El paciente no existe");
    await registrarAuditoria({ usuarioId: req.usuario.id, accion: `PACIENTES_ELIMINAR: eliminó (lógicamente) paciente ID ${req.params.id}`, req });
    res.json({ deleted: true });
  })
);

// ---------------------------------------------------------------------------------------------
// Exámenes de un paciente (NFR-USAB-4): primero se accede al paciente y luego a sus exámenes
// ---------------------------------------------------------------------------------------------
router.get(
  "/:id/examenes",
  autorizar("EXAMENES_VER"),
  ruta(async (req, res) => {
    await exigirAccesoPaciente(req, req.params.id);
    res.json(await listarExamenesDePaciente(req.params.id, { incluirDocumentos: req.query.incluir === "documentos" }));
  })
);

router.post(
  "/:id/examenes",
  autorizar("EXAMENES_CREAR"),
  validate(examenDePacienteSchema),
  ruta(async (req, res) => {
    res.status(201).json(await crearExamen(req, req.params.id, req.body));
  })
);

module.exports = router;
