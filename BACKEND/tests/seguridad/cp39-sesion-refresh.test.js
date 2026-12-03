// CP-39 · Refresh token con rotación y revocación de sesiones (RF-1.2, NFR-SEG-9; corrige INC-18)
// Herramienta: Jest + Supertest + PostgreSQL real.
const { pool } = require("../../src/db");
const { app, request, auth, CUENTAS, registrarPacienteConCuenta } = require("../apoyo");

const login = (usuario, clave) => request(app).post("/autenticacion/login").send({ nombre_usuario: usuario, password: clave });
const refrescar = (refresh_token) => request(app).post("/autenticacion/refresh").send({ refresh_token });
const decodificar = (t) => JSON.parse(Buffer.from(t.split(".")[1], "base64url").toString());

afterAll(() => pool.end());

describe("CP-39 · Emisión de tokens", () => {
  test("CP-39 V01 · El login entrega token de acceso (15 min) y refresh token", async () => {
    const res = await login(...CUENTAS.medico);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ token_type: "Bearer", expires_in: 900 });
    expect(res.body.refresh_token.length).toBeGreaterThanOrEqual(40);
    const { iat, exp, jti } = decodificar(res.body.token);
    expect(exp - iat).toBe(900);
    expect(jti).toMatch(/^[0-9a-f-]{36}$/); // identificador de la sesión
  });

  test("CP-39 V02 · En la base de datos solo se guarda el hash del refresh token, nunca el token", async () => {
    const res = await login(...CUENTAS.medico);
    const fila = await pool.query("SELECT refresh_hash FROM sesiones WHERE id = $1", [decodificar(res.body.token).jti]);
    expect(fila.rows[0].refresh_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(fila.rows[0].refresh_hash).not.toBe(res.body.refresh_token);
  });
});

describe("CP-39 · Rotación del refresh token", () => {
  test("CP-39 V03 · El refresh entrega un token de acceso nuevo y un refresh nuevo", async () => {
    const inicial = (await login(...CUENTAS.medico)).body;
    const res = await refrescar(inicial.refresh_token);
    expect(res.status).toBe(200);
    expect(res.body.refresh_token).not.toBe(inicial.refresh_token);
    expect((await request(app).get("/pacientes").set(auth(res.body.token))).status).toBe(200);
  });

  test("CP-39 V04 · Un refresh token ya usado no se puede reutilizar (401) y queda una alerta", async () => {
    const inicial = (await login(...CUENTAS.medico)).body;
    await refrescar(inicial.refresh_token);
    const reutilizado = await refrescar(inicial.refresh_token);
    expect(reutilizado.status).toBe(401);
    const alerta = await pool.query("SELECT 1 FROM auditoria WHERE nivel = 'alerta' AND accion LIKE 'REFRESH_RECHAZADO%' ORDER BY id DESC LIMIT 1");
    expect(alerta.rows).toHaveLength(1);
  });

  test.each([["vacío", ""], ["inventado", "x".repeat(43)], ["ausente", undefined]])("CP-39 V · Un refresh token %s se rechaza (400/401)", async (_n, valor) => {
    const res = await request(app).post("/autenticacion/refresh").send(valor === undefined ? {} : { refresh_token: valor });
    expect([400, 401]).toContain(res.status);
  });
});

describe("CP-39 · Revocación", () => {
  test("CP-39 V08 · Tras el logout, el token de acceso y el refresh token dejan de servir (401)", async () => {
    const sesion = (await login(...CUENTAS.medico)).body;
    expect((await request(app).post("/autenticacion/logout").set(auth(sesion.token))).status).toBe(200);
    expect((await request(app).get("/pacientes").set(auth(sesion.token))).status).toBe(401);
    expect((await refrescar(sesion.refresh_token)).status).toBe(401);
  });

  test("CP-39 V09 · El logout de una sesión no cierra las demás sesiones del mismo usuario", async () => {
    const a = (await login(...CUENTAS.medico)).body;
    const b = (await login(...CUENTAS.medico)).body;
    await request(app).post("/autenticacion/logout").set(auth(a.token));
    expect((await request(app).get("/pacientes").set(auth(b.token))).status).toBe(200);
  });

  test("CP-39 V10 · Al eliminar un usuario se revocan todas sus sesiones (401 inmediato)", async () => {
    const cuenta = await registrarPacienteConCuenta();
    const admin = (await login(...CUENTAS.admin)).body.token;
    const yo = await request(app).get("/autenticacion/sesion").set(auth(cuenta.token));
    await request(app).delete(`/usuarios/${yo.body.usuarioId}`).set(auth(admin));
    expect((await request(app).get(`/pacientes/${yo.body.pacienteId}`).set(auth(cuenta.token))).status).toBe(401);
    expect((await login(cuenta.nombre_usuario, cuenta.password)).status).toBe(401);
  });

  test("CP-39 V11 · Usar el token de una sesión cerrada queda registrado como alerta de seguridad", async () => {
    const sesion = (await login(...CUENTAS.medico)).body;
    await request(app).post("/autenticacion/logout").set(auth(sesion.token));
    await request(app).get("/pacientes").set(auth(sesion.token));
    const alerta = await pool.query("SELECT 1 FROM auditoria WHERE nivel = 'alerta' AND accion LIKE 'SESION_REVOCADA_REUTILIZADA%' ORDER BY id DESC LIMIT 1");
    expect(alerta.rows).toHaveLength(1);
  });
});
