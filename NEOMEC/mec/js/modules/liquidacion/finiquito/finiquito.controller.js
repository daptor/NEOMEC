// =====================================================
// MEC 1.1 — FINIQUITO — CONTROLLER
// =====================================================
// RESPONSABILIDAD:
// - Leer datos de la pantalla
// - Validar entradas
// - Coordinar parser + cálculos + UI
// - Manejar botón Calcular
// - Manejar botón Borrar
//
// ESTE ARCHIVO NO CONTIENE FÓRMULAS.
// ESTE ARCHIVO NO LEE DIRECTAMENTE LOS PDFs.
// =====================================================

import {
  parsearFiniquitoPDFs
} from "./finiquito.parser.js";

import {
  calcularFiniquito
} from "./finiquito.calculos.js";

import {
  mostrarResultadoFiniquito,
  mostrarResultadosNoFiniquito,
  mostrarRevisionDiasLiquidaciones,
  limpiarResultadosFiniquito
} from "./finiquito.ui.js";


// =====================================================
// OBTENER ELEMENTOS
// =====================================================

function obtenerElementos() {

  return {
    fechaInicioContrato:
      document.getElementById(
        "fechaInicioContrato"
      ),

    fechaDesvinculacion:
      document.getElementById(
        "fechaDesvinculacion"
      ),

    diasVacacionesPendientes:
      document.getElementById(
        "diasVacacionesPendientes"
      ),

    diasTrabajadosUltimoMes:
      document.getElementById(
        "diasTrabajadosUltimoMes"
      ),

    fileFiniquito:
      document.getElementById(
        "fileFiniquito"
      ),

    calcularFiniquito:
      document.getElementById(
        "calcularFiniquito"
      ),

    refrescarFiniquito:
      document.getElementById(
        "refrescarFiniquito"
      )
  };
}


// =====================================================
// VALIDAR DATOS
// =====================================================

function validarDatos(
  elementos
) {

  const fechaInicio =
    new Date(
      elementos.fechaInicioContrato.value
    );

  const fechaDesvinculacion =
    new Date(
      elementos.fechaDesvinculacion.value
    );

  if (
    isNaN(fechaInicio) ||
    isNaN(fechaDesvinculacion)
  ) {

    alert(
      "Por favor, ingrese fechas válidas."
    );

    return null;
  }


  if (
    fechaDesvinculacion <
    fechaInicio
  ) {

    alert(
      "La fecha de desvinculación no puede ser anterior a la fecha de inicio del contrato."
    );

    return null;
  }


  const diasVacacionesPendientes =
    parseInt(
      elementos.diasVacacionesPendientes.value,
      10
    ) || 0;


  const diasTrabajadosUltimoMes =
    parseInt(
      elementos.diasTrabajadosUltimoMes.value,
      10
    ) || 0;


  if (
    diasVacacionesPendientes < 0 ||
    diasTrabajadosUltimoMes < 0
  ) {

    alert(
      "Los días ingresados no pueden ser negativos."
    );

    return null;
  }


  const archivos =
    elementos.fileFiniquito.files;


  if (
    !archivos ||
    archivos.length !== 3
  ) {

    alert(
      "Debes subir exactamente 3 archivos PDF con las últimas liquidaciones de sueldo."
    );

    return null;
  }


  return {
    fechaInicioContrato:
      fechaInicio,

    fechaDesvinculacion:
      fechaDesvinculacion,

    diasVacacionesPendientes:
      diasVacacionesPendientes,

    diasTrabajadosUltimoMes:
      diasTrabajadosUltimoMes,

    archivos
  };
}


// =====================================================
// CALCULAR FINIQUITO
// =====================================================

async function calcular() {

  const elementos =
    obtenerElementos();


  if (
    !elementos.fechaInicioContrato ||
    !elementos.fechaDesvinculacion ||
    !elementos.diasVacacionesPendientes ||
    !elementos.diasTrabajadosUltimoMes ||
    !elementos.fileFiniquito
  ) {

    return;
  }


  const datos =
    validarDatos(
      elementos
    );


  if (!datos) {
    return;
  }


  try {

    const resultadosPDF =
      await parsearFiniquitoPDFs(
        datos.archivos
      );


    if (
      !resultadosPDF ||
      !Array.isArray(
        resultadosPDF.resultadosPDF
      )
    ) {

      alert(
        "No fue posible procesar las 3 liquidaciones."
      );

      return;
    }


    // Primer filtro: revisar los días declarados en cada liquidación.
    mostrarRevisionDiasLiquidaciones(resultadosPDF.resultadosPDF);

    const diasNoDetectados = resultadosPDF.resultadosPDF.filter(item =>
      item.diasTrabajados === null || item.diasTrabajados === undefined || !Number.isFinite(Number(item.diasTrabajados))
    );
    if (diasNoDetectados.length) {
      alert("No fue posible identificar los días trabajados en una o más liquidaciones. Revisa esos documentos: NEOMEC no puede clasificarlos automáticamente.");
      return;
    }

    const liquidacionesRechazadas = resultadosPDF.resultadosPDF.filter(item =>
      Number(item.diasTrabajados) <= 27
    );
    if (liquidacionesRechazadas.length) {
      alert("Una o más liquidaciones informan 27 días trabajados o menos. NEOMEC las rechaza para este cálculo. Debes seleccionar liquidaciones que cumplan el criterio antes de continuar.");
      return;
    }

    const liquidacionesAdvertidas = resultadosPDF.resultadosPDF.filter(item =>
      Number(item.diasTrabajados) === 28 || Number(item.diasTrabajados) === 29
    );
    if (liquidacionesAdvertidas.length) {
      const continuar = confirm("Una o más liquidaciones tienen 28 o 29 días. Se permite continuar, pero debes verificar el motivo de los días faltantes. ¿Deseas continuar con el cálculo?");
      if (!continuar) return;
    }

    const autorizacionPlan = await MEC.planes.consumir("calculos_finiquito");
    if (!autorizacionPlan.permitido) return;

    const resultado =
      calcularFiniquito({
        fechaInicioContrato:
          datos.fechaInicioContrato,

        fechaDesvinculacion:
          datos.fechaDesvinculacion,

        diasVacacionesPendientes:
          datos.diasVacacionesPendientes,

        diasTrabajadosUltimoMes:
          datos.diasTrabajadosUltimoMes,

        resultadosPDF:
          resultadosPDF.resultadosPDF
      });


    if (!resultado) {

      alert(
        "No se pudo calcular el sueldo promedio. Verifica que los PDFs sean correctos."
      );

      return;
    }


    mostrarResultadoFiniquito(
      resultado
    );


    mostrarResultadosNoFiniquito(
      resultadosPDF.resultadosPDF,
      resultado
    );

  } catch (error) {

    console.error(
      "Error en cálculo de Finiquito:",
      error
    );

    alert(
      "No fue posible procesar el Finiquito. Verifica que los 3 archivos PDF sean liquidaciones válidas."
    );
  }
}


// =====================================================
// REFRESCAR / BORRAR
// =====================================================

function refrescar() {

  const elementos =
    obtenerElementos();


  if (
    elementos.fechaInicioContrato
  ) {
    elementos.fechaInicioContrato.value = "";
  }


  if (
    elementos.fechaDesvinculacion
  ) {
    elementos.fechaDesvinculacion.value = "";
  }


  if (
    elementos.diasVacacionesPendientes
  ) {
    elementos.diasVacacionesPendientes.value = "";
  }


  if (
    elementos.diasTrabajadosUltimoMes
  ) {
    elementos.diasTrabajadosUltimoMes.value = "";
  }


  if (
    elementos.fileFiniquito
  ) {
    elementos.fileFiniquito.value = "";
  }


  limpiarResultadosFiniquito();
}


// =====================================================
// INICIALIZAR
// =====================================================

export function inicializarFiniquito() {

  const elementos =
    obtenerElementos();


  if (
    elementos.calcularFiniquito
  ) {

    elementos.calcularFiniquito
      .addEventListener(
        "click",
        calcular
      );
  }


  if (
    elementos.refrescarFiniquito
  ) {

    elementos.refrescarFiniquito
      .addEventListener(
        "click",
        refrescar
      );
  }
}


// =====================================================
// EXPORTAR FUNCIONES
// =====================================================

document.addEventListener(
  "DOMContentLoaded",
  () => {
    inicializarFiniquito();
  }
);

export {
  calcular,
  refrescar
};