// CP-06 · Tiempo de respuesta CRUD < 300 ms bajo carga normal (NFR-PERF-1)
// Herramienta: k6. Cada operación CRUD se ejecuta con 10 usuarios virtuales durante 30 s (carga normal),
// una tras otra: listar pacientes, crear, leer, actualizar y eliminar exámenes.
// Reporte HTML: K6_WEB_DASHBOARD=true K6_WEB_DASHBOARD_EXPORT=<ruta>.html
import http from "k6/http";
import { check } from "k6";
import { Counter } from "k6/metrics";

// Respuestas por código HTTP (evidencia y diagnóstico: distingue 401, 404, 429 y 5xx en el resumen)
const CODIGOS = ["2xx", "400", "401", "403", "404", "409", "429", "5xx", "otro"];
const respuestas = Object.fromEntries(CODIGOS.map((c) => [c, new Counter(`respuestas_${c}`)]));
let fallasMostradas = 0;
function contar(r, op) {
  const c = r.status >= 200 && r.status < 300 ? "2xx" : r.status >= 500 ? "5xx" : CODIGOS.includes(String(r.status)) ? String(r.status) : "otro";
  respuestas[c].add(1, { op });
  // Se muestran las primeras fallas de cada usuario virtual (sin datos de la sesión)
  if (c !== "2xx" && fallasMostradas < 3) {
    fallasMostradas++;
    console.warn(`[${op}] HTTP ${r.status}: ${String(r.body || "").slice(0, 160)}`);
  }
}

// v2.0: la API se consume por HTTPS a través de Nginx (/api); el certificado es de la CA local
const BASE_URL = __ENV.BASE_URL || "https://localhost:3334/api";
const CLAVE_MEDICO = __ENV.CLAVE_MEDICO || "Medico.Cuidarte2026!";
const CLAVE_ADMIN = __ENV.CLAVE_ADMIN || "Admin.Cuidarte2026!";
const DURACION = __ENV.DURACION || "30s";
const VUS = Number(__ENV.VUS || 10);
const segundos = Number.parseInt(DURACION, 10);

const OPERACIONES = ["listar_pacientes", "crear_examen", "leer_examen", "actualizar_examen", "eliminar_examen"];

export const options = {
  insecureSkipTLSVerify: true,
  summaryTrendStats: ["avg", "min", "med", "max", "p(90)", "p(95)", "p(99)"],
  scenarios: Object.fromEntries(
    OPERACIONES.map((op, i) => [
      op,
      { executor: "constant-vus", vus: VUS, duration: DURACION, startTime: `${i * (segundos + 2)}s`, exec: op, tags: { op } },
    ])
  ),
  thresholds: {
    // NFR-PERF-1: percentil 95 menor a 300 ms en cada operación CRUD
    ...Object.fromEntries(OPERACIONES.map((op) => [`http_req_duration{op:${op},medida:si}`, ["p(95)<300"]])),
    // Sin errores HTTP 5xx ni timeouts bajo carga normal
    "http_req_failed{medida:si}": ["rate<0.01"],
  },
};

// Dígito verificador de un RUT chileno (módulo 11)
function dv(numero) {
  let suma = 0;
  let factor = 2;
  for (const d of String(numero).split("").reverse()) {
    suma += Number(d) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const r = 11 - (suma % 11);
  return r === 11 ? "0" : r === 10 ? "K" : String(r);
}

function login(usuario, clave) {
  const r = http.post(`${BASE_URL}/autenticacion/login`, JSON.stringify({ nombre_usuario: usuario, password: clave }), {
    headers: { "Content-Type": "application/json" },
  });
  return r.json("token");
}

export function setup() {
  const medico = login("medico", CLAVE_MEDICO);
  const admin = login("admin", CLAVE_ADMIN);
  const h = { headers: { Authorization: `Bearer ${medico}`, "Content-Type": "application/json" } };
  // Paciente propio de la prueba de carga: no se contaminan los datos de demostración (paciente id 1)
  const numero = 20000000 + Math.floor(Math.random() * 4000000);
  const paciente = http.post(`${BASE_URL}/pacientes`, JSON.stringify({
    rut: `${numero}-${dv(numero)}`, primer_nombre: "Carga", apellido_paterno: "K6", fecha_nacimiento: "1960-01-01", sexo: "O", email: `carga.k6.${numero}@correo.cl`,
  }), h).json("id");
  const examen = http.post(`${BASE_URL}/pacientes/${paciente}/examenes`, JSON.stringify({ tipo_examen_medico_id: 1, diagnosis: "Base CP-06" }), h);
  return { medico, admin, paciente, examenId: examen.json("id") };
}

const cabeceras = (t) => ({ Authorization: `Bearer ${t}`, "Content-Type": "application/json" });
const medida = (op) => ({ headers: undefined, tags: { op, medida: "si" } });

export function listar_pacientes(d) {
  const r = http.get(`${BASE_URL}/pacientes`, { headers: cabeceras(d.medico), tags: medida("listar_pacientes").tags });
  contar(r, "listar_pacientes");
  check(r, { "listar pacientes 200": (x) => x.status === 200 });
}

export function crear_examen(d) {
  const r = http.post(`${BASE_URL}/pacientes/${d.paciente}/examenes`, JSON.stringify({ tipo_examen_medico_id: 3, diagnosis: "Carga CP-06" }), {
    headers: cabeceras(d.medico), tags: medida("crear_examen").tags,
  });
  contar(r, "crear_examen");
  check(r, { "crear examen 201": (x) => x.status === 201 });
}

export function leer_examen(d) {
  const r = http.get(`${BASE_URL}/examenes/${d.examenId}`, { headers: cabeceras(d.medico), tags: medida("leer_examen").tags });
  contar(r, "leer_examen");
  check(r, { "leer examen 200": (x) => x.status === 200 });
}

export function actualizar_examen(d) {
  const r = http.put(`${BASE_URL}/examenes/${d.examenId}`, JSON.stringify({ notas: `Actualizado ${Date.now()}` }), {
    headers: cabeceras(d.medico), tags: medida("actualizar_examen").tags,
  });
  contar(r, "actualizar_examen");
  check(r, { "actualizar examen 200": (x) => x.status === 200 });
}

export function eliminar_examen(d) {
  // Se crea un examen auxiliar (no se mide) y se mide solo su eliminación lógica.
  // v2.0: el médico puede eliminar exámenes (RF-3.3, INC-14 corregido).
  const aux = http.post(`${BASE_URL}/pacientes/${d.paciente}/examenes`, JSON.stringify({ tipo_examen_medico_id: 3, diagnosis: "Para eliminar" }), {
    headers: cabeceras(d.medico), tags: { op: "auxiliar", medida: "no" },
  });
  const r = http.del(`${BASE_URL}/examenes/${aux.json("id")}`, null, { headers: cabeceras(d.medico), tags: medida("eliminar_examen").tags });
  contar(r, "eliminar_examen");
  check(r, { "eliminar examen 200": (x) => x.status === 200 });
}

export function handleSummary(data) {
  delete data.setup_data; // contiene el token de sesión de la cuenta ficticia: no se exporta
  const filas = OPERACIONES.map((op) => {
    const m = data.metrics[`http_req_duration{op:${op},medida:si}`];
    const v = m ? m.values : {};
    const ok = m && m.thresholds ? Object.values(m.thresholds).every((t) => t.ok) : false;
    return `  ${op.padEnd(18)} prom=${(v.avg || 0).toFixed(2)}ms  p50=${(v.med || 0).toFixed(2)}ms  p95=${(v["p(95)"] || 0).toFixed(2)}ms  máx=${(v.max || 0).toFixed(2)}ms  ${ok ? "✓ cumple" : "✗ no cumple"} (p95 < 300 ms)`;
  });
  const fallas = data.metrics["http_req_failed{medida:si}"];
  const texto = [
    "CP-06 · Tiempo de respuesta CRUD (k6, 10 usuarios virtuales x 30 s por operación)",
    ...filas,
    `  errores HTTP: ${((fallas ? fallas.values.rate : 0) * 100).toFixed(2)} %   solicitudes totales: ${data.metrics.http_reqs.values.count}`,
    `  respuestas por código: ${CODIGOS.map((c) => `${c}=${data.metrics[`respuestas_${c}`] ? data.metrics[`respuestas_${c}`].values.count : 0}`).join("  ")}`,
  ].join("\n");
  return { stdout: texto + "\n", [__ENV.RESUMEN || "/resultados/cp06-crud-resumen.json"]: JSON.stringify(data, null, 2) };
}
