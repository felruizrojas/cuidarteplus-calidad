// CP-12 · TLS en las comunicaciones y cifrado de datos sensibles en reposo (NFR-SEG-1, NFR-SEG-3)
// Herramientas: Playwright + Node https (verificación del certificado contra la CA local) + Docker CLI y psql.
// v2.0: Nginx publica el frontend y la API por HTTPS (la API en /api); el backend ya no se publica y
// PostgreSQL exige TLS en toda conexión TCP.
const https = require("https");
const { test, expect, request } = require("@playwright/test");
const { psql, docker, nuevaApi, token, crearExamen, subirDocumento } = require("../apoyo");

const HOST = "localhost";
const PUERTO_HTTPS = Number(process.env.PORT_FRONTEND || 3334);
const PUERTO_HTTP = Number(process.env.PORT_FRONTEND_HTTP || 3333);

// CA local que firmó el certificado del servidor (generada por el contenedor cuidarteplus-certificados)
const CA = docker("exec cuidarteplus-frontend-et cat /certificados/web/ca.crt");

// Petición HTTPS que SÍ valida el certificado (cadena de confianza + nombre del host)
function getVerificado(ruta) {
  return new Promise((ok, falla) => {
    const req = https.get({ host: HOST, port: PUERTO_HTTPS, path: ruta, ca: CA, rejectUnauthorized: true, agent: false }, (res) => {
      const datos = { status: res.statusCode, headers: res.headers, protocolo: res.socket.getProtocol(), autorizado: res.socket.authorized };
      res.resume();
      res.on("end", () => ok(datos));
    });
    req.on("error", falla);
  });
}

test("CP-12 V01 · La API responde por HTTPS con un certificado válido (TLS 1.2+) — corregido v2.0 (INC-27)", async () => {
  const r = await getVerificado("/api/salud");
  test.info().annotations.push({ type: "protocolo", description: r.protocolo });
  expect(r.status).toBe(200);
  expect(r.autorizado).toBe(true);
  expect(["TLSv1.2", "TLSv1.3"]).toContain(r.protocolo);
});

test("CP-12 V02 · El frontend responde por HTTPS con un certificado válido — corregido v2.0 (INC-27)", async () => {
  const r = await getVerificado("/login");
  expect(r.status).toBe(200);
  expect(r.autorizado).toBe(true);
});

test("CP-12 V03 · Las peticiones HTTP se redirigen a HTTPS (301) — corregido v2.0 (INC-27)", async () => {
  const ctx = await request.newContext();
  const r = await ctx.get(`http://${HOST}:${PUERTO_HTTP}/login`, { maxRedirects: 0 });
  expect(r.status()).toBe(301);
  expect(r.headers()["location"]).toBe(`https://${HOST}:${PUERTO_HTTPS}/login`);
});

test("CP-12 V04 · El frontend envía la cabecera HSTS — corregido v2.0 (INC-27)", async () => {
  const r = await getVerificado("/login");
  expect(r.headers["strict-transport-security"]).toMatch(/max-age=\d{7,}/);
});

test("CP-12 V05 · Ni la base de datos ni el backend se publican hacia la red (solo 127.0.0.1 o nada) — corregido v2.0 (INC-27)", async () => {
  const bd = docker("port cuidarteplus-postgres-et");
  const api = docker("port cuidarteplus-backend-et");
  test.info().annotations.push({ type: "puertos publicados", description: `BD: ${bd || "ninguno"} · backend: ${api || "ninguno"}` });
  expect(api).toBe("");
  expect(bd.split("\n").filter(Boolean).every((l) => /127\.0\.0\.1:/.test(l))).toBe(true);
});

test("CP-12 V06 · PostgreSQL tiene SSL activo y rechaza conexiones TCP sin cifrar — corregido v2.0 (INC-28)", async () => {
  expect(psql("SHOW ssl")).toBe("on");
  let error = "";
  try {
    docker('exec cuidarteplus-postgres-et psql "postgresql://postgres:postgres@127.0.0.1:5432/cuidarteplus?sslmode=disable" -tAc "SELECT 1"');
  } catch (e) {
    error = String(e.stderr || e.message);
  }
  expect(error).toMatch(/no encryption|pg_hba/);
  // El backend se conecta cifrado: su sesión aparece con SSL en pg_stat_ssl
  expect(Number(psql("SELECT COUNT(*) FROM pg_stat_ssl s JOIN pg_stat_activity a USING (pid) WHERE s.ssl AND a.client_addr IS NOT NULL"))).toBeGreaterThan(0);
});

// Riesgo residual (propuesta de mejora): los campos clínicos de la ficha siguen legibles para quien
// accede directamente a la base de datos; los documentos sí están cifrados (CP-40).
test.fail("CP-12 V07 · Los datos clínicos sensibles no son legibles en la base de datos (INC-28, persiste en campos de la ficha)", async () => {
  const dato = psql("SELECT enfermedades_cronicas FROM pacientes WHERE id = 1");
  test.info().annotations.push({ type: "Dato almacenado", description: dato });
  expect(dato).not.toBe("Hipertensión");
});

test("CP-12 V08 · Las contraseñas se almacenan como hash bcrypt — corregido v2.0 (INC-29)", async () => {
  expect(psql("SELECT contrasena FROM usuarios WHERE nombre_usuario = 'paciente'")).toMatch(/^\$2[aby]\$\d{2}\$/);
});

test("CP-12 V09 · Los documentos clínicos se guardan cifrados en el volumen del backend (NFR-SEG-3)", async () => {
  // Se sube un PDF por la API y se revisa su archivo dentro del contenedor del backend
  const api = await nuevaApi();
  const t = await token(api, "medico");
  const examen = (await crearExamen(api, t, 1)).body;
  const subida = await (await subirDocumento(api, t, examen.id, 1, "cifrado.pdf")).json();
  const ref = psql(`SELECT ruta_archivo FROM documentos_examen WHERE id = ${Number(subida.documentos[0].id)}`);
  const inicio = docker(`exec cuidarteplus-backend-et head -c 5 /app/uploads/documentos/${ref}`);
  expect(inicio).not.toContain("%PDF");
});
