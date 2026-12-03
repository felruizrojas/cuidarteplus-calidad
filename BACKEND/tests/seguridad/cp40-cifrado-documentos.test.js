// CP-40 · Cifrado de documentos clínicos en reposo y storage interno (NFR-SEG-3, RF-4.4; corrige INC-05 y parte de INC-28)
// Herramienta: Jest + Supertest + lectura directa del storage y de PostgreSQL. Pruebas unitarias del módulo almacen.
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { pool } = require("../../src/db");
const almacen = require("../../src/documentos/almacen");
const { iniciarSesionComo, crearPaciente, crearExamen, subirDocumento, PDF, descargar } = require("../apoyo");

const sha256 = (b) => crypto.createHash("sha256").update(b).digest("hex");
let fila, token;

beforeAll(async () => {
  token = await iniciarSesionComo("medico");
  const paciente = await crearPaciente(token);
  const examen = await crearExamen(token, paciente.id, 7);
  const doc = await subirDocumento(token, examen.id, paciente.id, "radiografia_torax.pdf");
  fila = (await pool.query("SELECT * FROM documentos_examen WHERE id = $1", [doc.body.documentos[0].id])).rows[0];
});
afterAll(() => pool.end());

describe("CP-40 · Storage interno con referencia en la base de datos", () => {
  test("CP-40 V01 · La BD guarda la referencia, el tipo, el tamaño y el hash; no el binario", () => {
    expect(fila.documento).toBeNull();
    expect(fila.ruta_archivo).toMatch(/^[0-9a-f-]{36}\.bin$/);
    expect(fila.tipo_mime).toBe("application/pdf");
    expect(Number(fila.tamano_bytes)).toBe(PDF.length);
    expect(fila.hash_sha256).toBe(sha256(PDF));
  });

  test("CP-40 V02 · El nombre en disco es aleatorio (no revela el paciente ni el nombre original)", () => {
    expect(fila.ruta_archivo).not.toContain("radiografia");
    expect(fs.existsSync(path.join(almacen.DIRECTORIO, fila.ruta_archivo))).toBe(true);
  });
});

describe("CP-40 · Cifrado AES-256-GCM en reposo", () => {
  test("CP-40 V03 · El archivo en disco NO contiene el PDF en claro", () => {
    const enDisco = fs.readFileSync(path.join(almacen.DIRECTORIO, fila.ruta_archivo));
    expect(enDisco.includes(Buffer.from("%PDF"))).toBe(false);
    expect(enDisco.length).toBe(PDF.length + 29); // versión + IV (12) + etiqueta GCM (16)
  });

  test("CP-40 V04 · La descarga autorizada descifra el archivo y coincide con el hash registrado", async () => {
    const res = await descargar(token, fila.id);
    expect(res.status).toBe(200);
    expect(sha256(res.body)).toBe(fila.hash_sha256);
  });

  test("CP-40 V05 · Cifrar dos veces el mismo contenido produce resultados distintos (IV aleatorio)", () => {
    expect(almacen.cifrar(PDF).equals(almacen.cifrar(PDF))).toBe(false);
  });

  test("CP-40 V06 · Un archivo alterado en disco se detecta y no se entrega (integridad GCM)", () => {
    const cifrado = almacen.cifrar(PDF);
    cifrado[cifrado.length - 1] ^= 0xff;
    expect(() => almacen.descifrar(cifrado)).toThrow();
  });

  test("CP-40 V07 · Una referencia con recorrido de rutas se rechaza", async () => {
    await expect(almacen.leer("../../../etc/passwd")).rejects.toThrow(/Referencia de documento inválida/);
  });

  test("CP-40 V08 · Los archivos se crean con permisos solo para el usuario del servicio (0600)", () => {
    const modo = fs.statSync(path.join(almacen.DIRECTORIO, fila.ruta_archivo)).mode & 0o777;
    expect(modo).toBe(0o600);
  });
});
