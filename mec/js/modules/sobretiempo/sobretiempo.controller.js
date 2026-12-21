window.MEC = window.MEC || {};
MEC.modules = MEC.modules || {};
MEC.modules.sobretiempo = MEC.modules.sobretiempo || {};

MEC.modules.sobretiempo.controller = (function () {
  const calculos = MEC.modules.sobretiempo.calculos;
  const ui = MEC.modules.sobretiempo.ui;

  function calcular() {
    const datos = ui.obtenerDatosFormulario();
    const resultado = calculos.calcularDesdeDatos(datos);
    ui.renderResultado(resultado);
    return resultado;
  }

  function refrescar() {
    ui.refrescarVista();
  }

  function inicializar() {
    const btnCalcular = document.getElementById("calcularSobretiempoBtn");
    const btnRefrescar = document.getElementById("refrescarSobretiempoBtn");

    if (btnCalcular) {
      btnCalcular.addEventListener("click", calcular);
    }

    if (btnRefrescar) {
      btnRefrescar.addEventListener("click", refrescar);
    }
  }

  return {
    inicializar,
    calcular,
    refrescar
  };
})();
