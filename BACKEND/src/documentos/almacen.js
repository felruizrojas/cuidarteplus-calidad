// Storage interno de documentos clínicos (RF-4.3, RF-4.4, NFR-SEG-3; corrige INC-05, INC-10 e INC-11).
// - Los archivos se guardan en disco (uploads/documentos) con un nombre aleatorio; la base de datos
//   guarda solo la referencia, el nombre original, el tipo, el tamaño y el hash SHA-256.
// - Cada archivo se cifra con AES-256-GCM (clave DOCUMENTOS_CLAVE): una copia del volumen o de un
//   respaldo no expone los exámenes. GCM además detecta cualquier alteración del archivo.
// - El tipo se verifica por la FIRMA del contenido (magic bytes) y por la extensión, no por lo que
//   declara el navegador, para impedir subir ejecutables renombrados.
const crypto = require("crypto");
const fs = require("fs/promises");
const path = require("path");
const config = require("../config");

const DIRECTORIO = path.resolve(__dirname, "..", "..", "uploads", "documentos");

const FIRMAS = {
  pdf: (b) => b.subarray(0, 5).toString("latin1") === "%PDF-",
  png: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  jpg: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  ole: (b) => b.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])), // .doc / .ppt
  zip: (b) => b.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])), // .docx / .pptx (Office Open XML)
};

// Formatos permitidos por el ERS (RF-4.3): PDF, DOC, PPT, JPG y PNG (y sus variantes modernas)
const FORMATOS = {
  pdf: { firma: "pdf", mime: "application/pdf" },
  doc: { firma: "ole", mime: "application/msword" },
  docx: { firma: "zip", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", contiene: "word/" },
  ppt: { firma: "ole", mime: "application/vnd.ms-powerpoint" },
  pptx: { firma: "zip", mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", contiene: "ppt/" },
  jpg: { firma: "jpg", mime: "image/jpeg" },
  jpeg: { firma: "jpg", mime: "image/jpeg" },
  png: { firma: "png", mime: "image/png" },
};

const EXTENSIONES_PERMITIDAS = Object.keys(FORMATOS);
const DESCRIPCION_FORMATOS = "PDF, DOC, DOCX, PPT, PPTX, JPG o PNG";

// Devuelve { extension, mime } si el archivo es de un formato permitido, o null si no lo es
function detectarFormato(nombreOriginal, contenido) {
  const extension = path.extname(String(nombreOriginal || "")).slice(1).toLowerCase();
  const formato = FORMATOS[extension];
  if (!formato || !Buffer.isBuffer(contenido) || contenido.length < 8) return null;
  if (!FIRMAS[formato.firma](contenido)) return null;
  if (formato.contiene && !contenido.includes(Buffer.from(formato.contiene))) return null;
  return { extension, mime: formato.mime };
}

// Nombre de archivo seguro para mostrar y descargar (sin rutas ni caracteres de control)
function nombreSeguro(nombreOriginal) {
  const base = path.basename(String(nombreOriginal || "documento")).normalize("NFC");
  const limpio = base.replace(/[\u0000-\u001f\u007f"\\/<>:|?*]/g, "_").trim();
  return (limpio || "documento").slice(0, 150);
}

function cifrar(contenido) {
  const iv = crypto.randomBytes(12);
  const cifrador = crypto.createCipheriv("aes-256-gcm", config.documentos.clave, iv);
  const cuerpo = Buffer.concat([cifrador.update(contenido), cifrador.final()]);
  // Formato del archivo: versión (1 byte) | IV (12) | etiqueta GCM (16) | contenido cifrado
  return Buffer.concat([Buffer.from([1]), iv, cifrador.getAuthTag(), cuerpo]);
}

function descifrar(datos) {
  if (datos[0] !== 1) throw new Error("Formato de documento cifrado desconocido");
  const iv = datos.subarray(1, 13);
  const etiqueta = datos.subarray(13, 29);
  const descifrador = crypto.createDecipheriv("aes-256-gcm", config.documentos.clave, iv);
  descifrador.setAuthTag(etiqueta);
  return Buffer.concat([descifrador.update(datos.subarray(29)), descifrador.final()]);
}

// La referencia guardada en la BD es solo el nombre del archivo; se valida para impedir recorrer rutas
function rutaAbsoluta(referencia) {
  if (!/^[0-9a-f-]{36}\.bin$/.test(String(referencia))) throw new Error("Referencia de documento inválida");
  return path.join(DIRECTORIO, referencia);
}

async function guardar(contenido) {
  await fs.mkdir(DIRECTORIO, { recursive: true });
  const referencia = `${crypto.randomUUID()}.bin`;
  await fs.writeFile(rutaAbsoluta(referencia), cifrar(contenido), { mode: 0o600, flag: "wx" });
  return { referencia, hash: crypto.createHash("sha256").update(contenido).digest("hex"), tamano: contenido.length };
}

async function leer(referencia) {
  return descifrar(await fs.readFile(rutaAbsoluta(referencia)));
}

async function eliminarArchivo(referencia) {
  await fs.rm(rutaAbsoluta(referencia), { force: true });
}

module.exports = {
  DIRECTORIO,
  EXTENSIONES_PERMITIDAS,
  DESCRIPCION_FORMATOS,
  detectarFormato,
  nombreSeguro,
  guardar,
  leer,
  eliminarArchivo,
  cifrar,
  descifrar,
};
