// CP-36 · Acceso y registro de exámenes desde la ficha del paciente (ERS v2.0 §2.2, NFR-USAB-4, RF-3.1, RF-4.1)
// Herramienta: Jest + Supertest + PostgreSQL real.
const { pool } = require("../../src/db");
const { app, request, auth, iniciarSesionComo, crearPaciente, registrarPacienteConCuenta, subirDocumento } = require("../apoyo");

let tokenMedico, tokenPaciente, paciente;

beforeAll(async () => {
  tokenMedico = await iniciarSesionComo("medico");
  tokenPaciente = await iniciarSesionComo("paciente");
  paciente = await crearPaciente(tokenMedico);
});
afterAll(() => pool.end());

describe("CP-36 · El médico registra y consulta exámenes desde la ficha del paciente", () => {
  let examen;

  test("CP-36 V01 · POST /pacientes/:id/examenes crea el examen asociado al paciente de la URL (201)", async () => {
    const res = await request(app).post(`/pacientes/${paciente.id}/examenes`).set(auth(tokenMedico)).send({ tipo_examen_medico_id: 3, diagnosis: "Glicemia 92 mg/dL" });
    expect(res.status).toBe(201);
    expect(String(res.body.paciente_id)).toBe(String(paciente.id));
    expect(String(res.body.creado_por)).toBe("2"); // queda registrado el médico que lo creó
    examen = res.body;
  });

  test("CP-36 V02 · Un paciente_id en el cuerpo se ignora: manda el paciente de la URL (asignación masiva)", async () => {
    const res = await request(app).post(`/pacientes/${paciente.id}/examenes`).set(auth(tokenMedico)).send({ tipo_examen_medico_id: 1, paciente_id: 1 });
    expect(res.status).toBe(201);
    expect(String(res.body.paciente_id)).toBe(String(paciente.id));
  });

  test("CP-36 V03 · GET /pacientes/:id/examenes lista los exámenes del paciente con su tipo y documentos", async () => {
    const res = await request(app).get(`/pacientes/${paciente.id}/examenes`).set(auth(tokenMedico));
    expect(res.status).toBe(200);
    expect(res.body.length).toBe(2);
    expect(res.body.every((e) => String(e.paciente_id) === String(paciente.id))).toBe(true);
    expect(res.body.find((e) => e.id === examen.id)).toMatchObject({ tipo_examen_nombre: "Glicemia", documentos_count: 0 });
  });

  test("CP-36 V03b · Con ?incluir=documentos, cada examen trae sus documentos en la misma respuesta", async () => {
    await subirDocumento(tokenMedico, examen.id, paciente.id, "glicemia.pdf");
    const res = await request(app).get(`/pacientes/${paciente.id}/examenes`).query({ incluir: "documentos" }).set(auth(tokenMedico));
    const conDoc = res.body.find((e) => e.id === examen.id);
    expect(conDoc.documentos.map((d) => d.nombre_archivo)).toEqual(["glicemia.pdf"]);
    expect(res.body.every((e) => Array.isArray(e.documentos))).toBe(true);
  });

  test("CP-36 V04 · La ficha del paciente informa cuántos exámenes tiene", async () => {
    const res = await request(app).get(`/pacientes/${paciente.id}`).set(auth(tokenMedico));
    expect(res.body.examenes_count).toBe(2);
  });

  test("CP-36 V05 · Registrar un examen para un paciente inexistente responde 404 (no 500)", async () => {
    const res = await request(app).post("/pacientes/999999/examenes").set(auth(tokenMedico)).send({ tipo_examen_medico_id: 1 });
    expect(res.status).toBe(404);
  });

  test("CP-36 V06 · Un tipo de examen inexistente responde 400 con mensaje claro", async () => {
    const res = await request(app).post(`/pacientes/${paciente.id}/examenes`).set(auth(tokenMedico)).send({ tipo_examen_medico_id: 99999 });
    expect(res.status).toBe(400);
    expect(res.body.glosa).toMatch(/tipo de examen/i);
  });

  test("CP-36 V07 · Un examen no se puede mover a otro paciente al editarlo", async () => {
    const res = await request(app).put(`/examenes/${examen.id}`).set(auth(tokenMedico)).send({ paciente_id: 1, notas: "Control en 3 meses" });
    expect(res.status).toBe(200);
    expect(String(res.body.paciente_id)).toBe(String(paciente.id));
  });
});

describe("CP-36 · El paciente solo accede a sus propios exámenes (RF-4.1, RB-1)", () => {
  test("CP-36 V08 · El paciente consulta los exámenes de su ficha (200)", async () => {
    const res = await request(app).get("/pacientes/1/examenes").set(auth(tokenPaciente));
    expect(res.status).toBe(200);
    expect(res.body.every((e) => String(e.paciente_id) === "1")).toBe(true);
  });

  test("CP-36 V09 · El paciente no puede consultar los exámenes de otra ficha (403)", async () => {
    expect((await request(app).get(`/pacientes/${paciente.id}/examenes`).set(auth(tokenPaciente))).status).toBe(403);
  });

  test("CP-36 V10 · El paciente no puede registrar exámenes, ni siquiera en su ficha (403)", async () => {
    expect((await request(app).post("/pacientes/1/examenes").set(auth(tokenPaciente)).send({ tipo_examen_medico_id: 1 })).status).toBe(403);
  });

  test("CP-36 V11 · Un paciente recién registrado sin exámenes recibe una lista vacía", async () => {
    const nuevo = await registrarPacienteConCuenta();
    const sesion = await request(app).get("/autenticacion/sesion").set(auth(nuevo.token));
    const res = await request(app).get(`/pacientes/${sesion.body.pacienteId}/examenes`).set(auth(nuevo.token));
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });
});
