// =====================================================
// MEC 1.1 — FINIQUITO — PARSER
// =====================================================
// Fuente de comportamiento: MEC 1.0
//
// RESPONSABILIDAD:
// - Leer PDF
// - Extraer texto
// - Extraer TOTAL HABERES
// - Extraer conceptos NO FINIQUITO
// - Entregar datos al módulo de cálculos
//
// ESTE ARCHIVO NO CALCULA FINIQUITO.
// =====================================================

import {
  LISTA_CONCEPTOS_NO_FINIQUITO
} from './finiquito.constants.js';


// =====================================================
// PROCESAR MONTO
// =====================================================

function procesarMonto(texto) {
  if (texto === null || texto === undefined) return 0;

  const valorLimpio = String(texto)
    .trim()
    .replace(/[^\d,.-]/g, '')
    .replace(/\./g, '')
    .replace(',', '.');

  const valor = parseFloat(valorLimpio);
  return Number.isFinite(valor) ? valor : 0;
}


// =====================================================
// EXTRAER TEXTO DEL PDF
// =====================================================

export async function extraerTextoPDFFiniquito(archivo) {

  if (!archivo) {
    throw new Error(
      'No se recibió ningún archivo PDF.'
    );
  }

  if (!window.pdfjsLib) {
    throw new Error(
      'PDF.js no está cargado.'
    );
  }

  const buffer =
    await archivo.arrayBuffer();

  const pdf =
    await window.pdfjsLib
      .getDocument({
        data: buffer
      })
      .promise;

  let textoCompleto = '';

  for (
    let numeroPagina = 1;
    numeroPagina <= pdf.numPages;
    numeroPagina++
  ) {

    const pagina =
      await pdf.getPage(numeroPagina);

    const contenido =
      await pagina.getTextContent();

    const textoPagina =
      contenido.items
        .map(item => item.str)
        .join(' ');

    textoCompleto += textoPagina;
  }

  return textoCompleto;
}


// =====================================================
// EXTRAER TOTAL HABERES
// =====================================================
// MISMA REGLA UTILIZADA POR MEC 1.0
// =====================================================

export function extraerTotalHaberesFiniquito(texto) {
  // El formato nuevo contiene "Total Haberes Imponibles" antes
  // del total general. Se excluye expresamente esa etiqueta para
  // recuperar "Total Haberes 395.486" y no el subtotal imponible.
  const regex = /\bTOTAL\s+HABERES\b(?!\s+IMPONIBLES)\s*\$?\s*(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+)/i;
  const match = regex.exec(String(texto || ''));
  return match ? procesarMonto(match[1]) : null;
}


// =====================================================
// EXTRAER CONCEPTOS NO FINIQUITO
// =====================================================
// Busca cada concepto dentro del PDF y acumula
// todas sus apariciones.
//
// Esto conserva el comportamiento de MEC 1.0.
// =====================================================

export function extraerConceptosNoFiniquito(texto) {
  const items = {};
  let totalExcluido = 0;

  for (const concepto of LISTA_CONCEPTOS_NO_FINIQUITO) {
    const conceptoSeguro = concepto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(
      `${conceptoSeguro}\\s*(?:\\(.*?\\))?\\s*\\$?\\s*(\\d{1,3}(?:[.,]\\d{3})*(?:[.,]\\d{2})?|\\d+)`,
      'gi'
    );

    let coincidencia;
    while ((coincidencia = regex.exec(String(texto || ''))) !== null) {
      const valor = procesarMonto(coincidencia[1]);
      if (!Object.prototype.hasOwnProperty.call(items, concepto)) items[concepto] = 0;
      items[concepto] += valor;
      totalExcluido += valor;
    }
  }

  return { items, totalExcluido };
}

// =====================================================
// EXTRAER GRATIFICACIONES
// =====================================================
// Se identifican las gratificaciones informadas en la liquidación
// para excluirlas de la base de cálculo de vacaciones.
// =====================================================

export function extraerGratificaciones(texto) {
  const items = {};
  let totalExcluido = 0;

  const regex = /\bGRATIFICACI[OÓ]N(?:\s+LEGAL|\s*25\s*%\s*(?:\(?C\.?T\.?\)?|\(?S\.?T\.?\)?)?)?\s*\$?\s*(\d{1,3}(?:[.,]\d{3})*(?:,\d{1,2})?|\d+)/gi;
  let coincidencia;

  while ((coincidencia = regex.exec(String(texto || ''))) !== null) {
    const valor = procesarMonto(coincidencia[1]);
    if (valor <= 0) continue;

    const concepto = coincidencia[0]
      .replace(coincidencia[1], '')
      .trim()
      .toUpperCase();

    items[concepto] = (items[concepto] || 0) + valor;
    totalExcluido += valor;
  }

  return { items, totalExcluido };
}


// =====================================================
// EXTRAER ASIGNACIONES EXCLUIDAS DEL FERIADO
// =====================================================

export function extraerAsignacionesNoFeriado(
  texto
) {

  const items = {};
  let totalExcluido = 0;

  const patrones = [
    {
      concepto: "MOVILIZACION",
      regex:
        /(?:^|\s)MOVILIZACION\s*\(\s*\d+\s*\)\s*\$?\s*([\d.,]+)/gi
    },
    {
      concepto: "COLACION",
      regex:
        /(?:^|\s)COLACION\s*\(\s*\d+\s*\)\s*\$?\s*([\d.,]+)/gi
    },
    {
      concepto: "ASIG. DE CAJA",
      regex:
        /ASIG\.?\s*DE\s*CAJA(?:\s+(?:VENDEDORES|CAJEROS?|CAJERAS?))?\s*\(\s*\d+\s*\)\s*\$?\s*([\d.,]+)/gi
    },
    {
      concepto: "DIFERENCIA MOVILIZACION",
      regex:
        /DIFERENCIA\s+MOVILIZACION\s*\$?\s*([\d.,]+)/gi
    },
    {
      concepto: "DIFERENCIA COLACION",
      regex:
        /DIFERENCIA\s+COLACION\s*\$?\s*([\d.,]+)/gi
    },
    {
      concepto: "DIFERENCIA CAJA",
      regex:
        /DIF(?:ERENCIA)?(?:\s+ASIG\.?)?(?:\s+DE)?\s*CAJA.*?\$?\s*([\d.,]+)/gi
    },
    // Formato nuevo: "Movilizacion por Dia 14.00 28.268".
    // El primer valor es cantidad de días; el segundo es el monto.
    {
      concepto: "MOVILIZACION",
      regex:
        /MOVILIZACION\s+POR\s+DIA\s+\d+(?:[.,]\d+)?\s+\$?([\d.]+(?:,\d{1,2})?)/gi
    },
    {
      concepto: "COLACION",
      regex:
        /COLACI[ÓO]N\s+POR\s+D[IÍ]A\s+\d+(?:[.,]\d+)?\s+\$?([\d.]+(?:,\d{1,2})?)/gi
    },
    // Formato simple: "Colación 17.00 17.051".
    // Acepta el concepto con o sin tilde y captura el monto aunque
    // la liquidación no incluya la expresión "por día".
    // Se excluyen explícitamente DIFERENCIA COLACION (ya capturada arriba)
    // y COLACION POR DIA (capturada por el patrón anterior), para no duplicar.
    {
      concepto: "COLACION",
      regex:
        /(?<!DIFERENCIA )COLACI[ÓO]N(?!\s+POR\s+D[IÍ]A)\s+\d+(?:[.,]\d+)?\s+\$?([\d.]+(?:,\d{1,2})?)/gi
    }
  ];

  for (
    const patron
    of patrones
  ) {

    let coincidencia;

    while (
      (
        coincidencia =
          patron.regex.exec(texto)
      ) !== null
    ) {

      const valor =
        procesarMonto(
          coincidencia[1]
        );

      if (
        valor <= 0
      ) {
        continue;
      }

      if (
        !items[patron.concepto]
      ) {
        items[patron.concepto] = 0;
      }

      items[patron.concepto] +=
        valor;

      totalExcluido +=
        valor;
    }
  }

  return {
    items,
    totalExcluido
  };
}


// =====================================================
// PARSEAR UN PDF DE FINIQUITO
// =====================================================

export function extraerPeriodoFiniquito(texto) {
  const contenido = String(texto || '');
  const meses = [
    'ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO',
    'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'
  ];

  // Formato anterior: "OCTUBRE DE 2026".
  const fechaTexto = contenido.match(
    /\b(ENERO|FEBRERO|MARZO|ABRIL|MAYO|JUNIO|JULIO|AGOSTO|SEPTIEMBRE|OCTUBRE|NOVIEMBRE|DICIEMBRE)\s+DE\s+(\d{4})\b/i
  );
  if (fechaTexto) {
    return { mes: fechaTexto[1].toUpperCase(), anio: fechaTexto[2] };
  }

  // Formato nuevo Falabella: "Periodo 31.10.2026".
  // Se toleran espacios introducidos por la extracción de PDF.js.
  const fechaNumerica = contenido.match(
    /\bPERIODO\s+(\d{1,2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{4})\b/i
  );
  if (fechaNumerica) {
    const numeroMes = Number(fechaNumerica[2]);
    return {
      mes: meses[numeroMes - 1] || 'MES NO DETECTADO',
      anio: fechaNumerica[3]
    };
  }

  return { mes: 'MES NO DETECTADO', anio: 'AÑO NO DETECTADO' };
}

// Extrae los días pagados/trabajados que informa la línea de sueldo base.
// Soporta formato antiguo "SUELDO BASE (30)" y formato nuevo
// "Sueldo Base 30.00 553.553". Si no existe un dato explícito,
// devuelve null para no presumir que la liquidación corresponde a 30 días.
export function extraerDiasTrabajadosFiniquito(texto) {
  const contenido = String(texto || '');
  const patrones = [
    /\bSUELDO\s*BASE\s*\(\s*(\d{1,2}(?:[.,]\d{1,2})?)\s*\)/i,
    /\bSUELDO\s+BASE\s+(\d{1,2}(?:[.,]\d{1,2})?)\s+\$?\s*[\d.]+(?:,\d+)?/i
  ];
  for (const patron of patrones) {
    const match = contenido.match(patron);
    if (match) {
      const dias = Number(String(match[1]).replace(',', '.'));
      if (Number.isFinite(dias) && dias >= 0 && dias <= 31) return dias;
    }
  }
  return null;
}

export function parsearTextoFiniquito(texto, fileName = '') {
  const totalHaberes = extraerTotalHaberesFiniquito(texto);
  const diasTrabajados = extraerDiasTrabajadosFiniquito(texto);
  const conceptosNoFiniquito = extraerConceptosNoFiniquito(texto);
  const gratificaciones = extraerGratificaciones(texto);
  const asignacionesNoFeriado = extraerAsignacionesNoFeriado(texto);
  const { mes, anio } = extraerPeriodoFiniquito(texto);

  return {
    fileName,
    mes,
    anio,
    diasTrabajados,
    totalHaberes,
    conceptosNoFiniquito: conceptosNoFiniquito.items,
    totalNoFiniquito: conceptosNoFiniquito.totalExcluido,
    totalHaberesConsiderado: (totalHaberes || 0) - conceptosNoFiniquito.totalExcluido,
    textoExtraido: texto,
    valido: totalHaberes !== null,
    asignacionesNoFeriado: asignacionesNoFeriado.items,
    totalAsignacionesNoFeriado: asignacionesNoFeriado.totalExcluido,
    gratificaciones: gratificaciones.items,
    totalGratificaciones: gratificaciones.totalExcluido
  };
}

export async function parsearFiniquitoPDF(archivo) {
  const texto = await extraerTextoPDFFiniquito(archivo);
  return parsearTextoFiniquito(texto, archivo.name);
}


// =====================================================
// PARSEAR LOS 3 PDFs
// =====================================================
// Aquí solamente se valida que sean exactamente 3.
// Los cálculos se harán posteriormente en calculos.js.
// =====================================================

export async function parsearFiniquitoPDFs(
  archivos
) {

  if (!archivos) {
    throw new Error(
      'No se recibieron archivos.'
    );
  }

  const listaArchivos =
    Array.from(archivos);

  if (listaArchivos.length !== 3) {
    throw new Error(
      'Debes seleccionar exactamente 3 archivos PDF con las últimas liquidaciones de sueldo.'
    );
  }

  const resultados = [];

  for (
    const archivo
    of listaArchivos
  ) {

    const resultado =
      await parsearFiniquitoPDF(
        archivo
      );

    if (resultado.totalHaberes === null) {
      throw new Error(
        `No se pudo extraer TOTAL HABERES del archivo "${archivo.name}".`
      );
    }

    if (
      resultado.mes === 'MES NO DETECTADO' ||
      resultado.anio === 'AÑO NO DETECTADO'
    ) {
      throw new Error(
        `No se pudo identificar el período remuneracional del archivo "${archivo.name}". Verifica que corresponda a una liquidación con fecha reconocible.`
      );
    }

    resultados.push(
      resultado
    );
  }

  const totalHaberes =
    resultados.reduce(
      (total, resultado) =>
        total +
        resultado.totalHaberes,
      0
    );

  const totalNoFiniquito =
    resultados.reduce(
      (total, resultado) =>
        total +
        resultado.totalNoFiniquito,
      0
    );

return {
  resultadosPDF:
    resultados,
  totalHaberes,
  totalNoFiniquito
};
}