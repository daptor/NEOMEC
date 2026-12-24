// MEC 1.1 — Parser Comisión Grupal / Premio Venta Tienda
// Fuente de lógica: MEC 1.0
//
// Este módulo extrae datos desde:
// 1) PDF Reporte Premio de Venta
// 2) Formulario manual
//
// No calcula la comisión final. Solo entrega datos limpios.

function normalizarTexto(texto) {
  return String(texto || '')
    .replace(/\s+/g, ' ')
    .trim();
}

function limpiarNumeroChileno(valor) {
  if (valor === null || valor === undefined) {
    return 0;
  }

  let texto = String(valor)
    .trim()
    .replace(/[^\d.,-]/g, '');

  if (!texto) {
    return 0;
  }

  /*
   * Casos:
   * 2.782.629.504  => 2782629504
   * 4.813,49       => 4813.49
   * 4813.49        => 4813.49
   * 168,97         => 168.97
   * 0.26           => 0.26
   * 0,26           => 0.26
   */

  const tieneComa = texto.includes(',');
  const tienePunto = texto.includes('.');

  if (tieneComa && tienePunto) {
    // Formato chileno: miles con punto, decimal con coma.
    texto = texto
      .replace(/\./g, '')
      .replace(',', '.');
  } else if (tieneComa && !tienePunto) {
    // Decimal con coma.
    texto = texto.replace(',', '.');
  } else if (tienePunto && !tieneComa) {
    const partes = texto.split('.');

    /*
     * Si tiene varios puntos, se asume miles:
     * 2.782.629.504 => 2782629504
     */
    if (partes.length > 2) {
      texto = texto.replace(/\./g, '');
    } else {
      /*
       * Un solo punto:
       * - 4813.49 debe quedar decimal.
       * - 2.782 puede ser miles, pero en contexto ventas normalmente
       *   viene con más separadores. Se mantiene como decimal si no
       *   hay claridad.
       */
      texto = texto;
    }
  }

  const numero = parseFloat(texto);

  return Number.isFinite(numero)
    ? numero
    : 0;
}

function limpiarMonto(valor) {
  if (valor === null || valor === undefined) {
    return 0;
  }

  let texto = String(valor)
    .trim()
    .replace(/[^\d.,-]/g, '');

  if (!texto) {
    return 0;
  }

  /*
   * Para montos CLP:
   * 2.782.629.504 => 2782629504
   * 253.968       => 253968
   */
  texto = texto
    .replace(/\./g, '')
    .replace(',', '.');

  const numero = parseFloat(texto);

  return Number.isFinite(numero)
    ? numero
    : 0;
}

function limpiarPorcentaje(valor) {
  if (valor === null || valor === undefined) {
    return 0;
  }

  const numero = limpiarNumeroChileno(valor);

  if (!Number.isFinite(numero) || numero <= 0) {
    return 0;
  }

  /*
   * El PDF normalmente trae:
   * 0.26%
   * 0,26%
   * 0.3%
   *
   * Para la fórmula se necesita decimal:
   * 0.26% => 0.0026
   * 0.3%  => 0.003
   */
  return numero / 100;
}

async function extraerTextoPDF(archivo) {
  if (!archivo) {
    return '';
  }

  if (!window.pdfjsLib) {
    throw new Error('PDF.js no está disponible para leer el Reporte Premio.');
  }

  const buffer =
    await archivo.arrayBuffer();

  const pdf =
    await window.pdfjsLib
      .getDocument({ data: buffer })
      .promise;

  let textoCompleto = '';

  for (
    let paginaActual = 1;
    paginaActual <= pdf.numPages;
    paginaActual++
  ) {
    const pagina =
      await pdf.getPage(paginaActual);

    const contenido =
      await pagina.getTextContent();

    const partes =
      contenido.items.map(item => item.str);

    textoCompleto += partes.join(' ') + ' ';
  }

  return normalizarTexto(textoCompleto);
}

function buscarPrimero(texto, regexes) {
  for (const regex of regexes) {
    const match = texto.match(regex);

    if (match && match[1] !== undefined) {
      return match[1];
    }
  }

  return null;
}

function extraerVentaTiendaTotal(texto) {
  /*
   * MEC 1.0 sumaba:
   * - Venta Tienda
   * - Venta Kiosco Tienda
   * - Venta Cambio Devolución
   *
   * Se mantiene esa lógica.
   */

  const ventaTiendaTxt =
    buscarPrimero(texto, [
      /Venta\s+Tienda\s*\$?\s*([\d.,]+)/i,
      /Venta\s+Tienda\s+Total\s*\$?\s*([\d.,]+)/i
    ]);

  const ventaKioscoTxt =
    buscarPrimero(texto, [
      /Venta\s+Kiosco\s+Tienda\s*\$?\s*([\d.,]+)/i,
      /Kiosco\s+Tienda\s*\$?\s*([\d.,]+)/i
    ]);

  const ventaCambioTxt =
    buscarPrimero(texto, [
      /Venta\s+Cambio\s+Devoluci[oó]n\s*\$?\s*([\d.,]+)/i,
      /Cambio\s+Devoluci[oó]n\s*\$?\s*([\d.,]+)/i
    ]);

  const ventaTienda =
    ventaTiendaTxt
      ? limpiarMonto(ventaTiendaTxt)
      : 0;

  const ventaKiosco =
    ventaKioscoTxt
      ? limpiarMonto(ventaKioscoTxt)
      : 0;

  const ventaCambio =
    ventaCambioTxt
      ? limpiarMonto(ventaCambioTxt)
      : 0;

  return {
    ventaTienda,
    ventaKiosco,
    ventaCambio,
    ventaTiendaTotal:
      ventaTienda + ventaKiosco + ventaCambio
  };
}

function extraerHorasDepartamento(texto) {
  const valor =
    buscarPrimero(texto, [
      /Horas\s+Trabajadas\s+Departamento\s+Asistido\s*[:\-]?\s*([\d.,]+)/i,
      /Horas\s+Totales\s+Departamento\s*[:\-]?\s*([\d.,]+)/i,
      /Horas\s+Departamento\s*[:\-]?\s*([\d.,]+)/i,
      /Departamento\s+Asistido\s+Horas\s+Trabajadas\s*[:\-]?\s*([\d.,]+)/i
    ]);

  return valor
    ? limpiarNumeroChileno(valor)
    : 0;
}

function extraerHorasAsesor(texto) {
  const valor =
    buscarPrimero(texto, [
      /Horas\s+Trabajadas\s+Asesor\s*[:\-]?\s*([\d.,]+)/i,
      /Horas\s+Asesor\s*[:\-]?\s*([\d.,]+)/i,
      /Asesor\s+Horas\s+Trabajadas\s*[:\-]?\s*([\d.,]+)/i
    ]);

  return valor
    ? limpiarNumeroChileno(valor)
    : 0;
}

function extraerPorcentajeDepartamento(texto) {
  /*
   * Caso principal MEC 1.0:
   * Departamento Asistido: 0.26%
   * Departamento Asistido 0.26 %
   *
   * También se aceptan variantes:
   * Porcentaje departamento: 0.26%
   * % Departamento: 0.26%
   */

  const valor =
    buscarPrimero(texto, [
      /Departamento\s+Asistido\s*[:\-]?\s*([\d.,]+)\s*%/i,
      /Porcentaje\s+Departamento\s*[:\-]?\s*([\d.,]+)\s*%/i,
      /Porcentaje\s+Depto\.?\s*[:\-]?\s*([\d.,]+)\s*%/i,
      /%\s*Departamento\s*[:\-]?\s*([\d.,]+)\s*%/i,
      /Depto\.?\s*[:\-]?\s*([\d.,]+)\s*%/i
    ]);

  return valor
    ? limpiarPorcentaje(valor)
    : 0;
}

function extraerMontoBrutoIncentivo(texto) {
  const valor =
    buscarPrimero(texto, [
      /Monto\s+bruto\s+incentivo\s*\$?\s*([\d.,]+)/i,
      /Monto\s+Total\s+Incentivo\s*\$?\s*([\d.,]+)/i,
      /Total\s+Incentivo\s*\$?\s*([\d.,]+)/i
    ]);

  return valor
    ? limpiarMonto(valor)
    : null;
}

export function parsearTextoReportePremio(textoOriginal) {
  const texto =
    normalizarTexto(textoOriginal);

  const ventas =
    extraerVentaTiendaTotal(texto);

  const horasDepartamento =
    extraerHorasDepartamento(texto);

  const horasAsesor =
    extraerHorasAsesor(texto);

  const porcentajeDepartamento =
    extraerPorcentajeDepartamento(texto);

  const montoBrutoIncentivo =
    extraerMontoBrutoIncentivo(texto);

  return {
    origen: 'pdf',

    texto,

    ventaTienda:
      ventas.ventaTienda,

    ventaKiosco:
      ventas.ventaKiosco,

    ventaCambio:
      ventas.ventaCambio,

    ventaTiendaTotal:
      ventas.ventaTiendaTotal,

    horasDepartamento,

    horasAsesor,

    porcentajeDepartamento,

    montoBrutoIncentivo,

    calculable:
      ventas.ventaTiendaTotal > 0 &&
      horasDepartamento > 0 &&
      horasAsesor > 0 &&
      porcentajeDepartamento > 0
  };
}

export async function parsearReportePremioPDF(archivo) {
  if (!archivo) {
    return null;
  }

  const texto =
    await extraerTextoPDF(archivo);

  const datos =
    parsearTextoReportePremio(texto);

  return {
    ...datos,
    archivo:
      archivo.name || ''
  };
}

export function leerReportePremioManual() {
  const horasAsesorEl =
    document.getElementById('manualHorasAsesor');

  const horasDeptoEl =
    document.getElementById('manualHorasDepto');

  const ventaTiendaEl =
    document.getElementById('manualVentaTienda');

  const porcentajeEl =
    document.getElementById('manualPorcentaje');

  const horasAsesor =
    limpiarNumeroChileno(horasAsesorEl?.value);

  const horasDepartamento =
    limpiarNumeroChileno(horasDeptoEl?.value);

  const ventaTiendaTotal =
    limpiarMonto(ventaTiendaEl?.value);

  const porcentajeDepartamento =
    limpiarPorcentaje(porcentajeEl?.value);

  const hayAlgunDato =
    horasAsesor > 0 ||
    horasDepartamento > 0 ||
    ventaTiendaTotal > 0 ||
    porcentajeDepartamento > 0;

  if (!hayAlgunDato) {
    return null;
  }

  return {
    origen: 'manual',

    ventaTienda:
      ventaTiendaTotal,

    ventaKiosco:
      0,

    ventaCambio:
      0,

    ventaTiendaTotal,

    horasDepartamento,

    horasAsesor,

    porcentajeDepartamento,

    montoBrutoIncentivo:
      null,

    calculable:
      ventaTiendaTotal > 0 &&
      horasDepartamento > 0 &&
      horasAsesor > 0 &&
      porcentajeDepartamento > 0
  };
}


export async function obtenerDatosReportePremio() {
  const archivoPremio =
    document.getElementById('filePremio')?.files?.[0];

  if (archivoPremio) {
    return parsearReportePremioPDF(archivoPremio);
  }

  return leerReportePremioManual();
}
