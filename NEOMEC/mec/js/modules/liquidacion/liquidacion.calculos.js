// js/modules/liquidacion/liquidacion.calculos.js

import {
  ingresosMinimos,
  listaHoraExtra
} from './liquidacion.constants.js';

import {
  calcularComisionGrupal
} from './comision-grupal/comision-grupal.calculos.js';

import {
  analizarSemanaCorridaInversa
} from './semana-corrida.reproceso.js';


function n(valor, fallback = 0) {
  const numero = Number(valor);
  return Number.isFinite(numero)
    ? numero
    : fallback;
}

function texto(valor, fallback = '') {
  if (
    valor === undefined ||
    valor === null ||
    valor === ''
  ) {
    return fallback;
  }

  return String(valor);
}

function redondear(valor) {
  return Math.round(n(valor));
}

function casiIguales(
  a,
  b,
  tolerancia = 1
) {
  return Math.abs(n(a) - n(b)) <= tolerancia;
}

function formatearCLP(valor) {
  return '$' +
    redondear(valor)
      .toLocaleString('es-CL');
}

function estado(diferencia) {
  return Math.abs(n(diferencia)) < 1
    ? {
        estado: 'ok',
        resultado:
          '<span style="color: green;">✅ Cálculo correcto</span>',
        diferencia: n(diferencia)
      }
    : {
        estado: 'error',
        resultado:
          '<span style="color: red;">❌ Discrepancia detectada: ' +
          formatearCLP(diferencia) +
          '</span>',
        diferencia: n(diferencia)
      };
}

function estadoSinHoras() {
  return {
    estado: 'info',
    resultado:
      '<span style="color: orange;">⛔ No se realizaron.</span>',
    diferencia: 0
  };
}

function obtenerDiasBaseAsignacion(item) {
  return n(item?.dias);
}

function obtenerDiasDiferenciaAsignacion(item) {
  return n(item?.diasDiferencia);
}

function obtenerDiasTrabajadosSueldo(liquidacion) {
  return n(liquidacion?.diasTrabajados);
}

function sueldoEstaIntegro(liquidacion) {
  return obtenerDiasTrabajadosSueldo(liquidacion) >= 30;
}

export function obtenerJornadaMaxima(
  mes,
  año
) {
  const meses = {
    ENERO: 1,
    FEBRERO: 2,
    MARZO: 3,
    ABRIL: 4,
    MAYO: 5,
    JUNIO: 6,
    JULIO: 7,
    AGOSTO: 8,
    SEPTIEMBRE: 9,
    OCTUBRE: 10,
    NOVIEMBRE: 11,
    DICIEMBRE: 12
  };

  const mesIndex =
    meses[
      String(mes || '').toUpperCase()
    ] || 0;

  const anio = n(año);

  if (
    anio > 2026 ||
    (
      anio === 2026 &&
      mesIndex >= 4
    )
  ) {
    return 42;
  }

  if (
    anio > 2024 ||
    (
      anio === 2024 &&
      mesIndex >= 5
    )
  ) {
    return 44;
  }

  return 45;
}

export function calcularSueldo(
  liquidacion,
  jornada
) {
  const sueldoBase =
    n(liquidacion.sueldoBaseContractual);

  const dias =
    obtenerDiasTrabajadosSueldo(liquidacion);

  const pagado =
    (
      liquidacion.sueldoProporcional === null ||
      liquidacion.sueldoProporcional === undefined
    )
      ? null
      : n(liquidacion.sueldoProporcional);

  const esperado =
    sueldoBase > 0 && dias > 0
      ? (sueldoBase / 30) * dias
      : null;

  const diferencia =
    esperado === null || pagado === null
      ? 0
      : pagado - esperado;

  const año =
    n(liquidacion.año);

  const mes =
    texto(liquidacion.mes).toUpperCase();

  const imm =
    n(ingresosMinimos[año]?.[mes]);

  const jornadaNumero =
    n(jornada);

  let immProporcional = imm;

  if (
    jornadaNumero > 0 &&
    jornadaNumero <= 30
  ) {
    immProporcional =
      (imm / obtenerJornadaMaxima(mes, año)) *
      jornadaNumero;
  }

  const diferenciaIMM =
    sueldoBase - immProporcional;

  const porcentajeSobreIMM =
    immProporcional > 0
      ? (
          (
            sueldoBase -
            immProporcional
          ) / immProporcional
        ) * 100
      : 0;

  const porcentajeRedondeado =
    Math.round(porcentajeSobreIMM * 10) / 10;

  let estadoResumen = 'ok';
  let resultadoProporcional = '';
  let mensajeVariacion = '';

  if (esperado !== null) {
    resultadoProporcional =
      Math.abs(diferencia) < 1
        ? '<span style="color: green;">✅ Cálculo correcto</span>'
        : '<span style="color: red;">❌ Discrepancia detectada: Se esperaba ' +
          formatearCLP(esperado) +
          '</span>';
  }

  if (diferenciaIMM >= 0) {
    mensajeVariacion =
      jornadaNumero > 0 && jornadaNumero <= 30
        ? '<span style="color: green;">✅ El sueldo base es un ' +
          porcentajeRedondeado +
          '% superior al IMM proporcional.</span>'
        : '<span style="color: green;">✅ El sueldo base supera el IMM vigente en ' +
          porcentajeRedondeado +
          '%.</span>';
  } else {
    estadoResumen = 'error';
    mensajeVariacion =
      '<span style="color: red;">❌ El sueldo base es inferior al IMM vigente.<br>Diferencia: ' +
      formatearCLP(Math.abs(diferenciaIMM)) +
      '</span>';
  }

  return {
    contractual: sueldoBase,
    diasTrabajados: dias,
    pagado,
    esperado,
    diferencia,
    imm,
    immProporcional,
    diferenciaIMM,
    porcentajeRedondeado,
    resultadoProporcional,
    mensajeVariacion,
    estadoResumen,
    diferenciaResumen: Math.abs(diferenciaIMM)
  };
}

export function calcularSobretiempo(
  liquidacion,
  jornada
) {
  const sueldo =
    n(liquidacion.sueldoBaseContractual);

  const factorObj =
    listaHoraExtra.find(item => {
      return item.horas === String(jornada);
    });

  if (!factorObj) {
    throw new Error(
      'No se encontró el factor de horas extras para esta jornada.'
    );
  }

  const factor = n(factorObj.factor);

  const evaluar = (
    item,
    esperado
  ) => {
    if (!item.encontrado) {
      return {
        ...item,
        esperado: null,
        ...estadoSinHoras()
      };
    }

    return {
      ...item,
      esperado,
      ...estado(
        n(item.pagado) - n(esperado)
      )
    };
  };

  const horasExtras = evaluar(
    liquidacion.sobretiempo?.horasExtras || {},
    sueldo *
      factor *
      n(liquidacion.sobretiempo?.horasExtras?.horas)
  );

  const horasExtrasDomingo = evaluar(
    liquidacion.sobretiempo?.horasExtrasDomingo || {},
    sueldo *
      factor *
      1.3 *
      n(liquidacion.sobretiempo?.horasExtrasDomingo?.horas)
  );

  const recargoDomingo = evaluar(
    liquidacion.sobretiempo?.recargoDomingo || {},
    sueldo *
      factor *
      0.2 *
      n(liquidacion.sobretiempo?.recargoDomingo?.horas)
  );

  const recargoFestivo = evaluar(
    liquidacion.sobretiempo?.recargoFestivo || {},
    sueldo *
      factor *
      1.5 *
      n(liquidacion.sobretiempo?.recargoFestivo?.horas)
  );

  const itemsEvaluados = [
    horasExtras,
    horasExtrasDomingo,
    recargoDomingo,
    recargoFestivo
  ];
  const itemsEncontrados = itemsEvaluados.filter(item => item.encontrado);
  const diferenciaTotal = itemsEncontrados.reduce(
    (total, item) => total + n(item.diferencia),
    0
  );
  const estadoSobretiempo = itemsEncontrados.length === 0
    ? 'info'
    : itemsEncontrados.some(item => item.estado === 'error')
      ? 'error'
      : 'ok';

  return {
    horasExtras,
    horasExtrasDomingo,
    recargoDomingo,
    recargoFestivo,
    estadoSobretiempo,
    diferenciaTotal
  };
}

export function calcularAsignaciones(
  liquidacion
) {
  const construir = (
    nombre,
    base,
    diferencia,
    tratarDiferenciaComoDias = true
  ) => {
    const dias =
      n(base?.dias);

    const monto =
      n(base?.monto);

    const valorDia =
      monto > 0 && dias > 0
        ? monto / dias
        : 0;

    const montoDif =
      n(diferencia);

    const diasDif =
      tratarDiferenciaComoDias && valorDia > 0
        ? montoDif / valorDia
        : 0;

    return {
      nombre,
      dias,
      monto,
      valorDia,
      diferencia: montoDif,
      diasDiferencia: diasDif,
      diasTotalesInformativos: dias + diasDif,
    };
  };

  return {
    movilizacion: construir(
      'Movilización',
      liquidacion.movilizacion,
      liquidacion.diferenciasAsignaciones?.movilizacion
    ),
    colacion: construir(
      'Colación',
      liquidacion.colacion,
      liquidacion.diferenciasAsignaciones?.colacion,
      false
    ),
    caja: construir(
      'Caja',
      liquidacion.caja,
      liquidacion.diferenciasAsignaciones?.caja
    ),
    estadoResumen: 'ok'
  };
}

export function calcularComisiones(
  liquidacion
) {
  return {
    detalle:
      liquidacion.comisiones?.detalle || [],
    total:
      n(liquidacion.comisiones?.total),
    estadoResumen: 'ok'
  };
}

function inferirDiasUsadosPorEmpresaDesdeMonto(
  liquidacion,
  totalComisiones
) {
  const diasSemanaCorrida =
    n(liquidacion?.semanaCorrida?.dias);

  const montoSemanaCorrida =
    n(liquidacion?.semanaCorrida?.pagado);

  if (
    totalComisiones <= 0 ||
    diasSemanaCorrida <= 0 ||
    montoSemanaCorrida <= 0
  ) {
    return {
      diasInferidos: 0,
      confianza: 'sin_base',
      diferenciaMinima: 0
    };
  }

  const candidatos = [];

  for (let d = 18; d <= 31; d++) {
    candidatos.push({
      dias: d,
      diferencia: Math.abs(
        ((totalComisiones / d) * diasSemanaCorrida) -
        montoSemanaCorrida
      )
    });
  }

  candidatos.sort((a, b) => {
    return a.diferencia - b.diferencia;
  });

  const mejor =
    candidatos[0] || {
      dias: 0,
      diferencia: 0
    };

return {
  diasInferidos:
    mejor.diferencia <= 5
      ? mejor.dias
      : 0,

  confianza:
    mejor.diferencia <= 5
      ? 'alta'
      : mejor.diferencia <= 50
        ? 'media'
        : 'baja',

  diferenciaMinima:
    mejor.diferencia
};
}

export function resolverCriterioDiasSemanaCorrida(
  liquidacion,
  asignaciones,
  comisiones
) {
  const diasSueldo =
    obtenerDiasTrabajadosSueldo(liquidacion);

  const sueldoIntegro =
    sueldoEstaIntegro(liquidacion);

  const movBase =
    obtenerDiasBaseAsignacion(
      asignaciones?.movilizacion
    );

  const movDifDias =
    obtenerDiasDiferenciaAsignacion(
      asignaciones?.movilizacion
    );

  const inferencia =
    inferirDiasUsadosPorEmpresaDesdeMonto(
      liquidacion,
      n(comisiones?.total)
    );

  const diasEmpresaInferidos =
    inferencia.diasInferidos > 0
      ? inferencia.diasInferidos
      : 0;

  const diasEmpresa =
    diasEmpresaInferidos > 0
      ? diasEmpresaInferidos
      : movBase;

if (
  diasEmpresa > 0 &&
  movBase > 0 &&
  casiIguales(diasEmpresa, movBase) &&
  movDifDias <= 0
) {
  return {
    diasParaCalculo: diasEmpresa,
    fuente: '',
    decisionDiferencia: 'no_aplica',
    motivo: 'Diferencia detectada en la base de comisiones, días usados coinciden',
    sueldoIntegro,
    diasTrabajadosSueldo: diasSueldo,
    diasEmpresa,
    diasEmpresaInferidos,
    confianzaInferencia: inferencia.confianza,
    diferenciaInferencia: inferencia.diferenciaMinima,
    diasMovilizacionBase: movBase,
    diasDiferenciaMovilizacion: movDifDias,
    diasTotalesInformativos: movBase + movDifDias
  };
}

  if (
    diasEmpresa > 0 &&
    movBase > 0 &&
    casiIguales(diasEmpresa, movBase) &&
    movDifDias > 0 &&
    sueldoIntegro
  ) {
    return {
      diasParaCalculo: diasEmpresa,
      fuente: 'empresa_coincide_movilizacion_sueldo_integro',
      decisionDiferencia: 'no_sumar',
      motivo:
        'Diferencia de movilización detectada con sueldo íntegro; se trata como ajuste informativo.',
      sueldoIntegro,
      diasTrabajadosSueldo: diasSueldo,
      diasEmpresa,
      diasEmpresaInferidos,
      confianzaInferencia: inferencia.confianza,
      diferenciaInferencia: inferencia.diferenciaMinima,
      diasMovilizacionBase: movBase,
      diasDiferenciaMovilizacion: movDifDias,
      diasTotalesInformativos: movBase + movDifDias
    };
  }

  if (
    diasEmpresa > 0 &&
    movBase > 0 &&
    diasEmpresa > movBase &&
    !sueldoIntegro
  ) {
    return {
      diasParaCalculo: diasEmpresa,
      fuente: 'empresa_supera_movilizacion_con_rebaja_sueldo',
      decisionDiferencia: 'reconocer_dia_debido',
      motivo:
        'Divisor empresa supera base y hay rebaja de sueldo; se infiere día debido computable.',
      sueldoIntegro,
      diasTrabajadosSueldo: diasSueldo,
      diasEmpresa,
      diasEmpresaInferidos,
      confianzaInferencia: inferencia.confianza,
      diferenciaInferencia: inferencia.diferenciaMinima,
      diasMovilizacionBase: movBase,
      diasDiferenciaMovilizacion: movDifDias,
      diasTotalesInformativos: movBase + movDifDias
    };
  }

  return {
    diasParaCalculo:
      movBase > 0
        ? movBase
        : (
            diasSueldo > 0
              ? diasSueldo
              : 21
          ),
    fuente: 'criterio_conservador',
    decisionDiferencia: 'revisar',
    motivo:
      'Sin consistencia suficiente; se aplica criterio conservador.',
    sueldoIntegro,
    diasTrabajadosSueldo: diasSueldo,
    diasEmpresa,
    diasEmpresaInferidos,
    confianzaInferencia: inferencia.confianza,
    diferenciaInferencia: inferencia.diferenciaMinima,
    diasMovilizacionBase: movBase,
    diasDiferenciaMovilizacion: movDifDias,
    diasTotalesInformativos: movBase + movDifDias
  };
}

export function calcularSemanaCorrida(
  liquidacion,
  asignaciones,
  comisiones
) {
  const pagado =
    n(liquidacion?.semanaCorrida?.pagado);

  const diasDomFest =
    n(liquidacion?.semanaCorrida?.dias);

  const criterio =
    resolverCriterioDiasSemanaCorrida(
      liquidacion,
      asignaciones,
      comisiones
    );

  const diasParaCalculo =
    n(criterio.diasParaCalculo);

  const totalComisiones =
    n(comisiones?.total);

  if (
    totalComisiones <= 0 ||
    diasDomFest <= 0 ||
    diasParaCalculo <= 0
  ) {
    return {
      ...liquidacion.semanaCorrida,
      pagado,
      diasParaCalculo,
      criterioDias: criterio,
      esperado: 0,
      diferencia: 0,
      estado: 'info',
      resultado:
        '<span style="color: orange;">⛔ Sin base suficiente para calcular Semana Corrida.</span>'
    };
  }

  const esperado =
    (totalComisiones / diasParaCalculo) *
    diasDomFest;

  return {
    ...liquidacion.semanaCorrida,
    pagado,
    diasParaCalculo,
    criterioDias: criterio,
    esperado,
    diferencia: pagado - esperado,
    ...estado(pagado - esperado)
  };
}

export function calcularGratificacion(
  liquidacion,
  sobretiempo,
  comisiones,
  semanaCorrida
) {
  const gratificables =
    (
      Array.isArray(liquidacion.gratificables)
        ? liquidacion.gratificables
        : []
    ).filter(item => {
      if (n(item?.monto) <= 0) return false;
      const concepto = String(item?.item || item?.conceptoDetectado || '')
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
      const conceptosComision = new Set([
        'DIFERENCIA COMISIONES', 'COMISION EFECTIVA M', '(+)COM.VTA CMR'
      ]);
      return !conceptosComision.has(concepto);
    });

  const haberes = [
    {
      item: 'Sueldo Base',
      monto: n(liquidacion.sueldoProporcional)
    },
    {
      item: 'Hrs Extras',
      monto: n(sobretiempo.horasExtras?.pagado)
    },
    {
      item: 'Suma Comisiones',
      monto: n(comisiones.total)
    },
    {
      item: 'Semana Corrida',
      monto: n(semanaCorrida.esperado)
    },
    ...gratificables.map(i => {
      return {
        item: i.item,
        monto: n(i.monto)
      };
    })
  ].filter(i => i.monto > 0);

  const valorTotal =
    haberes.reduce((acc, i) => {
      return acc + i.monto;
    }, 0);

  const resultadoCalculado =
    valorTotal * 0.25;

  const pagada =
    n(liquidacion.gratificacionPDF);

  const año =
    n(liquidacion.año);

  const mes =
    texto(liquidacion.mes).toUpperCase();

  const imm =
    n(ingresosMinimos[año]?.[mes]);

  const jornadaMaxima =
    obtenerJornadaMaxima(
      liquidacion.mes,
      liquidacion.año
    );

  const jornadaNumero =
    n(liquidacion.jornada);

  const topeMensual =
    (4.75 * imm) / 12;

  const topeProporcional =
    jornadaNumero > 0 && jornadaNumero <= 30
      ? (topeMensual / jornadaMaxima) *
        jornadaNumero
      : topeMensual;

  const valorConTope =
    redondear(
      Math.min(
        resultadoCalculado,
        topeProporcional
      )
    );

  const valorSinTope =
    redondear(resultadoCalculado);

  const tipo =
    pagada === valorSinTope
      ? 'SIN TOPE'
      : 'CON TOPE';

  const valorEsperadoSegunTipo =
    tipo === 'SIN TOPE'
      ? valorSinTope
      : valorConTope;

  return {
    tipo,
    valorTotal,
    resultadoCalculado,
    imm,
    jornadaMaxima,
    topeMensual,
    topeProporcional,
    valorConTope,
    valorSinTope,
    pagada,
    haberesGratificables: haberes,
    diferencia:
      pagada - valorEsperadoSegunTipo,
    ...estado(
      pagada - valorEsperadoSegunTipo
    )
  };
}

export function calcularLiquidacion(
  liquidacion,
  jornada,
  datosReportePremio = null
) {
  const sueldo =
    calcularSueldo(liquidacion, jornada);

  const sobretiempo =
    calcularSobretiempo(liquidacion, jornada);

  const asignaciones =
    calcularAsignaciones(liquidacion);

  const comisiones =
    calcularComisiones(liquidacion);

  const semanaCorridaBase =
    calcularSemanaCorrida(
      liquidacion,
      asignaciones,
      comisiones
    );

  const semanaCorridaPagada =
    n(liquidacion?.semanaCorrida?.pagado);

  const semanaCorridaEsperada =
    n(semanaCorridaBase?.esperado);

  const diasBaseReproceso =
    n(semanaCorridaBase?.diasParaCalculo);

  const diasSemanaCorridaReproceso =
    n(semanaCorridaBase?.dias);

  // El reproceso inverso solo se activa cuando la diferencia entre
  // lo pagado por la empresa y el cálculo MEC supera $1.
  // Diferencias de $1 o menos se tratan como redondeo y se conserva
  // como referencia principal el importe efectivamente pagado.
  const diferenciaSemanaCorridaParaRastreo =
    semanaCorridaPagada - semanaCorridaEsperada;

  const correspondeReproceso =
    Math.abs(diferenciaSemanaCorridaParaRastreo) > 1 &&
    comisiones.total > 0 &&
    diasBaseReproceso > 0 &&
    diasSemanaCorridaReproceso > 0 &&
    semanaCorridaPagada > 0;

  // Conceptos variables reconocidos en el PDF pero que no forman
  // parte de la suma de comisiones MEC: se ofrecen al reproceso como
  // candidatos de rastreo, nunca se incorporan automáticamente.
  const clavesComisionRastreo = new Set(
    (comisiones.detalle || []).map(item =>
      String(item?.item || '').normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ').trim().toUpperCase()
    )
  );

  const conceptosExtraRastreo =
    (Array.isArray(liquidacion?.gratificables)
      ? liquidacion.gratificables
      : []
    ).filter(item => {
      const nombre = String(item?.item || item?.conceptoDetectado || '')
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ').trim().toUpperCase();
      return nombre &&
        Number(item?.monto) > 0 &&
        !clavesComisionRastreo.has(nombre) &&
        !['SUELDO BASE', 'SEMANA CORRIDA', 'PROMEDIOS VARIOS'].includes(nombre);
    });

  const reprocesoSemanaCorrida =
    Math.abs(diferenciaSemanaCorridaParaRastreo) <= 1
      ? {
          disponible: true,
          modalidad: 'MENSUAL',
          semanaCorridaPagada,
          semanaCorridaEsperada,
          diferenciaSemanaCorrida:
            diferenciaSemanaCorridaParaRastreo,
          baseMEC: comisiones.total,
          baseImplicitaEmpresa: null,
          diferenciaBase: 0,
          tipo: 'DIFERENCIA_TOLERABLE',
          coincidencias: [],
          explicable: false
        }
      : analizarSemanaCorridaInversa({
          modalidad: 'MENSUAL',

          semanaCorrida: {
            pagado: semanaCorridaPagada,
            esperado: semanaCorridaEsperada
          },

          baseMEC:
            comisiones.total,

          diasBase:
            diasBaseReproceso,

          diasSemanaCorrida:
            diasSemanaCorridaReproceso,

          corresponde:
            correspondeReproceso,

          conceptosBase:
            comisiones.detalle || [],

          conceptosExtra: conceptosExtraRastreo,

          maxConceptos: 4,
          maxResultados: 8
        });

  const semanaCorrida = {
    ...semanaCorridaBase,
    reproceso: reprocesoSemanaCorrida
  };

  const gratificacion =
    calcularGratificacion(
      {
        ...liquidacion,
        jornada
      },
      sobretiempo,
      comisiones,
      semanaCorrida
    );

  return {
    ...liquidacion,
    jornada,
    sueldo,
    sobretiempo,
    asignaciones,
    comisiones,
    semanaCorrida,
    gratificacion,
    haberesGratificables: {
      detalle:
        gratificacion.haberesGratificables,
      total:
        gratificacion.valorTotal
    },
    comisionGrupal:
      calcularComisionGrupal({
        haberesGratificables:
          gratificacion.haberesGratificables,
        datosReportePremio
      })
  };
}

//OK