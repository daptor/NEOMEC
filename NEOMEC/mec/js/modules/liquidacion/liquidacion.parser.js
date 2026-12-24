// js/modules/liquidacion/liquidacion.parser.js

// MEC 1.1 — extracción de datos de liquidación.
// Este módulo solo extrae datos. No realiza cálculos.

import {
  listaCargos,
  listaComision,
  listaGratificables
} from './liquidacion.constants.js';

const MESES = [
  'ENERO',
  'FEBRERO',
  'MARZO',
  'ABRIL',
  'MAYO',
  'JUNIO',
  'JULIO',
  'AGOSTO',
  'SEPTIEMBRE',
  'OCTUBRE',
  'NOVIEMBRE',
  'DICIEMBRE'
];

// ======================================================
// PROCESAMIENTO DE MONTOS
// ======================================================

export function procesarMonto(montoTexto) {
  if (
    montoTexto === null ||
    montoTexto === undefined
  ) {
    return 0;
  }

  const texto =
    String(montoTexto)
      .trim()
      .replace(/[^\d.,-]/g, '')
      .replace(/\./g, '')
      .replace(',', '.');

  const numero =
    parseFloat(texto);

  return Number.isFinite(numero)
    ? numero
    : 0;
}

// ======================================================
// NORMALIZACIÓN DE TEXTO
// ======================================================

function escaparRegex(texto) {
  return String(texto).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function normalizarTexto(texto) {
  return String(texto || '')
    .replace(/\s+/g, ' ')
    .trim();
}

// ======================================================
// EXTRAER TEXTO DEL PDF
// ======================================================

export async function extraerTextoPDF(archivo) {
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
      .getDocument({ data: buffer })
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

    contenido.items.forEach(item => {
      textoCompleto += item.str + ' ';
    });
  }

  return normalizarTexto(textoCompleto);
}

// ======================================================
// NOMBRE Y RUT DEL TRABAJADOR
// ======================================================

function extraerNombreRut(texto) {
  const textoNormalizado =
    normalizarTexto(texto);

  const patrones = [
    // Formato nuevo: Nombre ... Rut ... Código Interno
    /\bNombre\s+(.+?)\s+Rut\s+(\d{1,2}\.\d{3}\.\d{3}-[\dK])\b/i,
    // Formato antiguo con encabezado NOMBRE RUT SUELDO BASE
    /NOMBRE\s+RUT\s+SUELDO\s+BASE\s+(.+?)\s+(\d{1,2}\.\d{3}\.\d{3}-[\dK])/i,
    /NOMBRE\s+RUT\s+(.+?)\s+(\d{1,2}\.\d{3}\.\d{3}-[\dK])/i,
    /NOMBRE\s*[:\-]?\s*(.+?)\s+RUT\s*[:\-]?\s*(\d{1,2}\.\d{3}\.\d{3}-[\dK])/i
  ];

  for (const patron of patrones) {
    const coincidencia =
      textoNormalizado.match(patron);

    if (!coincidencia) {
      continue;
    }

    return {
      nombre:
        normalizarTexto(coincidencia[1])
          .replace(
            /\s+(?:SUELDO|BASE)$/i,
            ''
          )
          .trim(),

      rut:
        coincidencia[2]
          .trim()
          .toUpperCase()
    };
  }

  const coincidenciaRut =
    textoNormalizado.match(
      /\b\d{1,2}\.\d{3}\.\d{3}-[\dK]\b/i
    );

  const coincidenciaNombre =
    textoNormalizado.match(
      /NOMBRE\s*[:\-]?\s*(.+?)\s+RUT\b/i
    );

  return {
    nombre:
      coincidenciaNombre
        ? normalizarTexto(coincidenciaNombre[1])
        : 'No identificado',

    rut:
      coincidenciaRut
        ? coincidenciaRut[0].toUpperCase()
        : 'No detectado'
  };
}

// ======================================================
// MES / AÑO
// ======================================================

function extraerMesAnio(texto) {
  const regexFecha =
    /(\b(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b)\s+de\s+(\d{4})/i;

  const coincidencia = texto.match(regexFecha);
  const fechaNumerica = texto.match(/\b(?:periodo\s*)?(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})\b/i);

  let mes =
    'No encontrado';

  let año =
    'No encontrado';

  if (coincidencia) {
    mes = coincidencia[1].toUpperCase();
    año = parseInt(coincidencia[2], 10);
  } else if (fechaNumerica) {
    const numeroMes = parseInt(fechaNumerica[2], 10);
    if (numeroMes >= 1 && numeroMes <= 12) {
      mes = MESES[numeroMes - 1];
      año = parseInt(fechaNumerica[3], 10);
    }
  }

  return {
    mes,
    año
  };
}

// ======================================================
// CARGO
// ======================================================

function extraerCargo(texto) {
  const patrones = [
    // Formato nuevo: Cargo ... Centro de Costo
    /\bCargo\s*[:\-]?\s+(.+?)\s+(?=Centro\s+de\s+Costo\b)/i,
    // Formato antiguo: cargo antes de AFP / fecha de ingreso
    /\bCARGO\s+(.+?)\s+(?=ING?\s*AFP\b|AFP\b)/i,
    // Compatibilidad con formatos antiguos alternativos
    /FECHA\s*INGRESO\s*(.*?)(?=\s*[\r\n]|$)/i
  ];
  let cargo = 'No encontrado';
  for (const patron of patrones) {
    const coincidencia = texto.match(patron);
    if (coincidencia) {
      cargo = normalizarTexto(coincidencia[1]);
      break;
    }
  }
  const cargoNormalizado = cargo.toUpperCase();
  const cargoEncontrado = listaCargos.find(item =>
    cargoNormalizado.includes(item.toUpperCase())
  );
  return cargoEncontrado || cargo;
}

// ======================================================
// SUELDO
// ======================================================

function extraerSueldo(texto) {
  // Formato antiguo: SUELDO BASE (14) $ 264.536
  const proporcionalAntiguo = texto.match(
    /SUELDO\s*BASE\s*\((\d+(?:[.,]\d+)?)\)\s*\$?\s*([\d.]+(?:,\d+)?)/i
  );

  // Formato nuevo: Sueldo Base 14.00 264.536
  const proporcionalNuevo = texto.match(
    /\bSueldo\s+Base\s+(\d{1,2}(?:[.,]\d{1,2})?)\s+([\d.]+(?:,\d+)?)/i
  );

  // En ambos formatos, el sueldo contractual se obtiene del campo de cabecera.
  const contractual = texto.match(
    /\bSueldo\s+base\s+(\d{1,3}(?:\.\d{3})+|\d+)(?=\s+(?:Tope\s+Imponible|Renta\s+Tributaria|$))/i
  ) || texto.match(/SUELDO\s+BASE[\s\S]{0,100}?\$\s*([\d.]+)/i);

  const proporcional = proporcionalAntiguo || proporcionalNuevo;
  const dias = proporcional
    ? parseFloat(String(proporcional[1]).replace(',', '.'))
    : null;
  const montoProporcional = proporcional
    ? procesarMonto(proporcional[2])
    : null;

  return {
    diasTrabajados: Number.isFinite(dias) ? dias : null,
    sueldoProporcional: montoProporcional,
    sueldoBaseContractual: contractual
      ? procesarMonto(contractual[1])
      : null
  };
}

// ======================================================
// SOBRETIEMPO
// ======================================================

function extraerItem(texto, regex) {
  const coincidencia =
    texto.match(regex);

  if (!coincidencia) {
    return {
      encontrado: false,
      horas: null,
      pagado: 0
    };
  }

  return {
    encontrado: true,

    horas:
      coincidencia[1] !== undefined
        ? parseFloat(String(coincidencia[1]).replace(',', '.'))
        : null,

    pagado:
      procesarMonto(coincidencia[2] !== undefined ? coincidencia[2] : coincidencia[1])
  };
}

function extraerSobretiempo(texto) {
  const patrones = {
    horasExtras: /HORAS\s*EXTRAS\s*50\s*%\s*\(?\s*([\d.,]+)\s*\)?\s*[:\-]?\s*\$?\s*([\d.]+(?:,\d{1,2})?)/i,
    horasExtrasDomingo: /HORAS\s*EXTRAS\s*DOMINGO\s*\(?\s*([\d.,]+)\s*\)?\s*[:\-]?\s*\$?\s*([\d.]+(?:,\d{1,2})?)/i,
    recargoDomingo: /HORAS\s*RECARGO\s*DOMINGO\s*\(?\s*([\d.,]+)\s*(?:HORAS?)?\s*\)?\s*[:\-]?\s*\$?\s*([\d.]+(?:,\d{1,2})?)/i,
    recargoFestivo: /RECARGO\s*50\s*%\s*FESTIVO\s*\(?\s*([\d.,]+)\s*\)?\s*[:\-]?\s*\$?\s*([\d.]+(?:,\d{1,2})?)/i
  };
  return Object.fromEntries(
    Object.entries(patrones).map(([clave, regex]) => [clave, extraerItem(texto, regex)])
  );
}

// ======================================================
// ASIGNACIONES
// ======================================================

function extraerMovilizacion(texto) {
  const coincidencia =
    texto.match(
      /(?:MOVILIZACI[OÓ]N\s*\((\d+)\)|MOVILIZACI[OÓ]N\s+POR\s+D[IÍ]A\s+(\d+(?:[.,]\d+)?))\s*\$?\s*([\d.,]+)/i
    );

  return coincidencia
    ? {
        dias: parseFloat(String(coincidencia[1] || coincidencia[2]).replace(',', '.')),
        monto: procesarMonto(coincidencia[3])
      }
    : { dias: 21, monto: 'Dato no encontrado' };
}

function extraerColacion(texto) {
  const coincidencia =
    texto.match(
      /(?:COLACI[OÓ]N\s*\((\d+(?:[.,]\d+)?)\)|COLACI[OÓ]N\s+(?:POR\s+D[IÍ]A\s+)?(\d+(?:[.,]\d+)?))\s*\$?\s*([\d.,]+)/i
    );

  return coincidencia
    ? {
        dias:
          parseFloat(String(coincidencia[1] || coincidencia[2]).replace(',', '.')),

        monto:
          procesarMonto(coincidencia[3])
      }
    : {
        dias: 21,
        monto: 'Dato no encontrado'
      };
}

function extraerCaja(texto) {
  const coincidencia =
    texto.match(
      /ASIG\s*\.?\s*DE\s*CAJA\s*(?:VENDEDORES|CAJEROS?|CAJERAS?)\s*\((\d+)\)\s*\$?\s*([\d.,]+)/i
    );

  return coincidencia
    ? {
        dias:
          parseInt(coincidencia[1], 10),

        monto:
          procesarMonto(coincidencia[2])
      }
    : {
        dias: 21,
        monto: 'Dato no encontrado'
      };
}

function extraerDiferenciaMovilizacion(texto) {
  const coincidencia =
    texto.match(
      /DIFERENCIA\s*MOVILIZACION\s*\$?\s*([\d.,]+)/i
    );

  return coincidencia
    ? procesarMonto(coincidencia[1])
    : 0;
}

function extraerDiferenciaColacion(texto) {
  const coincidencia =
    texto.match(
      /DIFERENCIA\s*COLACION\s*\$?\s*([\d.,]+)/i
    );

  return coincidencia
    ? procesarMonto(coincidencia[1])
    : 0;
}

function extraerDiferenciaCaja(texto) {
  const coincidencia =
    texto.match(
      /DIF(?:ERENCIA)?(?:\s+ASIG\.?)?(?:\s+DE)?\s*CAJA.*?\$\s*([\d.]+)/i
    );

  return coincidencia
    ? procesarMonto(coincidencia[1])
    : 0;
}

// ======================================================
// COMISIONES
// ======================================================

function extraerComisiones(texto) {
  const detalle = [];
  const separadas = { 'CONCURSO FPAY': 0, 'DIF CONCURSO FPAY': 0 };
  const etiquetas = [...new Set(listaComision)].sort((a, b) => b.length - a.length);
  const coincidenciasUsadas = [];

  etiquetas.forEach(comision => {
    const nombreRegex = escaparRegex(comision).replace(/\s+/g, '\\s+');
    const regex = new RegExp(`${nombreRegex}(?![A-Z])\\s*(?:\\d{1,2}[.,]\\d{1,2}\\s+)?[:\\-]?\\s*\\$?\\s*((?:\\d{1,3}(?:\\.\\d{3})+|\\d+)(?:,\\d{1,2})?)`, 'gi');
    for (const coincidencia of texto.matchAll(regex)) {
      const inicio = coincidencia.index;
      const fin = inicio + coincidencia[0].length;
      if (coincidenciasUsadas.some(r => inicio < r.fin && fin > r.inicio)) continue;
      coincidenciasUsadas.push({ inicio, fin });
      const monto = procesarMonto(coincidencia[1]);
      if (monto <= 0) continue;
      if (comision === 'CONCURSO FPAY' || comision === 'DIF CONCURSO FPAY') {
        separadas[comision] = monto;
      } else {
        detalle.push({ item: comision, monto });
      }
    }
  });
  Object.entries(separadas).forEach(([item, monto]) => {
    if (monto > 0) detalle.push({ item, monto });
  });
  return { detalle, total: detalle.reduce((suma, item) => suma + item.monto, 0) };
}

// ======================================================
// HABERES GRATIFICABLES
// ======================================================

function identificarGratificables(texto) {
  const encontrados = [];
  const alias = {
    'PREMIO CUMPL.GRUPAL NPS': ['CUMP GRUPAL NPS', 'PREMIO CUMPL GRUPAL NPS'],
    'PREMIO CLICK AND COLLECT': ['PREMIO CLICK AND COLLECT'],
    'BONO CYBER': ['BONO CYBER'],
    'PROMEDIOS VARIOS': ['PROMEDIOS VARIOS']
  };
  const limpiar = valor => String(valor || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
  const textoPlano = limpiar(texto);
  const vistos = new Set();

  listaGratificables.forEach(item => {
    const nombres = [item, ...(alias[item] || [])];
    for (const nombre of nombres) {
      const limpio = limpiar(nombre);
      if (!limpio) continue;
      const escaped = escaparRegex(limpio).replace(/\s+/g, '\\s+');
      const regex = new RegExp('(?:^|(?<![A-Z0-9]))' + escaped + '(?:\\b|(?=\\s))\\s*(?:\\(\\s*\\d+(?:[.,]\\d+)?\\s*\\))?\\s*(?:\\d+(?:[.,]\\d+)?\\s+)?[:\\-]?\\s*\\$?\\s*([\\d]{1,3}(?:\\.[\\d]{3})+|\\d+)(?![\\d])', 'i');
      const coincidencia = textoPlano.match(regex);
      if (!coincidencia) continue;
      const monto = procesarMonto(coincidencia[1]);
      const clave = `${limpiar(item)}|${monto}`;
      if (monto > 0 && !vistos.has(clave)) {
        encontrados.push({ item, monto, conceptoDetectado: nombre });
        vistos.add(clave);
      }
      break;
    }
  });
  return encontrados;
}

// ======================================================
// SEMANA CORRIDA
// ======================================================

function extraerSemanaCorrida(texto) {
  const patrones = [
    /SEMANA\s*CORRIDA\s*\(\s*(\d+(?:[.,]\d+)?)\s*(?:D[IÍ]AS?)?\s*\)\s*[:\-]?\s*\$?\s*([\d.]+(?:,\d{1,2})?)/i,
    /SEMANA\s*CORRIDA\s+(\d+(?:[.,]\d+)?)\s*(?:D[IÍ]AS?)?\s*[:\-]?\s*\$?\s*([\d.]+(?:,\d{1,2})?)/i,
    /SEMANA\s*CORRIDA\s*[:\-]?\s*\$?\s*([\d.]+(?:,\d{1,2})?)/i
  ];
  for (const patron of patrones) {
    const coincidencia = texto.match(patron);
    if (!coincidencia) continue;
    const tieneDias = coincidencia.length >= 3 && coincidencia[2] !== undefined;
    return {
      dias: tieneDias ? parseFloat(String(coincidencia[1]).replace(',', '.')) : 'No especificados',
      pagado: procesarMonto(tieneDias ? coincidencia[2] : coincidencia[1])
    };
  }
  return { dias: 'No especificados', pagado: 0 };
}

// ======================================================
// GRATIFICACIÓN
// ======================================================

function extraerGratificacionPDF(texto) {
  const coincidencia = texto.match(
    /(?:GRATIFICACION\s*25\s*%\s*(?:\(?C\.?T\.?\)?|\(?S\.?T\.?\)?)|GRATIFICACI[OÓ]N\s+LEGAL)\s*\$?\s*([\d.]+(?:,\d+)?)/i
  );

  return coincidencia ? procesarMonto(coincidencia[1]) : 0;
}

function extraerTipoGratificacion(texto) {
  if (
    /GRATIFICACI[OÓ]N\s*25\s*%\s*\(?S\.?T\.?\)?/i.test(texto)
  ) {
    return 'SIN TOPE';
  }

  if (
    /GRATIFICACI[OÓ]N\s*25\s*%\s*\(?C\.?T\.?\)?/i.test(texto)
  ) {
    return 'CON TOPE';
  }

  return 'NO IDENTIFICADA';
}

// ======================================================
// PARSER PRINCIPAL
// ======================================================

export async function parsearLiquidacion(archivo) {
  const texto =
    await extraerTextoPDF(archivo);

  const periodo =
    extraerMesAnio(texto);

  const identificacion =
    extraerNombreRut(texto);

  const sueldo =
    extraerSueldo(texto);

  const sobretiempo =
    extraerSobretiempo(texto);

  const movilizacion =
    extraerMovilizacion(texto);

  const colacion =
    extraerColacion(texto);

  const caja =
    extraerCaja(texto);

  const diferenciasAsignaciones = {
    movilizacion:
      extraerDiferenciaMovilizacion(texto),

    colacion:
      extraerDiferenciaColacion(texto),

    caja:
      extraerDiferenciaCaja(texto)
  };

  const comisiones =
    extraerComisiones(texto);

  const semanaCorrida =
    extraerSemanaCorrida(texto);

  const gratificables =
    identificarGratificables(texto);

  const gratificacionPDF =
    extraerGratificacionPDF(texto);

  const tipoGratificacion =
    extraerTipoGratificacion(texto);

  return {
    texto,

    archivo:
      archivo.name || '',

    ...periodo,

    nombre:
      identificacion.nombre,

    rut:
      identificacion.rut,

    cargo:
      extraerCargo(texto),

    ...sueldo,

    sobretiempo,

    movilizacion,

    colacion,

    caja,

    diferenciasAsignaciones,

    comisiones,

    semanaCorrida,

    gratificables,

    gratificacionPDF,

    tipoGratificacion
  };
}
