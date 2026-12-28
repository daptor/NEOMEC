// MEC 1.1 — Cálculos Demanda HRA
// Migrado desde MEC 1.0 sin cambiar las fórmulas funcionales.

  function calcularValorHoraMensualMEC(sueldoMensual, jornadaHorasSemana) {
    if (!sueldoMensual || sueldoMensual <= 0) return null;
    if (!jornadaHorasSemana || jornadaHorasSemana <= 0) return null;

    return (sueldoMensual / 30) * (28 / (Number(jornadaHorasSemana) * 4));
  }

  function calcularValorHoraHRA(sueldoConvenido, horasHRA) {
    if (!sueldoConvenido || sueldoConvenido <= 0) return null;
    if (!horasHRA || horasHRA <= 0) return null;

    return sueldoConvenido / horasHRA;
  }

  function calcularValorHoraBaseDemanda(params) {
    const { tipoSueldoBase, sc, horasBaseDetectadas, jornada } = params;

    if (tipoSueldoBase === "part-time-hra") {
      const valorHoraBase = calcularValorHoraHRA(sc, horasBaseDetectadas);

      return {
        valorHoraBase,
        metodoCalculo: "part-time-hra",
        descripcionMetodo:
          "Part-time HRA: valorHoraBase = SC / horas HRA detectadas en el PDF.",
        warning:
          valorHoraBase == null
            ? "No se pudo calcular valor hora HRA porque no se detectaron horas HRA válidas."
            : "",
      };
    }

    if (tipoSueldoBase === "mensual") {
      const valorHoraBase = calcularValorHoraMensualMEC(sc, jornada);

      return {
        valorHoraBase,
        metodoCalculo: "mensual-mec",
        descripcionMetodo:
          "Sueldo mensual: valorHoraBase = (SC / 30) × (28 / (jornada × 4)).",
        warning:
          valorHoraBase == null
            ? "No se pudo calcular valor hora mensual porque no se detectó jornada semanal válida."
            : "",
      };
    }

    return {
      valorHoraBase: null,
      metodoCalculo: "no-detectado",
      descripcionMetodo:
        "No se pudo determinar método de cálculo porque no se detectó sueldo base válido.",
      warning:
        "No se detectó sueldo base válido. No es posible calcular valor hora.",
    };
  }

  function calcularValorHoraEmpresaMEC(baseEmpresa, tipoBase, horasBaseDetectadas, jornadaHorasSemana) {
    /*
      Usa la base que aparentemente usó la empresa, sin bonos pactados normalizados.

      Para HRA:
      valorHoraEmpresa = sueldoBaseDetectado / horasHRA

      Para mensual:
      valorHoraEmpresa = (sueldoBaseDetectado / 30) × (28 / (jornada × 4))
    */

    if (!baseEmpresa || baseEmpresa <= 0) return null;

    if (tipoBase === "part-time-hra") {
      if (!horasBaseDetectadas || horasBaseDetectadas <= 0) return null;
      return baseEmpresa / horasBaseDetectadas;
    }

    if (tipoBase === "mensual") {
      if (!jornadaHorasSemana || jornadaHorasSemana <= 0) return null;
      return (baseEmpresa / 30) * (28 / (Number(jornadaHorasSemana) * 4));
    }

    return null;
  }

  function estimarHorasDesdeMonto(pagado, valorHoraEmpresaItem) {
    /*
      Reconstrucción correcta de horas implícitas:

      Si el PDF no informa horas, pero sí informa monto pagado, las horas se
      reconstruyen dividiendo el monto pagado por el valor hora empresa sin bonos
      correspondiente al mismo ítem.

      Fórmula:
      horasImplícitas = montoPagadoEmpresa / valorHoraEmpresaSinBonosDelItem

      Importante:
      valorHoraEmpresaItem ya debe venir con el factor del ítem incorporado.
      Por eso esta función NO recibe ni aplica factor adicional.
    */

    if (!pagado || pagado <= 0) return null;
    if (!valorHoraEmpresaItem || valorHoraEmpresaItem <= 0) return null;

    const horas = pagado / valorHoraEmpresaItem;

    return Number.isFinite(horas) && horas > 0 ? horas : null;
  }

  function construirValoresHoraEmpresaItems(valorHoraEmpresa) {
    /*
      Valores hora empresa sin bonos por ítem.

      Estos valores se usan como divisor para reconstruir horas implícitas
      desde el monto pagado por la empresa.

      Cada valor ya incluye el factor propio del ítem.

      Factores aplicados:
      - HORAS EXTRAS 50%: valor hora × 1.5
      - HORAS EXTRAS DOMINGO: valor hora × 1.3 × 1.5
      - HORAS RECARGO DOMINGO: valor hora × 0.3
      - RECARGO 50% FESTIVO: valor hora × 1.5
    */

    if (!valorHoraEmpresa || valorHoraEmpresa <= 0) {
      return {
        horasExtras50: null,
        horasExtrasDomingo: null,
        recargoDomingo: null,
        recargoFestivo: null,
      };
    }

    return {
      horasExtras50: valorHoraEmpresa * 1.5,
      horasExtrasDomingo: valorHoraEmpresa * 1.3 * 1.5,
      recargoDomingo: valorHoraEmpresa * 0.3,
      recargoFestivo: valorHoraEmpresa * 1.5,
    };
  }

  function construirValoresHoraCorrectosItems(valorHoraBase) {
    /*
      Valores hora corregidos con Sueldo Convenido por ítem.

      Estos valores se usan para calcular el monto correcto luego de tener
      horas detectadas o reconstruidas.

      Fórmula:
      montoCorrecto = horasUsadas × valorHoraCorrectoConBonosDelItem

      Factores aplicados:
      - HORAS EXTRAS 50%: valor hora × 1.5
      - HORAS EXTRAS DOMINGO: valor hora × 1.3 × 1.5
      - HORAS RECARGO DOMINGO: valor hora × 0.3
      - RECARGO 50% FESTIVO: valor hora × 1.5
    */

    if (!valorHoraBase || valorHoraBase <= 0) {
      return {
        horasExtras50: null,
        horasExtrasDomingo: null,
        recargoDomingo: null,
        recargoFestivo: null,
      };
    }

    return {
      horasExtras50: valorHoraBase * 1.5,
      horasExtrasDomingo: valorHoraBase * 1.3 * 1.5,
      recargoDomingo: valorHoraBase * 0.3,
      recargoFestivo: valorHoraBase * 1.5,
    };
  }

  function construirHorasEstimadas(st, valoresHoraEmpresaItems) {
    /*
      Si el PDF trae horas, no se reconstruyen.
      Si el PDF no trae horas, pero sí trae monto pagado, se reconstruyen así:

      horasImplícitas =
      montoPagadoEmpresa / valorHoraEmpresaSinBonosDelItem
    */

    valoresHoraEmpresaItems = valoresHoraEmpresaItems || {};

    return {
      horasExtras50:
        st.horasExtras50 == null && st.pagadoHorasExtras50 > 0
          ? estimarHorasDesdeMonto(
              st.pagadoHorasExtras50,
              valoresHoraEmpresaItems.horasExtras50
            )
          : null,

      horasExtrasDomingo:
        st.horasExtrasDomingo == null && st.pagadoHorasExtrasDomingo > 0
          ? estimarHorasDesdeMonto(
              st.pagadoHorasExtrasDomingo,
              valoresHoraEmpresaItems.horasExtrasDomingo
            )
          : null,

      horasRecargoDomingo:
        st.horasRecargoDomingo == null && st.pagadoRecargoDomingo > 0
          ? estimarHorasDesdeMonto(
              st.pagadoRecargoDomingo,
              valoresHoraEmpresaItems.recargoDomingo
            )
          : null,

      horasRecargoFestivo:
        st.horasRecargoFestivo == null && st.pagadoRecargoFestivo > 0
          ? estimarHorasDesdeMonto(
              st.pagadoRecargoFestivo,
              valoresHoraEmpresaItems.recargoFestivo
            )
          : null,
    };
  }

  function calcularEsperados(st, valoresHoraCorrectosItems, horasEstimadas) {
    /*
      Cálculo correcto del esperado:

      1. Si el PDF informa horas, se usan esas horas.
      2. Si el PDF no informa horas, se usan las horas implícitas reconstruidas.
      3. El monto correcto se calcula con el valor hora corregido con SC del ítem.

      Fórmula:
      esperadoConSC = horasUsadas × valorHoraCorrectoConBonosDelItem
    */

    horasEstimadas = horasEstimadas || {};
    valoresHoraCorrectosItems = valoresHoraCorrectosItems || {};

    const horasExtras50Usadas =
      st.horasExtras50 != null ? st.horasExtras50 : horasEstimadas.horasExtras50;

    const horasExtrasDomingoUsadas =
      st.horasExtrasDomingo != null
        ? st.horasExtrasDomingo
        : horasEstimadas.horasExtrasDomingo;

    const horasRecargoDomingoUsadas =
      st.horasRecargoDomingo != null
        ? st.horasRecargoDomingo
        : horasEstimadas.horasRecargoDomingo;

    const horasRecargoFestivoUsadas =
      st.horasRecargoFestivo != null
        ? st.horasRecargoFestivo
        : horasEstimadas.horasRecargoFestivo;

    return {
      horasExtras50:
        valoresHoraCorrectosItems.horasExtras50 != null &&
        horasExtras50Usadas != null
          ? valoresHoraCorrectosItems.horasExtras50 * horasExtras50Usadas
          : null,

      horasExtrasDomingo:
        valoresHoraCorrectosItems.horasExtrasDomingo != null &&
        horasExtrasDomingoUsadas != null
          ? valoresHoraCorrectosItems.horasExtrasDomingo *
            horasExtrasDomingoUsadas
          : null,

      recargoDomingo:
        valoresHoraCorrectosItems.recargoDomingo != null &&
        horasRecargoDomingoUsadas != null
          ? valoresHoraCorrectosItems.recargoDomingo *
            horasRecargoDomingoUsadas
          : null,

      recargoFestivo:
        valoresHoraCorrectosItems.recargoFestivo != null &&
        horasRecargoFestivoUsadas != null
          ? valoresHoraCorrectosItems.recargoFestivo *
            horasRecargoFestivoUsadas
          : null,

      horasUsadas: {
        horasExtras50: horasExtras50Usadas,
        horasExtrasDomingo: horasExtrasDomingoUsadas,
        horasRecargoDomingo: horasRecargoDomingoUsadas,
        horasRecargoFestivo: horasRecargoFestivoUsadas,
      },

      horasSonEstimadas: {
        horasExtras50:
          st.horasExtras50 == null && horasEstimadas.horasExtras50 != null,
        horasExtrasDomingo:
          st.horasExtrasDomingo == null &&
          horasEstimadas.horasExtrasDomingo != null,
        horasRecargoDomingo:
          st.horasRecargoDomingo == null &&
          horasEstimadas.horasRecargoDomingo != null,
        horasRecargoFestivo:
          st.horasRecargoFestivo == null &&
          horasEstimadas.horasRecargoFestivo != null,
      },

      valoresHoraCorrectosItems,
    };
  }

  function calcularDiferencias(st, esperado) {
    return {
      horasExtras50:
        esperado.horasExtras50 != null
          ? esperado.horasExtras50 - st.pagadoHorasExtras50
          : null,

      horasExtrasDomingo:
        esperado.horasExtrasDomingo != null
          ? esperado.horasExtrasDomingo - st.pagadoHorasExtrasDomingo
          : null,

      recargoDomingo:
        esperado.recargoDomingo != null
          ? esperado.recargoDomingo - st.pagadoRecargoDomingo
          : null,

      recargoFestivo:
        esperado.recargoFestivo != null
          ? esperado.recargoFestivo - st.pagadoRecargoFestivo
          : null,
    };
  }

    function calcularTotalesDemandaHRA(st, esperado, difs) {
    const totalPagadoEmpresa =
      (st.horasExtras50Encontrado ? st.pagadoHorasExtras50 || 0 : 0) +
      (st.horasExtrasDomingoEncontrado ? st.pagadoHorasExtrasDomingo || 0 : 0) +
      (st.recargoDomingoEncontrado ? st.pagadoRecargoDomingo || 0 : 0) +
      (st.recargoFestivoEncontrado ? st.pagadoRecargoFestivo || 0 : 0);

    const totalEsperadoSC =
      (esperado.horasExtras50 != null ? esperado.horasExtras50 : 0) +
      (esperado.horasExtrasDomingo != null ? esperado.horasExtrasDomingo : 0) +
      (esperado.recargoDomingo != null ? esperado.recargoDomingo : 0) +
      (esperado.recargoFestivo != null ? esperado.recargoFestivo : 0);

    const totalDiferenciaAdeudada =
      (difs.horasExtras50 != null ? difs.horasExtras50 : 0) +
      (difs.horasExtrasDomingo != null ? difs.horasExtrasDomingo : 0) +
      (difs.recargoDomingo != null ? difs.recargoDomingo : 0) +
      (difs.recargoFestivo != null ? difs.recargoFestivo : 0);

    return {
      totalPagadoEmpresa,
      totalEsperadoSC,
      totalDiferenciaAdeudada,
    };
  }function construirDataReporte(params) {
  const {
    identificacion,

    jornada,

    tipoSueldoBase,
    glosaSueldoBase,

    sueldoBaseDetectado,
    sueldoBaseNormalizado,
    sueldoBaseFueNormalizado,
    advertenciaSueldoBase,

    horasBaseDetectadas,
    diasBaseDetectados,

    baut,
    bpaut,
    bautNorm,
    bpautNorm,
    ambosCero,
    requiereBonosManual,
    bonosProporcionalesPorLiquidacionParcial,
    advertenciaBonos,

    sc,
    st,
  } = params;

  const calc = calcularValorHoraBaseDemanda({
    tipoSueldoBase,
    sc,
    horasBaseDetectadas,
    jornada,
  });

  const valorHoraBase = calc.valorHoraBase;

  /*
    CORRECCIÓN:
    Para liquidaciones mensuales con menos de 30 días pagados,
    el valor hora empresa debe reconstruirse usando sueldo base normalizado a 30 días.

    Si se usa el sueldo proporcional del PDF, las horas implícitas quedan artificialmente infladas.
  */
  const baseEmpresaSinBonosParaValorHora =
    tipoSueldoBase === "mensual" && sueldoBaseFueNormalizado
      ? sueldoBaseNormalizado || sueldoBaseDetectado || 0
      : sueldoBaseDetectado || sueldoBaseNormalizado || 0;

  const valorHoraEmpresa = calcularValorHoraEmpresaMEC(
    baseEmpresaSinBonosParaValorHora,
    tipoSueldoBase,
    horasBaseDetectadas,
    jornada
  );

  /*
    Estos objetos son obligatorios en la versión nueva del cálculo.
    Antes el código pasaba valorHoraEmpresa y valorHoraBase como números simples,
    pero las funciones actuales esperan valores hora por ítem.
  */
  const valoresHoraEmpresaItems =
    construirValoresHoraEmpresaItems(valorHoraEmpresa);

  const valoresHoraCorrectosItems =
    construirValoresHoraCorrectosItems(valorHoraBase);

  const horasEstimadas = construirHorasEstimadas(
    st,
    valoresHoraEmpresaItems
  );

  const esperado = calcularEsperados(
    st,
    valoresHoraCorrectosItems,
    horasEstimadas
  );

  const difs = calcularDiferencias(st, esperado);
  const totales = calcularTotalesDemandaHRA(st, esperado, difs);

  return {
    identificacion,

    jornada,

    tipoSueldoBase,
    glosaSueldoBase,

    sueldoBaseDetectado,
    sueldoBaseNormalizado,
    sueldoBaseFueNormalizado,
    advertenciaSueldoBase,

    horasBaseDetectadas,
    diasBaseDetectados,

    baut,
    bpaut,
    bautNorm,
    bpautNorm,
    ambosCero,
    requiereBonosManual,
    bonosProporcionalesPorLiquidacionParcial,
    advertenciaBonos,

    sc,

    baseEmpresaSinBonosParaValorHora,

    valorHoraBase,
    valorHoraEmpresa,

    valoresHoraEmpresaItems,
    valoresHoraCorrectosItems,

    metodoCalculo: calc.metodoCalculo,
    descripcionMetodo: calc.descripcionMetodo,
    warningCalculo: calc.warning,

    horasEstimadas,
    st,
    esperado,
    difs,
    totales,
  };
}
export {
  calcularValorHoraBaseDemanda,
  calcularTotalesDemandaHRA,
  construirDataReporte
};
