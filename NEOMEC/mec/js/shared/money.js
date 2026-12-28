window.MEC = window.MEC || {};
MEC.shared = MEC.shared || {};

MEC.shared.money = (function () {
  function procesarMonto(textoMonto) {
    if (textoMonto === null || textoMonto === undefined) return 0;

    const limpio = String(textoMonto)
      .trim()
      .replace(/[^\d.,-]/g, "")
      .replace(/\./g, "")
      .replace(",", ".");

    const numero = parseFloat(limpio);

    if (Number.isNaN(numero)) {
      return 0;
    }

    return numero;
  }

  function formatearMonto(valor) {
    const numero = Number(valor) || 0;

    return new Intl.NumberFormat("es-CL", {
      style: "currency",
      currency: "CLP",
      maximumFractionDigits: 0
    }).format(Math.round(numero));
  }

  function formatearCLP(valor) {
    if (valor === null || valor === undefined || isNaN(valor)) return "$0";
    return "$" + Math.round(valor).toLocaleString("es-CL");
  }

  return {
    procesarMonto,
    formatearMonto,
    formatearCLP
  };
})();
