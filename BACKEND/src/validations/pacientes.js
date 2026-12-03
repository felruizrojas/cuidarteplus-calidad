const yup = require("yup");
const { rutValido } = require("../utils/rut");

// Los formularios envían "" en los campos opcionales que el usuario no completa: se tratan como
// "sin dato" en vez de rechazarlos (corrige INC-17, que impedía registrar pacientes sin estado civil).
const vacioANulo = (valor, original) => (original === "" || original === null ? undefined : valor);
const opcional = (s) => s.transform(vacioANulo).optional();

const MENSAJE_RUT = "El RUT no es válido: revise el formato y el dígito verificador (ej: 12.345.678-5)";
const rut = () => yup.string().trim().test("rut", MENSAJE_RUT, (v) => v === undefined || rutValido(v));

const campos = {
  // Información personal
  rut: rut().required("El RUT es requerido"),
  primer_nombre: yup.string().trim().required("El primer nombre es requerido").min(2, "El primer nombre debe tener al menos 2 caracteres").max(50, "El primer nombre no puede exceder 50 caracteres"),
  apellido_paterno: yup.string().trim().required("El apellido paterno es requerido").min(2, "El apellido paterno debe tener al menos 2 caracteres").max(50, "El apellido paterno no puede exceder 50 caracteres"),
  apellido_materno: opcional(yup.string().trim().max(50, "El apellido materno no puede exceder 50 caracteres")),
  fecha_nacimiento: yup
    .date()
    .typeError("La fecha de nacimiento no es válida")
    .required("La fecha de nacimiento es requerida")
    .min(new Date("1900-01-01"), "La fecha de nacimiento no es válida")
    .max(new Date(), "La fecha de nacimiento no puede ser futura"),
  sexo: yup.string().required("El sexo es requerido").oneOf(["M", "F", "O"], "El sexo debe ser M, F u O"),
  nacionalidad: opcional(yup.string().trim().max(50, "La nacionalidad no puede exceder 50 caracteres")),
  estado_civil: opcional(yup.string().oneOf(["soltero", "casado", "divorciado", "viudo", "union_libre"], "Estado civil inválido")),
  // Información de contacto
  email: yup.string().trim().lowercase().required("El email es requerido").email("El email debe tener un formato válido").max(255, "El email no puede exceder 255 caracteres"),
  telefono: opcional(yup.string().trim().max(20, "El teléfono no puede exceder 20 caracteres").matches(/^\+?[\d\s()-]{6,20}$/, "El teléfono no tiene un formato válido")),
  direccion: opcional(yup.string().trim().max(255, "La dirección no puede exceder 255 caracteres")),
  contacto_emergencia_nombre: opcional(yup.string().trim().max(100, "El nombre del contacto de emergencia no puede exceder 100 caracteres")),
  contacto_emergencia_telefono: opcional(yup.string().trim().max(20, "El teléfono del contacto de emergencia no puede exceder 20 caracteres")),
  contacto_emergencia_relacion: opcional(yup.string().trim().max(50, "La relación del contacto de emergencia no puede exceder 50 caracteres")),
  // Información de previsión social
  tipo_prevision: opcional(yup.string().trim().max(50, "El tipo de previsión no puede exceder 50 caracteres")),
  tiene_convenio: yup.boolean().optional(),
  // Información médica
  grupo_sanguineo: opcional(yup.string().oneOf(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"], "Grupo sanguíneo inválido")),
  alergias: opcional(yup.string().trim().max(500, "Las alergias no pueden exceder 500 caracteres")),
  enfermedades_cronicas: opcional(yup.string().trim().max(500, "Las enfermedades crónicas no pueden exceder 500 caracteres")),
  discapacidades: opcional(yup.string().trim().max(500, "Las discapacidades no pueden exceder 500 caracteres")),
  observaciones_medicas_generales: opcional(yup.string().trim().max(1000, "Las observaciones médicas no pueden exceder 1000 caracteres")),
  // v2.0: "usuario_id" ya no se acepta desde el cliente (asignación masiva, INC-19). La ficha se vincula
  // a una cuenta solo mediante el registro del propio paciente con su RUT.
};

const CAMPOS_PACIENTE = Object.keys(campos);

const pacienteSchema = yup.object().shape(campos);

const updatePacienteSchema = yup
  .object()
  .shape({
    ...campos,
    rut: rut().optional(),
    primer_nombre: opcional(campos.primer_nombre.clone().notRequired()),
    apellido_paterno: opcional(campos.apellido_paterno.clone().notRequired()),
    fecha_nacimiento: yup.date().typeError("La fecha de nacimiento no es válida").max(new Date(), "La fecha de nacimiento no puede ser futura").optional(),
    sexo: yup.string().oneOf(["M", "F", "O"], "El sexo debe ser M, F u O").optional(),
    email: opcional(yup.string().trim().lowercase().email("El email debe tener un formato válido").max(255, "El email no puede exceder 255 caracteres")),
  })
  .test("at-least-one-field", "Debe proporcionar al menos un campo para actualizar", function (value) {
    return Object.values(value || {}).some((v) => v !== undefined);
  });

// Paginación del listado de pacientes (evita respuestas que crecen sin límite, NFR-PERF-1/3)
const paginacionSchema = yup.object().shape({
  pagina: yup.number().typeError("pagina debe ser un número").integer().min(1, "pagina debe ser 1 o mayor").default(1),
  por_pagina: yup.number().typeError("por_pagina debe ser un número").integer().min(1).max(200, "por_pagina no puede superar 200").default(20),
});

// Búsqueda de pacientes (RF-2.2): por RUT o por nombre
const busquedaSchema = yup.object().shape({
  q: yup.string().trim().required("Ingrese un RUT o un nombre para buscar").min(2, "Ingrese al menos 2 caracteres").max(100, "La búsqueda no puede exceder 100 caracteres"),
});

module.exports = {
  CAMPOS_PACIENTE,
  pacienteSchema,
  updatePacienteSchema,
  busquedaSchema,
  paginacionSchema,
};
