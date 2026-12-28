// MEC 1.1 — Parser Liquidación HRA
// Migrado desde MEC 1.0.
// Este archivo SOLO extrae datos del PDF. No calcula.

const LISTA_COMISIONES_HRA = [
  'COM.EFECTIVAS',
  'COMISION CYD',
  'CONCURSO FPAY',
  'COMISION DIGITA Y GANA',
  'COMISIÓN SEGURO DE VIDA',
  'COMI. KIOSCO OTRAS EMPRESAS',
  'APERTURA CTA CTE',
  'ESCANEA Y PAGA',
  'DIF. ESCANEA Y PAGA',
  'INCENTIVO SELF CHECK OUT AUT',
  'COMPENSACION PERMISO',
  'DIF CONCURSO FPAY',
  'PROMOCIONES CMR',
  'COMISION CONNECT',
  'DIF. COMISIONES',
  'INCENTIVO PRODUC CAJAS AUT',
  'AVANCE CMR',
  'DIF. INCENTI PRODUCT CAJAS'
];

const LISTA_GRATIFICABLES_HRA = [
  'BONO ASISTENCIA',
  'BONO ASISTENCIA AUT.',
  'BONO CERTIFICACION',
  'BONO CLICK AND COLLECT',
  'BONO CUMPLIMIENTO DE ',
  'BONO CYBER',
  'BONO DICIEMBRE',
  'BONO INVENTARIO',
  'BONO PUNTUALIDAD AUT.',
  'BONO VACACIONES',
  'COMISION VACACIONES',
  'DIF BONO CUMPLIMIENTO DE HP.',
  'DIF PREMIO CLICK AND COLLECT',
  'DIF PREMIO VENTA TIENDA',
  'DIF. CONTING. MES ANTERIOR',
  'DIF. SB MES ANTERIOR',
  'DIF. SUELDO BASE',
  'DIF.HORAS EXTRAS ',
  'DIF.SUELDO BASE CONTINGENCIA',
  'DIFERENCIA 70%',
  'DIFERENCIA CONTINGENCIA',
  'DIFERENCIA SEMANA CORRIDA',
  'GARANTIZADO',
  'HORAS RECARGO NAVIDAD',
  'HORAS TRABAJO SIND.',
  'INCENTIVO CONFIABILIDAD',
  'INCENTIVO RECUPERO',
  'INCENTIVO TIENDA CD/SFS',
  'PREMIO CLICK AND COLLECT',
  'PREMIO CUMPL.GRUPAL NPS',
  'PREMIO CUMPL.GRUPAL VTAS',
  'PREMIO CUMPLIMIENTO DE PLAN',
  'PREMIO NPS',
  'PREMIO VENTA TIENDA',
  'PREMIO VENTA TIENDA AUT.',
  'PROMEDIOS VARIOS',
  'QUIEBRE DE STOCK',
  'QUINQUENIO',
  'BONO BRIGADISTA',
  'VACACIONES PT',
  'NS OMNICANAL',
  'DIF SUELDO BASE PT',
  'DIFERENCIA RECARGO DOMINGO',
  'DIF.INC.SELF CHECK OUT',
  'B PUNTUALIDAD TRAMO 1'
];

function normalizarTexto(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

function escaparRegex(texto) {
  return String(texto || '')
    .replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
}

function procesarMonto(valor) {
  if (valor === null || valor === undefined) {
    return 0;
  }

  const limpio = String(valor)
    .trim()
    .replace(/[^\d.,-]/g, '')
    .replace(/\./g, '')
    .replace(',', '.');

  const numero = parseFloat(limpio);

  return Number.isFinite(numero)
    ? numero
    : 0;
}

function procesarHoras(valor) {
  if (valor === null || valor === undefined) {
    return 0;
  }

  const limpio = String(valor)
    .trim()
    .replace(',', '.');

  const numero = parseFloat(limpio);

  return Number.isFinite(numero)
    ? numero
    : 0;
}

async function extraerTextoPDF(archivo) {
  if (!archivo) {
    throw new Error('No se recibió archivo PDF.');
  }

  if (!window.pdfjsLib) {
    throw new Error('PDF.js no está disponible.');
  }

  const buffer = await archivo.arrayBuffer();

  const pdf = await window.pdfjsLib
    .getDocument({ data: buffer })
    .promise;

  let textoCompleto = '';

  for (let i = 1; i <= pdf.numPages; i++) {
    const pagina = await pdf.getPage(i);
    const contenido = await pagina.getTextContent();

    contenido.items.forEach(item => {
      textoCompleto += item.str + ' ';
    });
  }

  return normalizarTexto(textoCompleto);
}

function extraerPeriodo(texto) {
  const regex =
    /\b(ENERO|FEBRERO|MARZO|ABRIL|MAYO|JUNIO|JULIO|AGOSTO|SEPTIEMBRE|OCTUBRE|NOVIEMBRE|DICIEMBRE)\s+DE\s+(20\d{2})\b/i;

  const match = texto.match(regex);

  return {
    mes: match ? match[1].toUpperCase() : 'NO DETECTADO',
    año: match ? Number(match[2]) : 0
  };
}

function extraerNombreRut(texto) {
  const regex =
    /NOMBRE\s+RUT\s+SUELDO\s+BASE\s+(.+?)\s+(\d{1,2}\.\d{3}\.\d{3}-[\dK])/i;

  const match = texto.match(regex);

  const rutFallback =
    texto.match(/\d{1,2}\.\d{3}\.\d{3}-[\dK]/i);

  return {
    nombre: match
      ? match[1].trim().replace(/\s+/g, ' ')
      : 'NO IDENTIFICADO',

    rut: match
      ? match[2].toUpperCase()
      : rutFallback
        ? rutFallback[0].toUpperCase()
        : 'NO DETECTADO'
  };
}

function extraerSueldoBaseHRA(texto) {
  const regexes = [
    /S\.?\s*BASE\s*PART[\s-]*TIME\s*\(HRA\)\s*\(\s*([\d.,]+)\s*\)\s*\$?\s*([\d.,]+)/i,
    /S\.?\s*BASE\s*PART[\s-]*TIME\s*\(HRA\)\s*\(\s*([\d.,]+)\s*\$?\s*([\d.,]+)/i,
    /SUELDO\s*BASE\s*PART[\s-]*TIME\s*\(HRA\)\s*\(\s*([\d.,]+)\s*\)\s*\$?\s*([\d.,]+)/i
  ];

  for (const regex of regexes) {
    const match = texto.match(regex);

    if (match) {
      return {
        encontrado: true,
        horas: procesarHoras(match[1]),
        pagado: procesarMonto(match[2])
      };
    }
  }

  return {
    encontrado: false,
    horas: 0,
    pagado: 0
  };
}

function extraerItemConHoras(texto, regexes) {
  for (const regex of regexes) {
    const match = texto.match(regex);

    if (match) {
      return {
        encontrado: true,
        tieneHoras: true,
        horas: procesarHoras(match[1]),
        pagado: procesarMonto(match[2])
      };
    }
  }

  return {
    encontrado: false,
    tieneHoras: false,
    horas: null,
    pagado: 0
  };
}

function extraerItemConHorasOSoloMonto(texto, regexesConHoras, regexesSoloMonto) {
  const conHoras =
    extraerItemConHoras(
      texto,
      regexesConHoras
    );

  if (conHoras.encontrado) {
    return conHoras;
  }

  for (const regex of regexesSoloMonto) {
    const match = texto.match(regex);

    if (match) {
      return {
        encontrado: true,
        tieneHoras: false,
        horas: null,
        pagado: procesarMonto(match[1])
      };
    }
  }

  return {
    encontrado: false,
    tieneHoras: false,
    horas: null,
    pagado: 0
  };
}

function extraerSobretiempo(texto) {
  return {
    horasExtras50:
      extraerItemConHorasOSoloMonto(
        texto,
        [
          /HORAS\s*EXTRAS\s*50\s*%\s*\(\s*([\d.,]+)\s*\)\s*\$?\s*([\d.,]+)/i,
          /HRS?\.?\s*EXTRAS\s*50\s*%\s*\(\s*([\d.,]+)\s*\)\s*\$?\s*([\d.,]+)/i
        ],
        [
          /HORAS\s*EXTRAS\s*50\s*%\s*\$?\s*([\d.,]+)/i,
          /HRS?\.?\s*EXTRAS\s*50\s*%\s*\$?\s*([\d.,]+)/i
        ]
      ),

    horasExtrasDomingo:
      extraerItemConHorasOSoloMonto(
        texto,
        [
          /HORAS\s*EXTRAS\s*DOMINGO\s*\(\s*([\d.,]+)\s*\)\s*\$?\s*([\d.,]+)/i,
          /HRS?\.?\s*EXTRAS\s*DOMINGO\s*\(\s*([\d.,]+)\s*\)\s*\$?\s*([\d.,]+)/i
        ],
        [
          /HORAS\s*EXTRAS\s*DOMINGO\s*\$?\s*([\d.,]+)/i,
          /HRS?\.?\s*EXTRAS\s*DOMINGO\s*\$?\s*([\d.,]+)/i
        ]
      ),

    recargoDomingo:
      extraerItemConHorasOSoloMonto(
        texto,
        [
          /HORAS\s*RECARGO\s*DOMINGO\s*\(\s*([\d.,]+)\s*\)\s*\$?\s*([\d.,]+)/i,
          /RECARGO\s*DOMINGO\s*\(\s*([\d.,]+)\s*\)\s*\$?\s*([\d.,]+)/i
        ],
        [
          /HORAS\s*RECARGO\s*DOMINGO\s*\$?\s*([\d.,]+)/i,
          /RECARGO\s*DOMINGO\s*\$?\s*([\d.,]+)/i
        ]
      ),

    recargoFestivo:
      extraerItemConHorasOSoloMonto(
        texto,
        [
          /RECARGO\s*50\s*%\s*FESTIVO\s*\(\s*([\d.,]+)\s*\)\s*\$?\s*([\d.,]+)/i,
          /HORAS\s*RECARGO\s*FESTIVO\s*\(\s*([\d.,]+)\s*\)\s*\$?\s*([\d.,]+)/i
        ],
        [
          /RECARGO\s*50\s*%\s*FESTIVO\s*\$?\s*([\d.,]+)/i,
          /HORAS\s*RECARGO\s*FESTIVO\s*\$?\s*([\d.,]+)/i
        ]
      )
  };
}

function extraerAsignacion(texto, nombre) {
  const regex =
    new RegExp(
      `${escaparRegex(nombre)}\\s*\\(\\s*(\\d+)\\s*\\)\\s*\\$?\\s*([\\d.,]+)`,
      'i'
    );

  const match = texto.match(regex);

  if (!match) {
    return {
      encontrado: false,
      dias: 0,
      monto: 0
    };
  }

  return {
    encontrado: true,
    dias: Number(match[1]) || 0,
    monto: procesarMonto(match[2])
  };
}

function extraerDiferenciaAsignacion(texto, tipo) {
  let regex;

  if (tipo === 'movilizacion') {
    regex =
      /DIFERENCIA\s*MOVILIZACION\s*\$?\s*([\d.,]+)/i;
  }

  if (tipo === 'colacion') {
    regex =
      /DIFERENCIA\s*COLACION\s*\$?\s*([\d.,]+)/i;
  }

  if (tipo === 'caja') {
    regex =
      /DIF(?:ERENCIA)?(?:\s+ASIG\.?)?(?:\s+DE)?\s*CAJA.*?\$?\s*([\d.,]+)/i;
  }

  const match = texto.match(regex);

  return match
    ? procesarMonto(match[1])
    : 0;
}

function extraerComisiones(texto) {
  const detalle = [];
  let total = 0;

  const separadas = {
    'CONCURSO FPAY': 0,
    'DIF CONCURSO FPAY': 0
  };

  LISTA_COMISIONES_HRA.forEach(comision => {
    const safe =
      escaparRegex(comision)
        .replace(/\s+/g, '\\s*');

    const regex =
      new RegExp(
        `${safe}(?:\\s|\\S)*?\\$\\s*((?:\\d{1,3}\\.){0,3}\\d{1,3}(?:,\\d{1,2})?)`,
        'gi'
      );

    const matches =
      [...texto.matchAll(regex)];

    matches.forEach(match => {
      const valor =
        procesarMonto(match[1]);

      if (valor <= 0) {
        return;
      }

      if (comision === 'CONCURSO FPAY') {
        separadas['CONCURSO FPAY'] = valor;
      } else if (comision === 'DIF CONCURSO FPAY') {
        separadas['DIF CONCURSO FPAY'] = valor;
      } else {
        total += valor;

        detalle.push({
          item: comision,
          monto: valor
        });
      }
    });
  });

  if (separadas['CONCURSO FPAY'] > 0) {
    detalle.push({
      item: 'CONCURSO FPAY',
      monto: separadas['CONCURSO FPAY']
    });

    total += separadas['CONCURSO FPAY'];
  }

  if (separadas['DIF CONCURSO FPAY'] > 0) {
    detalle.push({
      item: 'DIF CONCURSO FPAY',
      monto: separadas['DIF CONCURSO FPAY']
    });

    total += separadas['DIF CONCURSO FPAY'];
  }

  return {
    detalle,
    total
  };
}

function extraerGratificables(texto) {
  const detalle = [];
  let textoRestante =
    String(texto || '')
      .replace(/\s+/g, ' ')
      .trim();

  textoRestante =
    textoRestante.replace(/[^\x20-\x7E]/g, ' ');

  LISTA_GRATIFICABLES_HRA.forEach(item => {
    const regex =
      new RegExp(
        `${escaparRegex(item).replace(/\\ /g, '\\s*')}\\s*(?:\\([\\d.,]+\\))?\\s*\\$\\s*([\\d.,]+)`,
        'i'
      );

    const match =
      textoRestante.match(regex);

    if (match) {
      const valor =
        procesarMonto(match[1]);

      if (valor > 0) {
        detalle.push({
          item,
          monto: valor
        });
      }

      textoRestante =
        textoRestante
          .replace(
            new RegExp(
              escaparRegex(match[0]),
              'i'
            ),
            ' '
          )
          .trim();
    }
  });

  const total =
    detalle.reduce(
      (suma, item) =>
        suma + (Number(item.monto) || 0),
      0
    );

  return {
    detalle,
    total
  };
}

function extraerSemanaCorrida(texto) {
  const regex =
    /SEMANA\s*CORRIDA\s*\(\s*(\d+)\s*\)\s*\$?\s*([\d.,]+)/i;

  const match =
    texto.match(regex);

  if (!match) {
    return {
      encontrado: false,
      dias: null,
      pagado: 0
    };
  }

  return {
    encontrado: true,
    dias: Number(match[1]) || 0,
    pagado: procesarMonto(match[2])
  };
}

function extraerGratificacion(texto) {
  const regex =
    /GRATIFICACION\s*25\s*%\s*(?:\(?C\.?T\.?\)?|\(?S\.?T\.?\)?)?\s*\$?\s*([\d.,]+)/i;

  const match =
    texto.match(regex);

  let tipo = 'NO IDENTIFICADA';

  if (/GRATIFICACION\s*25\s*%\s*\(?S\.?T\.?\)?/i.test(texto)) {
    tipo = 'SIN TOPE';
  } else if (/GRATIFICACION\s*25\s*%\s*\(?C\.?T\.?\)?/i.test(texto)) {
    tipo = 'CON TOPE';
  }

  return {
    encontrada: !!match,
    pagada: match
      ? procesarMonto(match[1])
      : 0,
    tipo
  };
}

export async function parsearLiquidacionHRA(archivo) {
  const texto =
    await extraerTextoPDF(archivo);

  const periodo =
    extraerPeriodo(texto);

  const identificacion =
    extraerNombreRut(texto);

  const sueldo =
    extraerSueldoBaseHRA(texto);

  const movilizacion =
    extraerAsignacion(texto, 'MOVILIZACION');

  const colacion =
    extraerAsignacion(texto, 'COLACION');

  const caja =
    extraerAsignacion(texto, 'CAJA');

  const diferenciasAsignaciones = {
    movilizacion:
      extraerDiferenciaAsignacion(
        texto,
        'movilizacion'
      ),

    colacion:
      extraerDiferenciaAsignacion(
        texto,
        'colacion'
      ),

    caja:
      extraerDiferenciaAsignacion(
        texto,
        'caja'
      )
  };

  return {
    texto,
    archivo: archivo.name || '',

    mes:
      periodo.mes,

    año:
      periodo.año,

    nombre:
      identificacion.nombre,

    rut:
      identificacion.rut,

    sueldo,

    sobretiempo:
      extraerSobretiempo(texto),

    asignaciones: {
      movilizacion,
      colacion,
      caja,
      diferencias:
        diferenciasAsignaciones
    },

    comisiones:
      extraerComisiones(texto),

    semanaCorrida:
      extraerSemanaCorrida(texto),

    haberesGratificables:
      extraerGratificables(texto),

    gratificacion:
      extraerGratificacion(texto)
  };
}
