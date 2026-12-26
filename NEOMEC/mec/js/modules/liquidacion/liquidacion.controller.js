// MEC 1.1 — controlador del Análisis de Liquidación Mensual.

import { parsearLiquidacion } from './liquidacion.parser.js';
import { calcularLiquidacion } from './liquidacion.calculos.js';
import { renderizarLiquidacion } from './liquidacion.ui.js';

import { analizarArchivoHRA } from './hra/hra.controller.js';

import {
  limpiarDatosReportePremioManualHRA
} from './hra/hra.ui.js';

import {
  limpiarResumenAnalisis,
  agregarResultadoResumen
} from './liquidacion.resumen.js';

import {
  obtenerDatosReportePremio
} from './comision-grupal/comision-grupal.parser.js';


// ============================================================
// 🔎 MODAL DE VERIFICACIÓN DEL DOCUMENTO
// ============================================================

function mostrarModalValidacion({
  fecha,
  nombre,
  rut,
  jornada
}) {

  return new Promise((resolve) => {

    const anterior =
      document.getElementById('modalValidacionMEC');

    if (anterior) {
      anterior.remove();
    }

    const overlay =
      document.createElement('div');

    overlay.id =
      'modalValidacionMEC';

    overlay.style.cssText = `
      position: fixed;
      inset: 0;
      background: rgba(0,0,0,0.65);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 99999;
      padding: 20px;
    `;

    const modal =
      document.createElement('div');

    modal.style.cssText = `
      background: #fff;
      border-radius: 18px;
      max-width: 460px;
      width: 100%;
      padding: 28px;
      font-family: Arial, sans-serif;
      box-shadow: 0 10px 40px rgba(0,0,0,0.25);
    `;

    modal.innerHTML = `
      <h2 style="
        margin-top:0;
        margin-bottom:18px;
        color:#111827;
        font-size:22px;
      ">
        🔎 Verificación del documento
      </h2>

      <div style="
        background:#f3f4f6;
        border-radius:12px;
        padding:14px;
        margin-bottom:16px;
      ">

        <div style="
          font-size:13px;
          color:#6b7280;
          margin-bottom:6px;
          font-weight:bold;
        ">
          Fecha detectada
        </div>

        <div style="
          font-size:16px;
          font-weight:600;
          color:#111827;
        ">
          ${fecha}
        </div>

      </div>

      <div style="
        background:#f9fafb;
        border-radius:12px;
        padding:14px;
        margin-bottom:18px;
      ">

        <div style="
          font-size:13px;
          color:#6b7280;
          margin-bottom:12px;
          font-weight:bold;
        ">
          Trabajador detectado
        </div>

        <div style="
          font-size:12px;
          color:#6b7280;
          margin-bottom:4px;
        ">
          Nombre
        </div>

        <div style="
          font-size:16px;
          font-weight:600;
          color:#111827;
          margin-bottom:12px;
          line-height:1.4;
        ">
          ${nombre}
        </div>

        <div style="
          font-size:12px;
          color:#6b7280;
          margin-bottom:4px;
        ">
          RUT
        </div>

        <div style="
          font-size:15px;
          font-weight:600;
          color:#111827;
        ">
          ${rut}
        </div>

      </div>

      <div style="
        background:#fff7ed;
        border:1px solid #fdba74;
        border-radius:12px;
        padding:14px;
        margin-bottom:18px;
      ">

        <div style="
          font-size:13px;
          color:#9a3412;
          margin-bottom:6px;
          font-weight:bold;
        ">
          ⚠ Verifica la jornada seleccionada
        </div>

        <div style="
          font-size:16px;
          font-weight:600;
          color:#111827;
          margin-bottom:8px;
        ">
          ${jornada}
        </div>

        <div style="
          font-size:13px;
          color:#7c2d12;
          line-height:1.5;
        ">
          Una jornada incorrecta puede afectar el análisis.
        </div>

      </div>

      <div style="
        display:flex;
        gap:12px;
      ">

        <button
          id="cancelarValidacionMEC"
          style="
            flex:1;
            border:none;
            background:#e5e7eb;
            color:#111827;
            padding:14px;
            border-radius:12px;
            cursor:pointer;
            font-weight:bold;
            font-size:14px;
          "
        >
          ❌ Cancelar
        </button>

        <button
          id="confirmarValidacionMEC"
          style="
            flex:1;
            border:none;
            background:#111827;
            color:white;
            padding:14px;
            border-radius:12px;
            cursor:pointer;
            font-weight:bold;
            font-size:14px;
          "
        >
          ✅ Continuar
        </button>

      </div>
    `;

    overlay.appendChild(modal);
    document.body.appendChild(overlay);

    document
      .getElementById('cancelarValidacionMEC')
      .onclick = () => {
        overlay.remove();
        resolve(false);
      };

    document
      .getElementById('confirmarValidacionMEC')
      .onclick = () => {
        overlay.remove();
        resolve(true);
      };

  });

}


// ============================================================
// 🔎 PREVALIDACIÓN DEL DOCUMENTO ANTES DEL ANÁLISIS
// ============================================================

async function preValidarAntesDeAnalizarMensual() {
  try {
    const archivoInput = document.getElementById('fileInput');
    if (!archivoInput || !archivoInput.files.length) {
      alert('⚠️ Debes seleccionar una liquidación.');
      return;
    }
    const archivo = archivoInput.files[0];
    const selectJornada = document.getElementById('jornada');
    if (!selectJornada) {
      alert('⚠️ No se encontró el selector de jornada.');
      return;
    }
    const jornada = selectJornada.value;
    const jornadaTexto = selectJornada.options[selectJornada.selectedIndex]?.text || jornada;

    // HRA conserva su flujo específico; no se fuerza el parser mensual.
    let datosPreparseados = null;
    let fechaDetectada = 'No detectada';
    let nombreDetectado = 'Trabajador no identificado';
    let rutDetectado = 'RUT no detectado';

    if (String(jornada).toUpperCase() !== 'HRA') {
      datosPreparseados = await parsearLiquidacion(archivo);
      if (datosPreparseados.mes !== 'No encontrado' && datosPreparseados.año !== 'No encontrado') {
        fechaDetectada = `${datosPreparseados.mes} DE ${datosPreparseados.año}`;
      }
      if (datosPreparseados.nombre && datosPreparseados.nombre !== 'No identificado') {
        nombreDetectado = datosPreparseados.nombre;
      }
      if (datosPreparseados.rut && datosPreparseados.rut !== 'No detectado') {
        rutDetectado = datosPreparseados.rut;
      }
    } else {
      // Mantiene una lectura genérica separada para el documento HRA.
      const buffer = await archivo.arrayBuffer();
      if (!window.pdfjsLib) throw new Error('PDF.js no está disponible.');
      const pdf = await window.pdfjsLib.getDocument({ data: buffer }).promise;
      let texto = '';
      for (let i = 1; i <= pdf.numPages; i++) {
        const pagina = await pdf.getPage(i);
        const contenido = await pagina.getTextContent();
        texto += contenido.items.map(item => item.str).join(' ') + ' ';
      }
      const fecha = texto.match(/(ENERO|FEBRERO|MARZO|ABRIL|MAYO|JUNIO|JULIO|AGOSTO|SEPTIEMBRE|OCTUBRE|NOVIEMBRE|DICIEMBRE)\s+DE\s+\d{4}/i);
      if (fecha) fechaDetectada = fecha[0];
      const rut = texto.match(/\b\d{1,2}\.\d{3}\.\d{3}-[\dkK]\b/);
      if (rut) rutDetectado = rut[0];
      const nombre = texto.match(/NOMBRE\s+(.+?)\s+RUT\b/i);
      if (nombre) nombreDetectado = nombre[1].trim();
    }

    const confirmado = await mostrarModalValidacion({
      fecha: fechaDetectada,
      nombre: nombreDetectado,
      rut: rutDetectado,
      jornada: jornadaTexto
    });
    if (!confirmado) return;
    return analizarArchivo(datosPreparseados);
  } catch (error) {
    console.error('❌ Error prevalidando documento:', error);
    alert('❌ Error verificando el documento.');
  }
}


// ============================================================
// 🚀 ANÁLISIS ACTUAL DE MEC 1.1
// ============================================================

export async function analizarArchivo(datosPreparseados = null) {

  const input =
    document.getElementById('fileInput');

  const jornadaEl =
    document.getElementById('jornada');

  const contenedor =
    document.getElementById('resultadoAnalisis');

  const archivo =
    input?.files?.[0];

  const jornada =
    jornadaEl?.value;


  if (!archivo || !jornada) {

    alert(
      'Por favor, selecciona una jornada y un archivo PDF.'
    );

    return;

  }

  if (String(jornada).toUpperCase() === 'HRA') {
    try {
      const datosReportePremio =
        await obtenerDatosReportePremio();

      const resultado =
        await analizarArchivoHRA({
          archivo,
          contenedor,
          datosReportePremio
        });

      return resultado;

    } catch (error) {
      console.error(
        '❌ Error analizando liquidación HRA:',
        error
      );

      if (contenedor) {
        contenedor.innerHTML = `
          <p class="error">
            No fue posible analizar la liquidación HRA:
            ${error.message}
          </p>
        `;
      }

      return;
    }
  }


  limpiarResumenAnalisis();


  try {

    const datos =
      datosPreparseados ||
      await parsearLiquidacion(archivo);

    const datosReportePremio =
      await obtenerDatosReportePremio();

    const autorizacionPlan = await MEC.planes.consumir('analisis_liquidaciones');
    if (!autorizacionPlan.permitido) return;

    const resultado =
      calcularLiquidacion(
        datos,
        jornada,
        datosReportePremio
      );


    // ========================================================
    // 🧾 RESUMEN DEL ANÁLISIS
    // ========================================================

    if (resultado?.sueldo) {

      agregarResultadoResumen(
        'Sueldo Base',
        resultado.sueldo.estadoResumen,
        resultado.sueldo.diferenciaResumen
      );

    }


    if (resultado?.sobretiempo) {

      agregarResultadoResumen(
        'Sobretiempo',
        resultado.sobretiempo.estadoSobretiempo,
        resultado.sobretiempo.diferenciaTotal
      );

    }


    if (resultado?.asignaciones) {

      agregarResultadoResumen(
        'Asignaciones',
        resultado.asignaciones.estadoResumen,
        0
      );

    }


    if (resultado?.comisiones) {

      agregarResultadoResumen(
        'Comisiones',
        resultado.comisiones.estadoResumen,
        0
      );

    }


    if (resultado?.semanaCorrida) {

      agregarResultadoResumen(
        'Semana Corrida',
        resultado.semanaCorrida.estado,
        resultado.semanaCorrida.diferencia || 0
      );

    }


    if (resultado?.comisionGrupal) {

      agregarResultadoResumen(
        'Comisión Grupal',
        resultado.comisionGrupal.estado,
        resultado.comisionGrupal.diferencia || 0
      );

    }


    if (resultado?.gratificacion) {

      agregarResultadoResumen(
        'Gratificación',
        resultado.gratificacion.estado,
        resultado.gratificacion.diferencia || 0
      );

    }


    window.ultimoResultadoLiquidacion =
      resultado;


    renderizarLiquidacion(
      resultado,
      contenedor
    );


    return resultado;

  } catch (error) {

    console.error(
      '❌ Error analizando liquidación:',
      error
    );

    if (contenedor) {

      contenedor.innerHTML =
        `<p class="error">
          No fue posible analizar la liquidación:
          ${error.message}
        </p>`;

    }

    throw error;

  }

}


// ============================================================
// 🔄 FUNCIÓN PÚBLICA DE PREVALIDACIÓN
// ============================================================

export function preValidarAntesDeAnalizar() {

  return preValidarAntesDeAnalizarMensual();

}


// ============================================================
// 🌐 COMPATIBILIDAD CON HTML / MAIN.JS
// ============================================================

window.analizarArchivo =
  analizarArchivo;

window.preValidarAntesDeAnalizar =
  preValidarAntesDeAnalizar;


// ============================================================
// 🎛️ EVENTOS
// ============================================================

document.addEventListener(
  'DOMContentLoaded',
  () => {

    const botonAnalizar =
      document.getElementById(
        'analizarLiquidacionBtn'
      );

    const botonBorrar =
      document.getElementById(
        'refrescarBtnLiquidacion'
      );

    const botonIngresoManual =
      document.getElementById(
        'btnIngresoManual'
      );

    const formularioManual =
      document.getElementById(
        'formularioManual'
      );


    // ========================================================
    // 🔎 ANALIZAR → PREVALIDAR → CONTINUAR
    // ========================================================

    botonAnalizar?.addEventListener(
      'click',
      preValidarAntesDeAnalizar
    );


    // ========================================================
    // 📝 MOSTRAR / OCULTAR INGRESO MANUAL
    // ========================================================

    botonIngresoManual?.addEventListener(
      'click',
      () => {

        if (!formularioManual) {
          return;
        }

        const visible =
          formularioManual.style.display !== 'none' &&
          formularioManual.style.display !== '';

        formularioManual.style.display =
          visible
            ? 'none'
            : 'block';

      }
    );


    // ========================================================
    // 🗑️ BORRAR
    // ========================================================

    botonBorrar?.addEventListener(
      'click',
      () => {

        const inputArchivo =
          document.getElementById(
            'fileInput'
          );

        const inputPremio =
          document.getElementById(
            'filePremio'
          );

        const resultado =
          document.getElementById(
            'resultadoAnalisis'
          );

        const formularioManual =
          document.getElementById(
            'formularioManual'
          );

        const camposManuales = [
          'manualHorasAsesor',
          'manualHorasDepto',
          'manualVentaTienda',
          'manualVentaTiendaTotal',
          'manualPorcentaje'
        ];


        if (inputArchivo) {
          inputArchivo.value = '';
        }

        if (inputPremio) {
          inputPremio.value = '';
        }

        camposManuales.forEach(id => {

          const campo =
            document.getElementById(id);

          if (campo) {
            campo.value = '';
          }

        });

        if (formularioManual) {
          formularioManual.style.display = 'none';
        }

        if (resultado) {
          resultado.innerHTML = '';
        }

        limpiarResumenAnalisis();
        limpiarDatosReportePremioManualHRA();

      }
    );

  }
);
