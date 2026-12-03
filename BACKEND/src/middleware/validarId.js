// Valida que los identificadores de la URL sean enteros positivos antes de llegar a la base de datos.
// Una carga como "1' OR '1'='1" o "abc" responde 400 en vez de un error 500 del servidor (INC-20, INC-32).
function validarIds(router, ...nombres) {
  for (const nombre of nombres) {
    router.param(nombre, (req, res, next, valor) => {
      if (!/^[1-9]\d{0,17}$/.test(String(valor))) {
        return res.status(400).json({ error: "Identificador inválido", glosa: `El parámetro ${nombre} debe ser un número entero positivo` });
      }
      next();
    });
  }
}

module.exports = { validarIds };
