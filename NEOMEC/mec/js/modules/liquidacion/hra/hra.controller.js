// MEC 1.1 — Controller HRA
// Flujo independiente para cálculo por hora.

import {
  parsearLiquidacionHRA
} from './hra.parser.js';

import {
  calcularLiquidacionHRA
} from './hra.calculos.js';

import {
  renderizarLiquidacionHRA,
  obtenerDatosReportePremioManualHRA
} from './hra.ui.js';

function existeArchivoPremioCargado() {
  return !!document.getElementById('filePremio')?.files?.[0];
}

function obtenerDatosManualGlobalHRA() {
  const datosDesdeModulo =
    typeof obtenerDatosReportePremioManualHRA === 'function'
      ? obtenerDatosReportePremioManualHRA()
      : null;

  if (datosDesdeModulo) {
    return datosDesdeModulo;
  }

  if (typeof window !== 'undefined') {
    return window.datosReportePremioManualHRA || null;
  }

  return null;
}

function resolverDatosReportePremioHRA(datosReportePremioRecibidos = null) {
  const hayPDFPremio =
    existeArchivoPremioCargado();

  const datosManualHRA =
    obtenerDatosManualGlobalHRA();

  /*
   * Prioridad:
   * 1) Si hay PDF de premio cargado, usar ese flujo normal.
   * 2) Si NO hay PDF y sí hay datos manuales validados, usar manual.
   * 3) Si no hay nada manual, usar lo recibido por parámetro.
   */

  if (hayPDFPremio) {
    return datosReportePremioRecibidos;
  }

  if (datosManualHRA) {
    return datosManualHRA;
  }

  return datosReportePremioRecibidos;
}

export async function analizarArchivoHRA({
  archivo,
  contenedor,
  datosReportePremio = null
}) {
  if (!archivo) {
    throw new Error(
      'No se recibió el archivo de liquidación HRA.'
    );
  }

  if (!contenedor) {
    throw new Error(
      'No existe el contenedor de resultados.'
    );
  }

  try {
    const datos =
      await parsearLiquidacionHRA(
        archivo
      );

    const datosReportePremioFinal =
      resolverDatosReportePremioHRA(
        datosReportePremio
      );

    const autorizacionPlan = await MEC.planes.consumir('analisis_liquidaciones');
    if (!autorizacionPlan.permitido) return null;

    const resultado =
      calcularLiquidacionHRA(
        datos,
        datosReportePremioFinal
      );

    window.ultimoResultadoLiquidacion =
      resultado;

    renderizarLiquidacionHRA(
      resultado,
      contenedor
    );

    return resultado;

  } catch (error) {
    contenedor.innerHTML =
      `<p class="error">
        No fue posible analizar la liquidación HRA:
        ${error.message}
      </p>`;

    throw error;
  }
}
