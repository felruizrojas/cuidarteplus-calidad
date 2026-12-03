/**
 * Normaliza un RUT removiendo los puntos y espacios y dejando el dígito verificador en mayúscula.
 * Ejemplo: "12.345.678-k" -> "12345678-K"
 */
function normalizeRut(rut) {
  if (!rut) return rut;
  return String(rut).replace(/[.\s]/g, "").toUpperCase();
}

// Dígito verificador de un RUT chileno (algoritmo módulo 11)
function calcularDv(numero) {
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

const FORMATO_RUT = /^(\d{1,2}(\.\d{3}){2}|\d{7,8})-[\dkK]$/;

/**
 * Valida formato y dígito verificador (corrige INC-01 / INC-09: v1 solo revisaba el formato).
 */
function rutValido(rut) {
  if (typeof rut !== "string" || !FORMATO_RUT.test(rut.trim())) return false;
  const [numero, dv] = normalizeRut(rut).split("-");
  return calcularDv(numero) === dv;
}

module.exports = {
  normalizeRut,
  calcularDv,
  rutValido,
};
