const yup = require("yup");

const texto = (max, mensaje) => yup.string().trim().max(max, mensaje).transform((v, o) => (o === "" || o === null ? undefined : v)).optional();

const camposClinicos = {
  diagnosis: texto(2000, "El diagnóstico no puede exceder 2000 caracteres"),
  tratamiento: texto(2000, "El tratamiento no puede exceder 2000 caracteres"),
  observaciones: texto(2000, "Las observaciones no pueden exceder 2000 caracteres"),
  notas: texto(2000, "Las notas no pueden exceder 2000 caracteres"),
};

const tipoExamen = () =>
  yup.number().typeError("El tipo de examen médico debe ser un número").integer("El tipo de examen médico debe ser un número entero").positive("El tipo de examen médico debe ser un ID válido");

// Crear examen. v2.0: el examen se registra desde la ficha del paciente (POST /pacientes/:id/examenes),
// por lo que paciente_id llega por la URL; se mantiene en el cuerpo para POST /examenes (compatibilidad).
const examenMedicoSchema = yup.object().shape({
  tipo_examen_medico_id: tipoExamen().required("El tipo de examen médico es requerido"),
  paciente_id: yup
    .number()
    .typeError("El paciente debe ser un número")
    .integer("El paciente debe ser un número entero")
    .required("El paciente es requerido")
    .positive("El paciente debe ser un ID válido"),
  ...camposClinicos,
});

const examenDePacienteSchema = yup.object().shape({
  tipo_examen_medico_id: tipoExamen().required("El tipo de examen médico es requerido"),
  ...camposClinicos,
});

// Editar examen: un examen no se puede mover a otro paciente (integridad del historial clínico)
const updateExamenMedicoSchema = yup
  .object()
  .shape({
    tipo_examen_medico_id: tipoExamen().optional(),
    ...camposClinicos,
  })
  .test("at-least-one-field", "Debe proporcionar al menos un campo para actualizar", function (value) {
    return Object.values(value || {}).some((v) => v !== undefined);
  });

module.exports = {
  examenMedicoSchema,
  examenDePacienteSchema,
  updateExamenMedicoSchema,
};
