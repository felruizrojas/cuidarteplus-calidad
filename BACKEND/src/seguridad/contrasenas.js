// Política y hashing de contraseñas (ERS 2.4, NFR-SEG-2; corrige INC-02, INC-29 e INC-30).
// Se usa bcryptjs: implementa el mismo algoritmo bcrypt en JavaScript puro, por lo que no requiere
// compilar binarios nativos al instalar con "npm ci --ignore-scripts" (cadena de suministro, INC-51).
const bcrypt = require("bcryptjs");
const config = require("../config");

const LARGO = config.contrasenas.largoMinimo;

const REGLAS = [
  { prueba: (c) => c.length >= LARGO, mensaje: `al menos ${LARGO} caracteres` },
  { prueba: (c) => /[A-ZÁÉÍÓÚÑ]/.test(c), mensaje: "una letra mayúscula" },
  { prueba: (c) => /[a-záéíóúñ]/.test(c), mensaje: "una letra minúscula" },
  { prueba: (c) => /\d/.test(c), mensaje: "un número" },
  { prueba: (c) => /[^A-Za-z0-9ÁÉÍÓÚÑáéíóúñ]/.test(c), mensaje: "un símbolo (por ejemplo ! # $ %)" },
];

const MENSAJE_POLITICA = `La contraseña debe tener ${REGLAS.map((r) => r.mensaje).join(", ")}`;

// Devuelve la lista de reglas que la contraseña no cumple (vacía si es válida)
function reglasIncumplidas(contrasena) {
  if (typeof contrasena !== "string") return REGLAS.map((r) => r.mensaje);
  return REGLAS.filter((r) => !r.prueba(contrasena)).map((r) => r.mensaje);
}

const cumplePolitica = (contrasena) => reglasIncumplidas(contrasena).length === 0;

const hashear = (contrasena) => bcrypt.hash(contrasena, config.contrasenas.costoBcrypt);

async function verificar(contrasena, hash) {
  if (typeof hash !== "string" || !hash.startsWith("$2")) return false; // nunca se compara texto plano
  return bcrypt.compare(contrasena, hash);
}

// Hash ficticio para igualar el tiempo de respuesta cuando el usuario no existe
// (evita enumerar usuarios midiendo cuánto tarda el login)
const HASH_FICTICIO = bcrypt.hashSync("usuario-inexistente", config.contrasenas.costoBcrypt);

module.exports = { MENSAJE_POLITICA, LARGO, reglasIncumplidas, cumplePolitica, hashear, verificar, HASH_FICTICIO };
