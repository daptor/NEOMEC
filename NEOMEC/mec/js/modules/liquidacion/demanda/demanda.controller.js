// MEC 1.1 — Controller Demanda HRA
// Orquesta lectura del PDF, extracción, cálculo y UI.
// No modifica el flujo mensual ni el HRA existente.

import {
  leerPdfComoTextoCompletoDemanda,
  extraerIdentificacionLiquidacionDemandaHRA,
  extraerSC,
  extraerSobretiempoPagado
} from "./demanda.parser.js";

import {
  construirDataReporte
} from "./demanda.calculos.js";

import {
  renderReporte
} from "./demanda.ui.js";

function procesarMontoCLP(txt) {
  return parseFloat(
    String(txt || "").replace(/\./g, "").replace(",", ".")
  ) || 0;
}

function obtenerJornadaSeleccionada() {
  const selectJornada = document.getElementById("jornada");

  if (selectJornada) {
    const valor = String(selectJornada.value || "").trim();
    const texto = String(
      selectJornada.options?.[selectJornada.selectedIndex]?.text || ""
    ).trim();

    const combinado = `${valor} ${texto}`.toLowerCase();

    if (combinado.includes("44")) return 44;
    if (combinado.includes("42")) return 42;
    if (combinado.includes("40")) return 40;
    if (combinado.includes("30")) return 30;
    if (combinado.includes("25")) return 25;
    if (combinado.includes("20")) return 20;

    const numero = Number(valor.replace(",", "."));
    if (Number.isFinite(numero) && numero > 0) {
      return numero;
    }
  }

  return null;
}

let __demandaCtx = null;



function conectarRecalculoBonos(contenedor) {
  const btn = contenedor.querySelector("#demanda_btn_recalcular");
  const btnIgual = contenedor.querySelector("#demanda_btn_usar_igual");

  if (!btn || !btnIgual) return;

  btn.addEventListener("click", function () {
    if (!__demandaCtx) return;

    const inBaut = contenedor.querySelector("#demanda_baut_manual");
    const inBpaut = contenedor.querySelector("#demanda_bpaut_manual");

    let bautManual = procesarMontoCLP(inBaut ? inBaut.value : 0);
    let bpautManual = procesarMontoCLP(inBpaut ? inBpaut.value : 0);

    if (bautManual > 0 && bpautManual === 0) {
      bpautManual = bautManual;
    }

    if (bpautManual > 0 && bautManual === 0) {
      bautManual = bpautManual;
    }

    const bautNorm = bautManual || 0;
    const bpautNorm = bpautManual || 0;

    const sueldoBaseParaSC =
      __demandaCtx.sueldoBaseNormalizado ||
      __demandaCtx.sueldoBaseDetectado ||
      0;

    const sc = sueldoBaseParaSC + bautNorm + bpautNorm;

    const data = construirDataReporte({
      identificacion: __demandaCtx.identificacion,

      jornada: __demandaCtx.jornada,

      tipoSueldoBase: __demandaCtx.tipoSueldoBase,
      glosaSueldoBase: __demandaCtx.glosaSueldoBase,

      sueldoBaseDetectado: __demandaCtx.sueldoBaseDetectado,
      sueldoBaseNormalizado: __demandaCtx.sueldoBaseNormalizado,
      sueldoBaseFueNormalizado: __demandaCtx.sueldoBaseFueNormalizado,
      advertenciaSueldoBase: __demandaCtx.advertenciaSueldoBase,

      horasBaseDetectadas: __demandaCtx.horasBaseDetectadas,
      diasBaseDetectados: __demandaCtx.diasBaseDetectados,

      baut: __demandaCtx.baut,
      bpaut: __demandaCtx.bpaut,

      bautNorm,
      bpautNorm,
      ambosCero: false,
      requiereBonosManual: false,
      bonosProporcionalesPorLiquidacionParcial:
        __demandaCtx.bonosProporcionalesPorLiquidacionParcial || false,
      advertenciaBonos: __demandaCtx.bonosProporcionalesPorLiquidacionParcial
        ? "Los bonos pactados fueron ingresados manualmente porque la liquidación tiene menos de 30 días y los bonos detectados en PDF podían estar proporcionalizados."
        : "",

      sc,
      st: __demandaCtx.st,
    });

    renderReporte(contenedor, data);
    conectarRecalculoBonos(contenedor);
  });

  btnIgual.addEventListener("click", function () {
    const inBaut = contenedor.querySelector("#demanda_baut_manual");
    const inBpaut = contenedor.querySelector("#demanda_bpaut_manual");

    if (inBaut && inBpaut) {
      inBpaut.value = inBaut.value;
    }
  });
}

async function analizarArchivoDemandaHora() {
  try {
    const fileEl = document.getElementById("fileInput");
    const file = fileEl && fileEl.files ? fileEl.files[0] : null;

    const contenedor = document.getElementById("resultadoAnalisis");

    if (!file) {
      alert("⚠ Debes seleccionar una liquidación PDF.");
      return;
    }

    if (!contenedor) {
      alert("❌ No existe #resultadoAnalisis en el HTML.");
      return;
    }

    if (typeof pdfjsLib === "undefined") {
      alert("❌ No está cargado pdfjsLib.");
      return;
    }

    const jornada = obtenerJornadaSeleccionada();
    const textoCompleto = await leerPdfComoTextoCompletoDemanda(file);

    const identificacion =
      extraerIdentificacionLiquidacionDemandaHRA(textoCompleto);

    const scObj = extraerSC(textoCompleto);

    const {
      tipoSueldoBase,
      glosaSueldoBase,
      sueldoBaseDetectado,
      sueldoBaseNormalizado,
      sueldoBaseFueNormalizado,
      advertenciaSueldoBase,
      horasBaseDetectadas,
      diasBaseDetectados,
      baut,
      bpaut,
      bautNorm,
      bpautNorm,
      ambosCero,
      requiereBonosManual,
      bonosProporcionalesPorLiquidacionParcial,
      advertenciaBonos,
      sc,
    } = scObj;

    const st = extraerSobretiempoPagado(textoCompleto);

    const data = construirDataReporte({
      identificacion,
      jornada,
      tipoSueldoBase,
      glosaSueldoBase,
      sueldoBaseDetectado,
      sueldoBaseNormalizado,
      sueldoBaseFueNormalizado,
      advertenciaSueldoBase,
      horasBaseDetectadas,
      diasBaseDetectados,
      baut,
      bpaut,
      bautNorm,
      bpautNorm,
      ambosCero,
      requiereBonosManual,
      bonosProporcionalesPorLiquidacionParcial,
      advertenciaBonos,
      sc,
      st,
    });

    __demandaCtx = {
      identificacion,
      jornada,
      tipoSueldoBase,
      glosaSueldoBase,
      sueldoBaseDetectado,
      sueldoBaseNormalizado,
      sueldoBaseFueNormalizado,
      advertenciaSueldoBase,
      horasBaseDetectadas,
      diasBaseDetectados,
      baut,
      bpaut,
      requiereBonosManual,
      bonosProporcionalesPorLiquidacionParcial,
      st,
    };

    renderReporte(contenedor, data);
    conectarRecalculoBonos(contenedor);
  } catch (e) {
    console.error("❌ Error en analizarArchivoDemandaHora():", e);
    alert("❌ Error analizando Demanda. Revisa consola.");
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const boton = document.getElementById("demandaBtn");

  if (boton) {
    boton.addEventListener("click", analizarArchivoDemandaHora);
  }
});

export {
  analizarArchivoDemandaHora
};
