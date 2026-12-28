// js/modules/liquidacion/liquidacion.utils.js

export function formatearCLP(valor) {
  if (valor === null || valor === undefined || isNaN(valor)) return "$0";
  return "$" + Math.round(valor).toLocaleString("es-CL");
}

export const formatCurrency = (value) =>
  new Intl.NumberFormat("es-CL", {
    style: "currency",
    currency: "CLP"
  }).format(value || 0);

export function procesarMonto(montoTexto) {
  if (montoTexto === null || montoTexto === undefined) return 0;

  const limpio = String(montoTexto)
    .replace(/\./g, "")
    .replace(",", ".");

  const numero = parseFloat(limpio);

  return isNaN(numero) ? 0 : numero;
}

export function normalizarTextoPDF(texto) {
  return String(texto || "")
    .replace(/[^\S\r\n]+/g, " ")
    .replace(/[^\x20-\x7EÁÉÍÓÚÜÑáéíóúüñ().,%$\/\-+]/g, " ")
    .trim();
}

export function obtenerJornadaMaxima(mes, año) {
  const meses = {
    ENERO: 1,
    FEBRERO: 2,
    MARZO: 3,
    ABRIL: 4,
    MAYO: 5,
    JUNIO: 6,
    JULIO: 7,
    AGOSTO: 8,
    SEPTIEMBRE: 9,
    OCTUBRE: 10,
    NOVIEMBRE: 11,
    DICIEMBRE: 12
  };

  const mesIndex = meses[String(mes || "").toUpperCase()] || 0;

  // 42 horas desde abril 2026
  if (año > 2026 || (año === 2026 && mesIndex >= 4)) {
    return 42;
  }

  // 44 horas desde mayo 2024
  if (año > 2024 || (año === 2024 && mesIndex >= 5)) {
    return 44;
  }

  return 45;
}

export function escaparRegex(texto) {
  return String(texto || "").replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&");
}
