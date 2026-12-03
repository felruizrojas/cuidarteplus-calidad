// CP-13 · Política de contraseñas y hashing (NFR-SEG-2)
// Herramienta: Jest + Supertest + consulta a PostgreSQL.
const { pool } = require("../../src/db");
const { app, request, auth, sufijo, iniciarSesionComo, registrarPacienteConCuenta } = require("../apoyo");

afterAll(() => pool.end());

async function registrar(clave) {
  const id = sufijo();
  return request(app).post("/autenticacion/registro").send({ nombre_usuario: `debil_${id}`, password: clave, correo: `debil_${id}@correo.cl`, acepta_privacidad: true });
}

describe("CP-13 · Política de contraseñas y hashing", () => {
  test.each([["123456"], ["abcdefgh"], ["Abcdefgh123"]])(
    "CP-13 V · El registro con la contraseña débil %s se rechaza (400) — corregido v2.0 (INC-30)",
    async (clave) => {
      const res = await registrar(clave);
      expect(res.status).toBe(400);
    }
  );

  test("CP-13 V04 · El administrador no puede crear un usuario con contraseña de 6 caracteres — corregido v2.0 (INC-30)", async () => {
    const token = await iniciarSesionComo("admin");
    const id = sufijo();
    const res = await request(app).post("/usuarios").set(auth(token))
      .send({ nombre_usuario: `corta_${id}`, contrasena_hash: "abc123", correo: `corta_${id}@correo.cl`, rol_id: 3 });
    expect(res.status).toBe(400);
  });

  test("CP-13 V05 · La contraseña se almacena como hash bcrypt — corregido v2.0 (INC-29)", async () => {
    const res = await registrar("Cuidarte2026!#");
    const fila = await pool.query("SELECT contrasena FROM usuarios WHERE id = $1", [res.body.usuario.id]);
    expect(fila.rows[0].contrasena).toMatch(/^\$2[aby]\$\d{2}\$/);
  });

  test("CP-13 V06 · El sistema bloquea o limita tras varios intentos fallidos (429/423) — corregido v2.0 (INC-31)", async () => {
    // Se usa una cuenta nueva para no bloquear las cuentas de demostración
    const cuenta = await registrarPacienteConCuenta();
    const estados = [];
    for (let i = 0; i < 10; i++) {
      const r = await request(app).post("/autenticacion/login").send({ nombre_usuario: cuenta.nombre_usuario, password: `mala${i}` });
      estados.push(r.status);
    }
    expect(estados.slice(0, 5).every((s) => s === 401)).toBe(true); // 5 intentos fallidos
    expect(estados.slice(5).every((s) => s === 423)).toBe(true); // luego la cuenta queda bloqueada
    // Con la cuenta bloqueada, ni siquiera la contraseña correcta permite entrar
    const correcta = await request(app).post("/autenticacion/login").send({ nombre_usuario: cuenta.nombre_usuario, password: cuenta.password });
    expect(correcta.status).toBe(423);
    const alertas = await pool.query("SELECT 1 FROM auditoria a JOIN usuarios u ON u.id = a.usuario_id WHERE u.nombre_usuario = $1 AND a.nivel = 'alerta' AND a.accion LIKE 'CUENTA_BLOQUEADA%'", [cuenta.nombre_usuario]);
    expect(alertas.rows.length).toBeGreaterThan(0);
  });
});

describe("CP-13 · Limitación por IP de intentos fallidos (fuerza bruta distribuida en varias cuentas)", () => {
  test("CP-13 V07 · Tras superar el umbral de intentos fallidos desde una misma IP, el login responde 429 aunque se prueben cuentas distintas", async () => {
    // Se carga una instancia aislada de la API con un umbral bajo (3) para no afectar al resto de las pruebas
    let appAislada;
    let poolAislado;
    const anterior = process.env.LOGIN_RATE_LIMIT_MAX;
    process.env.LOGIN_RATE_LIMIT_MAX = "3";
    jest.isolateModules(() => {
      appAislada = require("../../src/app");
      poolAislado = require("../../src/db").pool;
    });
    process.env.LOGIN_RATE_LIMIT_MAX = anterior;
    try {
      const estados = [];
      for (let i = 0; i < 5; i++) {
        const r = await request(appAislada).post("/autenticacion/login").send({ nombre_usuario: `inexistente_${i}_${sufijo()}`, password: "Incorrecta-123!" });
        estados.push(r.status);
      }
      expect(estados.slice(0, 3)).toEqual([401, 401, 401]);
      expect(estados.slice(3)).toEqual([429, 429]);
    } finally {
      await poolAislado.end();
    }
  });
});

describe("CP-13 · El bloqueo es por usuario + IP (evita que un atacante deje sin acceso a un usuario legítimo, CWE-645)", () => {
  test("CP-13 V08 · Tras bloquear la cuenta desde una IP, el titular sigue entrando desde otra IP y el bloqueo de la primera se mantiene", async () => {
    // Instancia aislada detrás de un proxy de confianza (como en producción, detrás de Nginx)
    let appProxy;
    let poolProxy;
    const anterior = process.env.TRUST_PROXY;
    process.env.TRUST_PROXY = "true";
    jest.isolateModules(() => {
      appProxy = require("../../src/app");
      poolProxy = require("../../src/db").pool;
    });
    process.env.TRUST_PROXY = anterior;
    try {
      const cuenta = await registrarPacienteConCuenta();
      const login = (ip, password) =>
        request(appProxy).post("/autenticacion/login").set("X-Forwarded-For", ip).send({ nombre_usuario: cuenta.nombre_usuario, password });
      for (let i = 0; i < 5; i++) await login("203.0.113.66", `atacante${i}`);
      expect((await login("203.0.113.66", cuenta.password)).status).toBe(423); // la IP del atacante queda bloqueada
      expect((await login("198.51.100.20", cuenta.password)).status).toBe(200); // el titular entra desde su conexión
      const alerta = await pool.query("SELECT 1 FROM auditoria WHERE accion LIKE $1", ["CUENTA_BLOQUEADA:%203.0.113.66%"]);
      expect(alerta.rows.length).toBeGreaterThan(0);
    } finally {
      await poolProxy.end();
    }
  });
});
