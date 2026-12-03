// CP-23 · Gestión segura de logs y mensajes de error (NFR-SEG-6)
// Herramienta: Jest + Supertest. El log del servidor se observa con un espía sobre console.error.
const { pool } = require("../../src/db");
const { app, request, auth, iniciarSesionComo } = require("../apoyo");

const INTERNO = /invalid input syntax|violates foreign key|constraint|relation "|bigint|column|postgres/i;
let token, resMalFormada, resIntegridad, resInesperado, logs;

beforeAll(async () => {
  token = await iniciarSesionComo("medico");
  const espia = jest.spyOn(console, "error").mockImplementation(() => {});
  resMalFormada = await request(app).get("/examenes/abc").set(auth(token));
  resIntegridad = await request(app).post("/examenes").set(auth(token)).send({ tipo_examen_medico_id: 1, paciente_id: 999999 });
  // Error inesperado simulado: la base de datos falla con un mensaje interno de PostgreSQL
  const consulta = jest.spyOn(pool, "query");
  consulta.mockImplementation(async (sql, ...resto) => {
    if (String(sql).includes("tipo_examen_medico ORDER BY")) throw new Error('relation "tipo_examen_medico" does not exist');
    return jest.requireActual("pg").Pool.prototype.query.call(pool, sql, ...resto);
  });
  resInesperado = await request(app).get("/tipo-examen").set(auth(token));
  consulta.mockRestore();
  logs = espia.mock.calls.map((c) => c.map((x) => (x && x.stack) || String(x)).join(" ")).join("\n");
  espia.mockRestore();
});
afterAll(() => pool.end());

describe("CP-23 · Gestión segura de logs y mensajes de error", () => {
  test("CP-23 V01 · La entrada mal formada (GET /examenes/abc) devuelve 400 genérico — corregido v2.0 (INC-32)", () => {
    expect(resMalFormada.status).toBe(400);
  });

  test("CP-23 V02 · El error de integridad (paciente inexistente) devuelve 400/404 sin nombres internos — corregido v2.0 (INC-32)", () => {
    expect([400, 404]).toContain(resIntegridad.status);
    expect(JSON.stringify(resIntegridad.body)).not.toMatch(INTERNO);
  });

  test("CP-23 V03 · Ninguna respuesta incluye mensajes internos de PostgreSQL — corregido v2.0 (INC-32)", () => {
    expect(JSON.stringify(resMalFormada.body) + JSON.stringify(resIntegridad.body)).not.toMatch(INTERNO);
  });

  test("CP-23 V04 · Ante un error inesperado: 500 genérico con código de referencia y el detalle solo en el log del servidor", () => {
    expect(resInesperado.status).toBe(500);
    expect(JSON.stringify(resInesperado.body)).not.toMatch(INTERNO);
    expect(resInesperado.body.referencia).toMatch(/^[0-9a-f-]{36}$/);
    expect(logs).toMatch(INTERNO);
    expect(logs).toContain(resInesperado.body.referencia);
  });

  test("CP-23 V05 · El log no contiene contraseñas ni tokens", () => {
    expect(logs).not.toContain(token);
    expect(logs).not.toMatch(/password|contrasena|Bearer /i);
  });
});
