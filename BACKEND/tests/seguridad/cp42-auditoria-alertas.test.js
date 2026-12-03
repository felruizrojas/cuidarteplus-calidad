// CP-42 · Auditoría de acciones críticas y alertas de seguridad, e inmutabilidad del registro (RF-5.1, NFR-SEG-6)
// Herramienta: Jest + Supertest + PostgreSQL real.
const { pool } = require("../../src/db");
const { app, request, auth, CUENTAS, iniciarSesionComo } = require("../apoyo");

let tokenAdmin, tokenPaciente, desde;
beforeAll(async () => {
  desde = (await pool.query("SELECT COALESCE(MAX(id), 0) AS m FROM auditoria")).rows[0].m;
  tokenAdmin = await iniciarSesionComo("admin");
  tokenPaciente = await iniciarSesionComo("paciente");
});
afterAll(() => pool.end());

describe("CP-42 · Alertas de seguridad", () => {
  test("CP-42 V01 · Un inicio de sesión fallido queda como alerta con la IP de origen", async () => {
    await request(app).post("/autenticacion/login").send({ nombre_usuario: CUENTAS.medico[0], password: "Incorrecta-123!" });
    await request(app).post("/autenticacion/login").send(CUENTAS.medico.reduce((o, v, i) => ({ ...o, [i ? "password" : "nombre_usuario"]: v }), {})); // reinicia el contador
    const r = await pool.query("SELECT nivel, ip FROM auditoria WHERE id > $1 AND accion LIKE 'LOGIN_FALLIDO: contraseña incorrecta%' ORDER BY id DESC LIMIT 1", [desde]);
    expect(r.rows[0].nivel).toBe("alerta");
    expect(r.rows[0].ip).toBeTruthy();
  });

  test("CP-42 V02 · Un acceso denegado (paciente → listado de usuarios) queda como alerta", async () => {
    await request(app).get("/usuarios").set(auth(tokenPaciente));
    const r = await pool.query("SELECT 1 FROM auditoria WHERE id > $1 AND nivel = 'alerta' AND accion LIKE 'ACCESO_DENEGADO: USUARIOS_LISTAR%'", [desde]);
    expect(r.rows.length).toBeGreaterThan(0);
  });

  test("CP-42 V03 · El administrador filtra la auditoría por nivel 'alerta'", async () => {
    const res = await request(app).get("/auditoria").query({ nivel: "alerta" }).set(auth(tokenAdmin));
    expect(res.status).toBe(200);
    expect(res.body.length).toBeGreaterThan(0);
    expect(res.body.every((a) => a.nivel === "alerta")).toBe(true);
  });

  test("CP-42 V04 · Un nivel de filtro inválido responde 400", async () => {
    expect((await request(app).get("/auditoria").query({ nivel: "todo" }).set(auth(tokenAdmin))).status).toBe(400);
  });

  test("CP-42 V05 · Los registros de auditoría no incluyen contraseñas ni tokens", async () => {
    const r = await pool.query("SELECT accion FROM auditoria WHERE id > $1", [desde]);
    const texto = r.rows.map((x) => x.accion).join("\n");
    expect(texto).not.toContain(CUENTAS.medico[1]);
    expect(texto).not.toContain("Incorrecta-123!");
    expect(texto).not.toMatch(/eyJhbGci/);
  });
});

describe("CP-42 · Inmutabilidad del registro de auditoría", () => {
  test("CP-42 V06 · Un UPDATE directo sobre la auditoría es rechazado por la base de datos", async () => {
    await expect(pool.query("UPDATE auditoria SET accion = 'alterado' WHERE id = (SELECT MAX(id) FROM auditoria)")).rejects.toThrow(/no se pueden modificar/);
  });

  test("CP-42 V07 · Un DELETE directo sobre la auditoría es rechazado por la base de datos", async () => {
    await expect(pool.query("DELETE FROM auditoria WHERE id = (SELECT MAX(id) FROM auditoria)")).rejects.toThrow(/no se pueden modificar/);
  });
});
