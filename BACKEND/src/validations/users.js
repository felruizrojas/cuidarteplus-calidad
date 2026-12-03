const yup = require("yup");
const { contrasenaSegura, nombreUsuario, correo } = require("./auth");

const rolId = () => yup.number().integer("El ID del rol debe ser un número entero").positive("El ID del rol debe ser positivo");

const createUserSchema = yup.object().shape({
  nombre_usuario: nombreUsuario(),
  contrasena_hash: contrasenaSegura(), // nombre histórico del campo: recibe la contraseña y el backend la hashea
  correo: correo(),
  rol_id: rolId().required("El rol es requerido"),
});

const updateUserSchema = yup
  .object()
  .shape({
    nombre_usuario: nombreUsuario().optional().default(undefined),
    contrasena_hash: contrasenaSegura().optional().default(undefined),
    correo: correo().optional().default(undefined),
    rol_id: rolId().optional(), // solo el administrador puede enviarlo (la ruta lo verifica)
  })
  .test("at-least-one-field", "Debe proporcionar al menos un campo para actualizar", function (value) {
    return Object.values(value || {}).some((v) => v !== undefined);
  });

module.exports = {
  createUserSchema,
  updateUserSchema,
};
