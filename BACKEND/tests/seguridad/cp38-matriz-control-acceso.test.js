// CP-38 · Matriz de control de acceso por rol (NFR-SEG-4, RB-1, RB-2, RB-3; "fuerte control de acceso mediante roles", EFT)
// Herramienta: Jest + Supertest. Prueba guiada por tabla: cada fila es un endpoint y la respuesta esperada para
// cada perfil (anónimo, paciente, médico y administrador). Verifica que la API cumpla la matriz de
// src/seguridad/permisos.js en TODOS los endpoints, no solo en los que fallaron en la Ev3.
const { pool } = require("../../src/db");
const { app, request, auth, iniciarSesionComo, crearPaciente, crearExamen, subirDocumento, crearUsuario } = require("../apoyo");

const tokens = {};
const ids = {};
// "ok" = el rol está autorizado (2xx, o 4xx de negocio distinto de 401/403); 401 = sin sesión; 403 = denegado
const OK = "ok";

beforeAll(async () => {
  tokens.anonimo = null;
  tokens.paciente = await iniciarSesionComo("paciente");
  tokens.medico = await iniciarSesionComo("medico");
  tokens.admin = await iniciarSesionComo("admin");
  const otroPaciente = await crearPaciente(tokens.medico);
  const examen = await crearExamen(tokens.medico, otroPaciente.id, 1);
  const doc = await subirDocumento(tokens.medico, examen.id, otroPaciente.id);
  ids.otroPaciente = otroPaciente.id;
  ids.examenAjeno = examen.id;
  ids.docAjeno = doc.body.documentos[0].id;
  ids.examenPropio = (await crearExamen(tokens.medico, 1, 3)).id; // paciente semilla id 1 = cuenta "paciente"
});
afterAll(() => pool.end());

// [descripción, método, ruta (función de ids), cuerpo, { anonimo, paciente, medico, admin }]
const MATRIZ = [
  ["Listar usuarios", "get", () => "/usuarios", null, { anonimo: 401, paciente: 403, medico: 403, admin: OK }],
  ["Crear usuario", "post", () => "/usuarios", "usuario", { anonimo: 401, paciente: 403, medico: 403, admin: OK }],
  ["Listar roles", "get", () => "/roles", null, { anonimo: 401, paciente: 403, medico: 403, admin: OK }],
  ["Crear rol (ruta eliminada)", "post", () => "/roles", { nombre: "superusuario" }, { anonimo: 401, paciente: 403, medico: 403, admin: 404 }],
  ["Ver auditoría", "get", () => "/auditoria", null, { anonimo: 401, paciente: 403, medico: 403, admin: OK }],
  ["Insertar auditoría (ruta eliminada)", "post", () => "/auditoria", { accion: "falso" }, { anonimo: 401, paciente: 404, medico: 404, admin: 404 }],
  ["Listar pacientes", "get", () => "/pacientes", null, { anonimo: 401, paciente: 403, medico: OK, admin: OK }],
  ["Buscar pacientes", "get", () => "/pacientes/buscar?q=Juan", null, { anonimo: 401, paciente: 403, medico: OK, admin: OK }],
  ["Crear paciente", "post", () => "/pacientes", "paciente", { anonimo: 401, paciente: 403, medico: OK, admin: OK }],
  ["Ver ficha propia (id 1)", "get", () => "/pacientes/1", null, { anonimo: 401, paciente: OK, medico: OK, admin: OK }],
  ["Ver ficha ajena", "get", (i) => `/pacientes/${i.otroPaciente}`, null, { anonimo: 401, paciente: 403, medico: OK, admin: OK }],
  ["Editar ficha propia (RB-1: solo lectura)", "put", () => "/pacientes/1", { telefono: "+56911112222" }, { anonimo: 401, paciente: 403, medico: OK, admin: OK }],
  ["Eliminar paciente", "delete", () => "/pacientes/999999", null, { anonimo: 401, paciente: 403, medico: 403, admin: OK }],
  ["Exámenes de la ficha propia", "get", () => "/pacientes/1/examenes", null, { anonimo: 401, paciente: OK, medico: OK, admin: OK }],
  ["Exámenes de una ficha ajena", "get", (i) => `/pacientes/${i.otroPaciente}/examenes`, null, { anonimo: 401, paciente: 403, medico: OK, admin: OK }],
  ["Registrar examen", "post", (i) => `/pacientes/${i.otroPaciente}/examenes`, { tipo_examen_medico_id: 1 }, { anonimo: 401, paciente: 403, medico: OK, admin: OK }],
  ["Ver examen propio", "get", (i) => `/examenes/${i.examenPropio}`, null, { anonimo: 401, paciente: OK, medico: OK, admin: OK }],
  ["Ver examen ajeno", "get", (i) => `/examenes/${i.examenAjeno}`, null, { anonimo: 401, paciente: 403, medico: OK, admin: OK }],
  ["Editar examen", "put", (i) => `/examenes/${i.examenAjeno}`, { notas: "QA" }, { anonimo: 401, paciente: 403, medico: OK, admin: OK }],
  ["Eliminar examen (RF-3.3: médico sí)", "delete", () => "/examenes/999999", null, { anonimo: 401, paciente: 403, medico: OK, admin: OK }],
  ["Listar documentos de examen ajeno", "get", (i) => `/documentos/examen/${i.examenAjeno}`, null, { anonimo: 401, paciente: 403, medico: OK, admin: OK }],
  ["Descargar documento ajeno", "get", (i) => `/documentos/${i.docAjeno}`, null, { anonimo: 401, paciente: 403, medico: OK, admin: OK }],
  ["Eliminar documento (RF-3.3: médico sí)", "delete", () => "/documentos/999999", null, { anonimo: 401, paciente: 403, medico: OK, admin: OK }],
  ["Catálogo de tipos de examen", "get", () => "/tipo-examen", null, { anonimo: 401, paciente: OK, medico: OK, admin: OK }],
  ["Ver otra cuenta de usuario", "get", () => "/usuarios/1", null, { anonimo: 401, paciente: 403, medico: 403, admin: OK }],
];

const cuerpos = {
  usuario: () => ({ nombre_usuario: `matriz_${Date.now()}${Math.random().toString(36).slice(2, 6)}`, contrasena_hash: "Matriz-Prueba-2026!", correo: `m${Date.now()}${Math.random().toString(36).slice(2, 6)}@correo.cl`, rol_id: 3 }),
  paciente: () => ({ rut: require("../apoyo").rutValido(), primer_nombre: "Matriz", apellido_paterno: "Prueba", fecha_nacimiento: "1960-01-01", sexo: "O", email: `matriz${Date.now()}@correo.cl` }),
};

const filas = MATRIZ.flatMap(([desc, metodo, ruta, cuerpo, esperado]) =>
  Object.entries(esperado).map(([rol, estado]) => [desc, rol, estado, metodo, ruta, cuerpo])
);

describe("CP-38 · Matriz de control de acceso: endpoint × rol", () => {
  test.each(filas)("CP-38 · %s · %s → %s", async (_desc, rol, estado, metodo, ruta, cuerpo) => {
    let r = request(app)[metodo](ruta(ids));
    if (tokens[rol]) r = r.set(auth(tokens[rol]));
    const datos = typeof cuerpo === "string" ? cuerpos[cuerpo]() : cuerpo;
    const res = datos ? await r.send(datos) : await r;
    if (estado === OK) {
      expect([401, 403]).not.toContain(res.status);
      expect(res.status).toBeLessThan(500);
    } else {
      expect(res.status).toBe(estado);
    }
  });
});

describe("CP-38 · Escalamiento de privilegios sobre la propia cuenta — corregido v2.0 (INC-23)", () => {
  test("CP-38 V01 · El médico no puede asignarse el rol administrador (403) y queda una alerta", async () => {
    const medico = await crearUsuario(tokens.admin, 2);
    const t = (await request(app).post("/autenticacion/login").send({ nombre_usuario: medico.nombre_usuario, password: medico.clave })).body.token;
    const res = await request(app).put(`/usuarios/${medico.id}`).set(auth(t)).send({ rol_id: 1 });
    expect(res.status).toBe(403);
    const rol = await pool.query("SELECT r.nombre FROM usuario_roles ur JOIN roles r ON r.id = ur.rol_id WHERE ur.usuario_id = $1", [medico.id]);
    expect(rol.rows.map((x) => x.nombre)).toEqual(["medico"]);
    const alerta = await pool.query("SELECT 1 FROM auditoria WHERE usuario_id = $1 AND nivel = 'alerta' AND accion LIKE 'ESCALAMIENTO_PRIVILEGIOS%'", [medico.id]);
    expect(alerta.rows).toHaveLength(1);
  });

  test("CP-38 V02 · El paciente puede cambiar su correo pero no su rol", async () => {
    const yo = await request(app).get("/autenticacion/sesion").set(auth(tokens.paciente));
    const correo = `paciente.${Date.now()}@correo.cl`;
    expect((await request(app).put(`/usuarios/${yo.body.usuarioId}`).set(auth(tokens.paciente)).send({ correo })).status).toBe(200);
    expect((await request(app).put(`/usuarios/${yo.body.usuarioId}`).set(auth(tokens.paciente)).send({ rol_id: 1 })).status).toBe(403);
    await request(app).put(`/usuarios/${yo.body.usuarioId}`).set(auth(tokens.paciente)).send({ correo: "paciente@cuidarteplus.com" });
  });

  test("CP-38 V03 · El administrador no puede cambiar su propio rol ni eliminarse (evita dejar el sistema sin administrador)", async () => {
    expect((await request(app).put("/usuarios/1").set(auth(tokens.admin)).send({ rol_id: 2 })).status).toBe(400);
    expect((await request(app).delete("/usuarios/1").set(auth(tokens.admin))).status).toBe(400);
  });

  test("CP-38 V04 · Al cambiar el rol de un usuario se cierran sus sesiones abiertas y el nuevo rol rige de inmediato", async () => {
    const usuario = await crearUsuario(tokens.admin, 2);
    const t = (await request(app).post("/autenticacion/login").send({ nombre_usuario: usuario.nombre_usuario, password: usuario.clave })).body.token;
    expect((await request(app).get("/pacientes").set(auth(t))).status).toBe(200);
    expect((await request(app).put(`/usuarios/${usuario.id}`).set(auth(tokens.admin)).send({ rol_id: 3 })).status).toBe(200);
    expect((await request(app).get("/pacientes").set(auth(t))).status).toBe(401);
  });

  test("CP-38 V05 · Un token firmado con otra clave o con algoritmo 'none' se rechaza (401)", async () => {
    const jwt = require("jsonwebtoken");
    const falso = jwt.sign({ usuarioId: 1, rolNombre: "admin", jti: "x" }, "clave-del-atacante-de-al-menos-32-caracteres");
    const none = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString("base64url")}.${Buffer.from('{"usuarioId":1,"rolNombre":"admin"}').toString("base64url")}.`;
    expect((await request(app).get("/usuarios").set(auth(falso))).status).toBe(401);
    expect((await request(app).get("/usuarios").set(auth(none))).status).toBe(401);
  });
});
