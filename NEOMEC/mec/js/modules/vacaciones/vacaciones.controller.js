window.MEC = window.MEC || {};
MEC.modules = MEC.modules || {};
MEC.modules.vacaciones = MEC.modules.vacaciones || {};

MEC.modules.vacaciones.controller = (function () {
  const parser = MEC.modules.vacaciones.parser;
  const calculos = MEC.modules.vacaciones.calculos;
  const ui = MEC.modules.vacaciones.ui;

  let datosCache = [];

  function mostrarErrorVacaciones(mensaje) {
    window.ultimoResultadoVacaciones = { error: true, mensaje: String(mensaje || "No se pudo calcular vacaciones.") };
    ui.mostrarError(window.ultimoResultadoVacaciones.mensaje);
  }

  function obtenerArchivosSeleccionados() {
    const input = document.getElementById("vacacionInput");

    if (!input || !input.files) {
      return [];
    }

    return Array.from(input.files);
  }

  function validarArchivos(archivos) {
    if (!archivos || archivos.length === 0) {
      return {
        valido: false,
        mensaje: "Debes subir archivos PDF."
      };
    }

    if (archivos.length < 4 || archivos.length > 7) {
      return {
        valido: false,
        mensaje: "Debes subir entre 4 y 7 archivos en total: 1 PDF de vacaciones + 3 a 6 liquidaciones."
      };
    }

    const noPdf = archivos.find((archivo) => {
      return archivo.type && archivo.type !== "application/pdf";
    });

    if (noPdf) {
      return {
        valido: false,
        mensaje: `El archivo "${noPdf.name}" no parece ser PDF.`
      };
    }

    return {
      valido: true,
      mensaje: ""
    };
  }

  async function calcularDesdeArchivos() {
    try {
      ui.limpiarResultado();
      window.ultimoResultadoVacaciones = null;

      const archivos = obtenerArchivosSeleccionados();
      const validacion = validarArchivos(archivos);

      if (!validacion.valido) {
        mostrarErrorVacaciones(validacion.mensaje);
        return;
      }

      ui.mostrarCargando();

      datosCache = await parser.parsearArchivosVacaciones(archivos);

      const opcionesConComision =
        calculos.obtenerOpcionesConComisionVacaciones(datosCache);

      if (opcionesConComision.length === 0) {
        mostrarErrorVacaciones('No se encontraron PDFs con "COMISION VACACIONES".');
        return;
      }

      const opcionesValidas = calculos.obtenerOpcionesValidas(datosCache);

      if (opcionesValidas.length === 0) {
        mostrarErrorVacaciones(
          'No hay PDFs con "COMISION VACACIONES" que cumplan las reglas para el cálculo.'
        );
        return;
      }

      if (opcionesValidas.length === 1) {
        const autorizacionPlan = await MEC.planes.consumir("calculos_vacaciones");
        if (!autorizacionPlan.permitido) return;
        const opcion = opcionesValidas[0];

        const resultado = calculos.calcularVacaciones(
          datosCache,
          opcion.pdf,
          opcion.seleccion.seleccion
        );

        window.ultimoResultadoVacaciones = resultado;
        ui.mostrarResultadoCalculo(resultado);
        return;
      }

      ui.mostrarSelectorPeriodo(opcionesValidas, async (opcionSeleccionada) => {
        const autorizacionPlan = await MEC.planes.consumir("calculos_vacaciones");
        if (!autorizacionPlan.permitido) return;
        const resultado = calculos.calcularVacaciones(
          datosCache,
          opcionSeleccionada.pdf,
          opcionSeleccionada.seleccion.seleccion
        );

        window.ultimoResultadoVacaciones = resultado;
        ui.mostrarResultadoCalculo(resultado);
      });

    } catch (error) {
      console.error("Error en cálculo de vacaciones:", error);
      mostrarErrorVacaciones("Ocurrió un error procesando los PDFs. Revisa la consola.");
    }
  }

  function refrescar() {
    const input = document.getElementById("vacacionInput");

    if (input) {
      input.value = "";
    }

    datosCache = [];
    window.ultimoResultadoVacaciones = null;
    ui.limpiarResultado();
  }

  function inicializar() {
    const btnCalcular = document.getElementById("calcularVacacionesBtn");
    const btnRefrescar = document.getElementById("refrescarBtnVacaciones");

    if (btnCalcular) {
      btnCalcular.addEventListener("click", calcularDesdeArchivos);
    }

    if (btnRefrescar) {
      btnRefrescar.addEventListener("click", refrescar);
    }

    //console.log("Módulo Vacaciones inicializado.");//
  }

  return {
    inicializar,
    calcularDesdeArchivos,
    refrescar
  };
})();
