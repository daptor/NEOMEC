window.MEC = window.MEC || {};
MEC.modules = MEC.modules || {};
MEC.modules.sobretiempo = MEC.modules.sobretiempo || {};

MEC.modules.sobretiempo.calculos = (function () {
  const constants = MEC.modules.sobretiempo.constants;
  const money = MEC.shared.money;

  function n(valor) {
    const numero = Number(valor);
    return Number.isFinite(numero) ? numero : 0;
  }

  function obtenerFactorPorJornada(jornada) {
    return constants.LISTA_HORA_EXTRA.find((item) => item.horas === String(jornada)) || null;
  }

  function calcularDesdeDatos(datos) {
    const sueldoTexto = String(datos?.sueldoBase ?? "").trim();
    const valorHoraTexto = String(datos?.valorHoraIngresado ?? "").trim();
    const jornada = String(datos?.jornada ?? "").trim();

    const sueldo = n(datos?.sueldoBase);
    const valorHoraIngresado = n(datos?.valorHoraIngresado);

    const horasExtras = n(datos?.horasExtras);
    const horasRecargoDomingo = n(datos?.horasRecargoDomingo);
    const horasExtrasDomingo = n(datos?.horasExtrasDomingo);

    const usarValorHoraIngresado =
      valorHoraTexto !== "" &&
      valorHoraIngresado > 0;

    const usarSueldoYJornada =
      sueldoTexto !== "" &&
      sueldo > 0 &&
      jornada !== "";

    if (!usarValorHoraIngresado && !usarSueldoYJornada) {
      return {
        ok: false,
        mensaje: "Por favor, ingrese un valor por hora o un sueldo válido con jornada."
      };
    }

    let valorHoraBase = 0;
    let factor = 0;
    let valorHorasExtras = 0;

    if (usarValorHoraIngresado) {
      valorHoraBase = valorHoraIngresado;
      factor = 1;
      valorHorasExtras = valorHoraBase * 1.5 * horasExtras;
    } else {
      const factorObj = obtenerFactorPorJornada(jornada);

      if (!factorObj) {
        return {
          ok: false,
          mensaje: "No se encontró el factor de horas extras para esta jornada."
        };
      }

      valorHoraBase = (sueldo / 30) * (28 / (parseInt(jornada, 10) * 4));
      factor = n(factorObj.factor);
      valorHorasExtras = sueldo * factor * horasExtras;
    }

    const valorRecargoDomingo =
      valorHoraBase * 0.30 * horasRecargoDomingo;

    const valorHorasExtrasDomingo =
      valorHoraBase * 1.30 * 1.50 * horasExtrasDomingo;

    return {
      ok: true,
      modo: usarValorHoraIngresado ? "valor-hora" : "sueldo-jornada",
      factor,
      valorHoraBase,
      valorHorasExtras,
      valorRecargoDomingo,
      valorHorasExtrasDomingo,
      formateado: {
        factor: Number(factor).toFixed(7),
        valorHoraBase: money.formatearCLP(valorHoraBase),
        valorHorasExtras: money.formatearCLP(valorHorasExtras),
        valorRecargoDomingo: money.formatearCLP(valorRecargoDomingo),
        valorHorasExtrasDomingo: money.formatearCLP(valorHorasExtrasDomingo)
      }
    };
  }

  return {
    calcularDesdeDatos,
    obtenerFactorPorJornada
  };
})();
