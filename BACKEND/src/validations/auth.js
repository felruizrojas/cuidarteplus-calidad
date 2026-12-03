const yup = require("yup");
const { rutValido } = require("../utils/rut");
const { cumplePolitica, MENSAJE_POLITICA } = require("../seguridad/contrasenas");

// Contraseña según la política del ERS 2.4 (corrige INC-02 / INC-30)
const contrasenaSegura = () =>
  yup.string().required("La contraseña es requerida").max(128, "La contraseña no puede exceder 128 caracteres").test("politica", MENSAJE_POLITICA, (v) => v === undefined || cumplePolitica(v));

const nombreUsuario = () =>
  yup
    .string()
    .trim()
    .required("El nombre de usuario es requerido")
    .min(3, "El nombre de usuario debe tener al menos 3 caracteres")
    .max(50, "El nombre de usuario no puede exceder 50 caracteres")
    .matches(/^[\w.-]+$/, "El nombre de usuario solo puede contener letras, números, punto, guion y guion bajo");

const correo = () =>
  yup.string().trim().lowercase().required("El correo es requerido").email("El correo debe tener un formato válido").max(255, "El correo no puede exceder 255 caracteres");

const loginSchema = yup.object().shape({
  nombre_usuario: yup
    .string()
    .required("El nombre de usuario es requerido")
    .min(3, "El nombre de usuario debe tener al menos 3 caracteres")
    .max(50, "El nombre de usuario no puede exceder 50 caracteres"),
  password: yup.string().required("La contraseña es requerida").min(1, "La contraseña es requerida").max(128, "La contraseña no puede exceder 128 caracteres"),
});

const registerSchema = yup.object().shape({
  nombre_usuario: nombreUsuario(),
  password: contrasenaSegura(),
  correo: correo(),
  rut: yup
    .string()
    .trim()
    .test("rut", "El RUT no es válido (revise el dígito verificador, ej: 12.345.678-5)", (v) => !v || rutValido(v))
    .optional(),
  // Consentimiento informado para el tratamiento de datos de salud (Ley 19.628 / Ley 21.719, INC-35).
  // Opcional en el esquema por compatibilidad; la ruta exige que sea true.
  acepta_privacidad: yup.boolean().optional(),
});

const refreshSchema = yup.object().shape({
  refresh_token: yup.string().required("El refresh token es requerido").max(200, "Refresh token inválido"),
});

module.exports = {
  loginSchema,
  registerSchema,
  refreshSchema,
  contrasenaSegura,
  nombreUsuario,
  correo,
};
