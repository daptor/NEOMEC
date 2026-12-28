window.MEC = window.MEC || {};
MEC.modules = MEC.modules || {};
MEC.modules.sobretiempo = MEC.modules.sobretiempo || {};

MEC.modules.sobretiempo.controller = (function () {
  const calculos = MEC.modules.sobretiempo.calculos;
  const ui = MEC.modules.sobretiempo.ui;

  async function calcular() {
    const datos = ui.obtenerDatosFormulario();
    const resultado = calculos.calcularDesdeDatos(datos);
    if (!resultado || resultado.ok === false) {
      ui.renderResultado(resultado);
      return resultado;
    }
    const autorizacionPlan = await MEC.planes.consumir("calculos_horas_extraordinarias");
    if (!autorizacionPlan.permitido) return null;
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
