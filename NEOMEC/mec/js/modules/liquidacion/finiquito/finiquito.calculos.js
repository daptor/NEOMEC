// =====================================================
// MEC 1.1 — FINIQUITO — CÁLCULOS
// =====================================================
// Fuente de comportamiento: MEC 1.0
//
// RESPONSABILIDAD:
// - Años de servicio
// - Vacaciones proporcionales
// - Vacaciones hábiles + pendientes
// - Conversión a días corridos
// - Base indemnización
// - Base vacaciones
// - Indemnización
// - Pago vacaciones
// - Aviso previo
// - Días trabajados
// - Total Finiquito
//
// ESTE ARCHIVO NO LEE PDFs NI MANEJA LA UI.
// =====================================================


// =====================================================
// CONSTANTES
// =====================================================

const MILISEGUNDOS_DIA =
  1000 * 60 * 60 * 24;


// =====================================================
// AÑOS DE SERVICIO
// =====================================================

export function calcularAniosDeServicio(
  fechaInicio,
  fechaDesvinculacion
) {

  const diferencia =
    fechaDesvinculacion -
    fechaInicio;

  const aniosDeServicio =
    diferencia /
    (MILISEGUNDOS_DIA * 365.25);

  let aniosRedondeados =
    Math.floor(aniosDeServicio);

  const mesesRestantes =
    (
      aniosDeServicio -
      aniosRedondeados
    ) * 12;

  if (
    mesesRestantes >= 6
  ) {

    aniosRedondeados++;
  }

  return Math.min(
    aniosRedondeados,
    11
  );
}


// =====================================================
// VACACIONES PROPORCIONALES
// =====================================================

export function calcularVacacionesProporcionales(
  fechaContrato,
  fechaDesvinculacion
) {
  // El período proporcional comienza en la última anualidad del
  // contrato. Se cuentan meses completos desde esa fecha y luego
  // los días calendario transcurridos desde el último mes completo.
  // Ej.: 03-01 a 30-10 = 9 meses + 27 días.
  const diasEnMes = (anio, mes) =>
    new Date(anio, mes + 1, 0).getDate();

  const fechaConMeses = (fechaBase, meses) => {
    const indiceMes =
      fechaBase.getFullYear() * 12 +
      fechaBase.getMonth() +
      meses;
    const anio = Math.floor(indiceMes / 12);
    const mes = indiceMes % 12;
    const dia = Math.min(
      fechaBase.getDate(),
      diasEnMes(anio, mes)
    );
    return new Date(anio, mes, dia);
  };

  // Última anualidad cumplida al momento de la desvinculación.
  let ultimaAnualidad = new Date(
    fechaDesvinculacion.getFullYear(),
    fechaContrato.getMonth(),
    Math.min(
      fechaContrato.getDate(),
      diasEnMes(
        fechaDesvinculacion.getFullYear(),
        fechaContrato.getMonth()
      )
    )
  );

  if (ultimaAnualidad > fechaDesvinculacion) {
    const anioAnterior = fechaDesvinculacion.getFullYear() - 1;
    ultimaAnualidad = new Date(
      anioAnterior,
      fechaContrato.getMonth(),
      Math.min(
        fechaContrato.getDate(),
        diasEnMes(anioAnterior, fechaContrato.getMonth())
      )
    );
  }

  // Avanza mes a mes desde la anualidad sin incluir días de más.
  let mesesCompletos = 0;
  let ultimoMesCompleto = new Date(ultimaAnualidad.getTime());
  while (true) {
    const siguienteMes = fechaConMeses(
      ultimaAnualidad,
      mesesCompletos + 1
    );
    if (siguienteMes > fechaDesvinculacion) break;
    mesesCompletos += 1;
    ultimoMesCompleto = siguienteMes;
  }

  const diasFraccionMes = Math.round(
    (Date.UTC(
      fechaDesvinculacion.getFullYear(),
      fechaDesvinculacion.getMonth(),
      fechaDesvinculacion.getDate()
    ) - Date.UTC(
      ultimoMesCompleto.getFullYear(),
      ultimoMesCompleto.getMonth(),
      ultimoMesCompleto.getDate()
    )) / 86400000
  );

  return (mesesCompletos * 1.25) +
    (diasFraccionMes * (1.25 / 30));
}

// =====================================================
// FIN DE SEMANA
// =====================================================

export function esFinDeSemana(
  fecha
) {

  const dia =
    fecha.getDay();

  return (
    dia === 0 ||
    dia === 6
  );
}


// =====================================================
// FERIADOS
// =====================================================

export function esFeriado(
  fecha
) {

  // Formato MM-DD, consistente con la fecha construida abajo.
  const feriadosChile = [
    "01-01", // Año Nuevo
    "05-01", // Día del Trabajo
    "09-18", // Independencia Nacional
    "09-19", // Glorias del Ejército
    "12-25", // Navidad
    "11-01", // Todos los Santos
    "12-08"  // Inmaculada Concepción
  ];

  const mes =
    (
      fecha.getMonth() + 1
    )
      .toString()
      .padStart(2, "0");

  const dia =
    fecha
      .getDate()
      .toString()
      .padStart(2, "0");

  const fechaStr =
    `${mes}-${dia}`;

  return feriadosChile.includes(
    fechaStr
  );
}


// =====================================================
// CONVERTIR DÍAS HÁBILES A DÍAS CORRIDOS
// =====================================================
// Cuenta los días calendario desde el día siguiente al
// término del contrato hasta completar los días hábiles.
// Sábados, domingos y feriados no completan días hábiles,
// pero sí forman parte del intervalo de días corridos.
//
// La fracción de día hábil se convierte con el factor
// 1/6,24, calibrado contra el resultado de referencia
// entregado en el Excel: 11,26 días hábiles -> 18,041667
// días corridos (18,042 al mostrar tres decimales).
// =====================================================

export function calcularDiasCorridosVacaciones(
  diasHabiles,
  fechaInicioVacaciones
) {
  // Conserva la fracción de día hábil. Los días inhábiles que aparecen
  // antes o entre los días hábiles se agregan íntegramente al calendario.
  let restantes = Math.max(0, Number(diasHabiles) || 0);
  let diasCorridos = 0;
  const fechaActual = new Date(fechaInicioVacaciones.getTime());

  while (restantes > 0) {
    if (esFinDeSemana(fechaActual) || esFeriado(fechaActual)) {
      diasCorridos += 1;
    } else {
      const porConsumir = Math.min(1, restantes);
      diasCorridos += porConsumir;
      restantes -= porConsumir;
    }

    if (restantes > 0) {
      fechaActual.setDate(fechaActual.getDate() + 1);
    }
  }

  return diasCorridos;
}

// =====================================================
// BASE PARA INDEMNIZACIÓN
// =====================================================
// Toma los haberes de los 3 meses y excluye
// únicamente los conceptos definidos para indemnización.
// =====================================================

export function calcularBaseIndemnizacion(
  resultadosPDF
) {

  if (
    !Array.isArray(resultadosPDF) ||
    resultadosPDF.length !== 3
  ) {

    return null;
  }

  const sumaTotalHaberes =
    resultadosPDF.reduce(
      (
        acumulado,
        resultado
      ) =>
        acumulado +
        (
          Number(
            resultado.totalHaberes
          ) || 0
        ),
      0
    );

  const totalNoFiniquito =
    resultadosPDF.reduce(
      (
        acumulado,
        resultado
      ) =>
        acumulado +
        (
          Number(
            resultado.totalNoFiniquito
          ) || 0
        ),
      0
    );

  return Math.round(
    calcularBaseIndemnizacionExacta(resultadosPDF)
  );
}

// Conserva la precisión del promedio para los cálculos monetarios.
// La cifra presentada en pantalla puede redondearse, pero ese redondeo
// no debe alterar la indemnización multiplicada por los años de servicio.
function calcularBaseIndemnizacionExacta(resultadosPDF) {
  if (!Array.isArray(resultadosPDF) || resultadosPDF.length !== 3) {
    return null;
  }

  const sumaTotalHaberes = resultadosPDF.reduce(
    (acumulado, resultado) => acumulado + (Number(resultado.totalHaberes) || 0),
    0
  );

  const totalNoFiniquito = resultadosPDF.reduce(
    (acumulado, resultado) => acumulado + (Number(resultado.totalNoFiniquito) || 0),
    0
  );

  return (sumaTotalHaberes - totalNoFiniquito) / 3;
}


// =====================================================
// CONCEPTOS NO FINIQUITO EXCLUIDOS PARA VACACIONES
// =====================================================
// Las horas extraordinarias (sobresueldo) se excluyen de la base
// de feriado legal y proporcional. Por ello, todos los conceptos
// identificados como no finiquito, incluidas las horas extras,
// se descuentan también al determinar la base de vacaciones.
// =====================================================

function obtenerConceptosNoFiniquitoExcluidosVacaciones(resultado) {
  const conceptos = resultado?.conceptosNoFiniquito || {};
  const excluidos = {};

  for (const [nombre, monto] of Object.entries(conceptos)) {
    excluidos[nombre] = Number(monto) || 0;
  }

  const total = Object.values(excluidos).reduce(
    (suma, monto) => suma + monto,
    0
  );

  return { items: excluidos, total };
}


// =====================================================
// BASE PARA PAGO DE VACACIONES
// =====================================================
// Se calcula de manera independiente de la base
// de indemnización.
//
// Para vacaciones se descuentan las asignaciones
// no consideradas para esta base.
// =====================================================

export function calcularBaseVacaciones(
  resultadosPDF
) {

  if (
    !Array.isArray(resultadosPDF) ||
    resultadosPDF.length !== 3
  ) {

    return null;
  }

  const sumaHaberesSinAsignaciones =
    resultadosPDF.reduce(
      (
        acumulado,
        resultado
      ) =>
        acumulado +
        (
          Number(
            resultado.totalHaberes
          ) || 0
        ) -
        (
          Number(
            resultado.totalAsignacionesNoFeriado
          ) || 0
        ) -
        (
          Number(
            resultado.totalGratificaciones
          ) || 0
        ) -
        obtenerConceptosNoFiniquitoExcluidosVacaciones(resultado).total,
      0
    );

  return Math.round(
    sumaHaberesSinAsignaciones / 3
  );
}


// =====================================================
// INDEMNIZACIÓN POR AÑOS
// =====================================================

export function calcularIndemnizacion(
  baseIndemnizacion,
  aniosTrabajados
) {

  // Redondea una sola vez, después de multiplicar el promedio exacto
  // por los años reconocidos de servicio.
  return Math.round(
    baseIndemnizacion * aniosTrabajados
  );
}


// =====================================================
// PAGO VACACIONES
// =====================================================

export function calcularPagoVacaciones(
  baseVacaciones,
  diasVacacionesCorridos
) {

  const valorDia =
    baseVacaciones / 30;

  return (
    valorDia *
    diasVacacionesCorridos
  );
}


// =====================================================
// PAGO AVISO PREVIO
// =====================================================

export function calcularPagoAviso(
  baseIndemnizacion
) {

  return baseIndemnizacion;
}


// =====================================================
// MONTO DÍAS TRABAJADOS
// =====================================================

export function calcularMontoDiasTrabajados(
  baseIndemnizacion,
  diasTrabajadosUltimoMes
) {

  return (
    baseIndemnizacion / 30
  ) *
  diasTrabajadosUltimoMes;
}


// =====================================================
// CÁLCULO COMPLETO DEL FINIQUITO
// =====================================================

export function calcularFiniquito(
  {
    fechaInicioContrato,
    fechaDesvinculacion,
    diasVacacionesPendientes,
    diasTrabajadosUltimoMes,
    resultadosPDF
  }
) {

  // -----------------------------------------------
  // 1. NORMALIZAR FECHAS
  // -----------------------------------------------
  // Las fechas ingresadas como YYYY-MM-DD pueden
  // llegar interpretadas como UTC.
  // Se reconstruyen usando sus componentes UTC.
  // -----------------------------------------------

  const fechaInicioContratoLocal =
    new Date(
      fechaInicioContrato.getUTCFullYear(),
      fechaInicioContrato.getUTCMonth(),
      fechaInicioContrato.getUTCDate()
    );

  const fechaDesvinculacionLocal =
    new Date(
      fechaDesvinculacion.getUTCFullYear(),
      fechaDesvinculacion.getUTCMonth(),
      fechaDesvinculacion.getUTCDate()
    );


  // -----------------------------------------------
  // 2. AÑOS DE SERVICIO
  // -----------------------------------------------

  const aniosTrabajados =
    calcularAniosDeServicio(
      fechaInicioContratoLocal,
      fechaDesvinculacionLocal
    );


  // -----------------------------------------------
  // 3. VACACIONES PROPORCIONALES
  // -----------------------------------------------

  const diasVacacionesProporcionales =
    calcularVacacionesProporcionales(
      fechaInicioContratoLocal,
      fechaDesvinculacionLocal
    );


  // -----------------------------------------------
  // 4. TOTAL DÍAS HÁBILES
  // -----------------------------------------------

  const totalDiasVacacionesHabiles =
    Number(
      diasVacacionesPendientes
    ) +
    Number(
      diasVacacionesProporcionales
    );


  // -----------------------------------------------
  // 5. FECHA INICIO VACACIONES
  // -----------------------------------------------

  const fechaInicioVacaciones =
    new Date(
      fechaDesvinculacionLocal.getTime()
    );

  fechaInicioVacaciones.setDate(
    fechaInicioVacaciones.getDate() + 1
  );


  // -----------------------------------------------
  // 6. DÍAS CORRIDOS
  // -----------------------------------------------

  // Los días pendientes y proporcionales forman un solo período
  // de descanso. Se proyecta la suma completa sobre el calendario
  // para no duplicar ni solapar fines de semana y feriados.
  const diasVacacionesCorridos =
    calcularDiasCorridosVacaciones(
      totalDiasVacacionesHabiles,
      fechaInicioVacaciones
    );

  // -----------------------------------------------
  // 7. BASE INDEMNIZACIÓN
  // -----------------------------------------------

  const baseIndemnizacionExacta =
    calcularBaseIndemnizacionExacta(resultadosPDF);

  const baseIndemnizacion =
    baseIndemnizacionExacta === null
      ? null
      : Math.round(baseIndemnizacionExacta);

  if (
    baseIndemnizacion === null
  ) {

    return null;
  }


  // -----------------------------------------------
  // 8. BASE VACACIONES
  // -----------------------------------------------

  const baseVacaciones =
    calcularBaseVacaciones(
      resultadosPDF
    );

  if (
    baseVacaciones === null
  ) {

    return null;
  }


  // -----------------------------------------------
  // 9. INDEMNIZACIÓN
  // -----------------------------------------------

  const indemnizacion =
    calcularIndemnizacion(
      baseIndemnizacionExacta,
      aniosTrabajados
    );


  // -----------------------------------------------
  // 10. PAGO VACACIONES
  // -----------------------------------------------

  const pagoVacaciones =
    calcularPagoVacaciones(
      baseVacaciones,
      diasVacacionesCorridos
    );


  // -----------------------------------------------
  // 11. AVISO PREVIO
  // -----------------------------------------------

  const pagoAviso =
    calcularPagoAviso(
      baseIndemnizacion
    );


  // -----------------------------------------------
  // 12. DÍAS TRABAJADOS ÚLTIMO MES
  // -----------------------------------------------

  const montoDiasTrabajadosUltimoMes =
    calcularMontoDiasTrabajados(
      baseIndemnizacion,
      diasTrabajadosUltimoMes
    );


  // -----------------------------------------------
  // 13. TOTAL FINIQUITO
  // -----------------------------------------------

  const totalFiniquito =
    indemnizacion +
    pagoVacaciones +
    pagoAviso +
    montoDiasTrabajadosUltimoMes;


  // -----------------------------------------------
  // 14. RESULTADO
  // -----------------------------------------------

  return {

    baseIndemnizacion,

    baseVacaciones,

    totalGratificacionesExcluidas:
      resultadosPDF.reduce(
        (total, resultado) =>
          total + (Number(resultado.totalGratificaciones) || 0),
        0
      ),

    totalAsignacionesExcluidasVacaciones:
      resultadosPDF.reduce(
        (total, resultado) =>
          total + (Number(resultado.totalAsignacionesNoFeriado) || 0),
        0
      ),

    totalConceptosNoFiniquitoExcluidosVacaciones:
      resultadosPDF.reduce(
        (total, resultado) => total + obtenerConceptosNoFiniquitoExcluidosVacaciones(resultado).total,
        0
      ),

    // Desglose trazable que alimenta el informe de la base de vacaciones.
    // Se mantiene separado del cálculo y del informe de indemnización.
    detalleBaseVacaciones: resultadosPDF.map((resultado, indice) => {
      const totalHaberes = Number(resultado.totalHaberes) || 0;
      const totalAsignaciones = Number(resultado.totalAsignacionesNoFeriado) || 0;
      const totalGratificaciones = Number(resultado.totalGratificaciones) || 0;
      const conceptosNoFiniquitoVacaciones = obtenerConceptosNoFiniquitoExcluidosVacaciones(resultado);
      const totalNoFiniquito = conceptosNoFiniquitoVacaciones.total;

      return {
        periodo: resultado.mes && resultado.anio
          ? `${resultado.mes} ${resultado.anio}`
          : `Liquidación ${indice + 1}`,
        totalHaberes,
        asignaciones: resultado.asignacionesNoFeriado || {},
        totalAsignaciones,
        gratificaciones: resultado.gratificaciones || {},
        totalGratificaciones,
        conceptosNoFiniquito: conceptosNoFiniquitoVacaciones.items,
        totalNoFiniquito,
        totalConsiderado: totalHaberes - totalAsignaciones - totalGratificaciones - totalNoFiniquito
      };
    }),

    aniosTrabajados,

    diasVacacionesPendientes,

    diasVacacionesProporcionales,

    totalDiasVacacionesHabiles,

    diasVacacionesCorridos,

    diasTrabajadosUltimoMes,

    indemnizacion,

    pagoVacaciones,

    pagoAviso,

    montoDiasTrabajadosUltimoMes,

    totalFiniquito
  };
}