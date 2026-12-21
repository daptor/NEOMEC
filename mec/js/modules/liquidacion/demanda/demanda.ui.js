// MEC 1.1 — UI Demanda HRA
// Renderiza el reporte individual, acumulado y consolidado.
// La lógica de cálculo permanece en demanda.calculos.js.

import { formatearCLP } from "../liquidacion.utils.js";
import { slugArchivoDemandaHRA } from "./demanda.parser.js";

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function formatearNumero(valor, decimales = 3) {
  if (valor === null || valor === undefined || isNaN(valor)) return "—";
  return Number(valor).toLocaleString("es-CL", {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimales,
  });
}

  function notaHorasItem(encontrado, horasDetectadas, horasUsadas, esEstimado) {
    if (esEstimado && horasUsadas != null) {
      return (
        "Horas implícitas reconstruidas: monto pagado empresa dividido por valor hora empresa sin bonos del ítem = " +
        formatearNumero(horasUsadas, 3)
      );
    }

    if (horasDetectadas != null) {
      return "Horas detectadas en PDF: " + formatearNumero(horasDetectadas, 3);
    }

    if (encontrado) {
      return "Ítem encontrado, pero no fue posible reconstruir horas implícitas.";
    }

    return "No encontrado";
  }


  function filaComparacion(nombre, pagado, esp, dif, notaExtra) {
    const estado = esp == null ? "⚪" : Math.abs(dif) < 1 ? "🟢" : "🔴";
    const difTxt = dif == null ? "—" : formatearCLP(dif);
    const espTxt = esp == null ? "—" : formatearCLP(esp);

    return (
      "<tr>" +
      '<td style="padding:8px; border-bottom:1px solid #eee;">' +
      estado +
      " " +
      escapeHtml(nombre) +
      (notaExtra
        ? '<div style="font-size:12px;color:#6b7280;">' +
          escapeHtml(notaExtra) +
          "</div>"
        : "") +
      "</td>" +
      '<td style="padding:8px; border-bottom:1px solid #eee; text-align:right;">' +
      formatearCLP(pagado || 0) +
      "</td>" +
      '<td style="padding:8px; border-bottom:1px solid #eee; text-align:right;">' +
      espTxt +
      "</td>" +
      '<td style="padding:8px; border-bottom:1px solid #eee; text-align:right;"><strong>' +
      difTxt +
      "</strong></td>" +
      "</tr>"
    );
  }

  // Guardamos el último reporte generado para poder descargar informe individual HTML
  let __ultimoReporteDemandaHRA = null;
  let __ultimoReporteDemandaHRAHtml = "";

  // Etapa 3 — Acumulador interno de reportes Demanda HRA
  let __acumuladoDemandaHRA = [];


  // -------------------- Render / Recalc --------------------
  function renderReporte(contenedor, data) {
    __ultimoReporteDemandaHRA = data;
    __ultimoReporteDemandaHRAHtml = generarHtmlInformeIndividualDemandaHRA(data);

const {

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

  baseEmpresaSinBonosParaValorHora,

  valorHoraBase,
  valorHoraEmpresa,

  valoresHoraEmpresaItems,
  valoresHoraCorrectosItems,

  metodoCalculo,
  descripcionMetodo,
  warningCalculo,

  st,
  esperado,
  difs,
  totales,
} = data;

    const requiereIngresoManualBonos = !!data.requiereBonosManual;
      const idLiq = data.identificacion || {};

    const bloqueIdentificacionLiquidacion = `
      <div style="margin-bottom:12px; padding:12px; border:1px solid #bfdbfe; background:#eff6ff; border-radius:10px;">
        <div style="font-weight:700; color:#1e3a8a; margin-bottom:8px;">
          Identificación de la liquidación
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; font-size:13px;">
          <div>
            <span style="color:#6b7280;">Trabajador:</span>
            <strong>${escapeHtml(idLiq.nombreTrabajador || "No detectado")}</strong>
          </div>

          <div>
            <span style="color:#6b7280;">RUT:</span>
            <strong>${escapeHtml(idLiq.rutTrabajador || "No detectado")}</strong>
          </div>

          <div>
            <span style="color:#6b7280;">Periodo:</span>
            <strong>${escapeHtml(idLiq.periodoTexto || "No detectado")}</strong>
          </div>

          <div>
            <span style="color:#6b7280;">Cargo:</span>
            <strong>${escapeHtml(idLiq.cargo || "No detectado")}</strong>
          </div>
        </div>

        ${
          idLiq.advertenciaIdentificacion
            ? `
              <div style="margin-top:8px; font-size:12px; color:#92400e;">
                ${escapeHtml(idLiq.advertenciaIdentificacion)}
              </div>
            `
            : ""
        }
      </div>
    `;

    const bloqueInputManual = requiereIngresoManualBonos
      ? `
        <div style="margin-top:10px; padding:10px; border:1px solid #fde68a; background:#fffbeb; border-radius:10px;">
          <div style="color:#92400e; font-weight:700; margin-bottom:6px;">
            ⚠ Bonos pactados requieren ingreso manual
          </div>
          <div style="font-size:12px; color:#92400e; margin-bottom:8px;">
            ${
              sueldoBaseFueNormalizado
                ? "Esta liquidación tiene menos de 30 días pagados. Los bonos detectados en PDF pueden estar proporcionalizados, por lo que no se usan automáticamente para calcular el Sueldo Convenido mensual."
                : "No se puede inferir el valor pactado solo con este PDF. Puedes ingresar el bono pactado para recalcular."
            }
            Si ambos bonos son iguales, basta con ingresar uno.
          </div>

          <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; align-items:end;">
            <label style="font-size:12px; color:#374151;">
              Bono asistencia pactado mensual (CLP)
              <input id="demanda_baut_manual" type="text" placeholder="Ej: 9115"
                style="width:100%; padding:8px; border:1px solid #e5e7eb; border-radius:8px;" />
            </label>

            <label style="font-size:12px; color:#374151;">
              Bono puntualidad pactado mensual (CLP)
              <input id="demanda_bpaut_manual" type="text" placeholder="Ej: 9115"
                style="width:100%; padding:8px; border:1px solid #e5e7eb; border-radius:8px;" />
            </label>
          </div>

          <div style="margin-top:8px; display:flex; gap:8px; flex-wrap:wrap;">
            <button id="demanda_btn_recalcular" type="button"
              style="padding:8px 10px; border-radius:10px; border:1px solid #d1d5db; background:#fff; cursor:pointer;">
              Recalcular con bonos pactados
            </button>

            <button id="demanda_btn_usar_igual" type="button"
              style="padding:8px 10px; border-radius:10px; border:1px solid #d1d5db; background:#fff; cursor:pointer;">
              Usar mismo valor para ambos
            </button>
          </div>
        </div>
      `
      : "";


    const bloqueAdvertenciasSC =
  sueldoBaseFueNormalizado || advertenciaBonos
    ? `
      <div style="margin-bottom:12px; padding:12px; border:1px solid #fbbf24; background:#fffbeb; border-radius:10px;">
        <div style="font-weight:700; color:#92400e; margin-bottom:6px;">
          Advertencias del Sueldo Convenido
        </div>

        ${
          sueldoBaseFueNormalizado
            ? `
              <div style="font-size:12px; color:#92400e; margin-bottom:8px;">
                ${escapeHtml(advertenciaSueldoBase)}
              </div>
              <div style="font-size:12px; color:#374151;">
                Sueldo base pagado en PDF: <strong>${formatearCLP(sueldoBaseDetectado)}</strong><br>
                Días pagados detectados: <strong>${escapeHtml(String(diasBaseDetectados ?? ""))}</strong><br>
                Sueldo base normalizado a 30 días: <strong>${formatearCLP(sueldoBaseNormalizado)}</strong>
              </div>
            `
            : ""
        }

        ${
          advertenciaBonos
            ? `
              <div style="font-size:12px; color:#92400e; margin-top:8px;">
                ${escapeHtml(advertenciaBonos)}
              </div>
            `
            : ""
        }
      </div>
    `
    : "";
 

    const bloqueMetodoHRA =
      tipoSueldoBase === "part-time-hra"
        ? `
          <div>Horas HRA detectadas: <strong>${escapeHtml(
            String(horasBaseDetectadas ?? "No detectadas")
          )}</strong></div>
          <div style="margin-top:8px;">Fórmula aplicada:</div>
          <div><strong>valorHoraBase = SC / horas HRA</strong></div>
          <div style="font-size:12px;color:#6b7280;">
            No se infiere jornada semanal. Se usa directamente la cantidad de horas HRA del PDF.
          </div>
        `
        : "";

    const bloqueMetodoMensual =
      tipoSueldoBase === "mensual"
        ? `
          <div>Jornada seleccionada: <strong>${
            jornada == null ? "No detectada" : escapeHtml(String(jornada))
          }</strong></div>
          <div style="margin-top:8px;">Fórmula aplicada:</div>
          <div><strong>valorHoraBase = (SC / 30) × (28 / (jornada × 4))</strong></div>
        `
        : "";

    const bloqueMetodoNoDetectado =
      tipoSueldoBase !== "part-time-hra" && tipoSueldoBase !== "mensual"
        ? `
          <div>No se detectó un sueldo base válido.</div>
        `
        : "";

    contenedor.innerHTML =
      '<div style="border:2px solid #ddd; border-radius:12px; padding:14px; background:#fafafa; margin-bottom:16px;">' +
      '<h2 style="margin:0 0 10px 0;">MEC — Demanda</h2>' +
      bloqueIdentificacionLiquidacion +
      bloqueAdvertenciasSC +

      '<div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">' +

      // Bloque SC
      '<div style="background:#fff; border:1px solid #eee; border-radius:10px; padding:10px;">' +
      '<h3 style="margin:0 0 8px 0; font-size:16px;">Sueldo Convenido</h3>' +

"<div>" +
escapeHtml(glosaSueldoBase || "Sueldo base") +
" pagado PDF: <strong>" +
formatearCLP(sueldoBaseDetectado) +
"</strong>" +
(sueldoBaseFueNormalizado
  ? '<div style="font-size:12px;color:#92400e;">Sueldo base normalizado a 30 días para SC: <strong>' +
    formatearCLP(sueldoBaseNormalizado) +
    "</strong></div>"
  : "") +

      (horasBaseDetectadas != null
        ? '<div style="font-size:12px;color:#6b7280;">Horas HRA: <strong>' +
          escapeHtml(String(horasBaseDetectadas)) +
          "</strong></div>"
        : "") +
      (diasBaseDetectados != null
        ? '<div style="font-size:12px;color:#6b7280;">Días: <strong>' +
          escapeHtml(String(diasBaseDetectados)) +
          "</strong></div>"
        : "") +
      '<div style="font-size:12px;color:#6b7280;">Tipo base: <strong>' +
      escapeHtml(String(tipoSueldoBase || "no-detectado")) +
      "</strong></div>" +
      "</div>" +

      '<div style="margin-top:8px; font-size:12px; color:#6b7280;">Detectado en PDF</div>' +
      "<div>BONO ASISTENCIA AUT.: <strong>" +
      formatearCLP(baut) +
      "</strong></div>" +
      "<div>BONO PUNTUALIDAD AUT.: <strong>" +
      formatearCLP(bpaut) +
      "</strong></div>" +

      '<div style="margin-top:8px; font-size:12px; color:#6b7280;">Pactado normalizado</div>' +
      "<div>BONO ASISTENCIA AUT. pactado: <strong>" +
      formatearCLP(bautNorm) +
      "</strong></div>" +
      "<div>BONO PUNTUALIDAD AUT. pactado: <strong>" +
      formatearCLP(bpautNorm) +
      "</strong></div>" +

      '<div style="margin-top:8px;">SC = Sueldo base corregido + bonos pactados</div>' +
      '<div style="font-size:18px; margin-top:4px;">Sueldo Convenido: <strong>' +
      formatearCLP(sc) +
      "</strong></div>" +

      bloqueInputManual +

      "</div>" +

      // Bloque Fórmula aplicada
      '<div style="background:#fff; border:1px solid #eee; border-radius:10px; padding:10px;">' +
      '<h3 style="margin:0 0 8px 0; font-size:16px;">Cálculo valor hora aplicado</h3>' +
      '<div>Método: <strong>' +
      escapeHtml(metodoCalculo || "no-detectado") +
      "</strong></div>" +
      '<div style="font-size:12px;color:#6b7280; margin-bottom:8px;">' +
      escapeHtml(descripcionMetodo || "") +
      "</div>" +
      bloqueMetodoHRA +
      bloqueMetodoMensual +
      bloqueMetodoNoDetectado +
      '<div style="margin-top:8px;">Valor hora corregido con SC: <strong>' +
      (valorHoraBase == null ? "—" : formatearCLP(valorHoraBase)) +
      "</strong></div>" +
      (valorHoraBase != null
        ? '<div style="font-size:12px;color:#6b7280;">Valor exacto SC: ' +
          escapeHtml(formatearNumero(valorHoraBase, 6)) +
          "</div>"
        : "") +
      '<div style="margin-top:8px;">Valor hora empresa estimado: <strong>' +
      (valorHoraEmpresa == null ? "—" : formatearCLP(valorHoraEmpresa)) +
      "</strong></div>" +
      (valorHoraEmpresa != null
        ? '<div style="font-size:12px;color:#6b7280;">Valor exacto empresa: ' +
          escapeHtml(formatearNumero(valorHoraEmpresa, 6)) +
          "</div>"
        : "") +
      (warningCalculo
        ? '<div style="margin-top:8px;color:#b45309;"><strong>' +
          escapeHtml(warningCalculo) +
          "</strong></div>"
        : "") +
      "</div>" +

      "</div>" +
      "</div>" +

      // Comparación sobretiempo
      '<div style="border:1px solid #eee; border-radius:12px; padding:14px; background:#fff;">' +
      '<h2 style="margin:0 0 10px 0;">Comparación sobretiempo</h2>' +
      '<table style="width:100%; border-collapse:collapse;">' +
      "<thead>" +
      "<tr>" +
      '<th style="text-align:left; padding:8px; border-bottom:2px solid #eee;">Ítem</th>' +
      '<th style="text-align:right; padding:8px; border-bottom:2px solid #eee;">Pagado empresa</th>' +
      '<th style="text-align:right; padding:8px; border-bottom:2px solid #eee;">Esperado con SC</th>' +
      '<th style="text-align:right; padding:8px; border-bottom:2px solid #eee;">Diferencia adeudada</th>' +
      "</tr>" +
      "</thead>" +
"<tbody>" +
(
  st.horasExtras50Encontrado
    ? filaComparacion(
        "HORAS EXTRAS 50%",
        st.pagadoHorasExtras50,
        esperado.horasExtras50,
        difs.horasExtras50,
        notaHorasItem(
          st.horasExtras50Encontrado,
          st.horasExtras50,
          esperado.horasUsadas.horasExtras50,
          esperado.horasSonEstimadas.horasExtras50
        )
      )
    : ""
) +
(
  st.horasExtrasDomingoEncontrado
    ? filaComparacion(
        "HORAS EXTRAS DOMINGO",
        st.pagadoHorasExtrasDomingo,
        esperado.horasExtrasDomingo,
        difs.horasExtrasDomingo,
        notaHorasItem(
          st.horasExtrasDomingoEncontrado,
          st.horasExtrasDomingo,
          esperado.horasUsadas.horasExtrasDomingo,
          esperado.horasSonEstimadas.horasExtrasDomingo
        )
      )
    : ""
) +
(
  st.recargoDomingoEncontrado
    ? filaComparacion(
        "HORAS RECARGO DOMINGO",
        st.pagadoRecargoDomingo,
        esperado.recargoDomingo,
        difs.recargoDomingo,
        notaHorasItem(
          st.recargoDomingoEncontrado,
          st.horasRecargoDomingo,
          esperado.horasUsadas.horasRecargoDomingo,
          esperado.horasSonEstimadas.horasRecargoDomingo
        )
      )
    : ""
) +
(
  st.recargoFestivoEncontrado
    ? filaComparacion(
        "RECARGO 50% FESTIVO",
        st.pagadoRecargoFestivo,
        esperado.recargoFestivo,
        difs.recargoFestivo,
        notaHorasItem(
          st.recargoFestivoEncontrado,
          st.horasRecargoFestivo,
          esperado.horasUsadas.horasRecargoFestivo,
          esperado.horasSonEstimadas.horasRecargoFestivo
        )
      )
    : ""
) +
      "</tbody>" +
      "</table>" +

      '<div style="margin-top:14px; padding:12px; border:1px solid #bfdbfe; background:#eff6ff; border-radius:12px;">' +
      '<h3 style="margin:0 0 8px 0; font-size:16px; color:#1e3a8a;">Resumen total de esta liquidación</h3>' +
      '<div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:10px;">' +

      '<div style="background:#fff; border:1px solid #dbeafe; border-radius:10px; padding:10px;">' +
      '<div style="font-size:12px; color:#6b7280;">Total pagado empresa</div>' +
      '<div style="font-size:18px; font-weight:700;">' +
      formatearCLP(totales ? totales.totalPagadoEmpresa : 0) +
      '</div>' +
      '</div>' +

      '<div style="background:#fff; border:1px solid #dbeafe; border-radius:10px; padding:10px;">' +
      '<div style="font-size:12px; color:#6b7280;">Total esperado con SC</div>' +
      '<div style="font-size:18px; font-weight:700;">' +
      formatearCLP(totales ? totales.totalEsperadoSC : 0) +
      '</div>' +
      '</div>' +

      '<div style="background:#fff; border:1px solid #dbeafe; border-radius:10px; padding:10px;">' +
      '<div style="font-size:12px; color:#6b7280;">Total diferencia adeudada</div>' +
      '<div style="font-size:18px; font-weight:700; color:' +
      ((totales && totales.totalDiferenciaAdeudada > 0) ? '#b91c1c' : '#166534') +
      ';">' +
      formatearCLP(totales ? totales.totalDiferenciaAdeudada : 0) +
      '</div>' +
      '</div>' +

      '</div>' +
      '</div>' +

      '<div style="margin-top:14px; display:flex; gap:8px; flex-wrap:wrap;">' +

      '<button id="demanda_btn_descargar_informe_individual" type="button" style="padding:10px 12px; border-radius:10px; border:1px solid #1d4ed8; background:#2563eb; color:#fff; cursor:pointer; font-weight:700;">' +
      "Descargar informe individual" +
      "</button>" +

      '<button id="demanda_btn_agregar_acumulado" type="button" style="padding:10px 12px; border-radius:10px; border:1px solid #047857; background:#059669; color:#fff; cursor:pointer; font-weight:700;">' +
      "Agregar al acumulado" +
      "</button>" +

      "</div>" +

      '<div id="demanda_resumen_acumulado"></div>' +

      '<div style="margin-top:10px; font-size:12px; color:#6b7280;">' +
      "* Diferencia adeudada = Esperado con SC - Pagado empresa. Si |diferencia| &lt; 1 peso, se considera correcto." +
      "</div>" +
      '<div style="margin-top:6px; font-size:12px; color:#6b7280;">' +
      "* Si el PDF no informa horas, pero sí informa monto pagado, las horas implícitas se reconstruyen dividiendo el monto pagado por el valor hora empresa sin bonos correspondiente al ítem." +
      "</div>" +
      '<div style="margin-top:6px; font-size:12px; color:#6b7280;">' +
      "* Luego esas mismas horas implícitas se multiplican por el valor hora correcto con bonos del ítem para obtener el monto correcto." +
      "</div>" +
      '<div style="margin-top:6px; font-size:12px; color:#6b7280;">' +
      "* Las horas implícitas reconstruidas deben revisarse, porque no son un dato directo del PDF sino un cálculo inverso desde el monto pagado." +
      "</div>" +
      "</div>";


    const btnDescargarInforme = contenedor.querySelector(
      "#demanda_btn_descargar_informe_individual"
    );

    if (btnDescargarInforme) {
      btnDescargarInforme.addEventListener(
        "click",
        descargarInformeIndividualDemandaHRA
      );
    }
    const btnAgregarAcumulado = contenedor.querySelector(
      "#demanda_btn_agregar_acumulado"
    );

    if (btnAgregarAcumulado) {
      btnAgregarAcumulado.addEventListener(
        "click",
        agregarReporteAlAcumuladoDemandaHRA
      );
    }

    const contenedorAcumulado = contenedor.querySelector(
      "#demanda_resumen_acumulado"
    );

    renderResumenAcumuladoDemandaHRA(contenedorAcumulado);

  }

  function generarFilasInformeIndividualDemandaHRA(data) {
    const { st, esperado, difs } = data;

    if (!st || !esperado || !difs) {
      return (
        "<tr>" +
        '<td colspan="4" style="padding:10px; border:1px solid #e5e7eb;">' +
        "No existen datos de sobretiempo para mostrar." +
        "</td>" +
        "</tr>"
      );
    }

    let html = "";

    function fila(nombre, encontrado, horasDetectadas, horasUsadas, esEstimado, pagado, esperadoItem, diferencia) {
      if (!encontrado) return "";

      const nota = notaHorasItem(
        encontrado,
        horasDetectadas,
        horasUsadas,
        esEstimado
      );

      return (
        "<tr>" +
        '<td style="padding:10px; border:1px solid #e5e7eb;">' +
        "<strong>" +
        escapeHtml(nombre) +
        "</strong>" +
        '<div style="font-size:12px; color:#6b7280; margin-top:4px;">' +
        escapeHtml(nota) +
        "</div>" +
        "</td>" +
        '<td style="padding:10px; border:1px solid #e5e7eb; text-align:right;">' +
        formatearCLP(pagado || 0) +
        "</td>" +
        '<td style="padding:10px; border:1px solid #e5e7eb; text-align:right;">' +
        (esperadoItem == null ? "—" : formatearCLP(esperadoItem)) +
        "</td>" +
        '<td style="padding:10px; border:1px solid #e5e7eb; text-align:right; font-weight:700;">' +
        (diferencia == null ? "—" : formatearCLP(diferencia)) +
        "</td>" +
        "</tr>"
      );
    }

    html += fila(
      "HORAS EXTRAS 50%",
      st.horasExtras50Encontrado,
      st.horasExtras50,
      esperado.horasUsadas ? esperado.horasUsadas.horasExtras50 : null,
      esperado.horasSonEstimadas ? esperado.horasSonEstimadas.horasExtras50 : false,
      st.pagadoHorasExtras50,
      esperado.horasExtras50,
      difs.horasExtras50
    );

    html += fila(
      "HORAS EXTRAS DOMINGO",
      st.horasExtrasDomingoEncontrado,
      st.horasExtrasDomingo,
      esperado.horasUsadas ? esperado.horasUsadas.horasExtrasDomingo : null,
      esperado.horasSonEstimadas ? esperado.horasSonEstimadas.horasExtrasDomingo : false,
      st.pagadoHorasExtrasDomingo,
      esperado.horasExtrasDomingo,
      difs.horasExtrasDomingo
    );

    html += fila(
      "HORAS RECARGO DOMINGO",
      st.recargoDomingoEncontrado,
      st.horasRecargoDomingo,
      esperado.horasUsadas ? esperado.horasUsadas.horasRecargoDomingo : null,
      esperado.horasSonEstimadas ? esperado.horasSonEstimadas.horasRecargoDomingo : false,
      st.pagadoRecargoDomingo,
      esperado.recargoDomingo,
      difs.recargoDomingo
    );

    html += fila(
      "RECARGO 50% FESTIVO",
      st.recargoFestivoEncontrado,
      st.horasRecargoFestivo,
      esperado.horasUsadas ? esperado.horasUsadas.horasRecargoFestivo : null,
      esperado.horasSonEstimadas ? esperado.horasSonEstimadas.horasRecargoFestivo : false,
      st.pagadoRecargoFestivo,
      esperado.recargoFestivo,
      difs.recargoFestivo
    );

    if (!html) {
      html =
        "<tr>" +
        '<td colspan="4" style="padding:10px; border:1px solid #e5e7eb;">' +
        "No se encontraron ítems de sobretiempo en esta liquidación." +
        "</td>" +
        "</tr>";
    }

    return html;
  }

  function generarHtmlInformeIndividualDemandaHRA(data) {
    if (!data) return "";

    const fechaGeneracion = new Date().toLocaleString("es-CL");
    const identificacion = data.identificacion || {};

    const nombreTrabajador =
      identificacion.nombreTrabajador || "No detectado";

    const rutTrabajador =
      identificacion.rutTrabajador || "No detectado";

    const periodoTexto =
      identificacion.periodoTexto || "No detectado";

    const cargo =
      identificacion.cargo || "No detectado";

    const advertenciaIdentificacion =
      typeof identificacion.advertenciaIdentificacion === "string"
        ? identificacion.advertenciaIdentificacion
        : "";

    const jornada = data.jornada;
    const tipoSueldoBase = data.tipoSueldoBase || "no-detectado";
    const glosaSueldoBase = data.glosaSueldoBase || "Sueldo base";

    const sueldoBaseDetectado = data.sueldoBaseDetectado || 0;
    const sueldoBaseNormalizado =
      data.sueldoBaseNormalizado || data.sueldoBaseDetectado || 0;
    const sueldoBaseFueNormalizado = !!data.sueldoBaseFueNormalizado;
    const advertenciaSueldoBase = data.advertenciaSueldoBase || "";

    const horasBaseDetectadas = data.horasBaseDetectadas;
    const diasBaseDetectados = data.diasBaseDetectados;

    const baut = data.baut || 0;
    const bpaut = data.bpaut || 0;
    const bautNorm = data.bautNorm || 0;
    const bpautNorm = data.bpautNorm || 0;
    const advertenciaBonos = data.advertenciaBonos || "";
    const bonosProporcionalesPorLiquidacionParcial =
      !!data.bonosProporcionalesPorLiquidacionParcial;

    const sc = data.sc || 0;
    const valorHoraBase = data.valorHoraBase;
    const valorHoraEmpresa = data.valorHoraEmpresa;
    const metodoCalculo = data.metodoCalculo || "no-detectado";
    const descripcionMetodo = data.descripcionMetodo || "";
    const warningCalculo = data.warningCalculo || "";

    const totales = data.totales || {};
    const totalPagadoEmpresa = totales.totalPagadoEmpresa || 0;
    const totalEsperadoSC = totales.totalEsperadoSC || 0;
    const totalDiferenciaAdeudada = totales.totalDiferenciaAdeudada || 0;

    const colorDiferencia =
      totalDiferenciaAdeudada > 0 ? "#b91c1c" : "#166534";

    const bloqueAdvertencias =
      advertenciaSueldoBase || advertenciaBonos || warningCalculo
        ? (
          '<div style="margin-top:18px; padding:14px; border:1px solid #fbbf24; background:#fffbeb; border-radius:10px;">' +
          '<h2 style="margin:0 0 10px 0; font-size:18px; color:#92400e;">Advertencias</h2>' +
          (
            advertenciaSueldoBase
              ? '<div style="margin-bottom:8px; color:#92400e;">' +
                escapeHtml(advertenciaSueldoBase) +
                "</div>"
              : ""
          ) +
          (
            advertenciaBonos
              ? '<div style="margin-bottom:8px; color:#92400e;">' +
                escapeHtml(advertenciaBonos) +
                "</div>"
              : ""
          ) +
          (
            warningCalculo
              ? '<div style="margin-bottom:8px; color:#92400e;">' +
                escapeHtml(warningCalculo) +
                "</div>"
              : ""
          ) +
          "</div>"
        )
        : "";

    return (
      "<!DOCTYPE html>" +
      '<html lang="es">' +
      "<head>" +
      '<meta charset="UTF-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1.0">' +
      "<title>Informe individual - Demanda HRA</title>" +
      "<style>" +
      "body{font-family:Arial,Helvetica,sans-serif;background:#f3f4f6;color:#111827;margin:0;padding:24px;}" +
      ".doc{max-width:940px;margin:0 auto;background:#fff;border-radius:14px;padding:28px;box-shadow:0 4px 18px rgba(0,0,0,.08);}" +
      "h1{margin:0 0 6px 0;font-size:26px;}" +
      "h2{margin:24px 0 10px 0;font-size:20px;border-bottom:2px solid #e5e7eb;padding-bottom:6px;}" +
      ".muted{color:#6b7280;font-size:13px;}" +
      ".grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;}" +
      ".card{border:1px solid #e5e7eb;background:#fafafa;border-radius:10px;padding:12px;}" +
      ".label{font-size:12px;color:#6b7280;margin-bottom:4px;}" +
      ".valor{font-weight:700;font-size:16px;}" +
      "table{width:100%;border-collapse:collapse;margin-top:10px;}" +
      "th{background:#111827;color:#fff;text-align:left;padding:10px;border:1px solid #111827;}" +
      "td{vertical-align:top;}" +
      ".resumen{display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin-top:12px;}" +
      ".resumen .valor{font-size:20px;}" +
      ".footer{margin-top:24px;padding-top:12px;border-top:1px solid #e5e7eb;color:#6b7280;font-size:12px;}" +
      "@media print{body{background:#fff;padding:0}.doc{box-shadow:none;border-radius:0}}" +
      "</style>" +
      "</head>" +
      "<body>" +
      '<div class="doc">' +

"<h1>Informe individual - Demanda HRA</h1>" +
'<div class="muted">Generado el ' +
escapeHtml(fechaGeneracion) +
"</div>" +

"<h2>Identificación de la liquidación</h2>" +
'<div class="grid">' +

'<div class="card">' +
'<div class="label">Trabajador</div>' +
'<div class="valor">' +
escapeHtml(nombreTrabajador) +
"</div>" +
"</div>" +

'<div class="card">' +
'<div class="label">RUT</div>' +
'<div class="valor">' +
escapeHtml(rutTrabajador) +
"</div>" +
"</div>" +

'<div class="card">' +
'<div class="label">Periodo</div>' +
'<div class="valor">' +
escapeHtml(periodoTexto) +
"</div>" +
"</div>" +

'<div class="card">' +
'<div class="label">Cargo</div>' +
'<div class="valor">' +
escapeHtml(cargo) +
"</div>" +
"</div>" +

"</div>" +

(
  advertenciaIdentificacion
    ? '<div style="margin-top:12px; padding:12px; border:1px solid #fbbf24; background:#fffbeb; border-radius:10px; color:#92400e;">' +
      escapeHtml(advertenciaIdentificacion) +
      "</div>"
    : ""
) +

      bloqueAdvertencias +

      "<h2>Sueldo Convenido</h2>" +
      '<div class="grid">' +

      '<div class="card">' +
      '<div class="label">Glosa sueldo base</div>' +
      '<div class="valor">' +
      escapeHtml(glosaSueldoBase) +
      "</div>" +
      "</div>" +

      '<div class="card">' +
      '<div class="label">Tipo sueldo base</div>' +
      '<div class="valor">' +
      escapeHtml(tipoSueldoBase) +
      "</div>" +
      "</div>" +

      '<div class="card">' +
      '<div class="label">Sueldo base pagado PDF</div>' +
      '<div class="valor">' +
      formatearCLP(sueldoBaseDetectado) +
      "</div>" +
      "</div>" +

      '<div class="card">' +
      '<div class="label">Sueldo base usado para SC</div>' +
      '<div class="valor">' +
      formatearCLP(sueldoBaseNormalizado) +
      "</div>" +
      "</div>" +

      '<div class="card">' +
      '<div class="label">Sueldo base normalizado</div>' +
      '<div class="valor">' +
      (sueldoBaseFueNormalizado ? "Sí" : "No") +
      "</div>" +
      "</div>" +

      '<div class="card">' +
      '<div class="label">Días detectados</div>' +
      '<div class="valor">' +
      escapeHtml(diasBaseDetectados == null ? "No detectados" : String(diasBaseDetectados)) +
      "</div>" +
      "</div>" +

      '<div class="card">' +
      '<div class="label">Horas HRA detectadas</div>' +
      '<div class="valor">' +
      escapeHtml(horasBaseDetectadas == null ? "No aplica / no detectadas" : String(horasBaseDetectadas)) +
      "</div>" +
      "</div>" +

      '<div class="card">' +
      '<div class="label">Jornada seleccionada</div>' +
      '<div class="valor">' +
      escapeHtml(jornada == null ? "No detectada" : String(jornada)) +
      "</div>" +
      "</div>" +

      "</div>" +


      "<h2>Bonos</h2>" +
      '<div class="grid">' +

      '<div class="card">' +
      '<div class="label">Bono asistencia pagado PDF</div>' +
      '<div class="valor">' +
      formatearCLP(baut) +
      "</div>" +
      "</div>" +

      '<div class="card">' +
      '<div class="label">Bono puntualidad pagado PDF</div>' +
      '<div class="valor">' +
      formatearCLP(bpaut) +
      "</div>" +
      "</div>" +

      '<div class="card">' +
      '<div class="label">' +
      (
        bonosProporcionalesPorLiquidacionParcial
          ? "Bono asistencia pactado usado para SC"
          : "Bono asistencia pactado usado"
      ) +
      "</div>" +
      '<div class="valor">' +
      formatearCLP(bautNorm) +
      "</div>" +
      (
        bonosProporcionalesPorLiquidacionParcial
          ? '<div class="muted" style="margin-top:6px;">El monto del PDF no se usó automáticamente por posible proporcionalidad.</div>'
          : ""
      ) +
      "</div>" +

      '<div class="card">' +
      '<div class="label">' +
      (
        bonosProporcionalesPorLiquidacionParcial
          ? "Bono puntualidad pactado usado para SC"
          : "Bono puntualidad pactado usado"
      ) +
      "</div>" +
      '<div class="valor">' +
      formatearCLP(bpautNorm) +
      "</div>" +
      (
        bonosProporcionalesPorLiquidacionParcial
          ? '<div class="muted" style="margin-top:6px;">El monto del PDF no se usó automáticamente por posible proporcionalidad.</div>'
          : ""
      ) +
      "</div>" +

      "</div>" +

      '<div class="card" style="margin-top:12px; border-color:#10b981; background:#ecfdf5;">' +
      '<div class="label">Fórmula SC</div>' +
      '<div class="valor">SC = Sueldo base corregido + bonos pactados</div>' +
      '<div class="label" style="margin-top:10px;">Sueldo Convenido</div>' +
      '<div class="valor" style="font-size:26px;">' +
      formatearCLP(sc) +
      "</div>" +
      "</div>" +

      "<h2>Cálculo valor hora aplicado</h2>" +
      '<div class="grid">' +

      '<div class="card">' +
      '<div class="label">Método de cálculo</div>' +
      '<div class="valor">' +
      escapeHtml(metodoCalculo) +
      "</div>" +
      '<div class="muted" style="margin-top:6px;">' +
      escapeHtml(descripcionMetodo) +
      "</div>" +
      "</div>" +

      '<div class="card">' +
      '<div class="label">Valor hora corregido con SC</div>' +
      '<div class="valor">' +
      (valorHoraBase == null ? "—" : formatearCLP(valorHoraBase)) +
      "</div>" +
      '<div class="muted" style="margin-top:6px;">Exacto: ' +
      (valorHoraBase == null ? "—" : escapeHtml(formatearNumero(valorHoraBase, 6))) +
      "</div>" +
      "</div>" +

      '<div class="card">' +
      '<div class="label">Valor hora empresa estimado</div>' +
      '<div class="valor">' +
      (valorHoraEmpresa == null ? "—" : formatearCLP(valorHoraEmpresa)) +
      "</div>" +
      '<div class="muted" style="margin-top:6px;">Exacto: ' +
      (valorHoraEmpresa == null ? "—" : escapeHtml(formatearNumero(valorHoraEmpresa, 6))) +
      "</div>" +
      "</div>" +

      '<div class="card">' +
      '<div class="label">Jornada / base usada</div>' +
      '<div class="valor">' +
      (
        tipoSueldoBase === "part-time-hra"
          ? "Horas HRA: " + escapeHtml(horasBaseDetectadas == null ? "No detectadas" : String(horasBaseDetectadas))
          : "Jornada semanal: " + escapeHtml(jornada == null ? "No detectada" : String(jornada))
      ) +
      "</div>" +
      "</div>" +

      "</div>" +

      "<h2>Comparación sobretiempo</h2>" +
      "<table>" +
      "<thead>" +
      "<tr>" +
      "<th>Ítem</th>" +
      '<th style="text-align:right;">Pagado empresa</th>' +
      '<th style="text-align:right;">Esperado con SC</th>' +
      '<th style="text-align:right;">Diferencia adeudada</th>' +
      "</tr>" +
      "</thead>" +
      "<tbody>" +
      generarFilasInformeIndividualDemandaHRA(data) +
      "</tbody>" +
      "</table>" +

      "<h2>Resumen total de esta liquidación</h2>" +
      '<div class="resumen">' +

      '<div class="card">' +
      '<div class="label">Total pagado empresa</div>' +
      '<div class="valor">' +
      formatearCLP(totalPagadoEmpresa) +
      "</div>" +
      "</div>" +

      '<div class="card">' +
      '<div class="label">Total esperado con SC</div>' +
      '<div class="valor">' +
      formatearCLP(totalEsperadoSC) +
      "</div>" +
      "</div>" +

      '<div class="card" style="border-color:#bfdbfe; background:#eff6ff;">' +
      '<div class="label">Total diferencia adeudada</div>' +
      '<div class="valor" style="color:' +
      colorDiferencia +
      ';">' +
      formatearCLP(totalDiferenciaAdeudada) +
      "</div>" +
      "</div>" +

      "</div>" +

      '<div class="footer">' +
      "<p>* Diferencia adeudada = Esperado con SC - Pagado empresa.</p>" +
      "<p>* Si el PDF no informa horas, pero sí informa monto pagado, las horas implícitas se reconstruyen dividiendo el monto pagado por el valor hora empresa sin bonos correspondiente al ítem.</p>" +
      "<p>* Luego esas mismas horas implícitas se multiplican por el valor hora correcto con bonos del ítem para obtener el monto correcto.</p>" +
      "<p>* Las horas implícitas reconstruidas deben revisarse, porque no son un dato directo del PDF sino un cálculo inverso desde el monto pagado.</p>" +
      "<p>* Este informe fue generado automáticamente desde el módulo MEC — Demanda HRA.</p>" +
      "</div>" +

      "</div>" +
      "</body>" +
      "</html>"
    );
  }

function descargarInformeIndividualDemandaHRA() {
  if (!__ultimoReporteDemandaHRAHtml) {
    alert("Primero debes generar un análisis antes de descargar el informe.");
    return;
  }

  const identificacion =
    (__ultimoReporteDemandaHRA && __ultimoReporteDemandaHRA.identificacion)
      ? __ultimoReporteDemandaHRA.identificacion
      : {};

  const rutArchivo = slugArchivoDemandaHRA(
    identificacion.rutTrabajador || "rut-no-detectado"
  );

  const periodoArchivo = slugArchivoDemandaHRA(
    identificacion.periodoTexto || "periodo-no-detectado"
  );

  const trabajadorArchivo = slugArchivoDemandaHRA(
    identificacion.nombreTrabajador || "trabajador-no-detectado"
  );

  const nombreArchivo =
    "demanda-hra-" +
    rutArchivo +
    "-" +
    periodoArchivo +
    "-" +
    trabajadorArchivo +
    ".html";

  const blob = new Blob([__ultimoReporteDemandaHRAHtml], {
    type: "text/html;charset=utf-8",
  });

  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = nombreArchivo;
  document.body.appendChild(a);
  a.click();

  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

  function clonarReporteDemandaHRA(reporte) {
    return JSON.parse(JSON.stringify(reporte || {}));
  }

  function obtenerClaveReporteDemandaHRA(reporte) {
    const identificacion = reporte && reporte.identificacion ? reporte.identificacion : {};

    const rut = slugArchivoDemandaHRA(
      identificacion.rutTrabajador || "rut-no-detectado"
    );

    const periodo = slugArchivoDemandaHRA(
      identificacion.periodoTexto || "periodo-no-detectado"
    );

    const trabajador = slugArchivoDemandaHRA(
      identificacion.nombreTrabajador || "trabajador-no-detectado"
    );

    return rut + "__" + periodo + "__" + trabajador;
  }

  function calcularResumenAcumuladoDemandaHRA() {
    let totalLiquidaciones = __acumuladoDemandaHRA.length;
    let totalPagadoEmpresa = 0;
    let totalEsperadoSC = 0;
    let totalDiferenciaAdeudada = 0;

    for (const reporte of __acumuladoDemandaHRA) {
      const totales = reporte && reporte.totales ? reporte.totales : {};

      totalPagadoEmpresa += Number(totales.totalPagadoEmpresa || 0);
      totalEsperadoSC += Number(totales.totalEsperadoSC || 0);
      totalDiferenciaAdeudada += Number(totales.totalDiferenciaAdeudada || 0);
    }

    return {
      totalLiquidaciones,
      totalPagadoEmpresa,
      totalEsperadoSC,
      totalDiferenciaAdeudada,
    };
  }

  function renderResumenAcumuladoDemandaHRA(contenedor) {
    if (!contenedor) return;

    const resumen = calcularResumenAcumuladoDemandaHRA();

    let detalle = "";

    if (__acumuladoDemandaHRA.length > 0) {
      detalle =
        '<div style="margin-top:10px; font-size:12px; color:#374151;">' +
        __acumuladoDemandaHRA
          .map(function (reporte, index) {
            const id = reporte.identificacion || {};
            const totales = reporte.totales || {};

            return (
              '<div style="padding:6px 0; border-top:1px solid #dbeafe;">' +
              "<strong>" +
              escapeHtml(String(index + 1)) +
              ". " +
              escapeHtml(id.periodoTexto || "Periodo no detectado") +
              "</strong> — " +
              escapeHtml(id.nombreTrabajador || "Trabajador no detectado") +
              " — " +
              escapeHtml(id.rutTrabajador || "RUT no detectado") +
              " — Diferencia: <strong>" +
              formatearCLP(totales.totalDiferenciaAdeudada || 0) +
              "</strong>" +
              "</div>"
            );
          })
          .join("") +
        "</div>";
    }

    const bloqueBotonConsolidado =
      __acumuladoDemandaHRA.length > 0
        ? (
          '<div style="margin-top:12px; display:flex; gap:8px; flex-wrap:wrap;">' +
          '<button id="demanda_btn_descargar_consolidado" type="button" style="padding:10px 12px; border-radius:10px; border:1px solid #7c3aed; background:#8b5cf6; color:#fff; cursor:pointer; font-weight:700;">' +
          "Descargar informe acumulado" +
          "</button>" +
          "</div>"
        )
        : "";

    contenedor.innerHTML =
      '<div style="margin-top:14px; padding:12px; border:1px solid #bfdbfe; background:#eff6ff; border-radius:12px;">' +
      '<h3 style="margin:0 0 8px 0; font-size:16px; color:#1e3a8a;">Acumulado Demanda HRA</h3>' +

      '<div style="display:grid; grid-template-columns:1fr 1fr 1fr 1fr; gap:10px;">' +

      '<div style="background:#fff; border:1px solid #dbeafe; border-radius:10px; padding:10px;">' +
      '<div style="font-size:12px; color:#6b7280;">Liquidaciones acumuladas</div>' +
      '<div style="font-size:18px; font-weight:700;">' +
      escapeHtml(String(resumen.totalLiquidaciones)) +
      "</div>" +
      "</div>" +

      '<div style="background:#fff; border:1px solid #dbeafe; border-radius:10px; padding:10px;">' +
      '<div style="font-size:12px; color:#6b7280;">Total pagado empresa</div>' +
      '<div style="font-size:18px; font-weight:700;">' +
      formatearCLP(resumen.totalPagadoEmpresa) +
      "</div>" +
      "</div>" +

      '<div style="background:#fff; border:1px solid #dbeafe; border-radius:10px; padding:10px;">' +
      '<div style="font-size:12px; color:#6b7280;">Total esperado con SC</div>' +
      '<div style="font-size:18px; font-weight:700;">' +
      formatearCLP(resumen.totalEsperadoSC) +
      "</div>" +
      "</div>" +

      '<div style="background:#fff; border:1px solid #dbeafe; border-radius:10px; padding:10px;">' +
      '<div style="font-size:12px; color:#6b7280;">Total diferencia acumulada</div>' +
      '<div style="font-size:18px; font-weight:700; color:' +
      (resumen.totalDiferenciaAdeudada > 0 ? "#b91c1c" : "#166534") +
      ';">' +
      formatearCLP(resumen.totalDiferenciaAdeudada) +
      "</div>" +
      "</div>" +

      "</div>" +

      detalle +

      bloqueBotonConsolidado +

      "</div>";

    const btnConsolidado = contenedor.querySelector(
      "#demanda_btn_descargar_consolidado"
    );

    if (btnConsolidado) {
      btnConsolidado.addEventListener(
        "click",
        descargarConsolidadoDemandaHRA
      );
    }
  }


  // -------------------- Etapa 4 — Consolidado Demanda HRA --------------------
  function obtenerClaveTrabajadorConsolidadoDemandaHRA(reporte) {
    const identificacion = reporte && reporte.identificacion ? reporte.identificacion : {};

    const rut = slugArchivoDemandaHRA(
      identificacion.rutTrabajador || "rut-no-detectado"
    );

    const trabajador = slugArchivoDemandaHRA(
      identificacion.nombreTrabajador || "trabajador-no-detectado"
    );

    return rut + "__" + trabajador;
  }

  function construirConsolidadoDemandaHRA() {
    const grupos = {};

    for (const reporte of __acumuladoDemandaHRA) {
      const identificacion = reporte && reporte.identificacion ? reporte.identificacion : {};
      const totales = reporte && reporte.totales ? reporte.totales : {};

      const clave = obtenerClaveTrabajadorConsolidadoDemandaHRA(reporte);

      if (!grupos[clave]) {
        grupos[clave] = {
          clave,
          nombreTrabajador:
            identificacion.nombreTrabajador || "Trabajador no detectado",
          rutTrabajador:
            identificacion.rutTrabajador || "RUT no detectado",
          cargo:
            identificacion.cargo || "No detectado",

          liquidaciones: [],

          totalLiquidaciones: 0,
          totalPagadoEmpresa: 0,
          totalEsperadoSC: 0,
          totalDiferenciaAdeudada: 0,
        };
      }

      grupos[clave].liquidaciones.push(reporte);
      grupos[clave].totalLiquidaciones += 1;
      grupos[clave].totalPagadoEmpresa += Number(totales.totalPagadoEmpresa || 0);
      grupos[clave].totalEsperadoSC += Number(totales.totalEsperadoSC || 0);
      grupos[clave].totalDiferenciaAdeudada += Number(
        totales.totalDiferenciaAdeudada || 0
      );
    }

    const trabajadores = Object.values(grupos);

    trabajadores.sort(function (a, b) {
      return String(a.nombreTrabajador || "").localeCompare(
        String(b.nombreTrabajador || ""),
        "es"
      );
    });

    const resumenGeneral = {
      totalTrabajadores: trabajadores.length,
      totalLiquidaciones: 0,
      totalPagadoEmpresa: 0,
      totalEsperadoSC: 0,
      totalDiferenciaAdeudada: 0,
    };

    for (const trabajador of trabajadores) {
      resumenGeneral.totalLiquidaciones += trabajador.totalLiquidaciones;
      resumenGeneral.totalPagadoEmpresa += trabajador.totalPagadoEmpresa;
      resumenGeneral.totalEsperadoSC += trabajador.totalEsperadoSC;
      resumenGeneral.totalDiferenciaAdeudada += trabajador.totalDiferenciaAdeudada;

      trabajador.liquidaciones.sort(function (a, b) {
        const ida = a.identificacion || {};
        const idb = b.identificacion || {};

        const anioA = Number(ida.anio || 0);
        const anioB = Number(idb.anio || 0);

        const ordenMes = {
          ENERO: 1,
          FEBRERO: 2,
          MARZO: 3,
          ABRIL: 4,
          MAYO: 5,
          JUNIO: 6,
          JULIO: 7,
          AGOSTO: 8,
          SEPTIEMBRE: 9,
          SETIEMBRE: 9,
          OCTUBRE: 10,
          NOVIEMBRE: 11,
          DICIEMBRE: 12,
        };

        const mesA = ordenMes[String(ida.mes || "").toUpperCase()] || 0;
        const mesB = ordenMes[String(idb.mes || "").toUpperCase()] || 0;

        if (anioA !== anioB) return anioA - anioB;
        return mesA - mesB;
      });
    }

    return {
      trabajadores,
      resumenGeneral,
    };
  }

  function generarHtmlConsolidadoDemandaHRA() {
    const consolidado = construirConsolidadoDemandaHRA();
    const trabajadores = consolidado.trabajadores;
    const resumen = consolidado.resumenGeneral;

    const fechaGeneracion = new Date().toLocaleString("es-CL");

    let filasResumenTrabajadores = "";

    for (const trabajador of trabajadores) {
      filasResumenTrabajadores +=
        "<tr>" +
        '<td style="padding:10px; border:1px solid #e5e7eb;">' +
        "<strong>" +
        escapeHtml(trabajador.nombreTrabajador) +
        "</strong>" +
        '<div style="font-size:12px; color:#6b7280; margin-top:4px;">RUT: ' +
        escapeHtml(trabajador.rutTrabajador) +
        "</div>" +
        '<div style="font-size:12px; color:#6b7280; margin-top:4px;">Cargo: ' +
        escapeHtml(trabajador.cargo) +
        "</div>" +
        "</td>" +
        '<td style="padding:10px; border:1px solid #e5e7eb; text-align:right;">' +
        escapeHtml(String(trabajador.totalLiquidaciones)) +
        "</td>" +
        '<td style="padding:10px; border:1px solid #e5e7eb; text-align:right;">' +
        formatearCLP(trabajador.totalPagadoEmpresa) +
        "</td>" +
        '<td style="padding:10px; border:1px solid #e5e7eb; text-align:right;">' +
        formatearCLP(trabajador.totalEsperadoSC) +
        "</td>" +
        '<td style="padding:10px; border:1px solid #e5e7eb; text-align:right; font-weight:700; color:' +
        (trabajador.totalDiferenciaAdeudada > 0 ? "#b91c1c" : "#166534") +
        ';">' +
        formatearCLP(trabajador.totalDiferenciaAdeudada) +
        "</td>" +
        "</tr>";
    }

    let bloquesDetalle = "";

    for (const trabajador of trabajadores) {
      let filasLiquidaciones = "";

      for (const reporte of trabajador.liquidaciones) {
        const id = reporte.identificacion || {};
        const totales = reporte.totales || {};

        filasLiquidaciones +=
          "<tr>" +
          '<td style="padding:9px; border:1px solid #e5e7eb;">' +
          escapeHtml(id.periodoTexto || "Periodo no detectado") +
          "</td>" +
          '<td style="padding:9px; border:1px solid #e5e7eb; text-align:right;">' +
          formatearCLP(totales.totalPagadoEmpresa || 0) +
          "</td>" +
          '<td style="padding:9px; border:1px solid #e5e7eb; text-align:right;">' +
          formatearCLP(totales.totalEsperadoSC || 0) +
          "</td>" +
          '<td style="padding:9px; border:1px solid #e5e7eb; text-align:right; font-weight:700; color:' +
          ((totales.totalDiferenciaAdeudada || 0) > 0 ? "#b91c1c" : "#166534") +
          ';">' +
          formatearCLP(totales.totalDiferenciaAdeudada || 0) +
          "</td>" +
          "</tr>";
      }

      bloquesDetalle +=
        '<div style="margin-top:24px;">' +
        '<h2 style="margin:0 0 8px 0; font-size:20px; border-bottom:2px solid #e5e7eb; padding-bottom:6px;">' +
        escapeHtml(trabajador.nombreTrabajador) +
        "</h2>" +
        '<div style="font-size:13px; color:#6b7280; margin-bottom:10px;">' +
        "RUT: " +
        escapeHtml(trabajador.rutTrabajador) +
        " — Cargo: " +
        escapeHtml(trabajador.cargo) +
        "</div>" +
        '<table style="width:100%; border-collapse:collapse;">' +
        "<thead>" +
        "<tr>" +
        '<th style="background:#111827; color:#fff; text-align:left; padding:10px; border:1px solid #111827;">Periodo</th>' +
        '<th style="background:#111827; color:#fff; text-align:right; padding:10px; border:1px solid #111827;">Pagado empresa</th>' +
        '<th style="background:#111827; color:#fff; text-align:right; padding:10px; border:1px solid #111827;">Esperado con SC</th>' +
        '<th style="background:#111827; color:#fff; text-align:right; padding:10px; border:1px solid #111827;">Diferencia adeudada</th>' +
        "</tr>" +
        "</thead>" +
        "<tbody>" +
        filasLiquidaciones +
        "</tbody>" +
        "<tfoot>" +
        "<tr>" +
        '<td style="padding:10px; border:1px solid #e5e7eb; font-weight:700;">Total trabajador</td>' +
        '<td style="padding:10px; border:1px solid #e5e7eb; text-align:right; font-weight:700;">' +
        formatearCLP(trabajador.totalPagadoEmpresa) +
        "</td>" +
        '<td style="padding:10px; border:1px solid #e5e7eb; text-align:right; font-weight:700;">' +
        formatearCLP(trabajador.totalEsperadoSC) +
        "</td>" +
        '<td style="padding:10px; border:1px solid #e5e7eb; text-align:right; font-weight:700; color:' +
        (trabajador.totalDiferenciaAdeudada > 0 ? "#b91c1c" : "#166534") +
        ';">' +
        formatearCLP(trabajador.totalDiferenciaAdeudada) +
        "</td>" +
        "</tr>" +
        "</tfoot>" +
        "</table>" +
        "</div>";
    }

    if (!filasResumenTrabajadores) {
      filasResumenTrabajadores =
        "<tr>" +
        '<td colspan="5" style="padding:12px; border:1px solid #e5e7eb;">' +
        "No existen liquidaciones acumuladas para consolidar." +
        "</td>" +
        "</tr>";
    }

    return (
      "<!DOCTYPE html>" +
      '<html lang="es">' +
      "<head>" +
      '<meta charset="UTF-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1.0">' +
      "<title>Consolidado - Demanda HRA</title>" +
      "<style>" +
      "body{font-family:Arial,Helvetica,sans-serif;background:#f3f4f6;color:#111827;margin:0;padding:24px;}" +
      ".doc{max-width:1040px;margin:0 auto;background:#fff;border-radius:14px;padding:28px;box-shadow:0 4px 18px rgba(0,0,0,.08);}" +
      "h1{margin:0 0 6px 0;font-size:28px;}" +
      ".muted{color:#6b7280;font-size:13px;}" +
      ".resumen{display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:10px;margin-top:18px;}" +
      ".card{border:1px solid #e5e7eb;background:#fafafa;border-radius:10px;padding:12px;}" +
      ".label{font-size:12px;color:#6b7280;margin-bottom:4px;}" +
      ".valor{font-weight:700;font-size:20px;}" +
      "table{width:100%;border-collapse:collapse;margin-top:10px;}" +
      ".footer{margin-top:24px;padding-top:12px;border-top:1px solid #e5e7eb;color:#6b7280;font-size:12px;}" +
      "@media print{body{background:#fff;padding:0}.doc{box-shadow:none;border-radius:0}}" +
      "</style>" +
      "</head>" +
      "<body>" +
      '<div class="doc">' +

      "<h1>Informe consolidado - Demanda HRA</h1>" +
      '<div class="muted">Generado el ' +
      escapeHtml(fechaGeneracion) +
      "</div>" +

      '<div class="resumen">' +

      '<div class="card">' +
      '<div class="label">Trabajadores</div>' +
      '<div class="valor">' +
      escapeHtml(String(resumen.totalTrabajadores)) +
      "</div>" +
      "</div>" +

      '<div class="card">' +
      '<div class="label">Liquidaciones acumuladas</div>' +
      '<div class="valor">' +
      escapeHtml(String(resumen.totalLiquidaciones)) +
      "</div>" +
      "</div>" +

      '<div class="card">' +
      '<div class="label">Total pagado empresa</div>' +
      '<div class="valor">' +
      formatearCLP(resumen.totalPagadoEmpresa) +
      "</div>" +
      "</div>" +

      '<div class="card" style="border-color:#bfdbfe; background:#eff6ff;">' +
      '<div class="label">Total diferencia adeudada</div>' +
      '<div class="valor" style="color:' +
      (resumen.totalDiferenciaAdeudada > 0 ? "#b91c1c" : "#166534") +
      ';">' +
      formatearCLP(resumen.totalDiferenciaAdeudada) +
      "</div>" +
      "</div>" +

      "</div>" +

      "<h2>Resumen por trabajador</h2>" +
      '<table style="width:100%; border-collapse:collapse;">' +
      "<thead>" +
      "<tr>" +
      '<th style="background:#111827; color:#fff; text-align:left; padding:10px; border:1px solid #111827;">Trabajador</th>' +
      '<th style="background:#111827; color:#fff; text-align:right; padding:10px; border:1px solid #111827;">Liquidaciones</th>' +
      '<th style="background:#111827; color:#fff; text-align:right; padding:10px; border:1px solid #111827;">Pagado empresa</th>' +
      '<th style="background:#111827; color:#fff; text-align:right; padding:10px; border:1px solid #111827;">Esperado con SC</th>' +
      '<th style="background:#111827; color:#fff; text-align:right; padding:10px; border:1px solid #111827;">Diferencia adeudada</th>' +
      "</tr>" +
      "</thead>" +
      "<tbody>" +
      filasResumenTrabajadores +
      "</tbody>" +
      "</table>" +

      bloquesDetalle +

      '<div class="footer">' +
      "<p>* Este consolidado se genera desde las liquidaciones agregadas al acumulador durante la sesión actual.</p>" +
      "<p>* Diferencia adeudada = Esperado con SC - Pagado empresa.</p>" +
      "<p>* Las horas estimadas deben revisarse cuando el PDF no informa horas directamente.</p>" +
      "<p>* Este informe fue generado automáticamente desde el módulo MEC — Demanda HRA.</p>" +
      "</div>" +

      "</div>" +
      "</body>" +
      "</html>"
    );
  }

  function descargarConsolidadoDemandaHRA() {
    if (!__acumuladoDemandaHRA || __acumuladoDemandaHRA.length === 0) {
      alert("No existen liquidaciones acumuladas para generar el consolidado.");
      return;
    }

    const html = generarHtmlConsolidadoDemandaHRA();
    const consolidado = construirConsolidadoDemandaHRA();

    let nombreBase = "demanda-hra-consolidado";

    if (consolidado.trabajadores.length === 1) {
      const trabajador = consolidado.trabajadores[0];

      nombreBase +=
        "-" +
        slugArchivoDemandaHRA(trabajador.rutTrabajador || "rut-no-detectado") +
        "-" +
        slugArchivoDemandaHRA(
          trabajador.nombreTrabajador || "trabajador-no-detectado"
        );
    } else {
      nombreBase += "-multiple";
    }

    const nombreArchivo = nombreBase + ".html";

    const blob = new Blob([html], {
      type: "text/html;charset=utf-8",
    });

    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = url;
    a.download = nombreArchivo;
    document.body.appendChild(a);
    a.click();

    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  
  function agregarReporteAlAcumuladoDemandaHRA() {
    if (!__ultimoReporteDemandaHRA) {
      alert("Primero debes generar un análisis antes de agregar al acumulado.");
      return;
    }

    const reporteActual = clonarReporteDemandaHRA(__ultimoReporteDemandaHRA);
    const identificacion = reporteActual.identificacion || {};

    if (identificacion.identificacionIncompleta) {
      const continuar = confirm(
        "La identificación de esta liquidación está incompleta. ¿Quieres agregarla al acumulado de todos modos?"
      );

      if (!continuar) return;
    }

    const claveActual = obtenerClaveReporteDemandaHRA(reporteActual);

    const yaExiste = __acumuladoDemandaHRA.some(function (reporte) {
      return obtenerClaveReporteDemandaHRA(reporte) === claveActual;
    });

    if (yaExiste) {
      const reemplazar = confirm(
        "Ya existe una liquidación acumulada para el mismo trabajador, RUT y periodo. ¿Quieres reemplazarla?"
      );

      if (!reemplazar) return;

      __acumuladoDemandaHRA = __acumuladoDemandaHRA.filter(function (reporte) {
        return obtenerClaveReporteDemandaHRA(reporte) !== claveActual;
      });
    }

    reporteActual.fechaAgregadoAcumulado = new Date().toISOString();

    __acumuladoDemandaHRA.push(reporteActual);

    const contenedorAcumulado = document.getElementById(
      "demanda_resumen_acumulado"
    );

    renderResumenAcumuladoDemandaHRA(contenedorAcumulado);

    alert("Liquidación agregada al acumulado Demanda HRA.");
  }

export {
  renderReporte
};