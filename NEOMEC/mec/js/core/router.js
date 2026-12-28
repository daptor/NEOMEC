window.MEC = window.MEC || {};

MEC.router = (function () {
  function mostrarPantalla(idPantalla) {
    // Volver al menú deja las herramientas laborales limpias, reutilizando
    // exactamente los manejadores existentes de sus botones Borrar.
    if (idPantalla === "menu-principal") {
      ["refrescarBtnLiquidacion", "refrescarBtnVacaciones", "refrescarFiniquito", "refrescarSobretiempoBtn"].forEach((id) => {
        const botonBorrar = document.getElementById(id);
        if (botonBorrar) botonBorrar.click();
      });
    }
    const pantallas = document.querySelectorAll(".pantalla");

    pantallas.forEach((pantalla) => {
      pantalla.classList.remove("pantalla-activa");
      pantalla.style.display = "none";
    });

    const pantallaSeleccionada = document.getElementById(idPantalla);

    if (!pantallaSeleccionada) {
      console.warn("No existe la pantalla:", idPantalla);
      return;
    }

    pantallaSeleccionada.classList.add("pantalla-activa");
    pantallaSeleccionada.style.display = "block";
    // Comunica a NEOMEC si la persona está en el menú o dentro de una herramienta.
    // Así el mismo botón superior cambia de función sin alterar el encabezado.
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: "neomec:mec-screen", screen: idPantalla }, window.location.origin);
      }
    } catch (_) {}
  }

  return {
    mostrarPantalla
  };
})();
