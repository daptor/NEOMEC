window.MEC = window.MEC || {};
MEC.modules = MEC.modules || {};
MEC.modules.vacaciones = MEC.modules.vacaciones || {};

MEC.modules.vacaciones.parser = (function () {
  const text = MEC.shared.text;
  const money = MEC.shared.money;
  const dates = MEC.shared.dates;
  const constants = MEC.modules.vacaciones.constants;

  function obtenerDiasTrabajados(texto) {
    const regex = /SUELDO\s+BASE.*?\((\d+)\)/i;
    const resultado = String(texto || "").match(regex);

    return resultado ? parseInt(resultado[1], 10) : 0;
  }

  function obtenerComisionVacaciones(texto) {
    const regex = /COMISION\s+VACACIONES\s*\(?(\d+)\)?\s*\$?\s*([0-9.,]+)/i;
    const resultado = String(texto || "").match(regex);

    if (!resultado) {
      return null;
    }

    return {
      dias: parseInt(resultado[1], 10),
      monto: money.procesarMonto(resultado[2])
    };
  }

  function extraerItemsDePDF(textoPDF) {
    const items = [];
    let textoRestante = String(textoPDF || "");

    for (const concepto of constants.CONCEPTOS_ORDENADOS) {
      const conceptoRegex = text.escaparRegex(concepto);

      const regex = new RegExp(
        `(${conceptoRegex}(?:\\s*\\([0-9]+(?:[\\.,][0-9]+)?\\))?[^A-ZÁÉÍÓÚÑ]{0,35}?)([0-9]+(?:\\.[0-9]{3})*(?:,[0-9]+)?)`,
        "i"
      );

      const resultado = textoRestante.match(regex);

      if (resultado && resultado[2]) {
        const monto = money.procesarMonto(resultado[2]);

        if (monto > 0) {
          items.push({
            nombre: concepto,
            monto
          });

          textoRestante = textoRestante.replace(
            resultado[0],
            " ".repeat(resultado[0].length)
          );
        }
      }
    }

    const deduplicados = [];
    const vistos = new Set();

    for (const item of items) {
      if (!vistos.has(item.nombre)) {
        deduplicados.push(item);
        vistos.add(item.nombre);
      }
    }

    return deduplicados;
  }

  async function parsearArchivoVacaciones(archivo) {
    const textoPDF = await MEC.shared.pdfService.extraerTextoDePDF(archivo);

    const dias = obtenerDiasTrabajados(textoPDF);
    const mesAnio = dates.obtenerMesYAnio(textoPDF);
    const comisionVacaciones = obtenerComisionVacaciones(textoPDF);
    const items = extraerItemsDePDF(textoPDF);

    return {
      nombre: archivo.name,
      texto: textoPDF,
      dias,
      mesAnio,
      comisionVacaciones,
      items
    };
  }

  async function parsearArchivosVacaciones(archivos) {
    const datos = [];

    for (const archivo of archivos) {
      const dato = await parsearArchivoVacaciones(archivo);
      datos.push(dato);
    }

    return datos;
  }

  return {
    obtenerDiasTrabajados,
    obtenerComisionVacaciones,
    extraerItemsDePDF,
    parsearArchivoVacaciones,
    parsearArchivosVacaciones
  };
})();
