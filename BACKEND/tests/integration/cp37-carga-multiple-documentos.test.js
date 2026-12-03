// CP-37 · Carga de múltiples documentos por examen y formatos permitidos
// (ERS v2.0 §2.2 "la carga de exámenes médicos debe permitir múltiples archivos", RF-4.3, RF-4.4, RF-5.1)
// Herramienta: Jest + Supertest + PostgreSQL real.
const crypto = require("crypto");
const { pool } = require("../../src/db");
const { app, request, auth, iniciarSesionComo, crearPaciente, crearExamen, subirDocumentos, ARCHIVOS, descargar } = require("../apoyo");

const sha256 = (b) => crypto.createHash("sha256").update(b).digest("hex");
let tokenMedico, tokenAdmin, paciente, examen;

beforeAll(async () => {
  tokenMedico = await iniciarSesionComo("medico");
  tokenAdmin = await iniciarSesionComo("admin");
  paciente = await crearPaciente(tokenMedico);
  examen = await crearExamen(tokenMedico, paciente.id, 14); // Ecografía abdominal
});
afterAll(() => pool.end());

describe("CP-37 · Carga múltiple en una sola operación", () => {
  let subidos;

  test("CP-37 V01 · Se suben 7 archivos (PDF, DOC, DOCX, PPT, PPTX, JPG y PNG) en una sola petición (201)", async () => {
    const archivos = ["pdf", "doc", "docx", "ppt", "pptx", "jpg", "png"].map((ext) => ({ nombre: `informe.${ext}`, contenido: ARCHIVOS[ext] }));
    const inicio = Date.now();
    const res = await subirDocumentos(tokenMedico, examen.id, archivos);
    expect(res.status).toBe(201);
    expect(res.body.documentos).toHaveLength(7);
    expect(Date.now() - inicio).toBeLessThan(10000); // criterio de RF-4: subida en menos de 10 s
    subidos = res.body.documentos;
  });

  test("CP-37 V02 · Cada documento queda con el tipo MIME detectado por su contenido", async () => {
    const tipos = Object.fromEntries(subidos.map((d) => [d.nombre_archivo.split(".").pop(), d.tipo_mime]));
    expect(tipos).toEqual({
      pdf: "application/pdf",
      doc: "application/msword",
      docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ppt: "application/vnd.ms-powerpoint",
      pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      jpg: "image/jpeg",
      png: "image/png",
    });
  });

  test("CP-37 V03 · El examen lista los 7 documentos y el contador del examen se actualiza", async () => {
    const lista = await request(app).get(`/documentos/examen/${examen.id}`).set(auth(tokenMedico));
    expect(lista.body).toHaveLength(7);
    const ex = await request(app).get(`/examenes/${examen.id}`).set(auth(tokenMedico));
    expect(ex.body.documentos_count).toBe(7);
  });

  test("CP-37 V04 · Una segunda carga agrega documentos al mismo examen (ya no se limita a uno, INC-12 superado por el ERS v2.0)", async () => {
    const res = await subirDocumentos(tokenMedico, examen.id, [{ nombre: "control.pdf", contenido: ARCHIVOS.pdf }]);
    expect(res.status).toBe(201);
    const lista = await request(app).get(`/documentos/examen/${examen.id}`).set(auth(tokenMedico));
    expect(lista.body).toHaveLength(8);
  });

  test("CP-37 V05 · La descarga de cada formato devuelve el archivo idéntico (SHA-256) con su Content-Type", async () => {
    for (const doc of subidos) {
      const res = await descargar(tokenMedico, doc.id);
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toContain(doc.tipo_mime);
      expect(sha256(res.body)).toBe(sha256(ARCHIVOS[doc.nombre_archivo.split(".").pop()]));
    }
  });

  test("CP-37 V06 · La subida múltiple queda auditada en un solo registro con los IDs de los documentos", async () => {
    const r = await pool.query("SELECT accion FROM auditoria WHERE accion LIKE $1 ORDER BY id DESC LIMIT 1", [`DOCUMENTOS_CREAR: subió 7 documento(s)%examen ID ${examen.id}`]);
    expect(r.rows).toHaveLength(1);
  });
});

describe("CP-37 · Rechazos controlados (sin errores 500)", () => {
  test("CP-37 V07 · Un ejecutable (.exe) se rechaza con 415 e indica los formatos permitidos — corregido v2.0 (INC-11)", async () => {
    const res = await subirDocumentos(tokenMedico, examen.id, [{ nombre: "virus.exe", contenido: ARCHIVOS.exe }]);
    expect(res.status).toBe(415);
    expect(res.body.formatos_permitidos).toEqual(expect.arrayContaining(["pdf", "doc", "ppt", "jpg", "png"]));
  });

  test("CP-37 V08 · Un ejecutable renombrado como .pdf se rechaza (se verifica la firma, no la extensión)", async () => {
    const res = await subirDocumentos(tokenMedico, examen.id, [{ nombre: "resultado.pdf", contenido: ARCHIVOS.exe, tipo: "application/pdf" }]);
    expect(res.status).toBe(415);
  });

  test("CP-37 V09 · Si un archivo del lote es inválido no se guarda ninguno (operación atómica)", async () => {
    const antes = (await request(app).get(`/documentos/examen/${examen.id}`).set(auth(tokenMedico))).body.length;
    const res = await subirDocumentos(tokenMedico, examen.id, [
      { nombre: "bueno.pdf", contenido: ARCHIVOS.pdf },
      { nombre: "malo.exe", contenido: ARCHIVOS.exe },
    ]);
    expect(res.status).toBe(415);
    expect(res.body.rechazados).toEqual(["malo.exe"]);
    const despues = (await request(app).get(`/documentos/examen/${examen.id}`).set(auth(tokenMedico))).body.length;
    expect(despues).toBe(antes);
  });

  test("CP-37 V10 · Más de 10 archivos en una carga se rechaza con 400 (límite configurado)", async () => {
    const archivos = Array.from({ length: 11 }, (_, i) => ({ nombre: `hoja${i}.pdf`, contenido: ARCHIVOS.pdf }));
    const res = await subirDocumentos(tokenMedico, examen.id, archivos);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Demasiados archivos");
  });

  test("CP-37 V11 · Un archivo de más de 10 MB se rechaza con 413", async () => {
    const grande = Buffer.concat([ARCHIVOS.pdf, Buffer.alloc(10 * 1024 * 1024 + 1)]);
    const res = await subirDocumentos(tokenMedico, examen.id, [{ nombre: "pesado.pdf", contenido: grande }]);
    expect(res.status).toBe(413);
  });

  test("CP-37 V12 · Sin archivos responde 400", async () => {
    const res = await request(app).post("/documentos").set(auth(tokenMedico)).field("examen_medico_id", String(examen.id));
    expect(res.status).toBe(400);
  });

  test("CP-37 V13 · Un paciente_id que no corresponde al examen se rechaza (400)", async () => {
    const res = await request(app).post("/documentos").set(auth(tokenMedico))
      .field("examen_medico_id", String(examen.id)).field("paciente_id", "1")
      .attach("documentos", ARCHIVOS.pdf, { filename: "x.pdf" });
    expect(res.status).toBe(400);
  });

  test("CP-37 V14 · El nombre de archivo con ruta o caracteres peligrosos se guarda saneado", async () => {
    const res = await subirDocumentos(tokenAdmin, examen.id, [{ nombre: '../../etc/pass"wd<script>.pdf', contenido: ARCHIVOS.pdf }]);
    expect(res.status).toBe(201);
    expect(res.body.documentos[0].nombre_archivo).not.toMatch(/[/\\"<>]/);
  });
});
