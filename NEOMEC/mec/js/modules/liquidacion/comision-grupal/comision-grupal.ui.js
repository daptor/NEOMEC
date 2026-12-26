// js/modules/liquidacion/comision-grupal/comision-grupal.ui.js

function dinero(valor) {
  return '$' +
    Math.round(Number(valor) || 0)
      .toLocaleString('es-CL');
}

function numeroDecimal(valor) {
  const numero = Number(valor) || 0;

  return numero.toLocaleString('es-CL', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  });
}

function porcentaje(valorDecimal) {
  const numero = Number(valorDecimal) || 0;

  return (numero * 100).toLocaleString('es-CL', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 4
  }) + '%';
}

export function renderizarComisionGrupal(comisionGrupal) {
  if (!comisionGrupal) {
    return '';
  }

  const pago = comisionGrupal.pago || {
    items: [],
    totalPagado: 0
  };

  const datos = comisionGrupal.datosReportePremio || {};

  const calculo = comisionGrupal.calculo || {};

  const tienePago =
    Number(pago.totalPagado) > 0;

  const tieneReporte =
    !!comisionGrupal.datosReportePremio;

  const tieneCalculo =
    calculo.calculable === true;

  if (!tienePago && !tieneReporte && !tieneCalculo) {
    return '';
  }

  const itemsPagoHTML =
    pago.items && pago.items.length
      ? pago.items.map(item => {
          return (
            '<p><strong>' +
            item.item +
            ':</strong> ' +
            dinero(item.monto) +
            '</p>'
          );
        }).join('')
      : '<p>No se detectó PREMIO VENTA TIENDA AUT. en la liquidación.</p>';

  return (
    '<hr>' +

    '<h2>7. Comisión Grupal / Premio Venta Tienda</h2>' +

    '<h3>Pago detectado en liquidación</h3>' +

    itemsPagoHTML +

    '<p><strong>Total pagado:</strong> ' +
      dinero(pago.totalPagado) +
    '</p>' +

    '<h3>Datos del Reporte Premio de Venta</h3>' +

    '<p><strong>Horas asesor:</strong> ' +
      numeroDecimal(datos.horasAsesor) +
    '</p>' +

    '<p><strong>Horas departamento:</strong> ' +
      numeroDecimal(datos.horasDepartamento) +
    '</p>' +

    '<p><strong>Venta tienda:</strong> ' +
      dinero(datos.ventaTienda) +
    '</p>' +

    '<p><strong>Porcentaje:</strong> ' +
      porcentaje(datos.porcentajeDepartamento) +
    '</p>' +

    '<p><strong>Comisión calculada:</strong> ' +
      dinero(comisionGrupal.montoEsperado) +
    '</p>' +

    '<h3>Resultado</h3>' +

    '<p><strong>Diferencia:</strong> ' +
      dinero(Math.abs(comisionGrupal.diferencia || 0)) +
    '</p>' +

    '<p><strong>Análisis:</strong> ' +
      comisionGrupal.analisis +
    '</p>'
  );
}
