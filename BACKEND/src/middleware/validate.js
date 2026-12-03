// Validación y saneamiento de entradas en el servidor (NFR-SEG-5).
// v2.0: el controlador recibe SOLO los datos validados y transformados por el esquema; los campos no
// declarados se eliminan (corrige la asignación masiva, INC-03 / INC-19) y los errores inesperados
// responden un mensaje genérico sin detalles internos (INC-04).
const validate = (schema, source = "body") => {
  return async (req, res, next) => {
    try {
      const datos = await schema.validate(req[source] ?? {}, { abortEarly: false, stripUnknown: true });
      req[source] = datos;
      next();
    } catch (error) {
      if (error && error.name === "ValidationError") {
        const errors = (error.inner.length ? error.inner : [error]).map((err) => ({
          field: err.path,
          message: err.message,
        }));
        return res.status(400).json({
          error: "Error de validación",
          glosa: "Los datos proporcionados no son válidos",
          detalles: errors,
        });
      }
      console.error("[validacion] error inesperado:", error);
      return res.status(500).json({
        error: "Error en la validación",
        glosa: "No fue posible validar los datos enviados",
      });
    }
  };
};

module.exports = validate;
