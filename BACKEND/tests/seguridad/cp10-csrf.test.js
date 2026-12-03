// CP-10 · Protección contra CSRF (NFR-SEG-5) — parte de API del caso CP-10
// Herramienta: Jest + Supertest.
// Un ataque CSRF aprovecha que el navegador envía automáticamente las COOKIES de un sitio cuando otra
// página hace una petición hacia él. Cuidarte+ no usa cookies de sesión: el token viaja en la cabecera
// Authorization, que el navegador nunca agrega por su cuenta, y CORS solo autoriza al propio frontend.
// Estas verificaciones comprueban esas tres condiciones.
const { pool } = require("../../src/db");
const config = require("../../src/config");
const { app, request, CUENTAS, iniciarSesionComo, rutValido, sufijo } = require("../apoyo");

const EXTERNO = "https://sitio-malicioso.example";
let token;

beforeAll(async () => {
  token = await iniciarSesionComo("medico");
});
afterAll(() => pool.end());

describe("CP-10 · CSRF: la sesión no depende de cookies", () => {
  test("CP-10 V12 · Ni el login, ni el refresh, ni las rutas protegidas envían cookies (Set-Cookie)", async () => {
    const login = await request(app).post("/autenticacion/login").send({ nombre_usuario: CUENTAS.medico[0], password: CUENTAS.medico[1] });
    const refresh = await request(app).post("/autenticacion/refresh").send({ refresh_token: login.body.refresh_token });
    const protegida = await request(app).get("/pacientes").set("Authorization", `Bearer ${token}`);
    for (const r of [login, refresh, protegida]) expect(r.headers["set-cookie"]).toBeUndefined();
  });

  test("CP-10 V13 · Una petición entre sitios que solo trae cookies (sin Authorization) se rechaza (401) y no crea datos", async () => {
    const rut = rutValido();
    const res = await request(app)
      .post("/pacientes")
      .set("Origin", EXTERNO)
      .set("Cookie", `token=${token}; sesion=${token}`)
      .send({ rut, primer_nombre: "Victima", apellido_paterno: "Csrf", fecha_nacimiento: "1950-01-01", sexo: "F", email: `csrf.${sufijo()}@correo.cl` });
    expect(res.status).toBe(401);
    const creado = await pool.query("SELECT 1 FROM pacientes WHERE rut = $1", [rut]);
    expect(creado.rows).toHaveLength(0);
  });

  test("CP-10 V14 · Un formulario HTML de otro sitio (application/x-www-form-urlencoded) no puede crear usuarios", async () => {
    const res = await request(app).post("/usuarios").set("Origin", EXTERNO).type("form").send({ nombre_usuario: "intruso", contrasena_hash: "Intruso-2026!", correo: "x@correo.cl", rol_id: "1" });
    expect(res.status).toBe(401);
  });
});

describe("CP-10 · CSRF: CORS solo autoriza al frontend propio", () => {
  test("CP-10 V15 · El preflight desde un origen externo no recibe autorización CORS", async () => {
    const res = await request(app)
      .options("/pacientes/1")
      .set("Origin", EXTERNO)
      .set("Access-Control-Request-Method", "DELETE")
      .set("Access-Control-Request-Headers", "authorization");
    expect(res.headers["access-control-allow-origin"]).not.toBe(EXTERNO);
    expect(res.headers["access-control-allow-origin"]).not.toBe("*");
  });

  test("CP-10 V16 · El preflight desde el frontend propio sí se autoriza", async () => {
    const res = await request(app)
      .options("/pacientes/1")
      .set("Origin", config.urlFrontend)
      .set("Access-Control-Request-Method", "DELETE")
      .set("Access-Control-Request-Headers", "authorization");
    expect(res.headers["access-control-allow-origin"]).toBe(config.urlFrontend);
  });
});
