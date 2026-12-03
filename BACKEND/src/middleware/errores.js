// Manejo centralizado de errores (NFR-SEG-6; corrige INC-04, INC-20 e INC-32).
// El cliente recibe siempre un mensaje genérico con un identificador de referencia; el detalle
// técnico (mensaje de PostgreSQL, pila, etc.) queda solo en el log del servidor.
const crypto = require("crypto");

class ErrorHttp extends Error {
  constructor(status, error, glosa, extra = {}) {
    super(glosa || error);
    this.status = status;
    this.error = error;
    this.glosa = glosa;
    this.extra = extra;
  }
}

// Envuelve un controlador async para que cualquier excepción llegue al manejador central
const ruta = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Errores conocidos de PostgreSQL que se traducen a respuestas controladas
const ERRORES_PG = {
  "23505": [409, "Registro duplicado", "Ya existe un registro con esos datos"],
  "23503": [400, "Referencia inválida", "El registro relacionado no existe"],
  "22P02": [400, "Dato inválido", "Uno de los valores enviados no tiene el formato esperado"],
  "23514": [400, "Dato inválido", "Uno de los valores enviados no está permitido"],
};

function noEncontrado(req, res) {
  res.status(404).json({ error: "No encontrado", glosa: "El recurso solicitado no existe" });
}

// eslint-disable-next-line no-unused-vars
function manejadorErrores(err, req, res, next) {
  if (err instanceof ErrorHttp) {
    return res.status(err.status).json({ error: err.error, glosa: err.glosa, ...err.extra });
  }
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Solicitud inválida", glosa: "El cuerpo de la solicitud no es JSON válido" });
  }
  if (err.type === "entity.too.large") {
    return res.status(413).json({ error: "Solicitud demasiado grande", glosa: "El cuerpo de la solicitud excede el tamaño permitido" });
  }
  if (err.code && ERRORES_PG[err.code]) {
    const [status, error, glosa] = ERRORES_PG[err.code];
    return res.status(status).json({ error, glosa });
  }
  const referencia = crypto.randomUUID();
  // La ruta se sanea antes de escribirla en el log (evita inyección de líneas falsas, CWE-117)
  const rutaSegura = String(req.originalUrl).replace(/[\r\n\t]/g, "_").slice(0, 300);
  // Formato fijo y valores como argumentos: el texto del usuario nunca forma parte del formato (CWE-134)
  console.error("[error %s] %s %s:", referencia, req.method, rutaSegura, err);
  return res.status(500).json({
    error: "Error interno",
    glosa: "Ocurrió un problema al procesar la solicitud. Si persiste, informe este código al soporte.",
    referencia,
  });
}

module.exports = { ErrorHttp, ruta, noEncontrado, manejadorErrores };
