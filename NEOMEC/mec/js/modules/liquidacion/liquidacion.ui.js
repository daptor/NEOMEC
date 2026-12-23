// js/modules/liquidacion/liquidacion.ui.js

import {
  generarResumenAnalisisHTML
} from './liquidacion.resumen.js';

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

function textoSeguro(valor, fallback = '') {
  if (
    valor === undefined ||
    valor === null ||
    valor === ''
  ) {
    return fallback;
  }

  return String(valor);
}

function escaparHTML(valor) {
  return String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function obtenerNombreTrabajador(resultado) {
  return textoSeguro(
    resultado?.nombre ||
    resultado?.trabajador?.nombre ||
    resultado?.empleado?.nombre,
    'No identificado'
  );
}

function obtenerRutTrabajador(resultado) {
  return textoSeguro(
    resultado?.rut ||
    resultado?.trabajador?.rut ||
    resultado?.empleado?.rut,
    'No detectado'
  );
}

function lista(
  items,
  empty = 'No se detectaron ítems.'
) {
  if (!items || !items.length) {
    return '<p>' + empty + '</p>';
  }

  return (
    '<ul>' +
    items.map(item => {
      const nombreItem =
        item?.item ||
        item?.nombre ||
        'Ítem no identificado';

      const montoItem =
        item?.monto ?? 0;

      return (
        '<li><strong>' +
        escaparHTML(nombreItem) +
        ':</strong> ' +
        dinero(montoItem) +
        '</li>'
      );
    }).join('') +
    '</ul>'
  );
}

function fila(nombre, item) {
  if (!item) {
    return (
      '<p><strong>' +
      escaparHTML(nombre) +
      ':</strong> ⛔ No se detectó información.</p>'
    );
  }

  let detalle = '';

  if (item.encontrado) {
    detalle =
      '<p><em>Pagado:</em> ' +
      dinero(item.pagado) +
      ', <em>Calculado:</em> ' +
      dinero(item.esperado);

    if (
      item.horas !== undefined &&
      item.horas !== null &&
      item.horas !== ''
    ) {
      detalle +=
        ', <em>Horas:</em> ' +
        textoSeguro(item.horas, 0);
    }

    detalle += '</p>';
  }

  return (
    '<p><strong>' +
    escaparHTML(nombre) +
    ':</strong> ' +
    textoSeguro(item.resultado, 'Sin resultado') +
    '</p>' +
    detalle
  );
}

function asignacionHTML(nombre, item) {
  if (!item) {
    return (
      '<p><strong>' +
      escaparHTML(nombre) +
      ':</strong> No se detectó información.</p>'
    );
  }

  const diasBase =
    Number(item.dias) || 0;

  const diferencia =
    Number(item.diferencia) || 0;

  const diasDiferencia =
    Number(item.diasDiferencia) || 0;

  const diasTotalesInformativos =
    Number(item.diasTotalesInformativos) || 0;

  const monto =
    typeof item.monto === 'number'
      ? dinero(item.monto)
      : (
        item.monto === undefined ||
        item.monto === null
          ? 'Dato no encontrado'
          : escaparHTML(item.monto)
      );

  const valorDia =
    diasBase > 0 && Number(item.monto) > 0
      ? Number(item.monto) / diasBase
      : 0;

  let html =
    '<p><strong>' +
    escaparHTML(nombre) +
    ':</strong> ' +
    numero(diasBase, 0) +
    ' días — ' +
    monto +
    ' — <strong>' +
    dinero(valorDia) +
    ' diarios.</strong></p>';

  if (diferencia !== 0) {
    html +=
      '<p><strong>Dif. ' +
      escaparHTML(nombre) +
      ':</strong> ' +
      dinero(diferencia) +
      (
        diasDiferencia !== 0
          ? ' (' +
            numero(diasDiferencia, 4) +
            ' días)'
          : ''
      ) +
      '.</p>';

    const diasTotales =
      item.diasTotalesInformativos !== undefined &&
      item.diasTotalesInformativos !== null &&
      item.diasTotalesInformativos !== ''
        ? diasTotalesInformativos
        : diasBase + diasDiferencia;

    html +=
      '<p><strong>Total ' +
      escaparHTML(nombre) +
      ':</strong> ' +
      numero(diasTotales, 4) +
      ' días.</p>';
  }

  return html;
}

function normalizarClave(clave) {
  return String(clave || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\s_\-().:%]/g, '');
}

function esObjetoPlano(valor) {
  return (
    valor &&
    typeof valor === 'object' &&
    !Array.isArray(valor)
  );
}

function buscarValorProfundo(objeto, clavesBuscadas) {
  if (!objeto) {
    return undefined;
  }

  const clavesNormalizadas =
    clavesBuscadas.map(normalizarClave);

  const visitados =
    new Set();

  function recorrer(actual) {
    if (
      actual === null ||
      actual === undefined
    ) {
      return undefined;
    }

    if (typeof actual !== 'object') {
      return undefined;
    }

    if (visitados.has(actual)) {
      return undefined;
    }

    visitados.add(actual);

    if (Array.isArray(actual)) {
      for (const item of actual) {
        const encontrado =
          recorrer(item);

        if (
          encontrado !== undefined &&
          encontrado !== null &&
          encontrado !== ''
        ) {
          return encontrado;
        }
      }

      return undefined;
    }

    for (const clave of Object.keys(actual)) {
      const claveNormalizada =
        normalizarClave(clave);

      if (
        clavesNormalizadas.includes(claveNormalizada)
      ) {
        const valor =
          actual[clave];

        if (
          valor !== undefined &&
          valor !== null &&
          valor !== ''
        ) {
          return valor;
        }
      }
    }

    for (const clave of Object.keys(actual)) {
      const valor =
        actual[clave];

      if (
        esObjetoPlano(valor) ||
        Array.isArray(valor)
      ) {
        const encontrado =
          recorrer(valor);

        if (
          encontrado !== undefined &&
          encontrado !== null &&
          encontrado !== ''
        ) {
          return encontrado;
        }
      }
    }

    return undefined;
  }

  return recorrer(objeto);
}

function obtenerMontoHaberPorNombre(resultado, nombresBuscados) {
  const detalle =
    resultado?.haberesGratificables?.detalle || [];

  if (!Array.isArray(detalle)) {
    return 0;
  }

  const nombresNormalizados =
    nombresBuscados.map(normalizarClave);

  const itemEncontrado =
    detalle.find(item => {
      const nombre =
        item?.item ||
        item?.nombre ||
        '';

      const nombreNormalizado =
        normalizarClave(nombre);

      return nombresNormalizados.some(nombreBuscado => {
        return nombreNormalizado.includes(nombreBuscado);
      });
    });

  return Number(itemEncontrado?.monto) || 0;
}

function normalizarEstadoComisionGrupal(valor, diferencia) {
  const textoOriginal =
    String(valor || '').trim();

  const texto =
    textoOriginal
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  if (
    texto === 'ok' ||
    texto === 'correcto' ||
    texto === 'calculo correcto' ||
    texto === 'sin diferencia' ||
    texto === 'validado'
  ) {
    return '✅ Cálculo correcto';
  }

  if (
    texto === 'revisar' ||
    texto === 'warning' ||
    texto === 'advertencia' ||
    texto === 'observacion'
  ) {
    return '⚠ Revisar información';
  }

  if (
    texto === 'error' ||
    texto === 'incorrecto' ||
    texto === 'discrepancia' ||
    texto === 'diferencia'
  ) {
    return '❌ Discrepancia detectada';
  }

  if (textoOriginal) {
    return textoOriginal;
  }

  if (Math.abs(Number(diferencia) || 0) <= 1) {
    return '✅ Cálculo correcto';
  }

  return '⚠ Revisar diferencia detectada';
}

function obtenerEstadoComisionGrupal(comisionGrupal, diferencia) {
  const resultado =
    buscarValorProfundo(
      comisionGrupal,
      [
        'resultado',
        'estado',
        'mensaje',
        'analisis',
        'análisis'
      ]
    );

  return normalizarEstadoComisionGrupal(
    resultado,
    diferencia
  );
}

function formatearPorcentajeComision(valor) {
  const n =
    Number(valor) || 0;

  const porcentaje =
    n > 0 && n < 0.05
      ? n * 100
      : n;

  return porcentaje.toLocaleString('es-CL', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 4
  }) + '%';
}

function obtenerDatosComisionGrupal(resultado) {
  const comisionGrupal =
    resultado?.comisionGrupal || null;

  const premioVentaTiendaDetectado =
    obtenerMontoHaberPorNombre(
      resultado,
      [
        'PREMIO VENTA TIENDA AUT',
        'PREMIO VENTA TIENDA',
        'VENTA TIENDA AUT'
      ]
    );

  if (!comisionGrupal && !premioVentaTiendaDetectado) {
    return null;
  }

  const reporte =
    comisionGrupal?.reporte || {};

  const pagoDetectado =
    Number(
      comisionGrupal?.pagoDetectado?.monto ??
      comisionGrupal?.pagoDetectado ??
      comisionGrupal?.pagado ??
      comisionGrupal?.comisionDetectada ??
      comisionGrupal?.montoPagado ??
      premioVentaTiendaDetectado
    ) || 0;

  const ventaTienda =
    Number(reporte.ventaTienda) || 0;

  const ventaKiosco =
    Number(reporte.ventaKiosco) || 0;

  const ventaCambio =
    Number(reporte.ventaCambio) || 0;

  const ventaTiendaTotal =
    Number(reporte.ventaTiendaTotal) ||
    (
      ventaTienda +
      ventaKiosco +
      ventaCambio
    );

  const horasDepartamento =
    Number(reporte.horasDepartamento) ||
    Number(comisionGrupal?.horasDepartamento) ||
    0;

  const horasAsesor =
    Number(reporte.horasAsesor) ||
    Number(comisionGrupal?.horasAsesor) ||
    0;

  const porcentajeDepartamento =
    Number(reporte.porcentajeDepartamento) ||
    Number(comisionGrupal?.porcentajeDepartamento) ||
    0;

  const comisionCalculada =
    Number(comisionGrupal?.calculado) ||
    Number(comisionGrupal?.comisionCalculada) ||
    0;

  const diferencia =
    Number(comisionGrupal?.diferencia) ||
    pagoDetectado - comisionCalculada;

  const hayDatosReales =
    pagoDetectado !== 0 ||
    ventaTienda !== 0 ||
    ventaKiosco !== 0 ||
    ventaCambio !== 0 ||
    ventaTiendaTotal !== 0 ||
    horasDepartamento !== 0 ||
    horasAsesor !== 0 ||
    porcentajeDepartamento !== 0 ||
    comisionCalculada !== 0;

  if (!hayDatosReales) {
    return null;
  }

  const valorBasePorHora =
    Number(reporte.valorBasePorHora) ||
    (
      ventaTiendaTotal > 0 &&
      horasDepartamento > 0
        ? ventaTiendaTotal / horasDepartamento
        : 0
    );

  const valorComisionPorHora =
    Number(reporte.valorComisionPorHora) ||
    (
      valorBasePorHora > 0 &&
      porcentajeDepartamento > 0
        ? valorBasePorHora * porcentajeDepartamento
        : 0
    );

  return {
    comisionGrupal,
    pagoDetectado,
    ventaTienda,
    ventaKiosco,
    ventaCambio,
    ventaTiendaTotal,
    horasDepartamento,
    horasAsesor,
    porcentajeDepartamento,
    valorBasePorHora,
    valorComisionPorHora,
    comisionCalculada,
    diferencia
  };
}

function existeComisionGrupal(resultado) {
  return obtenerDatosComisionGrupal(resultado) !== null;
}

function renderizarBloqueComisionGrupal(resultado, numeroSeccion) {
  const datos =
    obtenerDatosComisionGrupal(resultado);

  if (!datos) {
    return '';
  }

  const {
    comisionGrupal,
    pagoDetectado,
    ventaTiendaTotal,
    horasDepartamento,
    horasAsesor,
    porcentajeDepartamento,
    valorBasePorHora,
    valorComisionPorHora,
    comisionCalculada,
    diferencia
  } = datos;

  const estado =
    obtenerEstadoComisionGrupal(
      comisionGrupal,
      diferencia
    );

  const horasDepartamentoHTML =
    horasDepartamento > 0
      ? '<p><strong>Horas Departamento:</strong> ' +
        numero(horasDepartamento, 2) +
        '</p>'
      : '<p><strong>Horas Departamento:</strong> No detectadas en el reporte.</p>';

  const valorBasePorHoraHTML =
    valorBasePorHora > 0
      ? '<p><strong>Valor base por hora:</strong> ' +
        dinero(valorBasePorHora) +
        '</p>'
      : '<p><strong>Valor base por hora:</strong> No calculable.</p>';

  const porcentajeHTML =
    porcentajeDepartamento > 0
      ? '<p><strong>Porcentaje comisión:</strong> ' +
        formatearPorcentajeComision(porcentajeDepartamento) +
        '</p>'
      : '<p><strong>Porcentaje comisión:</strong> No detectado en el reporte.</p>';

  const valorComisionPorHoraHTML =
    valorComisionPorHora > 0
      ? '<p><strong>Valor a repartir por hora:</strong> ' +
        dinero(valorComisionPorHora) +
        '</p>'
      : '<p><strong>Valor a repartir por hora:</strong> No calculable.</p>';

  const horasAsesorHTML =
    horasAsesor > 0
      ? '<p><strong>Horas Asesor:</strong> ' +
        numero(horasAsesor, 2) +
        '</p>'
      : '<p><strong>Horas Asesor:</strong> No detectadas en el reporte.</p>';

  const diferenciaHTML =
    Math.abs(diferencia) > 1
      ? '<p><strong>Diferencia:</strong> ' +
        dinero(diferencia) +
        '</p>'
      : '';

  return (
    '<hr>' +
    '<h2>' +
      numeroSeccion +
      '. Comisión Grupal</h2>' +
    '<div class="bloque-comision-grupal">' +
      '<p><strong>Comisión detectada en la nómina:</strong> ' +
        dinero(pagoDetectado) +
        '</p>' +
      '<p><strong>Venta Tienda Total:</strong> ' +
        dinero(ventaTiendaTotal) +
        '</p>' +
      horasDepartamentoHTML +
      valorBasePorHoraHTML +
      porcentajeHTML +
      valorComisionPorHoraHTML +
      horasAsesorHTML +
      '<p><strong>Comisión calculada:</strong> ' +
        dinero(comisionCalculada) +
        '</p>' +
      diferenciaHTML +
      '<p><strong>Análisis:</strong> ' +
        textoSeguro(estado, 'Sin resultado') +
        '</p>' +
    '</div>'
  );
}

function renderReprocesoSemanaCorrida(reproceso) {
  if (!reproceso) {
    return '';
  }

  if (reproceso.disponible === false) {
    return (
      '<div style="' +
        'margin-top:10px;' +
        'padding:10px 14px;' +
        'border:1px solid #e2e8f0;' +
        'border-radius:10px;' +
        'background:#f8fafc;' +
        'color:#475569;' +
        'font-size:14px;' +
      '">' +
        '<strong>Reproceso inverso:</strong> ' +
        escaparHTML(
          textoSeguro(
            reproceso.motivo,
            'No disponible'
          )
        ) +
      '</div>'
    );
  }

  const diferenciaBase =
    Number(reproceso.diferenciaBase) || 0;

  const diferenciaSemanaCorrida =
    Number(reproceso.diferenciaSemanaCorrida) || 0;

  // Para diferencias de hasta $1 no se presenta la base inversa:
  // se informa el monto pagado por la empresa y se trata como redondeo.
  if (Math.abs(diferenciaSemanaCorrida) <= 1) {
    return (
      '<div style="' +
        'margin-top:12px;' +
        'padding:11px 14px;' +
        'border:1px solid #d6e1ec;' +
        'border-radius:10px;' +
        'background:#f8fafc;' +
        'font-size:14px;' +
      '">' +
        '<strong>Semana Corrida pagada por la empresa:</strong> ' +
        dinero(reproceso.semanaCorridaPagada) +
        '<div style="margin-top:4px;color:#64748b;">' +
          'Diferencia de hasta $1 respecto del cálculo MEC: variación de redondeo. ' +
          'No se activa el rastreo inverso ni se atribuye una base inferida a la empresa.' +
        '</div>' +
      '</div>'
    );
  }

  const tipo =
    String(reproceso.tipo || '').toUpperCase();

  const coincidencia =
    Array.isArray(reproceso.coincidencias) &&
    reproceso.coincidencias.length > 0
      ? reproceso.coincidencias[0]
      : null;

  const conceptos =
    Array.isArray(coincidencia?.conceptos)
      ? coincidencia.conceptos
      : [];

  let conceptoHTML = '';

  if (conceptos.length > 0) {
    const etiqueta =
      tipo === 'EXCLUSION'
        ? 'Concepto excluido'
        : tipo === 'ADICION'
          ? 'Concepto agregado'
          : 'Concepto relacionado';

    conceptoHTML =
      '<div style="' +
        'margin-top:8px;' +
        'padding:9px 11px;' +
        'border:1px solid #e2e8f0;' +
        'border-radius:7px;' +
        'background:#ffffff;' +
        'line-height:1.35;' +
      '">' +

        '<strong style="color:#334155;">' +
          escaparHTML(etiqueta) +
          ':' +
        '</strong>' +

        '<div style="' +
          'margin-top:5px;' +
          'display:flex;' +
          'flex-direction:column;' +
          'gap:3px;' +
          'width:100%;' +
        '">' +

          conceptos.map(concepto => {
            return (
              '<div style="' +
                'display:flex;' +
                'align-items:flex-start;' +
                'width:100%;' +
                'box-sizing:border-box;' +
              '">' +

                '<span style="' +
                  'color:#0f172a;' +
                  'font-weight:600;' +
                  'min-width:0;' +
                  'overflow-wrap:anywhere;' +
                  'word-break:break-word;' +
                  'white-space:normal;' +
                '">' +
                  escaparHTML(
                    textoSeguro(
                      concepto.item,
                      'No identificado'
                    )
                  ) +
                  ' — ' +
                  dinero(concepto.monto) +
                '</span>' +

              '</div>'
            );
          }).join('') +

        '</div>' +

      '</div>';
  }

  const etiquetaTipo =
    tipo === 'EXCLUSION'
      ? 'EXCLUSIÓN'
      : tipo === 'ADICION'
        ? 'ADICIÓN'
        : '';

  const colorTipo =
    tipo === 'EXCLUSION'
      ? '#b91c1c'
      : tipo === 'ADICION'
        ? '#15803d'
        : '#334155';

  const colorDiferencia =
    diferenciaSemanaCorrida < 0
      ? '#b91c1c'
      : diferenciaSemanaCorrida > 0
        ? '#15803d'
        : '#334155';

  return (
    '<div style="' +
      'margin-top:12px;' +
      'border:1px solid #d6e1ec;' +
      'border-radius:10px;' +
      'background:#f8fafc;' +
      'overflow:hidden;' +
      'box-shadow:0 1px 3px rgba(15,23,42,0.08);' +
    '">' +

      '<div style="' +
        'padding:10px 14px;' +
        'background:#eaf2f9;' +
        'border-bottom:1px solid #d6e1ec;' +
        'color:#1e3a5f;' +
        'font-size:15px;' +
        'font-weight:700;' +
        'line-height:1.3;' +
        'white-space:nowrap;' +
      '">' +
        'Proceso Semana Corrida' +
      '</div>' +

      '<div style="' +
        'padding:11px 14px;' +
        'font-size:14px;' +
      '">' +

        '<div style="' +
          'display:grid;' +
          'grid-template-columns:minmax(190px,220px) minmax(120px,1fr);' +
          'column-gap:18px;' +
          'row-gap:5px;' +
          'align-items:center;' +
          'white-space:nowrap;' +
        '">' +

          '<span style="color:#64748b;">Semana Corrida pagada</span>' +
          '<strong style="color:#0f172a;">' +
            dinero(reproceso.semanaCorridaPagada) +
          '</strong>' +

          '<span style="color:#64748b;">Semana Corrida esperada</span>' +
          '<strong style="color:#0f172a;">' +
            dinero(reproceso.semanaCorridaEsperada) +
          '</strong>' +

          '<span style="color:#64748b;">Diferencia</span>' +
          '<strong style="color:' +
            colorDiferencia +
            ';">' +
            dinero(diferenciaSemanaCorrida) +
          '</strong>' +

        '</div>' +

        '<div style="' +
          'height:1px;' +
          'background:#e2e8f0;' +
          'margin:9px 0;' +
        '"></div>' +

        '<div style="' +
          'display:grid;' +
          'grid-template-columns:minmax(190px,220px) minmax(120px,1fr);' +
          'column-gap:18px;' +
          'row-gap:5px;' +
          'align-items:center;' +
          'white-space:nowrap;' +
        '">' +

          '<span style="color:#64748b;">Base MEC</span>' +
          '<strong style="color:#0f172a;">' +
            dinero(reproceso.baseMEC) +
          '</strong>' +

          '<span style="color:#64748b;">Base empresa</span>' +
          '<strong style="color:#0f172a;">' +
            dinero(reproceso.baseImplicitaEmpresa) +
          '</strong>' +

          '<span style="color:#64748b;">Diferencia base</span>' +
          '<strong style="color:' +
            colorTipo +
            ';">' +
            dinero(diferenciaBase) +
            (
              etiquetaTipo
                ? ' — ' + etiquetaTipo
                : ''
            ) +
          '</strong>' +

        '</div>' +

        conceptoHTML +

        '<div style="' +
          'height:1px;' +
          'background:#e2e8f0;' +
          'margin:9px 0;' +
        '"></div>' +

        '<div style="' +
          'display:flex;' +
          'align-items:center;' +
          'gap:28px;' +
          'white-space:nowrap;' +
          'line-height:1.4;' +
        '">' +

          '<span>' +
            '<span style="color:#64748b;">Días base:</span> ' +
            '<strong style="color:#0f172a;">' +
              numero(reproceso.diasBase, 2) +
            '</strong>' +
          '</span>' +

          '<span>' +
            '<span style="color:#64748b;">Días Semana Corrida:</span> ' +
            '<strong style="color:#0f172a;">' +
              numero(reproceso.diasSemanaCorrida, 2) +
            '</strong>' +
          '</span>' +

        '</div>' +

      '</div>' +
    '</div>'
  );
}

export function renderizarLiquidacion(
  resultado,
  contenedor
) {
  if (!contenedor) {
    throw new Error(
      'No existe el contenedor de resultados.'
    );
  }

  if (!resultado) {
    contenedor.innerHTML =
      '<p class="error">No existe resultado para renderizar.</p>';
    return;
  }

  const a =
    resultado.asignaciones || {};

  const c =
    resultado.comisiones || {
      detalle: [],
      total: 0
    };

  const s =
    resultado.sueldo || {};

  const sc =
    resultado.semanaCorrida || {};

  const cr =
    sc.criterioDias || {};

  const g =
    resultado.gratificacion || {};

  const st =
    resultado.sobretiempo || {};

  const h =
    resultado.haberesGratificables || {
      detalle: [],
      total: 0
    };

  const nombreTrabajador =
    escaparHTML(
      obtenerNombreTrabajador(resultado)
    );

  const rutTrabajador =
    escaparHTML(
      obtenerRutTrabajador(resultado)
    );

  const mostrarComisionGrupal =
    existeComisionGrupal(resultado);

  const numeroComisionGrupal =
    7;

  const numeroGratificacion =
    mostrarComisionGrupal ? 8 : 7;

  const diasDomFestTexto =
    sc.dias === 'No especificados'
      ? 'No especificado'
      : textoSeguro(
          sc.dias,
          'No especificado'
        );

  const fuenteCriterio =
    cr.fuente
      ? textoSeguro(cr.fuente)
          .replace(/_/g, ' ')
      : '';

  const resumenCriterioSemanaCorrida =
    '<p><strong>Criterio aplicado:</strong> ' +
    numero(sc.diasParaCalculo, 0) +
    ' días' +
    (
      fuenteCriterio
        ? ' — ' + fuenteCriterio
        : ''
    ) +
    (
      cr.motivo
        ? '. ' + textoSeguro(cr.motivo)
        : ''
    ) +
    '.</p>';

  contenedor.innerHTML =
    '<div class="resultado-liquidacion">' +

      '<div id="resumenMecContainer">' +
        generarResumenAnalisisHTML() +
      '</div>' +

      '<hr>' +

      '<p><strong>Nombre:</strong> ' +
        nombreTrabajador +
        '</p>' +

      '<p><strong>RUT:</strong> ' +
        rutTrabajador +
        '</p>' +

      '<p><strong>Liquidación:</strong> ' +
        textoSeguro(
          resultado.mes,
          'No detectado'
        ) +
        ' DE ' +
        textoSeguro(
          resultado.año,
          'No detectado'
        ) +
        '.</p>' +

      '<p><strong>Jornada:</strong> ' +
        textoSeguro(
          resultado.jornada,
          'No detectada'
        ) +
        ' horas.</p>' +

      '<p><strong>Cargo:</strong> ' +
        textoSeguro(
          resultado.cargo,
          'No detectado'
        ) +
        '</p>' +

      '<p><strong>IMM Vigente ' +
        textoSeguro(resultado.año, '') +
        ':</strong> ' +
        dinero(s.imm) +
        '</p>' +

      '<hr>' +

      '<h2>1. Sueldo</h2>' +

      '<p><strong>Sueldo Base:</strong> ' +
        dinero(s.contractual) +
        '</p>' +

      '<p><strong>Días Trabajados:</strong> ' +
        (
          s.diasTrabajados ||
          'No encontrados'
        ) +
        '. <strong>Pagado:</strong> ' +
        dinero(s.pagado) +
        '</p>' +

      '<p><strong>Análisis:</strong> ' +
        textoSeguro(
          s.resultadoProporcional,
          'Sin resultado'
        ) +
        '</p>' +

      '<p><strong>% Sueldo Base Contractual v/s IMM:</strong></p>' +

      '<p>' +
        textoSeguro(
          s.mensajeVariacion,
          'Sin información de variación.'
        ) +
      '</p>' +

      '<hr>' +

      '<h2>2. Sobretiempo</h2>' +

      fila(
        'Hrs. Extras',
        st.horasExtras
      ) +

      fila(
        'Recargo 50% Festivo',
        st.recargoFestivo
      ) +

      fila(
        'Hrs. Extras Domingo',
        st.horasExtrasDomingo
      ) +

      fila(
        'Hrs. Recargo Domingo',
        st.recargoDomingo
      ) +

      '<hr>' +

      '<h2>3. Asignación</h2>' +

      asignacionHTML(
        'Movilización',
        a.movilizacion
      ) +

      asignacionHTML(
        'Colación',
        a.colacion
      ) +

      asignacionHTML(
        'Caja',
        a.caja
      ) +

      '<hr>' +

      '<h2>4. Comisiones</h2>' +

      lista(
        c.detalle,
        '⛔ No tiene comisiones individuales.'
      ) +

      '<p><strong>Total Comisiones:</strong> ' +
        dinero(c.total) +
        '</p>' +

      '<hr>' +

      '<h2>5. Semana Corrida</h2>' +

      '<p><strong>Domingos y Festivos:</strong> (' +
        diasDomFestTexto +
        ' días)</p>' +

      '<p><strong>Monto:</strong> ' +
        dinero(sc.pagado) +
        '.</p>' +

      '<p><strong>Análisis:</strong> ' +
        textoSeguro(
          sc.resultado,
          'Sin resultado'
        ) +
        '</p>' +

      resumenCriterioSemanaCorrida +

      '<p>' +
        dinero(c.total) +
        ' ÷ ' +
        Math.round(
          Number(sc.diasParaCalculo) || 0
        ) +
        ' × ' +
        diasDomFestTexto +
        ' = ' +
        dinero(sc.esperado) +
        '.</p>' +

      renderReprocesoSemanaCorrida(
        sc.reproceso
      ) +

      '<hr>' +

      '<h2>6. Haberes Gratificables</h2>' +

      lista(
        h.detalle || [],
        '⛔ No se detectaron haberes gratificables.'
      ) +

      '<p><strong>SUMA TOTAL HABERES:</strong> ' +
        dinero(h.total || 0) +
        '</p>' +

      (
        mostrarComisionGrupal
          ? renderizarBloqueComisionGrupal(
              resultado,
              numeroComisionGrupal
            )
          : ''
      ) +

      '<hr>' +

      '<h2>' +
        numeroGratificacion +
        '. Cálculo Gratificación</h2>' +

      '<p><strong>Tipo detectado:</strong> ' +
        (
          g.tipo === 'SIN TOPE'
            ? 'Gratificación Sin Tope (S.T.)'
            : g.tipo === 'CON TOPE'
              ? 'Gratificación Con Tope (C.T.)'
              : 'No identificado'
        ) +
        '</p>' +

      '<p><strong>25% Suma Total Haberes:</strong> ' +
        dinero(g.resultadoCalculado) +
        '</p>' +

      '<hr>' +

      '<p><strong>Gratificación CON TOPE:</strong></p>' +

      '<p>IMM utilizado: ' +
        dinero(g.imm) +
        '</p>' +

      '<p>Jornada máxima: ' +
        textoSeguro(g.jornadaMaxima, 45) +
        ' horas</p>' +

      '<p>Tope mensual: ' +
        dinero(g.topeMensual) +
        '</p>' +

      '<p>Tope proporcional: ' +
        dinero(g.topeProporcional) +
        (
          Number(resultado.jornada) > 30
            ? ' (no aplica proporcionalidad)'
            : ''
        ) +
        '</p>' +

      '<p><strong>Resultado CON TOPE:</strong> ' +
        dinero(g.valorConTope) +
        '</p>' +

      '<hr>' +

      '<p><strong>Gratificación SIN TOPE:</strong> ' +
        dinero(g.valorSinTope) +
        '</p>' +

      '<hr>' +

      '<p><strong>Monto extraído PDF:</strong> ' +
        dinero(g.pagada) +
        '</p>' +

      '<p><strong>Análisis:</strong> ' +
        textoSeguro(
          g.resultado,
          'Sin resultado'
        ) +
        '</p>' +

    '</div>';
}

// OK