// MEC 1.1 — UI Liquidación HRA
// Este archivo renderiza resultados y maneja la vista previa del botón
// "Calcular Comisión Manual" para dejar datos listos para el flujo principal.

let datosReportePremioManualHRA = null;

function dinero(valor) {
  return '$' +
    Math.round(Number(valor) || 0)
      .toLocaleString('es-CL');
}

function numero(valor, decimales = 2) {
  const n = Number(valor) || 0;

  return n.toLocaleString('es-CL', {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimales
  });
}

function porcentaje(valorDecimal) {
  const numeroDecimal = Number(valorDecimal) || 0;

  return (numeroDecimal * 100).toLocaleString('es-CL', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 4
  }) + '%';
}

function texto(valor, fallback = 'No detectado') {
  if (
    valor === undefined ||
    valor === null ||
    valor === ''
  ) {
    return fallback;
  }

  return String(valor);
}

function iconoEstado(estado) {
  if (estado === 'error') {
    return '🔴';
  }

  if (estado === 'warning') {
    return '🟠';
  }

  if (estado === 'ok') {
    return '🟢';
  }

  return '⚪';
}

function textoEstado(estado) {
  if (estado === 'error') {
    return 'Discrepancia detectada';
  }

  if (estado === 'warning') {
    return 'Revisar información';
  }

  if (estado === 'ok') {
    return 'Correcto';
  }

  return 'Sin información relevante';
}

function colorEstado(estado) {
  if (estado === 'error') {
    return '#d32f2f';
  }

  if (estado === 'warning') {
    return '#f57c00';
  }

  if (estado === 'ok') {
    return '#388e3c';
  }

  return '#9e9e9e';
}

function normalizarNumeroTextoManual(valor) {
  if (valor === undefined || valor === null) {
    return '';
  }

  let texto = String(valor).trim();

  if (!texto) {
    return '';
  }

  texto = texto
    .replace(/\s+/g, '')
    .replace(/\$/g, '')
    .replace(/%/g, '');

  const tieneComa = texto.includes(',');
  const tienePunto = texto.includes('.');

  if (tieneComa && tienePunto) {
    const ultimaComa = texto.lastIndexOf(',');
    const ultimoPunto = texto.lastIndexOf('.');

    if (ultimaComa > ultimoPunto) {
      // Formato tipo 1.234.567,89
      texto = texto.replace(/\./g, '').replace(',', '.');
    } else {
      // Formato tipo 1,234,567.89
      texto = texto.replace(/,/g, '');
    }

    return texto;
  }

  if (tieneComa) {
    const partes = texto.split(',');

    if (partes.length === 2 && partes[1].length <= 4) {
      // Decimal con coma
      return texto.replace(',', '.');
    }

    // Comas como miles
    return texto.replace(/,/g, '');
  }

  if (tienePunto) {
    const partes = texto.split('.');

    if (partes.length === 2 && partes[1].length <= 4) {
      // Decimal con punto
      return texto;
    }

    // Puntos como miles
    return texto.replace(/\./g, '');
  }

  return texto;
}

function limpiarNumeroManual(valor) {
  const textoNormalizado = normalizarNumeroTextoManual(valor);

  if (!textoNormalizado) {
    return NaN;
  }

  const n = Number(textoNormalizado);

  return Number.isFinite(n) ? n : NaN;
}

function limpiarPorcentajeManual(valor) {
  if (valor === undefined || valor === null) {
    return NaN;
  }

  const valorOriginal = String(valor).trim();

  if (!valorOriginal) {
    return NaN;
  }

  const tienePorcentaje = valorOriginal.includes('%');
  const textoNormalizado = normalizarNumeroTextoManual(valorOriginal);

  if (!textoNormalizado) {
    return NaN;
  }

  const n = Number(textoNormalizado);

  if (!Number.isFinite(n)) {
    return NaN;
  }

  if (tienePorcentaje) {
    return n / 100;
  }

  if (n >= 1) {
    return n / 100;
  }

  if (n > 0 && n < 1) {
    return n / 100;
  }

  return n;
}

function obtenerDatosManualReportePremioHRA() {
  const horasAsesor = limpiarNumeroManual(
    document.getElementById('manualHorasAsesor')?.value
  );

  const horasDepartamento = limpiarNumeroManual(
    document.getElementById('manualHorasDepto')?.value
  );

  const ventaTienda = limpiarNumeroManual(
    document.getElementById('manualVentaTienda')?.value
  );

  const ventaTiendaTotalInput = document.getElementById('manualVentaTiendaTotal');

  const porcentajeDepartamento = limpiarPorcentajeManual(
    document.getElementById('manualPorcentaje')?.value
  );

  const ventaTiendaTotal = ventaTiendaTotalInput
    ? limpiarNumeroManual(ventaTiendaTotalInput.value)
    : ventaTienda;

  if (
    !Number.isFinite(horasAsesor) ||
    !Number.isFinite(horasDepartamento) ||
    !Number.isFinite(ventaTienda) ||
    !Number.isFinite(ventaTiendaTotal) ||
    !Number.isFinite(porcentajeDepartamento)
  ) {
    alert('⚠ Debes ingresar TODOS los datos manuales.');
    return null;
  }

  if (
    horasAsesor <= 0 ||
    horasDepartamento <= 0 ||
    ventaTienda <= 0 ||
    ventaTiendaTotal <= 0 ||
    porcentajeDepartamento <= 0
  ) {
    alert('⚠ Ningún dato puede ser 0 o negativo.');
    return null;
  }

  return {
    origen: 'manual',
    horasAsesor,
    horasDepartamento,
    ventaTienda,
    ventaTiendaTotal,
    ventaKiosco: 0,
    ventaCambioDevolucion: 0,
    porcentajeDepartamento
  };
}

function calcularVistaPreviaComisionManualHRA(datosReportePremio) {
  if (!datosReportePremio) {
    return null;
  }

  const ventaTiendaTotal = Number(
    datosReportePremio.ventaTiendaTotal ||
    datosReportePremio.ventaTienda ||
    0
  );

  const horasDepartamento = Number(
    datosReportePremio.horasDepartamento || 0
  );

  const horasAsesor = Number(
    datosReportePremio.horasAsesor || 0
  );

  const porcentajeDepartamento = Number(
    datosReportePremio.porcentajeDepartamento || 0
  );

  if (
    ventaTiendaTotal <= 0 ||
    horasDepartamento <= 0 ||
    horasAsesor <= 0 ||
    porcentajeDepartamento <= 0
  ) {
    return null;
  }

  const valorBasePorHora = ventaTiendaTotal / horasDepartamento;
  const valorComisionPorHora = valorBasePorHora * porcentajeDepartamento;
  const comisionCalculada = valorComisionPorHora * horasAsesor;
  const bolsaComision = ventaTiendaTotal * porcentajeDepartamento;

  return {
    ventaTiendaTotal,
    horasDepartamento,
    horasAsesor,
    porcentajeDepartamento,
    valorBasePorHora,
    valorComisionPorHora,
    bolsaComision,
    comisionCalculada
  };
}

function renderVistaPreviaComisionManualHRA(preview) {
  const contenedor = document.getElementById('resultadoAnalisis');

  if (!contenedor || !preview) {
    return;
  }

  contenedor.innerHTML = `
    <div style="
      border:2px solid #BBDEFB;
      border-radius:12px;
      padding:15px;
      margin-bottom:20px;
      background:#F3F9FF;
    ">
      <h3 style="margin-top:0;">
        Resultado Comisión Manual
      </h3>

      <p>
        <strong>Venta Tienda Total:</strong>
        ${dinero(preview.ventaTiendaTotal)}
      </p>

      <p>
        <strong>Horas Departamento:</strong>
        ${numero(preview.horasDepartamento, 2)}
      </p>

      <p>
        <strong>Valor base por hora:</strong>
        ${dinero(preview.valorBasePorHora)}
      </p>

      <p>
        <strong>Porcentaje comisión:</strong>
        ${porcentaje(preview.porcentajeDepartamento)}
      </p>

      <p>
        <strong>Valor a repartir por hora:</strong>
        ${dinero(preview.valorComisionPorHora)}
      </p>

      <p>
        <strong>Horas Asesor:</strong>
        ${numero(preview.horasAsesor, 2)}
      </p>

      <p>
        <strong>Comisión calculada:</strong>
        ${dinero(preview.comisionCalculada)}
      </p>

      <hr>

      <p style="color:#0288D1;">
        <strong>
          ✔ Datos manuales listos. Ahora presiona CALCULAR para integrarlos con la liquidación.
        </strong>
      </p>
    </div>
  `;
}

function activarBotonCalcularComisionManualHRA() {
  const btnCalcularManual = document.getElementById('btnCalcularManual');

  if (!btnCalcularManual) {
    return;
  }

  if (btnCalcularManual.dataset.hraManualInicializado === 'true') {
    return;
  }

  btnCalcularManual.dataset.hraManualInicializado = 'true';

  btnCalcularManual.addEventListener('click', () => {
    const datosManual = obtenerDatosManualReportePremioHRA();

    if (!datosManual) {
      return;
    }

    const preview = calcularVistaPreviaComisionManualHRA(datosManual);

    if (!preview) {
      alert('⚠ No fue posible calcular la comisión manual con los datos ingresados.');
      return;
    }

    const datosManualEnriquecidos = {
      ...datosManual,
      valorBasePorHora: preview.valorBasePorHora,
      valorComisionPorHora: preview.valorComisionPorHora,
      bolsaComision: preview.bolsaComision,
      comisionGrupal: preview.comisionCalculada,
      calculado: preview.comisionCalculada
    };

    datosReportePremioManualHRA = datosManualEnriquecidos;

    if (typeof window !== 'undefined') {
      window.datosReportePremioManualHRA = datosManualEnriquecidos;
    }

    renderVistaPreviaComisionManualHRA(preview);

    alert('✔ Datos manuales listos. Ahora presiona CALCULAR para integrarlos con tu liquidación.');
  });
}

function renderResumen(resultado) { 
  const filas = [ 
    [ 
      'Sueldo Base (HRA)', 
      resultado.sueldo?.estadoResumen, 
      resultado.sueldo?.diferenciaResumen 
    ], 
    [ 
      'Sobretiempo', 
      resultado.sobretiempo?.estadoResumen, 
      resultado.sobretiempo?.diferenciaTotal 
    ], 
    [ 
      'Asignaciones', 
      resultado.asignaciones?.estadoResumen, 
      0 
    ], 
    [ 
      'Comisiones', 
      resultado.comisiones?.estadoResumen, 
      0 
    ], 
    [ 
      'Semana Corrida', 
      resultado.semanaCorrida?.estado, 
      resultado.semanaCorrida?.diferencia 
    ], 
    [ 
      'Comisión Grupal', 
      resultado.comisionGrupal?.estado, 
      resultado.comisionGrupal?.diferencia 
    ], 
    [ 
      'Gratificación', 
      resultado.gratificacion?.estado, 
      resultado.gratificacion?.diferencia 
    ] 
  ].filter(fila => fila[1]);

  // Ordenar igual que MEC 1.0:
  // error > warning > ok > info
  // y dentro del mismo estado, mayor diferencia primero.
  const pesoEstado = {
    error: 3000000,
    warning: 1000000,
    ok: 1000,
    info: 0
  };

  const filasOrdenadas = [...filas].sort((a, b) => {
    const pesoA =
      (pesoEstado[a[1]] ?? 0) +
      Math.abs(Number(a[2]) || 0);

    const pesoB =
      (pesoEstado[b[1]] ?? 0) +
      Math.abs(Number(b[2]) || 0);

    return pesoB - pesoA;
  });
 
  return ` 
    <div style=" 
      border:2px solid #ddd; 
      border-radius:12px; 
      padding:15px; 
      margin-bottom:20px; 
      background:#fafafa; 
    "> 
      <h2 style="margin-top:0; margin-bottom:15px;"> 
        🚦 Análisis MEC por Hora 
      </h2> 
 
      ${ 
        filasOrdenadas.map(([modulo, estado, diferencia]) => { 
          const dif = 
            Math.abs(Number(diferencia) || 0); 
 
          return ` 
            <div style=" 
              padding:10px; 
              margin-bottom:8px; 
              border-radius:8px; 
              background:#f5f5f5; 
              border-left:6px solid ${colorEstado(estado)}; 
            "> 
              <strong> 
                ${iconoEstado(estado)} ${modulo} 
              </strong> 
 
              <div style="margin-top:4px; font-size:14px;"> 
                ${textoEstado(estado)} 
                ${ 
                  dif > 0 
                    ? ' → Diferencia ' + dinero(dif) 
                    : '' 
                } 
              </div> 
            </div> 
          `; 
        }).join('') 
      } 
    </div> 
  `; 
}

function renderLista(items, mensajeVacio) {
  if (!Array.isArray(items) || items.length === 0) {
    return `<p>${mensajeVacio}</p>`;
  }

  return `
    <ul>
      ${
        items.map(item => {
          return `
            <li>
              <strong>${texto(item.item, 'Ítem')}:</strong>
              ${dinero(item.monto)}
            </li>
          `;
        }).join('')
      }
    </ul>
  `;
}

function renderSobretiempo(nombre, item) { 
  if (!item) { 
    return ` 
      <p> 
        <strong>${nombre}:</strong> 
        No se detectó información. 
      </p> 
    `; 
  } 
 
  const detalle = 
    item.encontrado && 
    item.esperado !== null && 
    item.esperado !== undefined 
      ? ` 
        <p> 
          <em>Pagado:</em> ${dinero(item.pagado)} 
          | 
          <em>Esperado:</em> ${dinero(item.esperado)} 
          | 
          <em>Horas:</em> ${
            item.horasReconstruidas
              ? Number(item.horas).toFixed(2).replace('.', ',')
              : texto(item.horas, 'No informadas')
          } 
        </p> 
      ` 
      : item.encontrado 
        ? ` 
          <p> 
            <em>Pagado:</em> ${dinero(item.pagado)} 
            | 
            <em>Horas:</em> No informadas 
          </p> 
        ` 
        : ''; 
 
  return ` 
    <p> 
      <strong>${nombre}:</strong> 
      ${texto(item.resultado, 'Sin resultado')} 
    </p> 
    ${detalle} 
  `; 
}

function renderAsignacion(nombre, item) {
  if (!item || !item.encontrado) {
    return `
      <p>
        <strong>${nombre}:</strong>
        ⛔ No tiene asignación de ${nombre.toLowerCase()}.
      </p>
    `;
  }

  return `
    <p>
      <strong>${nombre}:</strong>
      ${numero(item.dias, 0)} días —
      ${dinero(item.monto)} —
      <strong>${dinero(item.valorDia)} diarios.</strong>
    </p>

    ${
      Number(item.diferencia) > 0
        ? `
          <p>
            <strong>Dif. ${nombre}:</strong>
            ${dinero(item.diferencia)}
          </p>
        `
        : ''
    }

    <p>
      <strong>Días Totales ${nombre}:</strong>
      ${numero(item.diasTotales, 0)}
    </p>
  `;
}

function renderComisionGrupalHRA(comisionGrupal) {
  if (!comisionGrupal) {
    return '';
  }

  const pagoDetectado =
    comisionGrupal.pagoDetectado || {};

  const reporte =
    comisionGrupal.reporte || {};

  const hayContenido =
    pagoDetectado.encontrado ||
    reporte.calculable ||
    Number(pagoDetectado.monto) > 0 ||
    Number(comisionGrupal.calculado) > 0;

  if (!hayContenido) {
    return '';
  }

  return `
      <hr>

      <h2>6. Comisión Grupal / Premio Venta Tienda</h2>

      <p>
        <strong>Concepto detectado:</strong>
        ${texto(pagoDetectado.concepto, 'PREMIO VENTA TIENDA AUT.')}
      </p>

      <p>
        <strong>Monto pagado liquidación:</strong>
        ${dinero(pagoDetectado.monto)}
      </p>

      <p>
        <strong>Venta Tienda Total:</strong>
        ${dinero(reporte.ventaTiendaTotal)}
      </p>

      <p>
        <strong>Horas Departamento:</strong>
        ${numero(reporte.horasDepartamento, 2)}
      </p>

      <p>
        <strong>Valor base por hora:</strong>
        ${dinero(reporte.valorBasePorHora)}
      </p>

      <p>
        <strong>Porcentaje comisión:</strong>
        ${porcentaje(reporte.porcentajeDepartamento)}
      </p>

      <p>
        <strong>Valor a repartir por hora:</strong>
        ${dinero(reporte.valorComisionPorHora)}
      </p>

      <p>
        <strong>Horas Asesor:</strong>
        ${numero(reporte.horasAsesor, 2)}
      </p>

      <p>
        <strong>Comisión calculada:</strong>
        ${dinero(comisionGrupal.calculado)}
      </p>

      <p>
        <strong>Diferencia:</strong>
        ${dinero(comisionGrupal.diferencia)}
      </p>

      <p>
        <strong>Análisis:</strong>
        ${texto(comisionGrupal.mensaje, 'Sin resultado')}
      </p>
  `;
}

function renderCoincidenciasReprocesoHRA(coincidencias) {
  if (!Array.isArray(coincidencias) || coincidencias.length === 0) {
    return `
      <p>
        <strong>Coincidencias:</strong>
        No se encontraron combinaciones compatibles.
      </p>
    `;
  }

  return `
    <div style="margin-top:10px;">
      <strong>Coincidencias compatibles:</strong>
      ${
        coincidencias.map((coincidencia, index) => {
          const conceptos =
            Array.isArray(coincidencia.conceptos)
              ? coincidencia.conceptos.map(concepto => {
                  return `
                    <li>
                      <strong>${texto(concepto.item, 'Concepto')}:</strong>
                      ${dinero(concepto.monto)}
                    </li>
                  `;
                }).join('')
              : '<li>Sin conceptos detallados.</li>';

          return `
            <div style="
              margin-top:10px;
              padding:10px;
              border:1px solid #dfe7ef;
              border-radius:8px;
              background:#fafcff;
            ">
              <p><strong>Coincidencia ${index + 1}:</strong></p>

              <p>
                <strong>Tipo:</strong>
                ${texto(coincidencia.tipo, 'No definido')}
              </p>

              <p>
                <strong>Monto conceptos:</strong>
                ${dinero(coincidencia.montoConceptos)}
              </p>

              <p>
                <strong>Efecto en Semana Corrida:</strong>
                ${dinero(coincidencia.efectoSemanaCorrida)}
              </p>

              <p>
                <strong>Confianza:</strong>
                ${texto(coincidencia.confianza, 'No definida')}
              </p>

              <ul>
                ${conceptos}
              </ul>
            </div>
          `;
        }).join('')
      }
    </div>
  `;
}

function renderReprocesoSemanaCorridaHRA(reproceso) {
  if (!reproceso) {
    return '';
  }

  if (reproceso.disponible === false) {
    return `
      <div style="
        margin-top:12px;
        padding:12px;
        border:1px solid #e5e7eb;
        border-left:5px solid #9e9e9e;
        border-radius:8px;
        background:#fafafa;
      ">
        <p>
          <strong>Reproceso inverso:</strong>
          ${texto(reproceso.motivo, 'No disponible')}
        </p>
      </div>
    `;
  }

  return `
    <div style="
      margin-top:12px;
      padding:12px;
      border:1px solid #dbeafe;
      border-left:5px solid #2563eb;
      border-radius:8px;
      background:#eff6ff;
    ">
      <p>
        <strong>Reproceso inverso Corrida</strong>
      </p>

      <p>
        <strong>Modalidad:</strong>
        ${texto(reproceso.modalidad, 'No detectada')}
      </p>

      <p>
        <strong>Semana Corrida pagada:</strong>
        ${dinero(reproceso.semanaCorridaPagada)}
      </p>

      <p>
        <strong>Semana Corrida esperada:</strong>
        ${dinero(reproceso.semanaCorridaEsperada)}
      </p>

      <p>
        <strong>Base MEC:</strong>
        ${dinero(reproceso.baseMEC)}
      </p>

      <p>
        <strong>Base implícita empresa:</strong>
        ${dinero(reproceso.baseImplicitaEmpresa)}
      </p>

      <p>
        <strong>Diferencia base:</strong>
        ${dinero(reproceso.diferenciaBase)}
      </p>

      <p>
        <strong>Tipo:</strong>
        ${texto(reproceso.tipo, 'No definido')}
      </p>

      <p>
        <strong>Días base:</strong>
        ${numero(reproceso.diasBase, 2)}
      </p>

      <p>
        <strong>Días Semana Corrida:</strong>
        ${numero(reproceso.diasSemanaCorrida, 2)}
      </p>

      <p>
        <strong>Diferencia Semana Corrida:</strong>
        ${dinero(reproceso.diferenciaSemanaCorrida)}
      </p>

      <p>
        <strong>Explicable matemáticamente:</strong>
        ${reproceso.explicable ? 'Sí' : 'No'}
      </p>

      ${renderCoincidenciasReprocesoHRA(reproceso.coincidencias)}
    </div>
  `;
}

export function obtenerDatosReportePremioManualHRA() {
  return datosReportePremioManualHRA;
}

export function limpiarDatosReportePremioManualHRA() {
  datosReportePremioManualHRA = null;

  if (typeof window !== 'undefined') {
    window.datosReportePremioManualHRA = null;
  }
}

export function inicializarUIHRA() {
  activarBotonCalcularComisionManualHRA();
}

export function renderizarLiquidacionHRA(resultado, contenedor) {
  if (!contenedor) {
    throw new Error('No existe el contenedor de resultados.');
  }

  if (!resultado) {
    contenedor.innerHTML =
      '<p class="error">No existe resultado HRA para renderizar.</p>';

    return;
  }

  const s =
    resultado.sueldo || {};

  const st =
    resultado.sobretiempo || {};

  const a =
    resultado.asignaciones || {};

  const c =
    resultado.comisiones || {
      detalle: [],
      total: 0
    };

  const sc =
    resultado.semanaCorrida || {};

  const cg =
    resultado.comisionGrupal || {};

  const h =
    resultado.haberesGratificables || {
      detalle: [],
      total: 0
    };

  const g =
    resultado.gratificacion || {};

  contenedor.innerHTML = `
    <div class="resultado-liquidacion resultado-hra">

      ${renderResumen(resultado)}

      <hr>

      <p>
        <strong>Nombre:</strong>
        ${texto(resultado.nombre, 'No identificado')}
      </p>

      <p>
        <strong>RUT:</strong>
        ${texto(resultado.rut, 'No detectado')}
      </p>

      <p>
        <strong>Liquidación:</strong>
        ${texto(resultado.mes)} DE ${texto(resultado.año)}
      </p>

      <p>
        <strong>Modalidad:</strong>
        Sueldo por Hora / HRA
      </p>

      <p>
        <strong>IMM mensual utilizado:</strong>
        ${dinero(s.imm)}
      </p>

      <p>
        <strong>Jornada máx. legal para IMM/hora:</strong>
        ${texto(s.jornadaMaxima)} horas
      </p>

      <p>
        <strong>IMM por hora:</strong>
        ${dinero(s.valorImmHora)}
      </p>

      <p>
        <strong>Fórmula IMM por hora:</strong>
        (IMM ÷ 30) × 28 ÷ (4 × jornada máxima legal)
      </p>

      <hr>

      <h2>1. Sueldo por Hora</h2>

      <p>
        <strong>Horas base contrato:</strong>
        ${numero(s.horasBase, 2)}
      </p>

      <p>
        <strong>Monto base pagado:</strong>
        ${dinero(s.pagado)}
      </p>

      <p>
        <strong>Valor hora contractual:</strong>
        ${dinero(s.valorHoraContractual)}
      </p>

      <p>
        <strong>Análisis legal:</strong>
        ${texto(s.resultado, 'Sin resultado')}
      </p>

      <hr>

      <h2>2. Sobretiempo por Hora</h2>

      ${renderSobretiempo('Horas Extras 50%', st.horasExtras50)}

      ${renderSobretiempo('Horas Extras Domingo', st.horasExtrasDomingo)}

      ${renderSobretiempo('Horas Recargo Domingo', st.recargoDomingo)}

      ${renderSobretiempo('Recargo 50% Festivo', st.recargoFestivo)}

      <hr>

      <h2>3. Asignaciones</h2>

      ${renderAsignacion('Movilización', a.movilizacion)}

      ${renderAsignacion('Colación', a.colacion)}

      ${renderAsignacion('Caja', a.caja)}

      <hr>

      <h2>4. Comisiones</h2>

      ${renderLista(
        c.detalle,
        '⛔ No tiene comisiones individuales.'
      )}

      <p>
        <strong>Total Comisiones:</strong>
        ${dinero(c.total)}
      </p>

      <hr>

      <h2>5. Semana Corrida</h2>

      <p>
        <strong>Días trabajados mes:</strong>
        ${numero(sc.diasTrabajadosMes, 0)}
      </p>

      <p>
        <strong>Días x semana (inferidos):</strong>
        ${numero(sc.diasPorSemanaInferidos, 1)}
        días/semana
      </p>

      <p>
        <strong>Días x semana (criterio legal):</strong>
        ${numero(sc.diasPorSemanaLegal, 0)}
      </p>

      <p>
        <strong>Semana Corrida en liquidación:</strong>
        ${
          sc.encontrado
            ? '(' + texto(sc.dias, 0) + ' días) ' + dinero(sc.pagado)
            : '⛔ No encontrada en la liquidación. Se asume $0.'
        }
      </p>

      <p>
        <strong>Comisiones consideradas:</strong>
        ${dinero(sc.comisionesConsideradas)}
      </p>

      <p>
        <strong>Análisis:</strong>
        ${texto(sc.resultado, 'Sin resultado')}
      </p>

      ${
        Number(sc.esperado) > 0
          ? `
            <p style="font-size:13px; color:#374151;">
              Fórmula usada:
              (${dinero(sc.comisionesConsideradas)}
              ÷ ${numero(sc.diasTrabajadosMes, 0)})
              × ${texto(sc.dias, 0)}
              =
              ${dinero(sc.esperado)}
            </p>
          `
          : ''
      }

      ${renderReprocesoSemanaCorridaHRA(sc.reproceso)}

      ${renderComisionGrupalHRA(cg)}

      <hr>

      <h2>7. Haberes Gratificables</h2>

      ${renderLista(
        h.detalle,
        '⛔ No se detectaron haberes gratificables.'
      )}

      <p>
        <strong>Total haberes gratificables detectados:</strong>
        ${dinero(h.total)}
      </p>

      <hr>

      <h2>8. Gratificación 25%</h2>

      <p>
        <strong>Tipo detectado:</strong>
        ${
          g.tipo === 'SIN TOPE'
            ? 'Gratificación Sin Tope (S.T.)'
            : g.tipo === 'CON TOPE'
              ? 'Gratificación Con Tope (C.T.)'
              : 'No identificada'
        }
      </p>

      <p>
        <strong>Base usada para 25%:</strong>
        ${dinero(g.base)}
      </p>

      <p style="font-size:13px; color:#6b7280; margin-top:6px;">
        <strong>Base incluye:</strong>
        Sueldo HRA pagado + Sobretiempo pagado + Comisiones +
        Semana Corrida pagada + Haberes gratificables.
      </p>

      <p>
        <strong>Gratificación calculada 25%:</strong>
        ${dinero(g.calculada)}
      </p>

      <p>
        <strong>Gratificación pagada PDF:</strong>
        ${dinero(g.pagada)}
      </p>

      <p>
        <strong>Análisis:</strong>
        ${texto(g.resultado, 'Sin resultado')}
      </p>

    </div>
  `;
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      activarBotonCalcularComisionManualHRA();
    });
  } else {
    activarBotonCalcularComisionManualHRA();
  }
}

// OK