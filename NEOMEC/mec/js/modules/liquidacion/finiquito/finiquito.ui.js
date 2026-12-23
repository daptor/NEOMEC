// =====================================================
// MEC 1.1 — FINIQUITO — UI
// =====================================================
// RESPONSABILIDAD:
// - Mostrar resultados del cálculo de Finiquito
// - Mostrar conceptos No Finiquito
// - Formatear valores para pantalla
//
// ESTE ARCHIVO NO CALCULA.
// ESTE ARCHIVO NO LEE PDFs.
// ESTE ARCHIVO NO MANEJA LA LÓGICA DEL PROCESO.
// =====================================================

function formatearCLPFiniquito(valor) {
  return new Intl.NumberFormat("es-CL", {
    style: "currency",
    currency: "CLP",
    maximumFractionDigits: 0
  }).format(
    Math.round(Number(valor) || 0)
  );
}

function formatearDiasFiniquito(valor) {
  return new Intl.NumberFormat("es-CL", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 4
  }).format(
    Number(valor) || 0
  );
}


// =====================================================
// MOSTRAR RESULTADO PRINCIPAL DEL FINIQUITO
// =====================================================

export function mostrarResultadoFiniquito(resultado) {
  const contenedor = document.getElementById("resultadosFiniquito");
  if (!contenedor) return;

  if (!resultado) {
    contenedor.innerHTML = "";
    contenedor.hidden = true;
    return;
  }

  contenedor.innerHTML = `
    <section class="finiquito-resultado">
      <h3>Resultado del cálculo de finiquito</h3>
      <div class="finiquito-resumen-bases">
        <div class="finiquito-resumen-base">
          <span>Base para indemnización</span>
          <strong>${formatearCLPFiniquito(resultado.baseIndemnizacion)}</strong>
        </div>
        <div class="finiquito-resumen-base">
          <span>Base para vacaciones</span>
          <strong>${formatearCLPFiniquito(resultado.baseVacaciones)}</strong>
        </div>
      </div>

      <p><strong>Años de servicio:</strong> ${formatearDiasFiniquito(resultado.aniosTrabajados)}</p>
      <hr>
      <h4>Vacaciones</h4>
      <p>Vacaciones pendientes: ${formatearDiasFiniquito(resultado.diasVacacionesPendientes)} días</p>
      <p>Vacaciones proporcionales: ${formatearDiasFiniquito(resultado.diasVacacionesProporcionales)} días</p>
      <p>Suma de vacaciones (días hábiles): ${formatearDiasFiniquito(resultado.totalDiasVacacionesHabiles)} días</p>
      <p>Total de vacaciones (días corridos): ${formatearDiasFiniquito(resultado.diasVacacionesCorridos)} días</p>
      <p><strong>Monto de vacaciones:</strong> ${formatearCLPFiniquito(resultado.pagoVacaciones)}</p>
      <hr>
      <h4>Montos del finiquito</h4>
      <p>Monto por días trabajados: ${formatearCLPFiniquito(resultado.montoDiasTrabajadosUltimoMes)} (${formatearDiasFiniquito(resultado.diasTrabajadosUltimoMes)} días)</p>
      <p>Indemnización por años de servicio: ${formatearCLPFiniquito(resultado.indemnizacion)}</p>
      <p>Pago de vacaciones: ${formatearCLPFiniquito(resultado.pagoVacaciones)}</p>
      <p>Pago por aviso previo: ${formatearCLPFiniquito(resultado.pagoAviso)}</p>
      <p class="finiquito-total-linea"><strong>Total del finiquito:</strong> <span class="finiquito-total">${formatearCLPFiniquito(resultado.totalFiniquito)}</span></p>
    </section>
  `;
  contenedor.hidden = false;
}


// =====================================================
// VALIDACIÓN DE DÍAS DE LAS TRES LIQUIDACIONES
// =====================================================

export function mostrarRevisionDiasLiquidaciones(resultadosPDF) {
  const id = "revisionDiasLiquidaciones";
  let contenedor = document.getElementById(id);
  if (!contenedor) {
    const referencia = document.getElementById("resultadosFiniquito") || document.getElementById("resultadosNoFiniquito");
    if (!referencia || !referencia.parentNode) return;
    contenedor = document.createElement("section");
    contenedor.id = id;
    contenedor.className = "finiquito-revision-dias";
    referencia.parentNode.insertBefore(contenedor, referencia);
  }
  const filas = (resultadosPDF || []).map((item, indice) => {
    const dias = item.diasTrabajados === null || item.diasTrabajados === undefined ? NaN : Number(item.diasTrabajados);
    const periodo = item.mes && item.anio ? `${item.mes} ${item.anio}` : `Liquidación ${indice + 1}`;
    let estado = "No se pudieron identificar los días";
    let clase = "pendiente";
    if (Number.isFinite(dias)) {
      if (dias >= 30) { estado = "Aceptada: 30 días"; clase = "aceptada"; }
      else if (dias >= 28) { estado = `Aceptada con advertencia: ${dias} días`; clase = "advertencia"; }
      else { estado = `Rechazada: ${dias} días (27 o menos)`; clase = "rechazada"; }
    }
    return `<div class="finiquito-revision-fila"><span><strong>${escaparHTMLFiniquito(periodo)}</strong><small>${escaparHTMLFiniquito(item.fileName || "")}</small></span><span class="finiquito-revision-estado ${clase}">${escaparHTMLFiniquito(estado)}</span></div>`;
  }).join("");
  const hayAdvertencias = (resultadosPDF || []).some(x => x.diasTrabajados !== null && x.diasTrabajados !== undefined && Number.isFinite(Number(x.diasTrabajados)) && Number(x.diasTrabajados) >= 28 && Number(x.diasTrabajados) < 30);
  contenedor.innerHTML = `<h3>Revisión de días de las liquidaciones</h3>${filas}${hayAdvertencias ? '<p class="finiquito-revision-nota">Hay liquidaciones con 28 o 29 días. Se permite continuar, pero debe verificarse el motivo de los días faltantes antes de considerar confiable el cálculo.</p>' : ''}`;
  contenedor.hidden = false;
}

export function limpiarRevisionDiasLiquidaciones() {
  const contenedor = document.getElementById("revisionDiasLiquidaciones");
  if (contenedor) { contenedor.innerHTML = ""; contenedor.hidden = true; }
}

// =====================================================
// DOS MODELOS INDEPENDIENTES DE ANÁLISIS DE LIQUIDACIONES
// =====================================================

function escaparHTMLFiniquito(valor) {
  return String(valor ?? "").replace(/[&<>"']/g, caracter => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[caracter]);
}

function renderizarListaExcluidos(items, mensajeVacio = "No se identificaron conceptos excluidos.") {
  const entradas = Object.entries(items || {});
  if (!entradas.length) return `<p class="finiquito-sin-conceptos">${mensajeVacio}</p>`;
  return `<ul class="finiquito-lista-conceptos">${entradas.map(([concepto, monto]) =>
    `<li><span>${escaparHTMLFiniquito(concepto)}</span><strong>${formatearCLPFiniquito(monto)}</strong></li>`
  ).join("")}</ul>`;
}

export function mostrarResultadosNoFiniquito(resultadosPDF, resultadoCalculo = null) {
  const contenedor = document.getElementById("resultadosNoFiniquito");
  if (!contenedor) return;

  if (!Array.isArray(resultadosPDF) || resultadosPDF.length === 0) {
    contenedor.innerHTML = "";
    contenedor.hidden = true;
    return;
  }

  // MODELO 1: indemnización por años de servicio.
  const filasIndemnizacion = resultadosPDF.map((mes, indice) => {
    const periodo = mes.mes && mes.anio ? `${mes.mes} ${mes.anio}` : `Liquidación ${indice + 1}`;
    const haberes = Number(mes.totalHaberes) || 0;
    const excluido = Number(mes.totalNoFiniquito) || 0;
    const considerado = haberes - excluido;
    return `
      <article class="finiquito-mes-analisis">
        <h5>${escaparHTMLFiniquito(periodo)}</h5>
        <div class="finiquito-linea-analisis"><span>Total de haberes</span><strong>${formatearCLPFiniquito(haberes)}</strong></div>
        <div class="finiquito-subtitulo-exclusion">Conceptos excluidos para indemnización</div>
        ${renderizarListaExcluidos(mes.conceptosNoFiniquito)}
        <div class="finiquito-linea-analisis"><span>Total excluido</span><strong>${formatearCLPFiniquito(excluido)}</strong></div>
        <div class="finiquito-linea-analisis finiquito-linea-considerado"><span>Total considerado para indemnización</span><strong>${formatearCLPFiniquito(considerado)}</strong></div>
      </article>`;
  }).join("");

  const totalHaberesIndemnizacion = resultadosPDF.reduce((suma, mes) => suma + (Number(mes.totalHaberes) || 0), 0);
  const totalExcluidoIndemnizacion = resultadosPDF.reduce((suma, mes) => suma + (Number(mes.totalNoFiniquito) || 0), 0);
  const totalConsideradoIndemnizacion = totalHaberesIndemnizacion - totalExcluidoIndemnizacion;
  const baseIndemnizacion = resultadoCalculo?.baseIndemnizacion ?? Math.round(totalConsideradoIndemnizacion / 3);

  // MODELO 2: vacaciones. Usa el desglose propio calculado para esta base.
  const detalleVacaciones = Array.isArray(resultadoCalculo?.detalleBaseVacaciones)
    ? resultadoCalculo.detalleBaseVacaciones
    : [];

  const filasVacaciones = detalleVacaciones.map(mes => `
    <article class="finiquito-mes-analisis">
      <h5>${escaparHTMLFiniquito(mes.periodo)}</h5>
      <div class="finiquito-linea-analisis"><span>Total de haberes</span><strong>${formatearCLPFiniquito(mes.totalHaberes)}</strong></div>
      <div class="finiquito-subtitulo-exclusion">1. Asignaciones y estipendios excluidos</div>
      ${renderizarListaExcluidos(mes.asignaciones)}
      <div class="finiquito-linea-analisis"><span>Total asignaciones excluidas</span><strong>${formatearCLPFiniquito(mes.totalAsignaciones)}</strong></div>
      <div class="finiquito-subtitulo-exclusion">2. Gratificaciones excluidas</div>
      ${renderizarListaExcluidos(mes.gratificaciones)}
      <div class="finiquito-linea-analisis"><span>Total gratificaciones excluidas</span><strong>${formatearCLPFiniquito(mes.totalGratificaciones)}</strong></div>
      <div class="finiquito-subtitulo-exclusion">3. Otros conceptos excluidos</div>
      ${renderizarListaExcluidos(mes.conceptosNoFiniquito)}
      <div class="finiquito-linea-analisis"><span>Total otros conceptos excluidos</span><strong>${formatearCLPFiniquito(mes.totalNoFiniquito)}</strong></div>
      <div class="finiquito-linea-analisis finiquito-linea-considerado"><span>Total considerado para vacaciones</span><strong>${formatearCLPFiniquito(mes.totalConsiderado)}</strong></div>
    </article>`).join("");

  const totalConsideradoVacaciones = detalleVacaciones.reduce((suma, mes) => suma + (Number(mes.totalConsiderado) || 0), 0);
  const baseVacaciones = resultadoCalculo?.baseVacaciones ?? (detalleVacaciones.length ? Math.round(totalConsideradoVacaciones / 3) : 0);

  contenedor.innerHTML = `
    <section class="finiquito-analisis-liquidaciones">
      <header class="finiquito-analisis-encabezado">
        <h3>Análisis de las liquidaciones utilizadas</h3>
        <p>NEOMEC realiza dos análisis separados sobre los mismos tres meses. Cada uno aplica sus propios conceptos excluidos y determina una base distinta.</p>
      </header>

      <section class="finiquito-modelo-analisis finiquito-modelo-indemnizacion">
        <div class="finiquito-modelo-titulo">
          <span class="finiquito-modelo-numero">01</span>
          <div><h4>Base para indemnización por años de servicio</h4><p>Se descuentan los conceptos identificados como no considerados para indemnización.</p></div>
        </div>
        <div class="finiquito-meses-grid">${filasIndemnizacion}</div>
        <div class="finiquito-totales-modelo">
          <div><span>Total haberes de los tres meses</span><strong>${formatearCLPFiniquito(totalHaberesIndemnizacion)}</strong></div>
          <div><span>Total de conceptos excluidos</span><strong>${formatearCLPFiniquito(totalExcluidoIndemnizacion)}</strong></div>
          <div><span>Total considerado</span><strong>${formatearCLPFiniquito(totalConsideradoIndemnizacion)}</strong></div>
          <div class="finiquito-base-final"><span>Base de indemnización (promedio de 3 meses)</span><strong>${formatearCLPFiniquito(baseIndemnizacion)}</strong></div>
        </div>
      </section>

      <section class="finiquito-modelo-analisis finiquito-modelo-vacaciones">
        <div class="finiquito-modelo-titulo">
          <span class="finiquito-modelo-numero">02</span>
          <div><h4>Base para pago de vacaciones</h4><p>Se descuentan separadamente las asignaciones y estipendios, las gratificaciones y los demás conceptos excluidos.</p></div>
        </div>
        ${filasVacaciones ? `<div class="finiquito-meses-grid">${filasVacaciones}</div>` : '<p class="finiquito-sin-conceptos">No hay desglose mensual disponible para la base de vacaciones.</p>'}
        <div class="finiquito-totales-modelo">
          <div><span>Total considerado de los tres meses</span><strong>${formatearCLPFiniquito(totalConsideradoVacaciones)}</strong></div>
          <div><span>Promedio (total dividido por 3)</span><strong>${formatearCLPFiniquito(totalConsideradoVacaciones / 3)}</strong></div>
          <div class="finiquito-base-final"><span>Base de vacaciones aplicada</span><strong>${formatearCLPFiniquito(baseVacaciones)}</strong></div>
        </div>
      </section>
    </section>
  `;
  contenedor.hidden = false;
}


// =====================================================
// LIMPIAR RESULTADOS
// =====================================================

export function limpiarResultadosFiniquito() {

  limpiarRevisionDiasLiquidaciones();

  const resultados =
    document.getElementById(
      "resultadosFiniquito"
    );

  if (resultados) {
    resultados.innerHTML = "";
    resultados.hidden = true;
  }

  const noFiniquito =
    document.getElementById(
      "resultadosNoFiniquito"
    );

  if (noFiniquito) {
    noFiniquito.innerHTML = "";
    noFiniquito.hidden = true;
  }
}