import * as yup from "yup";
import { cumplePolitica, MENSAJE_POLITICA, rutValido, MENSAJE_RUT } from "./comunes";

export const loginSchema = yup.object().shape({
  nombre_usuario: yup
    .string()
    .required("El nombre de usuario es requerido")
    .min(3, "El nombre de usuario debe tener al menos 3 caracteres")
    .max(50, "El nombre de usuario no puede exceder 50 caracteres"),
  password: yup.string().required("La contraseña es requerida").min(1, "La contraseña es requerida"),
});

export const contrasenaSegura = () =>
  yup.string().required("La contraseña es requerida").test("politica", MENSAJE_POLITICA, (v) => !v || cumplePolitica(v));

export const registerUserSchema = yup.object().shape({
  nombre_usuario: yup
    .string()
    .required("El nombre de usuario es requerido")
    .min(3, "El nombre de usuario debe tener al menos 3 caracteres")
    .max(50, "El nombre de usuario no puede exceder 50 caracteres")
    .matches(/^[\w.-]+$/, "Use solo letras, números, punto, guion y guion bajo (sin espacios)"),
  correo: yup
    .string()
    .required("El correo es requerido")
    .email("El correo debe tener un formato válido")
    .max(255, "El correo no puede exceder 255 caracteres"),
  contrasena_hash: contrasenaSegura(),
});

// Formulario de registro de pacientes (página pública /registro)
export const registroSchema = registerUserSchema.shape({
  confirmar_contrasena: yup
    .string()
    .required("Debe confirmar la contraseña")
    .oneOf([yup.ref("contrasena_hash")], "Las contraseñas no coinciden"),
  rut: yup.string().test("rut", MENSAJE_RUT, (v) => !v || rutValido(v)).optional(),
  acepta_privacidad: yup.boolean().oneOf([true], "Debe aceptar la Política de Privacidad para crear su cuenta"),
});
