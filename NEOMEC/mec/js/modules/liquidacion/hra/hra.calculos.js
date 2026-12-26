// MEC 1.1 — Cálculos Liquidación HRA
// Migrado desde MEC 1.0.
// Este archivo SOLO calcula HRA. No usa flujo mensual.

import {
  calcularComisionGrupal
} from '../comision-grupal/comision-grupal.calculos.js';

import {
  analizarSemanaCorridaInversa
} from '../semana-corrida.reproceso.js';

const INGRESOS_MINIMOS_HRA = {
  2020: {
    ENERO: 301000,
    FEBRERO: 301000,
    MARZO: 301000,
    ABRIL: 301000,
    MAYO: 301000,
    JUNIO: 301000,
    JULIO: 320500,
    AGOSTO: 320500,
    SEPTIEMBRE: 326500,
    OCTUBRE: 326500,
    NOVIEMBRE: 326500,
    DICIEMBRE: 326500
  },

  2021: {
    ENERO: 326500,
    FEBRERO: 326500,
    MARZO: 326500,
    ABRIL: 326500,
    MAYO: 337000,
    JUNIO: 337000,
    JULIO: 337000,
    AGOSTO: 337000,
    SEPTIEMBRE: 337000,
    OCTUBRE: 337000,
    NOVIEMBRE: 337000,
    DICIEMBRE: 350000
  },

  2022: {
    ENERO: 350000,
    FEBRERO: 350000,
    MARZO: 350000,
    ABRIL: 350000,
    MAYO: 380000,
    JUNIO: 380000,
    JULIO: 380000,
    AGOSTO: 400000,
    SEPTIEMBRE: 400000,
    OCTUBRE: 400000,
    NOVIEMBRE: 400000,
    DICIEMBRE: 400000
  },

  2023: {
    ENERO: 410000,
    FEBRERO: 410000,
    MARZO: 410000,
    ABRIL: 410000,
    MAYO: 440000,
    JUNIO: 440000,
    JULIO: 440000,
    AGOSTO: 440000,
    SEPTIEMBRE: 460000,
    OCTUBRE: 460000,
    NOVIEMBRE: 460000,
    DICIEMBRE: 460000
  },

  2024: {
    ENERO: 460000,
    FEBRERO: 460000,
    MARZO: 460000,
    ABRIL: 460000,
    MAYO: 460000,
    JUNIO: 460000,
    JULIO: 500000,
    AGOSTO: 500000,
    SEPTIEMBRE: 500000,
    OCTUBRE: 500000,
    NOVIEMBRE: 500000,
    DICIEMBRE: 500000
  },

  2025: {
    ENERO: 510636,
    FEBRERO: 510636,
    MARZO: 510636,
    ABRIL: 510636,
    MAYO: 510636,
    JUNIO: 510636,
    JULIO: 529000,
    AGOSTO: 529000,
    SEPTIEMBRE: 529000,
    OCTUBRE: 529000,
    NOVIEMBRE: 529000,
    DICIEMBRE: 529000
  },

  2026: {
    ENERO: 539000,
    FEBRERO: 539000,
    MARZO: 539000,
    ABRIL: 539000,
    MAYO: 553553,
    JUNIO: 553553,
    JULIO: 553553,
    AGOSTO: 553553,
    SEPTIEMBRE: 553553,
    OCTUBRE: 553553,
    NOVIEMBRE: 553553,
    DICIEMBRE: 553553
  }
};

const MESES = {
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

function n(valor) {
  const numero = Number(valor);

  return Number.isFinite(numero)
    ? numero
    : 0;
}

function redondear(valor) {
  return Math.round(n(valor));
}

function obtenerJornadaMaximaHRA(mes, año) {
  const mesIndex =
    MESES[String(mes || '').toUpperCase()] || 0;

  const anio =
    Number(año) || 0;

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

function obtenerIMM(mes, año) {
  const mesNormalizado =
    String(mes || '').toUpperCase();

  const anio =
    Number(año) || 0;

  return n(
    INGRESOS_MINIMOS_HRA[anio]?.[mesNormalizado]
  );
}

function estadoPorDiferencia(diferencia) {
  const dif =
    n(diferencia);

  if (Math.abs(dif) < 1) {
    return {
      estado: 'ok',
      resultado:
        '<span style="color: green;">✅ Cálculo correcto</span>',
      diferencia: dif
    };
  }

  return {
    estado: 'error',
    resultado:
      '<span style="color: red;">❌ Discrepancia detectada</span>',
    diferencia: dif
  };
}

function calcularSueldoHRA(datos) {
  const mes =
    String(datos.mes || '').toUpperCase();

  const año =
    n(datos.año);

  const imm =
    obtenerIMM(mes, año);

  const jornadaMaxima =
    obtenerJornadaMaximaHRA(
      mes,
      año
    );

  const horasBase =
    n(datos.sueldo?.horas);

  const pagado =
    n(datos.sueldo?.pagado);

  const valorHoraContractual =
    horasBase > 0
      ? pagado / horasBase
      : 0;

  /*
   * Fórmula MEC 1.0 HRA:
   *
   * IMM por hora =
   * (IMM / 30) × 28 ÷ (4 × jornada máxima legal)
   */

  const valorImmHora =
    imm > 0 && jornadaMaxima > 0
      ? (imm / 30) * 28 / (4 * jornadaMaxima)
      : 0;

  const diferenciaHora =
    valorHoraContractual - valorImmHora;

  let estadoResumen = 'error';
  let diferenciaResumen = 0;
  let resultado = '';

  if (!datos.sueldo?.encontrado) {
    resultado =
      '<span style="color:red;">❌ No se encontró “S.BASE PART-TIME (HRA)” en la liquidación.</span>';

    return {
      encontrado: false,
      horasBase,
      pagado,
      valorHoraContractual,
      imm,
      jornadaMaxima,
      valorImmHora,
      diferenciaHora,
      diferenciaMes: 0,
      estadoResumen,
      diferenciaResumen,
      resultado
    };
  }

  if (horasBase <= 0) {
    resultado =
      '<span style="color:red;">❌ Horas base inválidas en “S.BASE PART-TIME (HRA)”.</span>';

    return {
      encontrado: true,
      horasBase,
      pagado,
      valorHoraContractual,
      imm,
      jornadaMaxima,
      valorImmHora,
      diferenciaHora,
      diferenciaMes: 0,
      estadoResumen,
      diferenciaResumen,
      resultado
    };
  }

  if (diferenciaHora >= 0) {
    estadoResumen = 'ok';
    diferenciaResumen = 0;

    const porcentaje =
      valorImmHora > 0
        ? (diferenciaHora / valorImmHora) * 100
        : 0;

    const porcentajeRedondeado =
      Math.round(porcentaje * 10) / 10;

    resultado =
      '<span style="color:green;">✅ El valor hora contractual supera el IMM por hora en ' +
      porcentajeRedondeado +
      '%.</span>';
  } else {
    estadoResumen = 'error';

    const diferenciaPorHora =
      Math.abs(diferenciaHora);

    const diferenciaMes =
      diferenciaPorHora * horasBase;

    diferenciaResumen =
      diferenciaMes;

    resultado =
      '<span style="color:red;">❌ El valor hora contractual es inferior al IMM por hora.' +
      '<br>Diferencia por hora: $' +
      Math.round(diferenciaPorHora).toLocaleString('es-CL') +
      '<br>Diferencia del mes (según horas base): $' +
      Math.round(diferenciaMes).toLocaleString('es-CL') +
      '</span>';
  }

  return {
    encontrado: true,
    horasBase,
    pagado,
    valorHoraContractual,
    imm,
    jornadaMaxima,
    valorImmHora,
    diferenciaHora,
    diferenciaMes:
      diferenciaHora < 0
        ? Math.abs(diferenciaHora) * horasBase
        : 0,
    estadoResumen,
    diferenciaResumen,
    resultado
  };
}

function evaluarSobretiempo(item, esperado) {
  const encontrado =
    !!item?.encontrado;

  const tieneHoras =
    !!item?.tieneHoras;

  const horas =
    item?.horas === null ||
    item?.horas === undefined
      ? null
      : n(item.horas);

  const pagado =
    n(item?.pagado);

  if (!encontrado) {
    return {
      encontrado: false,
      tieneHoras: false,
      horas: null,
      horasReconstruidas: false,
      pagado: 0,
      esperado: null,
      diferencia: 0,
      estado: 'info',
      resultado:
        '<span style="color: orange;">⛔ No se realizaron.</span>'
    };
  }

  if (!tieneHoras || horas === null || horas <= 0) {
    return {
      encontrado: true,
      tieneHoras: false,
      horas: null,
      horasReconstruidas: false,
      pagado,
      esperado: null,
      diferencia: 0,
      estado: 'warning',
      resultado:
        '<span style="color: orange;">⚠ Falta el tiempo realizado. No se puede validar el cálculo.</span>'
    };
  }

  const diferencia =
    pagado - esperado;

  return {
    encontrado: true,
    tieneHoras: true,
    horas,
    horasReconstruidas: !!item?.horasReconstruidas,
    pagado,
    esperado,
    ...estadoPorDiferencia(
      diferencia
    )
  };
}

function reconstruirHorasSobretiempoHRA(
  sobretiempo,
  valorHoraContractual
) {
  if (!sobretiempo || !valorHoraContractual) {
    return sobretiempo;
  }

  const resultado = {
    ...sobretiempo
  };

  const reconstruirItem = (
    item,
    factor
  ) => {
    if (!item) {
      return item;
    }

    // Si el PDF ya informó horas, se respetan.
    if (
      item.tieneHoras &&
      item.horas != null &&
      Number(item.horas) > 0
    ) {
      return item;
    }

    const pagado =
      Number(item.pagado) || 0;

    if (pagado <= 0) {
      return item;
    }

    const valorHoraItem =
      valorHoraContractual * factor;

    if (
      !valorHoraItem ||
      valorHoraItem <= 0
    ) {
      return item;
    }

    const horasReconstruidas =
      pagado / valorHoraItem;

    if (
      !Number.isFinite(horasReconstruidas) ||
      horasReconstruidas <= 0
    ) {
      return item;
    }

    return {
      ...item,
      tieneHoras: true,
      horas: horasReconstruidas,
      horasReconstruidas: true
    };
  };

  resultado.horasExtras50 =
    reconstruirItem(
      resultado.horasExtras50,
      1.5
    );

  resultado.horasExtrasDomingo =
    reconstruirItem(
      resultado.horasExtrasDomingo,
      1.3 * 1.5
    );

  resultado.recargoDomingo =
    reconstruirItem(
      resultado.recargoDomingo,
      0.3
    );

  resultado.recargoFestivo =
    reconstruirItem(
      resultado.recargoFestivo,
      1.5
    );

  return resultado;
}

function calcularSobretiempoHRA(sobretiempo, valorHoraContractual) {
  /*
   * Factores MEC 1.0 HRA:
   *
   * HORAS EXTRAS 50%       = valor hora × 1.5 × horas
   * HORAS EXTRAS DOMINGO  = valor hora × 1.3 × 1.5 × horas
   * RECARGO DOMINGO       = valor hora × 0.3 × horas
   * RECARGO FESTIVO 50%   = valor hora × 1.5 × horas
   */

  const horasExtras50 =
    evaluarSobretiempo(
      sobretiempo?.horasExtras50,
      n(sobretiempo?.horasExtras50?.horas) *
        valorHoraContractual *
        1.5
    );

  const horasExtrasDomingo =
    evaluarSobretiempo(
      sobretiempo?.horasExtrasDomingo,
      n(sobretiempo?.horasExtrasDomingo?.horas) *
        valorHoraContractual *
        1.3 *
        1.5
    );

  const recargoDomingo =
    evaluarSobretiempo(
      sobretiempo?.recargoDomingo,
      n(sobretiempo?.recargoDomingo?.horas) *
        valorHoraContractual *
        0.3
    );

  const recargoFestivo =
    evaluarSobretiempo(
      sobretiempo?.recargoFestivo,
      n(sobretiempo?.recargoFestivo?.horas) *
        valorHoraContractual *
        1.5
    );

  const estados = [
    horasExtras50.estado,
    horasExtrasDomingo.estado,
    recargoDomingo.estado,
    recargoFestivo.estado
  ];

  const estadoResumen =
    estados.includes('error')
      ? 'error'
      : estados.includes('warning')
        ? 'warning'
        : estados.every(e => e === 'info')
          ? 'info'
          : 'ok';

  const diferenciaTotal =
    Math.abs(n(horasExtras50.diferencia)) +
    Math.abs(n(horasExtrasDomingo.diferencia)) +
    Math.abs(n(recargoDomingo.diferencia)) +
    Math.abs(n(recargoFestivo.diferencia));

  const totalPagado =
    n(horasExtras50.pagado) +
    n(horasExtrasDomingo.pagado) +
    n(recargoDomingo.pagado) +
    n(recargoFestivo.pagado);

  return {
    horasExtras50,
    horasExtrasDomingo,
    recargoDomingo,
    recargoFestivo,
    totalPagado,
    diferenciaTotal,
    estadoResumen
  };
}

function calcularAsignacionItem(base, diferencia) {
  const dias =
    n(base?.dias);

  const monto =
    n(base?.monto);

  const valorDia =
    dias > 0 && monto > 0
      ? monto / dias
      : 0;

  const diferenciaMonto =
    n(diferencia);

  const diasDiferencia =
    valorDia > 0
      ? diferenciaMonto / valorDia
      : 0;

  const diasTotales =
    dias + diasDiferencia;

  return {
    encontrado:
      !!base?.encontrado,

    dias,
    monto,
    valorDia,
    diferencia:
      diferenciaMonto,

    diasDiferencia,
    diasTotales
  };
}

function calcularAsignacionesHRA(asignaciones) {
  const diferencias =
    asignaciones?.diferencias || {};

  const movilizacion =
    calcularAsignacionItem(
      asignaciones?.movilizacion,
      diferencias.movilizacion
    );

  const colacion =
    calcularAsignacionItem(
      asignaciones?.colacion,
      diferencias.colacion
    );

  const caja =
    calcularAsignacionItem(
      asignaciones?.caja,
      diferencias.caja
    );

  const hayAsignaciones =
    movilizacion.encontrado ||
    colacion.encontrado ||
    caja.encontrado ||
    movilizacion.diferencia > 0 ||
    colacion.diferencia > 0 ||
    caja.diferencia > 0;

  const tieneDiferencias =
    movilizacion.diferencia > 0 ||
    colacion.diferencia > 0 ||
    caja.diferencia > 0;

  const estadoResumen =
    !hayAsignaciones
      ? 'info'
      : tieneDiferencias
        ? 'warning'
        : 'ok';

  return {
    movilizacion,
    colacion,
    caja,
    estadoResumen
  };
}

function calcularComisionesHRA(comisiones) {
  const detalle =
    Array.isArray(comisiones?.detalle)
      ? comisiones.detalle
      : [];

  const total =
    n(comisiones?.total) ||
    detalle.reduce(
      (suma, item) =>
        suma + n(item.monto),
      0
    );

  const estadoResumen =
    detalle.length === 0 && total === 0
      ? 'info'
      : detalle.length > 0 && total === 0
        ? 'warning'
        : 'ok';

  return {
    detalle,
    total,
    estadoResumen
  };
}

function redondeoLegalDiasSemana(valor) {
  const numero =
    n(valor);

  if (numero <= 0) {
    return 0;
  }

  /*
   * Regla presente en MEC 1.0 HRA:
   * entre 1.5 y menor a 2 se aproxima a 2.
   */

  if (numero >= 1.5 && numero < 2) {
    return 2;
  }

  return Math.floor(numero);
}

function calcularSemanaCorridaHRA(semanaCorrida, comisiones, asignaciones) {
  /*
   * MEC 1.0 HRA:
   * - Toma días trabajados desde asignaciones.
   * - Usa el mayor entre movilización y colación.
   * - Inferencia: díasMes × 7 / 30.
   * - Corresponde semana corrida si da 5 a 6 días por semana.
   */

  const diasMovilizacion =
    Math.round(n(asignaciones?.movilizacion?.diasTotales));

  const diasColacion =
    Math.round(n(asignaciones?.colacion?.diasTotales));

  const diasCaja =
    Math.round(n(asignaciones?.caja?.diasTotales));

  const diasTrabajadosMes =
    Math.max(
      diasMovilizacion,
      diasColacion,
      diasCaja
    );

  const diasPorSemanaInferidos =
    diasTrabajadosMes > 0
      ? (diasTrabajadosMes * 7) / 30
      : 0;

  const diasPorSemanaLegal =
    redondeoLegalDiasSemana(
      diasPorSemanaInferidos
    );

  const totalComisiones =
    n(comisiones?.total);

  const diasSemanaCorridaPDF =
    semanaCorrida?.dias === null ||
    semanaCorrida?.dias === undefined
      ? null
      : n(semanaCorrida.dias);

  const pagado =
    n(semanaCorrida?.pagado);

  let esperado = 0;
  let estado = 'info';
  let diferencia = 0;
  let resultado = '';

  if (totalComisiones <= 0) {
    resultado =
      '<span style="color: gray;">⚪ No aplica: no existen comisiones.</span>';

    return {
      encontrado:
        !!semanaCorrida?.encontrado,

      dias:
        diasSemanaCorridaPDF,

      pagado,
      esperado,
      diferencia,
      estado,
      resultado,
      comisionesConsideradas:
        totalComisiones,

      diasTrabajadosMes,
      diasPorSemanaInferidos,
      diasPorSemanaLegal,
      corresponde:
        false
    };
  }

  if (diasTrabajadosMes <= 0) {
    estado = 'warning';

    resultado =
      '<span style="color: orange;">⚠ No se pudieron inferir días trabajados del mes.</span>';

    return {
      encontrado:
        !!semanaCorrida?.encontrado,

      dias:
        diasSemanaCorridaPDF,

      pagado,
      esperado,
      diferencia,
      estado,
      resultado,
      comisionesConsideradas:
        totalComisiones,

      diasTrabajadosMes,
      diasPorSemanaInferidos,
      diasPorSemanaLegal,
      corresponde:
        false
    };
  }

  if (
    diasPorSemanaLegal < 5 ||
    diasPorSemanaLegal > 6
  ) {
    esperado = 0;

    if (pagado > 0) {
      estado = 'warning';
      diferencia = pagado;

      resultado =
        '<span style="color: orange;">⚠ No corresponde semana corrida según distribución semanal ' +
        '(criterio legal: ' +
        diasPorSemanaLegal +
        ' días/semana), pero existe monto pagado.</span>';
    } else {
      estado = 'ok';
      diferencia = 0;

      resultado =
        '<span style="color: green;">✅ No corresponde semana corrida ' +
        '(criterio legal: ' +
        diasPorSemanaLegal +
        ' días/semana, Art. 45 Código del Trabajo).</span>';
    }

    return {
      encontrado:
        !!semanaCorrida?.encontrado,

      dias:
        diasSemanaCorridaPDF,

      pagado,
      esperado,
      diferencia,
      estado,
      resultado,
      comisionesConsideradas:
        totalComisiones,

      diasTrabajadosMes,
      diasPorSemanaInferidos,
      diasPorSemanaLegal,
      corresponde:
        false
    };
  }

  if (
    diasSemanaCorridaPDF === null ||
    diasSemanaCorridaPDF <= 0
  ) {
    estado = 'warning';

    resultado =
      '<span style="color: orange;">⚠ Correspondería semana corrida, pero no se encontró el ítem “SEMANA CORRIDA (x)” para validar.</span>';

    return {
      encontrado:
        !!semanaCorrida?.encontrado,

      dias:
        diasSemanaCorridaPDF,

      pagado,
      esperado,
      diferencia,
      estado,
      resultado,
      comisionesConsideradas:
        totalComisiones,

      diasTrabajadosMes,
      diasPorSemanaInferidos,
      diasPorSemanaLegal,
      corresponde:
        true
    };
  }

  esperado =
    (totalComisiones / diasTrabajadosMes) *
    diasSemanaCorridaPDF;

  diferencia =
    pagado - esperado;

  const estadoResultado =
    estadoPorDiferencia(
      diferencia
    );

  return {
    encontrado:
      !!semanaCorrida?.encontrado,

    dias:
      diasSemanaCorridaPDF,

    pagado,
    esperado,
    diferencia:
      estadoResultado.diferencia,

    estado:
      estadoResultado.estado,

    resultado:
      estadoResultado.estado === 'ok'
        ? estadoResultado.resultado
        : '<span style="color: red;">❌ Discrepancia detectada. Se esperaba $' +
          Math.round(esperado).toLocaleString('es-CL') +
          '. Diferencia: $' +
          Math.round(diferencia).toLocaleString('es-CL') +
          '.</span>',

    comisionesConsideradas:
      totalComisiones,

    diasTrabajadosMes,
    diasPorSemanaInferidos,
    diasPorSemanaLegal,
    corresponde:
      true
  };
}

function calcularGratificacionHRA(datos, sueldo, sobretiempo, comisiones, semanaCorrida) {
  /*
   * MEC 1.0 HRA:
   * Base = Sueldo HRA pagado
   *      + Sobretiempo pagado
   *      + Comisiones
   *      + Semana Corrida pagada
   *      + Haberes gratificables detectados
   *
   * En el bloque HRA original se usaba semana corrida pagada.
   * No se aplica tope en este módulo HRA.
   */

  const haberesGratificables =
    datos.haberesGratificables || {
      detalle: [],
      total: 0
    };

  const base =
    n(sueldo.pagado) +
    n(sobretiempo.totalPagado) +
    n(comisiones.total) +
    n(semanaCorrida.pagado) +
    n(haberesGratificables.total);

  const calculada =
    redondear(base * 0.25);

  const pagada =
    n(datos.gratificacion?.pagada);

  const diferencia =
    pagada - calculada;

  let estado = 'ok';
  let resultado = '';

  if (!datos.gratificacion?.encontrada) {
    estado = 'warning';

    resultado =
      '<span style="color: orange;">⚠ No se encontró “GRATIFICACION 25%” en la liquidación para validar.</span>';
  } else if (Math.abs(diferencia) < 1) {
    estado = 'ok';

    resultado =
      '<span style="color: green;">✅ Cálculo correcto</span>';
  } else {
    estado = 'error';

    resultado =
      '<span style="color: red;">❌ Discrepancia detectada. Se esperaba $' +
      Math.round(calculada).toLocaleString('es-CL') +
      '. Diferencia: $' +
      Math.round(diferencia).toLocaleString('es-CL') +
      '.</span>';
  }

  return {
    tipo:
      datos.gratificacion?.tipo || 'NO IDENTIFICADA',

    base,
    calculada,
    resultadoCalculado:
      calculada,

    pagada,
    diferencia,
    estado,
    resultado,

    haberesBase: [
      {
        item: 'Sueldo HRA',
        monto: n(sueldo.pagado)
      },
      {
        item: 'Hrs Extras 50%',
        monto: n(sobretiempo.horasExtras50?.pagado)
      },
      {
        item: 'Hrs Extras Domingo',
        monto: n(sobretiempo.horasExtrasDomingo?.pagado)
      },
      {
        item: 'Hrs Recargo Domingo',
        monto: n(sobretiempo.recargoDomingo?.pagado)
      },
      {
        item: 'Recargo 50% Festivo',
        monto: n(sobretiempo.recargoFestivo?.pagado)
      },
      {
        item: 'Suma Comisiones',
        monto: n(comisiones.total)
      },
      {
        item: 'Semana Corrida',
        monto: n(semanaCorrida.pagado)
      },
      ...(
        Array.isArray(haberesGratificables.detalle)
          ? haberesGratificables.detalle
          : []
      )
    ].filter(item => n(item.monto) > 0)
  };
}

export function calcularLiquidacionHRA(datos, datosReportePremio = null) {
  const sueldo =
    calcularSueldoHRA(datos);

  const sobretiempoConHorasReconstruidas =
    reconstruirHorasSobretiempoHRA(
      datos.sobretiempo,
      sueldo.valorHoraContractual
    );

  const sobretiempo =
    calcularSobretiempoHRA(
      sobretiempoConHorasReconstruidas,
      sueldo.valorHoraContractual
    );

  const asignaciones =
    calcularAsignacionesHRA(
      datos.asignaciones
    );

  const comisiones =
    calcularComisionesHRA(
      datos.comisiones
    );

  const semanaCorridaBase =
    calcularSemanaCorridaHRA(
      datos.semanaCorrida,
      comisiones,
      asignaciones
    );

  const reprocesoSemanaCorrida =
    analizarSemanaCorridaInversa({
      modalidad: 'HRA',

      semanaCorrida: {
        pagado: semanaCorridaBase.pagado,
        esperado: semanaCorridaBase.esperado
      },

      baseMEC:
        comisiones.total,

      diasBase:
        semanaCorridaBase.diasTrabajadosMes,

      diasSemanaCorrida:
        semanaCorridaBase.dias,

      corresponde:
        semanaCorridaBase.corresponde === true,

      conceptosBase:
        comisiones.detalle || [],

      conceptosExtra: [],

      maxConceptos: 4,
      maxResultados: 8
    });

  const semanaCorrida = {
    ...semanaCorridaBase,
    reproceso: reprocesoSemanaCorrida
  };

  const gratificacion =
    calcularGratificacionHRA(
      datos,
      sueldo,
      sobretiempo,
      comisiones,
      semanaCorrida
    );

  const comisionGrupal =
    calcularComisionGrupal({
      haberesGratificables:
        datos.haberesGratificables?.detalle || [],
      datosReportePremio
    });

  return {
    modalidad: 'HRA',

    archivo:
      datos.archivo,

    mes:
      datos.mes,

    año:
      datos.año,

    nombre:
      datos.nombre,

    rut:
      datos.rut,

    sueldo,
    sobretiempo,
    asignaciones,
    comisiones,
    semanaCorrida,

    haberesGratificables:
      datos.haberesGratificables || {
        detalle: [],
        total: 0
      },

    gratificacion,

    comisionGrupal,

    datosReportePremio
  };
}

//OK

