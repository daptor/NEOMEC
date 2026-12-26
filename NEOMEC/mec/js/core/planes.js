window.MEC = window.MEC || {};
MEC.planes = (function () {
  async function consumir(metrica, cantidad = 1) {
    try {
      if (!window.parent || window.parent === window || typeof window.parent.neomecConsumirCupo !== 'function') {
        return { permitido: false, motivo: 'No fue posible verificar el plan de NEOMEC. Abre las herramientas desde tu cuenta.' };
      }
      const resultado = await window.parent.neomecConsumirCupo(metrica, cantidad);
      if (!resultado || resultado.permitido !== true) {
        alert((resultado && resultado.motivo) || 'Tu plan no permite realizar esta operación.');
        return { permitido: false, motivo: (resultado && resultado.motivo) || 'Acceso no autorizado.' };
      }
      return resultado;
    } catch (error) {
      console.error('NEOMEC · validación de plan', error);
      alert('No fue posible verificar tu plan. La operación no se realizará.');
      return { permitido: false, motivo: error && error.message ? error.message : 'Error al verificar el plan.' };
    }
  }
  return { consumir };
})();
