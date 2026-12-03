// Reglas compartidas por los formularios del frontend (las mismas que aplica el backend).

// Dígito verificador de un RUT chileno (módulo 11)
export function calcularDv(numero) {
  let suma = 0;
  let factor = 2;
  for (const d of String(numero).split("").reverse()) {
    suma += Number(d) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const resto = 11 - (suma % 11);
  if (resto === 11) return "0";
  if (resto === 10) return "K";
  return String(resto);
}

// RUT válido: formato (con o sin puntos) y dígito verificador correcto (corrige INC-01)
export function rutValido(rut) {
  if (typeof rut !== "string" || !/^(\d{1,2}(\.\d{3}){2}|\d{7,8})-[\dkK]$/.test(rut.trim())) return false;
  const [numero, dv] = rut.replace(/[.\s]/g, "").toUpperCase().split("-");
  return calcularDv(numero) === dv;
}

export const MENSAJE_RUT = "El RUT no es válido: revise el dígito verificador (ej: 12.345.678-5)";

// Política de contraseñas del ERS 2.4 (corrige INC-02)
export const REGLAS_CONTRASENA = [
  { id: "largo", texto: "Al menos 12 caracteres", prueba: (c) => c.length >= 12 },
  { id: "mayuscula", texto: "Una letra mayúscula", prueba: (c) => /[A-ZÁÉÍÓÚÑ]/.test(c) },
  { id: "minuscula", texto: "Una letra minúscula", prueba: (c) => /[a-záéíóúñ]/.test(c) },
  { id: "numero", texto: "Un número", prueba: (c) => /\d/.test(c) },
  { id: "simbolo", texto: "Un símbolo (por ejemplo ! # $ %)", prueba: (c) => /[^A-Za-z0-9ÁÉÍÓÚÑáéíóúñ]/.test(c) },
];

export const cumplePolitica = (c) => typeof c === "string" && REGLAS_CONTRASENA.every((r) => r.prueba(c));

export const MENSAJE_POLITICA = "La contraseña debe tener al menos 12 caracteres, una mayúscula, una minúscula, un número y un símbolo";
