window.MEC = window.MEC || {};
MEC.modules = MEC.modules || {};
MEC.modules.vacaciones = MEC.modules.vacaciones || {};

MEC.modules.vacaciones.calculos = (function () {
  const dates = MEC.shared.dates;

  function ordenarCronologicamente(lista) {
    return [...lista].sort((a, b) => {
      const pa = dates.parseMesAnio(a.mesAnio);
      const pb = dates.parseMesAnio(b.mesAnio);

      if (!pa || !pb) return 0;

      return pa.anio - pb.anio || pa.mesIndex - pb.mesIndex;
    });
  }

  function seleccionarLiquidacionesParaPromedio(datos, pdfSeleccionado) {
    const periodoEvaluado = dates.parseMesAnio(pdfSeleccionado.mesAnio);

    if (!periodoEvaluado) {
      return {
        error: true,
        mensaje: "Mes evaluado inválido."
      };
    }

    const candidatos = datos
      .filter((pdf) => pdf.nombre !== pdfSeleccionado.nombre)
      .filter((pdf) => pdf.dias >= 27)
      .map((pdf) => ({
        ...pdf,
        periodo: dates.parseMesAnio(pdf.mesAnio)
      }))
      .filter((pdf) => pdf.periodo)
      .filter((pdf) => {
        if (pdf.periodo.anio < periodoEvaluado.anio) return true;

        if (
          pdf.periodo.anio === periodoEvaluado.anio &&
          pdf.periodo.mesIndex < periodoEvaluado.mesIndex
        ) {
          return true;
        }

        return false;
      })
      .sort((a, b) => {
        return a.periodo.anio - b.periodo.anio ||
          a.periodo.mesIndex - b.periodo.mesIndex;
      });

    if (candidatos.length < 3) {
      return {
        error: true,
        mensaje: "No hay suficientes liquidaciones válidas para el cálculo."
      };
    }

    for (let i = candidatos.length - 1; i >= 2; i--) {
      const c1 = candidatos[i - 2];
      const c2 = candidatos[i - 1];
      const c3 = candidatos[i];

      const sonTresConsecutivos =
        dates.esMesConsecutivo(c1.mesAnio, c2.mesAnio) &&
        dates.esMesConsecutivo(c2.mesAnio, c3.mesAnio);

      if (!sonTresConsecutivos) {
        return {
          error: false,
          seleccion: [c1, c2, c3],
          advertencia: null
        };
      }
    }

    return {
      error: false,
      seleccion: candidatos.slice(-3),
      advertencia: "Se usaron 3 meses consecutivos porque no existía otra combinación disponible."
    };
  }

  function sumarItems(items) {
    if (!Array.isArray(items)) return 0;

    return items.reduce((total, item) => {
      return total + (Number(item.monto) || 0);
    }, 0);
  }

  function calcularVacaciones(datos, pdfSeleccionado, seleccionManual) {
    if (!pdfSeleccionado || !pdfSeleccionado.comisionVacaciones) {
      return {
        error: true,
        mensaje: "El PDF seleccionado no contiene COMISION VACACIONES."
      };
    }

    const seleccionResultado = seleccionManual
      ? {
          error: false,
          seleccion: seleccionManual,
          advertencia: null
        }
      : seleccionarLiquidacionesParaPromedio(datos, pdfSeleccionado);

    if (seleccionResultado.error) {
      return seleccionResultado;
    }

    const seleccion = seleccionResultado.seleccion;

    if (!seleccion || seleccion.length < 3) {
      return {
        error: true,
        mensaje: "No hay suficientes liquidaciones para calcular el promedio."
      };
    }

    const totalItems = seleccion.reduce((total, pdf) => {
      return total + sumarItems(pdf.items);
    }, 0);

    const promedioMensual = totalItems / 3;
    const promedioDiario = promedioMensual / 30;

    const diasVacaciones = pdfSeleccionado.comisionVacaciones.dias || 0;
    const montoPagado = pdfSeleccionado.comisionVacaciones.monto || 0;

    const comisionCalculada = promedioDiario * diasVacaciones;
    const diferencia = Math.round(comisionCalculada) - Math.round(montoPagado);

    return {
      error: false,
      pdfSeleccionado,
      seleccion,
      totalItems,
      promedioMensual,
      promedioDiario,
      diasVacaciones,
      comisionCalculada,
      montoPagado,
      diferencia,
      advertencia: seleccionResultado.advertencia
    };
  }

  function obtenerOpcionesConComisionVacaciones(datos) {
    const opciones = datos.filter((pdf) => pdf.comisionVacaciones);

    return ordenarCronologicamente(opciones);
  }

  function obtenerOpcionesValidas(datos) {
    const opciones = obtenerOpcionesConComisionVacaciones(datos);

    return opciones
      .map((pdf) => {
        const seleccion = seleccionarLiquidacionesParaPromedio(datos, pdf);

        return {
          pdf,
          valido: !seleccion.error,
          seleccion
        };
      })
      .filter((opcion) => opcion.valido);
  }

  return {
    ordenarCronologicamente,
    seleccionarLiquidacionesParaPromedio,
    sumarItems,
    calcularVacaciones,
    obtenerOpcionesConComisionVacaciones,
    obtenerOpcionesValidas
  };
})();
