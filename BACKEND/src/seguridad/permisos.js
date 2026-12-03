// Matriz de control de acceso por rol de Cuidarte+ v2.0 (NFR-SEG-4, RB-1, RB-2, RB-3).
// Es la ÚNICA fuente de verdad de los permisos: cada ruta declara qué acción realiza y el middleware
// "autorizar" consulta esta tabla. Cambiar un permiso es cambiar una línea aquí.
const ROLES = Object.freeze({ ADMIN: "admin", MEDICO: "medico", PACIENTE: "paciente" });
const { ADMIN, MEDICO, PACIENTE } = ROLES;

const PERMISOS = Object.freeze({
  // Gestión de usuarios (RF-2.6 a RF-2.8, RB-2): solo administrador
  USUARIOS_LISTAR: [ADMIN],
  USUARIOS_CREAR: [ADMIN],
  USUARIOS_EDITAR: [ADMIN],
  USUARIOS_CAMBIAR_ROL: [ADMIN],
  USUARIOS_ELIMINAR: [ADMIN],
  // Datos de la propia cuenta (correo y contraseña), cualquier usuario autenticado
  CUENTA_PROPIA: [ADMIN, MEDICO, PACIENTE],

  // Catálogo de roles: lectura para el administrador; la escritura no se expone (INC-24)
  ROLES_LISTAR: [ADMIN],

  // Pacientes (RF-2.2 a RF-2.5, RB-1, RB-3)
  PACIENTES_BUSCAR: [ADMIN, MEDICO],
  PACIENTES_LISTAR: [ADMIN, MEDICO],
  PACIENTES_CREAR: [ADMIN, MEDICO],
  PACIENTES_EDITAR: [ADMIN, MEDICO], // el paciente solo tiene lectura (INC-25)
  PACIENTES_VER: [ADMIN, MEDICO, PACIENTE], // el paciente, solo su propia ficha
  PACIENTES_ELIMINAR: [ADMIN],

  // Exámenes médicos (RF-3.1 a RF-3.3, RF-4.1)
  EXAMENES_VER: [ADMIN, MEDICO, PACIENTE], // el paciente, solo los suyos
  EXAMENES_CREAR: [ADMIN, MEDICO],
  EXAMENES_EDITAR: [ADMIN, MEDICO],
  EXAMENES_ELIMINAR: [ADMIN, MEDICO], // RF-3.3: el médico puede eliminar (INC-14)
  TIPOS_EXAMEN_VER: [ADMIN, MEDICO, PACIENTE], // requiere sesión (INC-26)

  // Documentos clínicos (RF-3.2, RF-3.3, RF-4.2 a RF-4.4)
  DOCUMENTOS_SUBIR: [ADMIN, MEDICO],
  DOCUMENTOS_DESCARGAR: [ADMIN, MEDICO, PACIENTE], // el paciente, solo los suyos
  DOCUMENTOS_ELIMINAR: [ADMIN, MEDICO],

  // Auditoría (RF-5.1): solo lectura y solo administrador; nadie inserta registros a mano (INC-08)
  AUDITORIA_VER: [ADMIN],
});

module.exports = { ROLES, PERMISOS };
