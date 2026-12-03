// CP-43 · Migraciones versionadas, migración de datos y robustez ante entradas y fallas inesperadas
// (NFR-DIS-2, NFR-SEG-5, NFR-SEG-6). Herramienta: Jest + Supertest + PostgreSQL real.
const { pool } = require("../../src/db");
const { migrar, migrarDocumentosLegados } = require("../../src/migrar");
const { manejadorErrores, ErrorHttp } = require("../../src/middleware/errores");
const { registrarAuditoria } = require("../../src/auditoria");
const { app, request, auth, PDF, sufijo, iniciarSesionComo, crearPaciente, crearExamen, descargar, crearUsuario } = require("../apoyo");

let tokenMedico, tokenAdmin;
beforeAll(async () => {
  tokenMedico = await iniciarSesionComo("medico");
  tokenAdmin = await iniciarSesionComo("admin");
});
afterAll(() => pool.end());

function respuestaFalsa() {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
}

describe("CP-43 · Migraciones versionadas — corregido v2.0 (INC-34)", () => {
  test("CP-43 V01 · Volver a ejecutar las migraciones no cambia nada (son idempotentes)", async () => {
    const antes = (await pool.query("SELECT version, sha256 FROM schema_migraciones ORDER BY version")).rows;
    await migrar({ silencioso: true });
    const despues = (await pool.query("SELECT version, sha256 FROM schema_migraciones ORDER BY version")).rows;
    expect(despues).toEqual(antes);
  });

  test("CP-43 V02 · Si una migración ya aplicada fue modificada, la API se niega a arrancar", async () => {
    const { rows } = await pool.query("SELECT version, sha256 FROM schema_migraciones ORDER BY version LIMIT 1");
    await pool.query("UPDATE schema_migraciones SET sha256 = 'alterado' WHERE version = $1", [rows[0].version]);
    try {
      await expect(migrar({ silencioso: true })).rejects.toThrow(/fue modificada/);
    } finally {
      await pool.query("UPDATE schema_migraciones SET sha256 = $2 WHERE version = $1", [rows[0].version, rows[0].sha256]);
    }
  });

  test("CP-43 V03 · Los documentos guardados por v1 en la BD (bytea) se migran cifrados al storage interno", async () => {
    const paciente = await crearPaciente(tokenMedico);
    const examen = await crearExamen(tokenMedico, paciente.id, 1);
    const { rows } = await pool.query(
      "INSERT INTO documentos_examen (examen_medico_id, paciente_id, documento, nombre_archivo) VALUES ($1, $2, $3, 'legado_v1.pdf') RETURNING id",
      [examen.id, paciente.id, PDF]
    );
    const cliente = await pool.connect();
    try {
      expect(await migrarDocumentosLegados(cliente)).toBeGreaterThanOrEqual(1);
    } finally {
      cliente.release();
    }
    const fila = (await pool.query("SELECT documento, ruta_archivo, tipo_mime FROM documentos_examen WHERE id = $1", [rows[0].id])).rows[0];
    expect(fila.documento).toBeNull();
    expect(fila.ruta_archivo).toMatch(/\.bin$/);
    expect(fila.tipo_mime).toBe("application/pdf");
    const res = await descargar(tokenMedico, rows[0].id);
    expect(res.status).toBe(200);
    expect(Buffer.compare(res.body, PDF)).toBe(0);
  });
});

describe("CP-43 · Robustez ante entradas inválidas y fallas inesperadas (sin errores 500 ni detalles internos)", () => {
  test("CP-43 V04 · Un cuerpo JSON mal formado responde 400", async () => {
    const res = await request(app).post("/autenticacion/login").set("Content-Type", "application/json").send('{"nombre_usuario": "medico",');
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Solicitud inválida");
  });

  test("CP-43 V05 · Un cuerpo JSON de más de 100 KB responde 413", async () => {
    const res = await request(app).post("/autenticacion/login").send({ nombre_usuario: "x".repeat(120 * 1024), password: "y" });
    expect(res.status).toBe(413);
  });

  test.each([
    ["23505 (duplicado)", "23505", 409],
    ["23503 (referencia inexistente)", "23503", 400],
    ["22P02 (formato inválido)", "22P02", 400],
    ["23514 (valor no permitido)", "23514", 400],
  ])("CP-43 V · El error de PostgreSQL %s se traduce a %s sin mensaje interno", (_n, code, status) => {
    const res = respuestaFalsa();
    const err = Object.assign(new Error('duplicate key value violates unique constraint "pacientes_rut_activo"'), { code });
    manejadorErrores(err, { method: "POST", originalUrl: "/pacientes" }, res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(status);
    expect(JSON.stringify(res.json.mock.calls[0][0])).not.toMatch(/constraint|pacientes_rut/);
  });

  test("CP-43 V10 · Un ErrorHttp responde su estado y mensaje controlados", () => {
    const res = respuestaFalsa();
    manejadorErrores(new ErrorHttp(418, "Prueba", "Mensaje controlado", { extra: 1 }), {}, res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(418);
    expect(res.json).toHaveBeenCalledWith({ error: "Prueba", glosa: "Mensaje controlado", extra: 1 });
  });

  test("CP-43 V11 · El log de un error inesperado sanea la URL (sin saltos de línea inyectados, CWE-117)", () => {
    const espia = jest.spyOn(console, "error").mockImplementation(() => {});
    manejadorErrores(new Error("falla"), { method: "GET", originalUrl: "/x\n[error] registro falso" }, respuestaFalsa(), jest.fn());
    const argumentos = espia.mock.calls[0];
    espia.mockRestore();
    expect(argumentos[0]).toBe("[error %s] %s %s:"); // formato fijo
    expect(argumentos[3]).not.toContain("\n"); // la ruta llega saneada
  });

  test("CP-43 V12 · Si la auditoría falla fuera de una transacción, la operación no se interrumpe (queda en el log)", async () => {
    const espia = jest.spyOn(console, "error").mockImplementation(() => {});
    const consulta = jest.spyOn(pool, "query").mockRejectedValueOnce(Object.assign(new Error("sin conexión"), { code: "ECONNRESET" }));
    await expect(registrarAuditoria({ usuarioId: 1, accion: "PRUEBA" })).resolves.toBeUndefined();
    consulta.mockRestore();
    expect(espia).toHaveBeenCalled();
    espia.mockRestore();
  });

  test("CP-43 V13 · Dentro de una transacción, una falla de auditoría revierte la operación completa", async () => {
    const cliente = { query: jest.fn().mockRejectedValue(new Error("sin conexión")) };
    const espia = jest.spyOn(console, "error").mockImplementation(() => {});
    await expect(registrarAuditoria({ usuarioId: 1, accion: "PRUEBA" }, cliente)).rejects.toThrow("sin conexión");
    espia.mockRestore();
  });

  test("CP-43 V14 · Los documentos enviados en un campo distinto de 'documentos' se rechazan con 400", async () => {
    const examen = await crearExamen(tokenMedico, 1, 1);
    const res = await request(app).post("/documentos").set(auth(tokenMedico)).field("examen_medico_id", String(examen.id)).attach("archivo", PDF, { filename: "x.pdf" });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Campo inesperado");
  });

  test("CP-43 V15 · Una ruta inexistente responde 404 con el formato estándar", async () => {
    const res = await request(app).get("/no-existe");
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ error: "No encontrado" });
  });
});

describe("CP-43 · Estado del servicio y catálogos", () => {
  test("CP-43 V16 · /salud responde 200 cuando la API está conectada a la base de datos (healthcheck, INC-41)", async () => {
    expect((await request(app).get("/salud")).body).toEqual({ estado: "ok" });
    expect((await request(app).get("/")).body.version).toBe("2.0.0");
  });

  test("CP-43 V17 · /salud responde 503 si la base de datos no está disponible", async () => {
    const consulta = jest.spyOn(pool, "query").mockRejectedValueOnce(new Error("sin conexión"));
    const res = await request(app).get("/salud");
    consulta.mockRestore();
    expect(res.status).toBe(503);
  });

  test("CP-43 V18 · Catálogos: rol y tipo de examen por ID (200) e inexistentes (404)", async () => {
    expect((await request(app).get("/roles/2").set(auth(tokenAdmin))).body.nombre).toBe("medico");
    expect((await request(app).get("/roles/999").set(auth(tokenAdmin))).status).toBe(404);
    expect((await request(app).get("/tipo-examen/1").set(auth(tokenMedico))).body.nombre).toBe("Hemograma completo");
    expect((await request(app).get("/tipo-examen/99999").set(auth(tokenMedico))).status).toBe(404);
  });

  test("CP-43 V19 · Un paciente sin ficha clínica vinculada recibe 404 al listar sus exámenes", async () => {
    const id = sufijo();
    await request(app).post("/autenticacion/registro").send({ nombre_usuario: `sinficha_${id}`, password: "Sin-Ficha-2026!", correo: `sinficha_${id}@correo.cl`, acepta_privacidad: true });
    const t = (await request(app).post("/autenticacion/login").send({ nombre_usuario: `sinficha_${id}`, password: "Sin-Ficha-2026!" })).body.token;
    expect((await request(app).get("/examenes").set(auth(t))).status).toBe(404);
  });

  test("CP-43 V20 · No se puede crear un usuario con un nombre o correo ya usado, ni con un rol inexistente", async () => {
    const usuario = await crearUsuario(tokenAdmin, 3);
    const dup = await request(app).post("/usuarios").set(auth(tokenAdmin)).send({ nombre_usuario: usuario.nombre_usuario, contrasena_hash: "Duplicado-2026!", correo: `otro_${sufijo()}@correo.cl`, rol_id: 3 });
    expect(dup.status).toBe(409);
    const rol = await request(app).post("/usuarios").set(auth(tokenAdmin)).send({ nombre_usuario: `rol_${sufijo()}`, contrasena_hash: "Rol-Inexistente-2026!", correo: `rol_${sufijo()}@correo.cl`, rol_id: 99 });
    expect(rol.status).toBe(400);
    expect((await request(app).put(`/usuarios/${usuario.id}`).set(auth(tokenAdmin)).send({ correo: "admin@cuidarteplus.com" })).status).toBe(409);
    expect((await request(app).delete("/usuarios/999999").set(auth(tokenAdmin))).status).toBe(404);
  });
});
