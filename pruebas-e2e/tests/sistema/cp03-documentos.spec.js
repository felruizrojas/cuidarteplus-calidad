// CP-03 · Adjuntar documento en formato permitido (RF-4.3): PDF, DOC, PPT, JPG y PNG en ≤ 10 s.
// v2.0: el ERS v2.0 exige permitir múltiples archivos por examen, por lo que V07 ahora verifica que se acepten.
const { test, expect } = require("@playwright/test");
const { nuevaApi, token, crearPaciente, crearExamen, subirDocumento, PDF } = require("../apoyo");

let api, t, pacienteId;
test.beforeAll(async () => {
  api = await nuevaApi();
  t = await token(api, "medico");
  pacienteId = (await crearPaciente(api, t)).id;
});

// Firmas mínimas de cada formato (el backend v2.0 verifica el contenido, no solo la extensión)
const FIRMAS = {
  doc: Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(32, 3)]),
  ppt: Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(32, 4)]),
  jpg: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32, 2)]),
  png: Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32, 1)]),
  exe: Buffer.concat([Buffer.from("MZ"), Buffer.alloc(64, 7)]),
};

async function subirEnExamenNuevo(nombre, mime, contenido = FIRMAS[nombre.split(".").pop()]) {
  const examen = await crearExamen(api, t, pacienteId);
  const inicio = Date.now();
  const r = await subirDocumento(api, t, examen.body.id, pacienteId, nombre, contenido, mime);
  return { status: r.status(), segundos: (Date.now() - inicio) / 1000, examenId: examen.body.id, body: await r.text() };
}

test("CP-03 V01 · El documento PDF se acepta con HTTP 201 en ≤ 10 s", async () => {
  const r = await subirEnExamenNuevo("resultado_examen.pdf", "application/pdf", PDF);
  expect(r.status).toBe(201);
  expect(r.segundos).toBeLessThanOrEqual(10);
});

for (const [n, nombre, mime] of [
  ["V02", "informe.doc", "application/msword"],
  ["V03", "presentacion.ppt", "application/vnd.ms-powerpoint"],
  ["V04", "radiografia.jpg", "image/jpeg"],
  ["V05", "ecografia.png", "image/png"],
]) {
  test(`CP-03 ${n} · El documento ${nombre} se acepta con HTTP 201 en ≤ 10 s — corregido v2.0 (INC-10)`, async () => {
    const r = await subirEnExamenNuevo(nombre, mime);
    expect(r.status).toBe(201);
    expect(r.segundos).toBeLessThanOrEqual(10);
  });
}

test("CP-03 V06 · El .exe se rechaza con un error controlado (415) que indica los formatos permitidos — corregido v2.0 (INC-11)", async () => {
  const r = await subirEnExamenNuevo("informe.exe", "application/x-msdownload");
  expect(r.status).toBe(415);
  expect(JSON.parse(r.body).formatos_permitidos).toEqual(expect.arrayContaining(["pdf", "doc", "ppt", "jpg", "png"]));
});

test("CP-03 V07 · Un segundo documento en el mismo examen se acepta (ERS v2.0: múltiples archivos; INC-12 superado)", async () => {
  const primero = await subirEnExamenNuevo("resultado_examen.pdf", "application/pdf", PDF);
  const segundo = await subirDocumento(api, t, primero.examenId, pacienteId, "segundo.pdf", PDF);
  expect(segundo.status()).toBe(201);
});
