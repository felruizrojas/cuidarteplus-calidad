// CP-35 · Búsqueda de pacientes por RUT o nombre (RF-2.2, nuevo en el ERS v2.0)
// Herramienta: Jest + Supertest + PostgreSQL real.
// Técnicas: partición de equivalencia (RUT con/sin puntos, nombre parcial, sin resultados) y valores límite (largo de la búsqueda).
const { pool } = require("../../src/db");
const { app, request, auth, sufijo, rutValido, iniciarSesionComo, crearPaciente } = require("../apoyo");

let tokenMedico, tokenAdmin, tokenPaciente, paciente, apellido;
const buscar = (token, q) => request(app).get("/pacientes/buscar").query({ q }).set(auth(token));
const conPuntos = (rut) => {
  const [n, d] = rut.split("-");
  return `${n.slice(0, -6)}.${n.slice(-6, -3)}.${n.slice(-3)}-${d}`;
};

beforeAll(async () => {
  tokenMedico = await iniciarSesionComo("medico");
  tokenAdmin = await iniciarSesionComo("admin");
  tokenPaciente = await iniciarSesionComo("paciente");
  apellido = `Zuniga${sufijo()}`;
  paciente = await crearPaciente(tokenMedico, { rut: rutValido(), primer_nombre: "Hortensia", apellido_paterno: apellido });
});
afterAll(() => pool.end());

describe("CP-35 · El médico y el administrador buscan pacientes", () => {
  test("CP-35 V01 · Búsqueda por RUT sin puntos encuentra al paciente (registrado = true)", async () => {
    const res = await buscar(tokenMedico, paciente.rut);
    expect(res.status).toBe(200);
    expect(res.body.registrado).toBe(true);
    expect(res.body.resultados.map((p) => String(p.id))).toContain(String(paciente.id));
  });

  test("CP-35 V02 · Búsqueda por RUT con puntos (formato 12.345.678-5) encuentra al mismo paciente", async () => {
    const res = await buscar(tokenMedico, conPuntos(paciente.rut));
    expect(res.body.resultados.map((p) => String(p.id))).toContain(String(paciente.id));
  });

  test("CP-35 V03 · Búsqueda por nombre parcial y sin distinguir mayúsculas", async () => {
    const res = await buscar(tokenAdmin, `hortensia ${apellido.toUpperCase()}`);
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.resultados[0].apellido_paterno).toBe(apellido);
  });

  test("CP-35 V04 · Un RUT no registrado responde 200 con registrado = false (no es un error)", async () => {
    const res = await buscar(tokenMedico, "9.999.999-3");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ total: 0, registrado: false, resultados: [] });
  });

  test("CP-35 V05 · Los comodines de SQL (%) se buscan literalmente y no devuelven todos los pacientes", async () => {
    const res = await buscar(tokenMedico, "%%");
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(0);
  });

  test("CP-35 V06 · Una carga de inyección SQL no altera la consulta", async () => {
    const res = await buscar(tokenMedico, "' OR '1'='1");
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(0);
  });

  test.each([
    ["vacía", "", 400],
    ["de 1 carácter (límite − 1)", "a", 400],
    ["de 2 caracteres (límite inferior)", "zz", 200],
    ["de 100 caracteres (límite superior)", "z".repeat(100), 200],
    ["de 101 caracteres (límite + 1)", "z".repeat(101), 400],
  ])("CP-35 V · Búsqueda %s responde %s", async (_n, q, estado) => {
    expect((await buscar(tokenMedico, q)).status).toBe(estado);
  });

  test("CP-35 V12 · El paciente eliminado lógicamente ya no aparece en la búsqueda", async () => {
    const otro = await crearPaciente(tokenMedico, { primer_nombre: "Eliminada", apellido_paterno: apellido });
    await request(app).delete(`/pacientes/${otro.id}`).set(auth(tokenAdmin));
    const res = await buscar(tokenMedico, otro.rut);
    expect(res.body.resultados.map((p) => String(p.id))).not.toContain(String(otro.id));
  });
});

describe("CP-35 · Control de acceso de la búsqueda (RB-1)", () => {
  test("CP-35 V13 · El paciente no puede buscar pacientes (403) y queda una alerta en la auditoría", async () => {
    const res = await buscar(tokenPaciente, "Juan");
    expect(res.status).toBe(403);
    const alerta = await pool.query("SELECT 1 FROM auditoria WHERE nivel = 'alerta' AND accion LIKE 'ACCESO_DENEGADO: PACIENTES_BUSCAR%' ORDER BY id DESC LIMIT 1");
    expect(alerta.rows).toHaveLength(1);
  });

  test("CP-35 V14 · Sin sesión la búsqueda se rechaza (401)", async () => {
    expect((await request(app).get("/pacientes/buscar").query({ q: "Juan" })).status).toBe(401);
  });
});
