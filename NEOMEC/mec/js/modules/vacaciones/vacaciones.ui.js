window.MEC = window.MEC || {};
MEC.modules = MEC.modules || {};
MEC.modules.vacaciones = MEC.modules.vacaciones || {};

MEC.modules.vacaciones.ui = (function () {
  const money = MEC.shared.money;
  const calculos = MEC.modules.vacaciones.calculos;

  function obtenerContenedorResultado() {
    return document.getElementById("resultadoVacaciones");
  }

  function limpiarResultado() {
    const contenedor = obtenerContenedorResultado();

    if (contenedor) {
      contenedor.innerHTML = "";
    }
  }

  function mostrarCargando() {
    const contenedor = obtenerContenedorResultado();

    if (contenedor) {
      contenedor.innerHTML = "<p>Procesando archivos PDF...</p>";
    }
  }

  function mostrarError(mensaje) {
    const contenedor = obtenerContenedorResultado();

    if (contenedor) {
      contenedor.innerHTML = `<p class="error">${mensaje}</p>`;
    }
    const input = document.getElementById("vacacionInput");
    const archivos = input && input.files ? Array.from(input.files) : [];
    const pdfsValidos = archivos.length >= 4 && archivos.length <= 7 && archivos.every(a => /\.pdf$/i.test(a.name) && (!a.type || a.type === "application/pdf"));
    if (pdfsValidos) window.dispatchEvent(new CustomEvent("neomec:vacaciones:resultado", { detail: { error: true, mensaje: String(mensaje || "No se pudo calcular vacaciones.") } }));
  }

  function mostrarMensaje(mensaje) {
    const contenedor = obtenerContenedorResultado();

    if (contenedor) {
      contenedor.innerHTML = `<p>${mensaje}</p>`;
    }
  }

  function crearListaItemsHTML(items) {
    if (!Array.isArray(items) || items.length === 0) {
      return "<li>No se detectaron ítems variables.</li>";
    }

    return items
      .map((item) => {
        return `
          <li>
            <span class="concepto">${item.nombre}</span>
            <span class="monto">${money.formatearMonto(item.monto)}</span>
          </li>
        `;
      })
      .join("");
  }

  function crearDetalleLiquidacionHTML(pdf) {
    const subtotal = calculos.sumarItems(pdf.items);

    return `
      <div class="detalle-liquidacion">
        <div class="liq-titulo">
          ${pdf.mesAnio}
          <span class="liq-subtotal">${money.formatearMonto(subtotal)}</span>
        </div>

        <ul class="items-list">
          ${crearListaItemsHTML(pdf.items)}
        </ul>
      </div>
    `;
  }

  function notificarResultadoParaConsultaSindical(resultado) {
    if (!resultado || (resultado.error !== true && !(Number.isFinite(Number(resultado.diferencia)) && Number(resultado.diferencia) !== 0))) return;
    window.dispatchEvent(new CustomEvent("neomec:vacaciones:resultado", { detail: resultado }));
  }

  function mostrarResultadoCalculo(resultado) {
    const contenedor = obtenerContenedorResultado();

    if (!contenedor) return;

    if (!resultado || resultado.error) {
      mostrarError(resultado?.mensaje || "No se pudo calcular vacaciones.");
      return;
    }

    const claseDiferencia =
      resultado.diferencia > 0
        ? "diferencia-positivo"
        : resultado.diferencia < 0
          ? "diferencia-negativo"
          : "";

    const detalleLiquidaciones = resultado.seleccion
      .map((pdf) => crearDetalleLiquidacionHTML(pdf))
      .join("");

    contenedor.innerHTML = `
      <h3>Cálculo de Vacaciones:</h3>

      <p>
        Mes evaluado:
        <strong>${resultado.pdfSeleccionado.mesAnio}</strong>
      </p>

      <p>
        Promedio Liquidaciones:
        <strong>
          ${resultado.seleccion.map((pdf) => pdf.mesAnio).join(", ")}
        </strong>
      </p>

      ${
        resultado.advertencia
          ? `<p class="warning">${resultado.advertencia}</p>`
          : ""
      }

      ${detalleLiquidaciones}

      <div class="resumen">
        <p>
          Total items (suma 3 liquidaciones):
          <span class="valor">${money.formatearMonto(resultado.totalItems)}</span>
        </p>

        <p>
          Promedio mensual:
          <span class="valor">${money.formatearMonto(resultado.promedioMensual)}</span>
        </p>

        <p>
          Promedio diario:
          <span class="valor">${money.formatearMonto(resultado.promedioDiario)}</span>
        </p>

        <p>
          Días vacaciones:
          <span class="valor">${resultado.diasVacaciones}</span>
        </p>

        <p>
          Comisión calculada:
          <span class="valor">${money.formatearMonto(resultado.comisionCalculada)}</span>
        </p>

        <p>
          Comisión pagada:
          <span class="valor">${money.formatearMonto(resultado.montoPagado)}</span>
        </p>

        <p>
          Diferencia:
          <span class="valor ${claseDiferencia}">
            ${money.formatearMonto(resultado.diferencia)}
          </span>
        </p>
      </div>
    `;
    notificarResultadoParaConsultaSindical(resultado);
  }

  function mostrarSelectorPeriodo(opcionesValidas, onSeleccionar) {
    const contenedor = obtenerContenedorResultado();

    if (!contenedor) return;

    const botonesHTML = opcionesValidas
      .map((opcion, index) => {
        return `
          <button type="button" class="opcion-periodo" data-index="${index}">
            ${opcion.pdf.mesAnio}
          </button>
        `;
      })
      .join("");

    contenedor.innerHTML = `
      <div class="opciones-periodo">
        <p>
          Se encontraron varias liquidaciones con
          <strong>COMISION VACACIONES</strong>.
        </p>

        <p>Elige el período que deseas evaluar:</p>

        ${botonesHTML}
      </div>
    `;

    const botones = contenedor.querySelectorAll(".opcion-periodo");

    botones.forEach((boton) => {
      boton.addEventListener("click", () => {
        const index = Number(boton.dataset.index);
        onSeleccionar(opcionesValidas[index]);
      });
    });
  }

  return {
    limpiarResultado,
    mostrarCargando,
    mostrarError,
    mostrarMensaje,
    mostrarResultadoCalculo,
    mostrarSelectorPeriodo
  };
})();
