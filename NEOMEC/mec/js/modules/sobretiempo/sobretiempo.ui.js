window.MEC = window.MEC || {};
MEC.modules = MEC.modules || {};
MEC.modules.sobretiempo = MEC.modules.sobretiempo || {};

MEC.modules.sobretiempo.ui = (function () {

function setText(id, valor) {
const el = document.getElementById(id);


if (el) {
  el.textContent = valor;
}

}

// ============================================================
// UTILIDADES DE VISIBILIDAD
// ============================================================

function mostrar(id) {
const el = document.getElementById(id);


if (el) {
  el.hidden = false;
}
}

function ocultar(id) {
const el = document.getElementById(id);


if (el) {
  el.hidden = true;
}
}

// ============================================================
// OBTENER DATOS
// ============================================================

function obtenerDatosFormulario() {

return {
  valorHoraIngresado:
    document.getElementById("horas-valorHoraIngresado")?.value || "",

  sueldoBase:
    document.getElementById("horas-sueldoBase")?.value || "",

  jornada:
    document.getElementById("horas-jornada")?.value || "",

  horasExtras:
    document.getElementById("horas-horasExtras")?.value || "",

  horasRecargoDomingo:
    document.getElementById("horas-horasRecargoDomingo")?.value || "",

  horasExtrasDomingo:
    document.getElementById("horas-horasExtrasDomingo")?.value || ""
};
}

// ============================================================
// OCULTAR RESULTADO
// ============================================================

function ocultarResultado() {
ocultar("horas-resultado");
}

// ============================================================
// MOSTRAR RESULTADO
// ============================================================

function mostrarResultado() {
mostrar("horas-resultado");
}

// ============================================================
// CAMBIO A MODO VALOR HORA
// ============================================================

function activarModoValorHora() {

const valorHora =
  document.getElementById("horas-valorHoraIngresado");

const sueldo =
  document.getElementById("horas-sueldoBase");

const jornada =
  document.getElementById("horas-jornada");


if (!valorHora || !sueldo || !jornada) {
  return;
}

// Si existe un valor ingresado, este pasa a ser
// la modalidad activa.
if (String(valorHora.value).trim() !== "") {

  // Limpiar la otra modalidad.
  sueldo.value = "";
  jornada.value = "";

  // Ocultar completamente la opción sueldo.
  ocultar("horas-opcion-sueldo");

  // Ocultar jornada.
  ocultar("horas-jornada-bloque");

  // Mostrar cantidades de horas.
  mostrar("horas-cantidades-bloque");

  // Ocultar resultado anterior.
  ocultarResultado();
}
}

// ============================================================
// CAMBIO A MODO SUELDO + JORNADA
// ============================================================

function activarModoSueldo() {

const valorHora =
  document.getElementById("horas-valorHoraIngresado");

const sueldo =
  document.getElementById("horas-sueldoBase");


if (!valorHora || !sueldo) {
  return;
}

// Si existe un sueldo ingresado, esta pasa a ser
// la modalidad activa.
if (String(sueldo.value).trim() !== "") {

  // Limpiar la otra modalidad.
  valorHora.value = "";

  // Ocultar completamente la opción valor hora.
  ocultar("horas-opcion-valorHora");

  // Mostrar jornada.
  mostrar("horas-jornada-bloque");

  // Todavía no mostramos las cantidades hasta
  // que exista una jornada seleccionada.
  ocultar("horas-cantidades-bloque");

  // Ocultar resultado anterior.
  ocultarResultado();
}
}

// ============================================================
// CAMBIO DE JORNADA
// ============================================================

function actualizarSegunJornada() {

const jornada =
  document.getElementById("horas-jornada");


if (!jornada) {
  return;
}

if (jornada.value !== "") {

  mostrar("horas-cantidades-bloque");

} else {

  ocultar("horas-cantidades-bloque");
}
// Cualquier cambio de datos invalida el resultado anterior.
ocultarResultado();
}

// ============================================================
// CAMBIO DE CANTIDADES DE HORAS
// ============================================================

function cambioEnHoras() {
ocultarResultado();
}

// ============================================================
// INICIALIZAR COMPORTAMIENTO DINÁMICO
// ============================================================

function inicializar() {

const valorHora =
  document.getElementById("horas-valorHoraIngresado");

const sueldo =
  document.getElementById("horas-sueldoBase");

const jornada =
  document.getElementById("horas-jornada");

const horasExtras =
  document.getElementById("horas-horasExtras");

const horasRecargoDomingo =
  document.getElementById("horas-horasRecargoDomingo");

const horasExtrasDomingo =
  document.getElementById("horas-horasExtrasDomingo");

// ----------------------------------------------------------
// ESTADO INICIAL
// ----------------------------------------------------------

ocultar("horas-jornada-bloque");
ocultar("horas-cantidades-bloque");
ocultar("horas-resultado");

// ----------------------------------------------------------
// VALOR HORA
// ----------------------------------------------------------

valorHora?.addEventListener(
  "input",
  activarModoValorHora
);

// ----------------------------------------------------------
// SUELDO BASE
// ----------------------------------------------------------

sueldo?.addEventListener(
  "input",
  activarModoSueldo
);

// ----------------------------------------------------------
// JORNADA
// ----------------------------------------------------------

jornada?.addEventListener(
  "change",
  actualizarSegunJornada
);

// ----------------------------------------------------------
// HORAS
// ----------------------------------------------------------

horasExtras?.addEventListener(
  "input",
  cambioEnHoras
);

horasRecargoDomingo?.addEventListener(
  "input",
  cambioEnHoras
);

horasExtrasDomingo?.addEventListener(
  "input",
  cambioEnHoras
);
}

// ============================================================
// RENDER RESULTADO
// ============================================================

function renderResultado(resultado) {

if (!resultado || !resultado.ok) {

  ocultarResultado();

  alert(
    resultado?.mensaje ||
    "No fue posible calcular el sobretiempo."
  );

  return;
}

setText(
  "horas-factor",
  resultado.formateado.factor
);

setText(
  "horas-valorHoraBase",
  resultado.formateado.valorHoraBase
);

setText(
  "horas-valorHorasExtras",
  resultado.formateado.valorHorasExtras
);

setText(
  "horas-valorRecargoDomingo",
  resultado.formateado.valorRecargoDomingo
);

setText(
  "horas-valorHorasExtrasDomingo",
  resultado.formateado.valorHorasExtrasDomingo
);

mostrarResultado();

}

// ============================================================
// LIMPIAR FORMULARIO
// ============================================================

function limpiarFormulario() {

const idsInputs = [

  "horas-valorHoraIngresado",

  "horas-sueldoBase",

  "horas-jornada",

  "horas-horasExtras",

  "horas-horasRecargoDomingo",

  "horas-horasExtrasDomingo"
];

idsInputs.forEach((id) => {

  const el =
    document.getElementById(id);

  if (el) {
    el.value = "";
  }
});
}

// ============================================================
// RESTAURAR OPCIONES INICIALES
// ============================================================

function restaurarOpcionesIniciales() {

// Mostrar nuevamente las dos alternativas.
mostrar("horas-opcion-valorHora");
mostrar("horas-opcion-sueldo");

// Ocultar jornada.
ocultar("horas-jornada-bloque");

// Ocultar cantidades.
ocultar("horas-cantidades-bloque");

}

// ============================================================
// LIMPIAR RESULTADO
// ============================================================

function limpiarResultado() {

setText("horas-factor", "");
setText("horas-valorHoraBase", "");
setText("horas-valorHorasExtras", "");
setText("horas-valorRecargoDomingo", "");
setText("horas-valorHorasExtrasDomingo", "");

ocultarResultado();

}

// ============================================================
// REFRESCAR VISTA
// ============================================================

function refrescarVista() {
limpiarFormulario();
limpiarResultado();
restaurarOpcionesIniciales();

}

// ============================================================
// INICIALIZACIÓN AUTOMÁTICA
// ============================================================

if (document.readyState === "loading") {

document.addEventListener(
  "DOMContentLoaded",
  inicializar
);

} else {

inicializar();
}

// ============================================================
// API PÚBLICA DEL MÓDULO
// ============================================================

return {

obtenerDatosFormulario,
renderResultado,
limpiarFormulario,
limpiarResultado,
refrescarVista,
inicializar
};
})();
