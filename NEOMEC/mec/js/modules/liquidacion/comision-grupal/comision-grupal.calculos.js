// MEC 1.1 — Cálculos Comisión Grupal / Premio Venta Tienda
// Fórmula migrada desde MEC 1.0:
//
// Comisión = Venta Tienda Total × Porcentaje Departamento × (Horas Asesor / Horas Departamento)

const CONCEPTO_PREMIO_VENTA_TIENDA_AUT =
  'PREMIO VENTA TIENDA AUT';

function normalizar(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

function redondearCLP(valor) {
  return Math.round(Number(valor) || 0);
}

function obtenerPagoPremioVentaTienda(haberesGratificables) {
  const detalle =
    Array.isArray(haberesGratificables)
      ? haberesGratificables
      : [];

  /*
   * Filtro estricto:
   * Debe tomar PREMIO VENTA TIENDA AUT.
   * No debe sumar PREMIO CUMPL.GRUPAL NPS.
   */

  const item =
    detalle.find(haber => {
      const nombre =
        normalizar(haber?.item);

      return nombre.includes(
        CONCEPTO_PREMIO_VENTA_TIENDA_AUT
      );
    });

  if (!item) {
    return {
      encontrado: false,
      concepto: 'PREMIO VENTA TIENDA AUT.',
      monto: 0
    };
  }

  return {
    encontrado: true,
    concepto:
      item.item || 'PREMIO VENTA TIENDA AUT.',
    monto:
      Number(item.monto) || 0
  };
}

export function calcularEsperadoComisionGrupalMEC10(datosReportePremio) {
  if (!datosReportePremio) {
    return {
      calculable: false,
      esperado: 0,
      ventaTiendaTotal: 0,
      horasDepartamento: 0,
      horasAsesor: 0,
      porcentajeDepartamento: 0,
      valorBasePorHora: 0,
      valorComisionPorHora: 0,
      motivo:
        'No se ingresó Reporte Premio de Venta.'
    };
  }

  const ventaTiendaTotal =
    Number(datosReportePremio.ventaTiendaTotal) || 0;

  const horasDepartamento =
    Number(datosReportePremio.horasDepartamento) || 0;

  const horasAsesor =
    Number(datosReportePremio.horasAsesor) || 0;

  const porcentajeDepartamento =
    Number(datosReportePremio.porcentajeDepartamento) || 0;

  if (
    ventaTiendaTotal <= 0 ||
    horasDepartamento <= 0 ||
    horasAsesor <= 0 ||
    porcentajeDepartamento <= 0
  ) {
    return {
      calculable: false,
      esperado: 0,
      ventaTiendaTotal,
      horasDepartamento,
      horasAsesor,
      porcentajeDepartamento,
      valorBasePorHora: 0,
      valorComisionPorHora: 0,
      motivo:
        'Se detectó Comisión Grupal pagada, pero faltan datos del Reporte Premio de Venta para calcular.'
    };
  }

  const valorBasePorHora =
    ventaTiendaTotal / horasDepartamento;

  const valorComisionPorHora =
    valorBasePorHora * porcentajeDepartamento;

  const esperado =
    redondearCLP(
      valorComisionPorHora * horasAsesor
    );

  return {
    calculable: true,
    esperado,
    ventaTiendaTotal,
    horasDepartamento,
    horasAsesor,
    porcentajeDepartamento,
    valorBasePorHora,
    valorComisionPorHora,
    motivo: ''
  };
}


export function calcularComisionGrupal({
  haberesGratificables = [],
  datosReportePremio = null
} = {}) {
  const pago =
    obtenerPagoPremioVentaTienda(
      haberesGratificables
    );

  const calculo =
    calcularEsperadoComisionGrupalMEC10(
      datosReportePremio
    );

  const pagado =
    Number(pago.monto) || 0;

  const esperado =
    Number(calculo.esperado) || 0;

  const diferencia =
    pagado - esperado;

  let estado = 'info';
  let mensaje = '';

  if (!pago.encontrado && !datosReportePremio) {
    estado = 'info';
    mensaje =
      'No se detectó Comisión Grupal pagada ni Reporte Premio de Venta.';
  } else if (pago.encontrado && !calculo.calculable) {
    estado = 'warning';
    mensaje =
      calculo.motivo ||
      'Existe pago de Comisión Grupal, pero no hay datos suficientes para recalcular.';
  } else if (!pago.encontrado && calculo.calculable) {
    estado = 'warning';
    mensaje =
      'Existe cálculo de Comisión Grupal según Reporte Premio de Venta, pero no se detectó pago en la liquidación.';
  } else if (pago.encontrado && calculo.calculable) {
    if (Math.abs(diferencia) <= 1) {
      estado = 'ok';
      mensaje =
        'Comisión Grupal correctamente pagada.';
    } else {
      estado = 'error';
      mensaje =
        'La Comisión Grupal pagada no coincide con el cálculo del Reporte Premio de Venta.';
    }
  }

  return {
    estado,
    mensaje,

    pagoDetectado: {
      encontrado:
        pago.encontrado,
      concepto:
        pago.concepto,
      monto:
        pagado
    },

reporte: {
  origen:
    datosReportePremio?.origen || null,

  ventaTienda:
    Number(datosReportePremio?.ventaTienda) || 0,

  ventaKiosco:
    Number(datosReportePremio?.ventaKiosco) || 0,

  ventaCambio:
    Number(datosReportePremio?.ventaCambio) || 0,

  ventaTiendaTotal:
    calculo.ventaTiendaTotal,

  horasDepartamento:
    calculo.horasDepartamento,

  horasAsesor:
    calculo.horasAsesor,

  porcentajeDepartamento:
    calculo.porcentajeDepartamento,

  valorBasePorHora:
    Number(calculo.valorBasePorHora) || 0,

  valorComisionPorHora:
    Number(calculo.valorComisionPorHora) || 0,

  montoBrutoIncentivo:
    datosReportePremio?.montoBrutoIncentivo ?? null,

  calculable:
    calculo.calculable
},

    calculado:
      esperado,

    diferencia:
      calculo.calculable
        ? diferencia
        : 0
  };
}
