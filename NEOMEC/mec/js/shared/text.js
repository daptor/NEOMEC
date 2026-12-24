window.MEC = window.MEC || {};
MEC.shared = MEC.shared || {};

MEC.shared.text = (function () {
  function normalizarTexto(texto) {
    if (!texto) return "";

    return String(texto)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .toUpperCase();
  }

  function escaparRegex(texto) {
    return String(texto).replace(/([.+*?^${}()|[\]\/\\])/g, "\\$1");
  }

  function limpiarEspacios(texto) {
    if (!texto) return "";
    return String(texto).replace(/\s+/g, " ").trim();
  }

  return {
    normalizarTexto,
    escaparRegex,
    limpiarEspacios
  };
})();
