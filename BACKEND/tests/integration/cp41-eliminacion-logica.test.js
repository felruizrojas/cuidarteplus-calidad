// CP-41 · Eliminación lógica de pacientes, exámenes, documentos y usuarios (criterio de aceptación de RF-3; INC-13 e INC-15)
// Herramienta: Jest + Supertest + PostgreSQL real. Los registros clínicos se conservan con una marca de baja.
const { pool } = require("../../src/db");
const { app, request, auth, iniciarSesionComo, crearPaciente, crearExamen, subirDocumento, crearUsuario } = require("../apoyo");

let tokenMedico, tokenAdmin;
beforeAll(async () => {
  tokenMedico = await iniciarSesionComo("medico");
  tokenAdmin = await iniciarSesionComo("admin");
});
afterAll(() => pool.end());

describe("CP-41 · Eliminación lógica", () => {
  test("CP-41 V01 · El médico elimina un examen: deja de verse pero el registro y sus documentos se conservan con marca de baja", async () => {
    const paciente = await crearPaciente(tokenMedico);
    const examen = await crearExamen(tokenMedico, paciente.id, 1);
    const doc = await subirDocumento(tokenMedico, examen.id, paciente.id);
    expect((await request(app).delete(`/examenes/${examen.id}`).set(auth(tokenMedico))).status).toBe(200);
    expect((await request(app).get(`/examenes/${examen.id}`).set(auth(tokenMedico))).status).toBe(404);
    expect((await request(app).get(`/documentos/${doc.body.documentos[0].id}`).set(auth(tokenMedico))).status).toBe(404);
    const ex = await pool.query("SELECT eliminado_en FROM examen_medico WHERE id = $1", [examen.id]);
    const de = await pool.query("SELECT eliminado_en FROM documentos_examen WHERE examen_medico_id = $1", [examen.id]);
    expect(ex.rows[0].eliminado_en).not.toBeNull();
    expect(de.rows.every((d) => d.eliminado_en !== null)).toBe(true);
  });

  test("CP-41 V02 · Eliminar dos veces el mismo examen responde 404 (no 500)", async () => {
    const paciente = await crearPaciente(tokenMedico);
    const examen = await crearExamen(tokenMedico, paciente.id, 1);
    await request(app).delete(`/examenes/${examen.id}`).set(auth(tokenMedico));
    expect((await request(app).delete(`/examenes/${examen.id}`).set(auth(tokenMedico))).status).toBe(404);
  });

  test("CP-41 V03 · El administrador elimina un paciente: sale de los listados y su RUT puede volver a registrarse", async () => {
    const paciente = await crearPaciente(tokenMedico);
    expect((await request(app).delete(`/pacientes/${paciente.id}`).set(auth(tokenAdmin))).status).toBe(200);
    const lista = await request(app).get("/pacientes").set(auth(tokenMedico));
    expect(lista.body.map((p) => String(p.id))).not.toContain(String(paciente.id));
    const fila = await pool.query("SELECT eliminado_en FROM pacientes WHERE id = $1", [paciente.id]);
    expect(fila.rows[0].eliminado_en).not.toBeNull();
    const nuevo = await crearPaciente(tokenMedico, { rut: paciente.rut });
    expect(nuevo.id).toBeDefined();
  });

  test("CP-41 V04 · Un usuario eliminado conserva su autoría en la auditoría y su nombre puede reutilizarse", async () => {
    const usuario = await crearUsuario(tokenAdmin, 2);
    const t = (await request(app).post("/autenticacion/login").send({ nombre_usuario: usuario.nombre_usuario, password: usuario.clave })).body.token;
    await request(app).get("/pacientes").set(auth(t));
    expect((await request(app).delete(`/usuarios/${usuario.id}`).set(auth(tokenAdmin))).status).toBe(200);
    const logins = await pool.query("SELECT COUNT(*)::int AS n FROM auditoria WHERE usuario_id = $1 AND accion LIKE 'LOGIN:%'", [usuario.id]);
    expect(logins.rows[0].n).toBe(1);
    const lista = await request(app).get("/usuarios").set(auth(tokenAdmin));
    expect(lista.body.map((u) => u.id)).not.toContain(usuario.id);
    const repetido = await request(app).post("/usuarios").set(auth(tokenAdmin))
      .send({ nombre_usuario: usuario.nombre_usuario, contrasena_hash: "Reutilizado-2026!", correo: usuario.correo, rol_id: 2 });
    expect(repetido.status).toBe(201);
  });

  test("CP-41 V05 · El médico puede eliminar un documento puntual del examen (RF-3.3)", async () => {
    const paciente = await crearPaciente(tokenMedico);
    const examen = await crearExamen(tokenMedico, paciente.id, 1);
    const doc = await subirDocumento(tokenMedico, examen.id, paciente.id);
    const id = doc.body.documentos[0].id;
    expect((await request(app).delete(`/documentos/${id}`).set(auth(tokenMedico))).status).toBe(200);
    const lista = await request(app).get(`/documentos/examen/${examen.id}`).set(auth(tokenMedico));
    expect(lista.body).toHaveLength(0);
  });
});
