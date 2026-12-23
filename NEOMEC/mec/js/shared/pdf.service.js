window.MEC = window.MEC || {};
MEC.shared = MEC.shared || {};

MEC.shared.pdfService = (function () {
  async function extraerTextoDePDF(archivo) {
    if (!archivo) {
      throw new Error("No se recibió archivo PDF.");
    }

    if (!window.pdfjsLib) {
      throw new Error("PDF.js no está cargado.");
    }

    const pdfData = await archivo.arrayBuffer();

    const pdf = await pdfjsLib.getDocument({
      data: pdfData
    }).promise;

    let textoCompleto = "";

    for (let i = 1; i <= pdf.numPages; i++) {
      const pagina = await pdf.getPage(i);
      const contenido = await pagina.getTextContent();

      contenido.items.forEach((item) => {
        textoCompleto += item.str + " ";
      });
    }

    return MEC.shared.text.normalizarTexto(textoCompleto);
  }

  async function extraerTextosDePDFs(archivos) {
    const resultados = [];

    for (const archivo of archivos) {
      const texto = await extraerTextoDePDF(archivo);

      resultados.push({
        nombre: archivo.name,
        texto
      });
    }

    return resultados;
  }

  return {
    extraerTextoDePDF,
    extraerTextosDePDFs
  };
})();
