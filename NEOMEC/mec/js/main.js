window.MEC = window.MEC || {};

document.addEventListener("DOMContentLoaded", function () {
  // Mantiene el encabezado y ordena alfabéticamente todas las herramientas
  // del menú laboral, sin modificar sus identificadores ni sus manejadores.
  const menuHerramientas = document.getElementById("menu-principal");
  if (menuHerramientas) {
    const collator = new Intl.Collator("es-CL", { sensitivity: "base", numeric: true });
    [...menuHerramientas.querySelectorAll(":scope > button")]
      .sort((a, b) => collator.compare(a.textContent.trim(), b.textContent.trim()))
      .forEach((boton) => menuHerramientas.appendChild(boton));
  }

  if (MEC.router && typeof MEC.router.mostrarPantalla === "function") {
    MEC.router.mostrarPantalla("menu-principal");
  }

  if (
    MEC.modules &&
    MEC.modules.vacaciones &&
    MEC.modules.vacaciones.controller &&
    typeof MEC.modules.vacaciones.controller.inicializar === "function"
  ) {
    MEC.modules.vacaciones.controller.inicializar();
  }

  if (
    MEC.modules &&
    MEC.modules.sobretiempo &&
    MEC.modules.sobretiempo.controller &&
    typeof MEC.modules.sobretiempo.controller.inicializar === "function"
  ) {
    MEC.modules.sobretiempo.controller.inicializar();
  }

  //console.log("MEC 1.1 inicializado correctamente.");//
});
