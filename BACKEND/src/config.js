// Configuración central de Cuidarte+ v2.0.
// Todos los valores sensibles vienen de variables de entorno: no hay secretos ni valores de respaldo
// inseguros en el código (INC-38). Si falta un secreto obligatorio, la API no arranca.
require("dotenv").config();

function obligatorio(nombre, validar, descripcion) {
  const valor = process.env[nombre];
  if (!valor || !validar(valor)) {
    throw new Error(`Falta o es inválida la variable de entorno ${nombre}: ${descripcion}`);
  }
  return valor;
}

const entero = (nombre, porDefecto) => {
  const n = Number.parseInt(process.env[nombre] ?? "", 10);
  return Number.isInteger(n) && n > 0 ? n : porDefecto;
};

const config = {
  puerto: entero("PORT", 3000),
  urlFrontend: process.env.FRONTEND_URL || "http://localhost:3334",
  // Detrás del proxy TLS (Nginx) se confía en un salto para conocer la IP real del cliente
  confiarProxy: process.env.TRUST_PROXY === "true" ? 1 : false,

  jwt: {
    secreto: obligatorio("JWT_SECRET", (v) => v.length >= 32, "clave de al menos 32 caracteres"),
    // NFR-SEG-9 / RF-1.2: token de acceso de corta vigencia y refresh token revocable
    minutosAcceso: entero("ACCESS_TOKEN_MINUTOS", 15),
    horasRefresh: entero("REFRESH_TOKEN_HORAS", 8),
  },

  documentos: {
    // NFR-SEG-3: clave AES-256 (64 caracteres hexadecimales) para cifrar los documentos en reposo
    clave: Buffer.from(
      obligatorio("DOCUMENTOS_CLAVE", (v) => /^[0-9a-fA-F]{64}$/.test(v), "64 caracteres hexadecimales (32 bytes)"),
      "hex"
    ),
    maxArchivos: entero("DOCUMENTOS_MAX_ARCHIVOS", 10),
    maxBytes: entero("DOCUMENTOS_MAX_MB", 10) * 1024 * 1024,
  },

  contrasenas: {
    // ERS 2.4: política configurable, por defecto 12 caracteres con mayúscula, minúscula, número y símbolo
    largoMinimo: entero("CONTRASENA_LARGO_MINIMO", 12),
    costoBcrypt: entero("BCRYPT_COSTO", 10),
  },

  bloqueo: {
    // INC-31: bloqueo temporal de la cuenta tras intentos fallidos consecutivos
    intentos: entero("LOGIN_MAX_INTENTOS", 5),
    minutos: entero("LOGIN_BLOQUEO_MINUTOS", 15),
  },

  limites: {
    // Limitación de peticiones por IP (CWE-307 / CWE-770). Ajustable por entorno (p. ej. pruebas de carga)
    ventanaMs: 60 * 1000,
    maxPorVentana: entero("RATE_LIMIT_MAX", 1000),
    loginFallidosPorVentana: entero("LOGIN_RATE_LIMIT_MAX", 20),
  },
};

module.exports = config;
