/* NEOMEC · Gestión paramétrica de vigencia y sucesión.
 * La organización y el nivel provienen del contexto activo de NEOMEC.
 * La persistencia usa Supabase autenticado y políticas RLS por organización y nivel.
 */
(function () {
  'use strict';
  const CORE = [
    { cargo: 'PRESIDENTE', etiqueta: 'Presidente', fijo: true },
    { cargo: 'SECRETARIO', etiqueta: 'Secretario', fijo: true },
    { cargo: 'TESORERO', etiqueta: 'Tesorero', fijo: true }
  ];
  const $ = id => document.getElementById(id);
  const safe = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let contexto = null;
  let nivel = '';
  let organizacionId = '';
  let nombreOrganizacion = '';
  let estado = { cargos: [], historial: [] };
  let editorCargo = null;
  let cargoAdicionalEditando = null;
  const cargosResultadoIncierto = new Set();
  let fechaActualizacion = '';
  let cambiosPendientes = [];
  let estadoOriginal = null;
  let cargando = false;
  let guardando = false;
  const normalizarCargo = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z]/g, '');
  function formatoFecha(value) { if (!value) return ''; const d = new Date(value.length === 10 ? value + 'T12:00:00' : value); return Number.isNaN(d.getTime()) ? '' : `${String(d.getDate()).padStart(2,'0')}-${String(d.getMonth()+1).padStart(2,'0')}-${d.getFullYear()}`; }

  function fechaHoy() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  }
  function fechaValida(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
    const d = new Date(value + 'T12:00:00');
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0,10) === value;
  }
  function clave() {
    if (!contexto || !organizacionId || !['SINDICATO','FEDERACION'].includes(nivel)) return null;
    return 'neomec:gestion-vigencia-sucesion:v1:' + (nivel === 'FEDERACION' ? 'federacion' : 'sindicato') + ':' + organizacionId;
  }
  function nuevoEstado() {
    return { cargos: CORE.map(x => ({...x, titular:'', rut:'', desde:'', hasta:''})), historial: [] };
  }
  function cargarContexto(c) {
    if (!c || !['SINDICATO','FEDERACION'].includes(String(c.tipo || '').toUpperCase())) return false;
    const id = c.entidadId || c.sindicato_id || c.federacion_id || c.organizacion_id;
    if (!id) return false;
    contexto = c;
    nivel = String(c.tipo).toUpperCase();
    organizacionId = String(id);
    nombreOrganizacion = String(c.nombreEntidad || c.nombre || '');
    return true;
  }
  function normalizarEstado(parsed) {
    const base = nuevoEstado();
    if (parsed && Array.isArray(parsed.cargos)) {
      CORE.forEach(core => {
        const found = parsed.cargos.find(c => String(c.cargo).toUpperCase() === core.cargo);
        if (found) Object.assign(base.cargos.find(c => c.cargo === core.cargo), found, {fijo:true});
      });
      parsed.cargos.filter(c => !CORE.some(x => x.cargo === String(c.cargo).toUpperCase())).forEach(c => base.cargos.push({...c, fijo:false}));
    }
    base.historial = Array.isArray(parsed && parsed.historial) ? parsed.historial.map(h => ({...h})) : [];
    const conteo = {};
    base.historial.forEach(h => {
      const key = String(h.cargo || 'CARGO');
      conteo[key] = (conteo[key] || 0) + 1;
      if (!h.numeroHistorico) h.numeroHistorico = conteo[key];
    });
    return base;
  }
  function clonarEstado(value) { return JSON.parse(JSON.stringify(value)); }
  function actualizarControles() {
    const guardar = $('gvs-guardar');
    const descartar = $('gvs-descartar');
    if (guardar) guardar.disabled = cargando || guardando || cambiosPendientes.length === 0;
    if (descartar) descartar.classList.toggle('hidden', cambiosPendientes.length === 0 || cargando || guardando);
    const crear = $('gvs-crear-cargo');
    if (crear) crear.disabled = cargando || guardando || cambiosPendientes.length > 0;
    if (guardar && cambiosPendientes.length) {
      guardar.textContent = `Guardar directiva (${cambiosPendientes.length})`;
    } else if (guardar) {
      guardar.textContent = 'Guardar directiva';
    }
  }
  function columnasOrg() { return nivel === 'SINDICATO' ? {sindicato_id: organizacionId, federacion_id: null} : {sindicato_id: null, federacion_id: organizacionId}; }
  function orgFilter(query) { return nivel === 'SINDICATO' ? query.eq('sindicato_id', organizacionId).eq('nivel','SINDICATO') : query.eq('federacion_id', organizacionId).eq('nivel','FEDERACION'); }
  function desdeFila(r) { return {cargo:r.cargo_codigo, etiqueta:r.cargo_etiqueta, fijo:!!r.es_principal, titular:r.titular||'', rut:r.rut||'', desde:r.vigente_desde||'', hasta:r.vigente_hasta||'', _dbId:r.id}; }
  async function cargar() {
    const db = window.NEOMEC_SUPABASE;
    if (!db || !clave()) {
      estado = nuevoEstado(); estadoOriginal = null; cambiosPendientes = [];
      estadoMensaje('No hay cliente Supabase o contexto organizacional válido.');
      actualizarControles(); return false;
    }
    cargando = true; fechaActualizacion = ''; estadoMensaje('Consultando la directiva vigente desde Supabase…'); actualizarControles();
    try {
      const {data, error} = await db.rpc('neomec_vigencia_cargar', {
        p_nivel: nivel, p_organizacion_id: organizacionId
      });
      if (error) throw error;
      if (!data || !Array.isArray(data.cargos) || !Array.isArray(data.historial)) {
        throw new Error('Supabase respondió sin una estructura válida de cargos e historial.');
      }
      estado = normalizarEstado({
        cargos: data.cargos.map(r => ({
          cargo:r.cargo, etiqueta:r.etiqueta, fijo:!!r.fijo,
          titular:r.titular||'', rut:r.rut||'', desde:r.desde||'', hasta:r.hasta||''
        })),
        historial: data.historial.map(h => ({
          id:h.id, cargo:h.cargo, cargoEtiqueta:h.cargoEtiqueta,
          numeroHistorico:h.numeroHistorico, anterior:h.anterior,
          rutAnterior:h.rutAnterior, desdeAnterior:h.desdeAnterior,
          hastaAnterior:h.hastaAnterior, nuevo:h.nuevo, rutNuevo:h.rutNuevo,
          fechaEfectiva:h.fechaEfectiva, registrado:h.registrado, motivo:h.motivo||''
        }))
      });
      fechaActualizacion = data.actualizadoEn || '';
      estadoOriginal = clonarEstado(estado);
      cambiosPendientes = [];
      estadoMensaje('Consulta completada desde Supabase. No se realizaron modificaciones.');
      return true;
    } catch (error) {
      estado = nuevoEstado(); estadoOriginal = null; cambiosPendientes = [];
      estadoMensaje('No se pudo consultar la directiva en Supabase: ' + (error.message || String(error)));
      return false;
    } finally {
      cargando = false; actualizarControles();
    }
  }
  async function guardarEstado(mensaje) {
    const db = window.NEOMEC_SUPABASE;
    if (!db || !clave()) { estadoMensaje('No se guardó: falta conexión autenticada a Supabase o contexto válido.'); return false; }
    const {data:authData,error:authError}=await db.auth.getUser();
    if (authError || !authData?.user) { estadoMensaje('No se guardó: la sesión autenticada de Supabase no está disponible.'); return false; }
    const esperado = clonarEstado(estado);
    const pendientes = clonarEstado(cambiosPendientes);
    const historialAntes = estado.historial.length;
    const cargos = esperado.cargos.map(c => ({
      cargo:String(c.cargo||'').toUpperCase(), etiqueta:c.etiqueta||c.cargo,
      titular:c.titular||'', rut:c.rut||'', desde:c.desde||null, hasta:c.hasta||null
    }));
    const motivos = pendientes.map(x => x.motivo ? `${x.etiqueta}: ${x.motivo}` : '').filter(Boolean);
    const motivo = motivos.length ? motivos.join(' | ') : 'Actualización de directiva desde Gestión de Vigencia y Sucesión';
    const {data,error} = await db.rpc('neomec_vigencia_aplicar_directiva_v4', {
      p_nivel:nivel, p_organizacion_id:organizacionId, p_cargos:cargos,
      p_motivo:motivo, p_fecha_efectiva:fechaHoy()
    });
    if (error) { estadoMensaje('Supabase rechazó la operación transaccional. No se aplicaron cambios parciales: ' + error.message); return false; }
    if (!data || !Array.isArray(data.cargos) || !Array.isArray(data.historial)) {
      estadoMensaje('Supabase aceptó la operación, pero no devolvió la confirmación completa. Recarga antes de volver a guardar.');
      return false;
    }
    const recargado = await cargar();
    if (!recargado) {
      estadoMensaje('Supabase confirmó el guardado, pero NEOMEC no pudo volver a consultar el resultado. No repitas la operación; vuelve a cargar la herramienta.');
      return false;
    }
    const verificados = pendientes.every(p => {
      const actual = estado.cargos.find(c => c.cargo === p.cargo);
      return actual && actual.titular === p.nuevo && actual.rut === p.rutNuevo;
    });
    const eventosEsperados = pendientes.filter(p => p.fijo).length;
    const eventosNuevos = estado.historial.length - historialAntes;
    if (!verificados || eventosNuevos < eventosEsperados) {
      estadoMensaje('El guardado fue aceptado, pero la verificación posterior no coincide completamente con los cambios solicitados. Revisa la directiva y el historial antes de continuar.');
      render(); return false;
    }
    estadoMensaje(mensaje || 'Directiva guardada, consultada nuevamente y verificada desde Supabase.');
    render(); return true;
  }
  function estadoMensaje(text) { const node = $('gvs-estado'); if (node) node.textContent = text || ''; }
  function render() {
    if (!$('gvs-cargos')) return;
    $('gvs-nivel').textContent = nivel === 'FEDERACION' ? 'Vigencia Federativa' : 'Vigencia Sindical';
    const aviso=$('gvs-modo');
    if (aviso) aviso.textContent = fechaActualizacion
      ? 'Directiva consultada desde Supabase · ' + formatoFecha(fechaActualizacion)
      : 'Directiva consultada desde Supabase.';
    $('gvs-contexto').textContent = nombreOrganizacion || 'Organización activa';
    $('gvs-count').textContent = `${estado.cargos.length} ${estado.cargos.length === 1 ? 'cargo' : 'cargos'}`;
    $('gvs-history-count').textContent = `${estado.historial.length} ${estado.historial.length === 1 ? 'cambio' : 'cambios'}`;
    $('gvs-cargos').innerHTML = estado.cargos.map(c => {
      const pendiente = cambiosPendientes.find(x => x.cargo === c.cargo);
      return `
      <article class="gvs-cargo" data-cargo="${safe(c.cargo)}">
        <div class="gvs-cargo-titulo"><strong>${safe(c.etiqueta || c.cargo)}</strong><span>${pendiente ? 'Cambio aceptado · pendiente de guardar' : (c.fijo ? 'Cargo principal' : 'Cargo adicional')}</span></div>
        ${!c.fijo ? (cargoAdicionalEditando === c.cargo ? `<form class="gvs-reemplazo gvs-inline-editor" data-form-reemplazo="${safe(c.cargo)}" novalidate><h3>${(!c.titular || c.titular === 'Vacante') ? 'Asignar titular' : 'Editar titularidad'} · ${safe(c.etiqueta || c.cargo)}</h3><p>Completa los datos y guarda para actualizar la titularidad, su vigencia y el historial.</p><div class="gvs-form-grid"><label>Nombre del titular<input name="nuevo" required maxlength="160" autocomplete="off" value="${safe(c.titular === 'Vacante' ? '' : c.titular)}" placeholder="Nombre y apellidos"></label><label>RUT del titular<input name="rutNuevo" required maxlength="20" autocomplete="off" value="${safe(c.rut)}" placeholder="RUT"></label><label>Vigente desde<input name="fecha" type="date" required value="${safe(c.desde || fechaHoy())}" min="${safe((estado.cargos.find(x => x.cargo === 'PRESIDENTE') || {}).desde || '')}" max="${fechaHoy()}"></label><label>Vigente hasta<input name="hasta" type="date" value="${safe(c.hasta || (estado.cargos.find(x => x.cargo === 'PRESIDENTE') || {}).hasta || '')}" min="${safe(c.desde || (estado.cargos.find(x => x.cargo === 'PRESIDENTE') || {}).desde || '')}" max="${safe((estado.cargos.find(x => x.cargo === 'PRESIDENTE') || {}).hasta || '')}"></label><label>Motivo o referencia (opcional)<input name="motivo" maxlength="240" placeholder="Elección, renuncia, reemplazo…"></label></div><div class="gvs-actions"><button type="submit" class="access-button" ${cargando || guardando ? 'disabled' : ''}>Guardar cambios del cargo</button></div></form>` : `<label>Titular actual<input data-field="titular" value="${safe(c.titular || 'Vacante')}" readonly></label><label>RUT del titular<input data-field="rut" value="${safe(c.rut)}" readonly></label><div class="gvs-fechas"><label>Vigente desde<input data-field="desde" type="date" value="${safe(c.desde)}" readonly></label><label>Vigente hasta<input data-field="hasta" type="date" value="${safe(c.hasta)}" readonly></label></div><div class="gvs-cargo-actions"><button type="button" class="secondary-button" data-action="editar-adicional" ${cargando || guardando ? 'disabled' : ''}>Editar titularidad</button></div>` ) : `<label>Titular actual<input data-field="titular" value="${safe(c.titular)}" readonly></label><label>RUT del titular<input data-field="rut" value="${safe(c.rut)}" readonly></label><div class="gvs-fechas"><label>Vigente desde<input data-field="desde" type="date" value="${safe(c.desde)}" readonly></label><label>Vigente hasta<input data-field="hasta" type="date" value="${safe(c.hasta)}" readonly></label></div>${editorCargo === c.cargo ? `<form class="gvs-reemplazo" data-form-reemplazo="${safe(c.cargo)}" novalidate><h3>Registrar reemplazo · ${safe(c.etiqueta || c.cargo)}</h3><p>La titularidad se actualizará directamente en Supabase. Si el nuevo titular ya ocupa otro cargo principal, NEOMEC intercambiará ambas titularidades en una sola operación.</p><div class="gvs-form-grid"><label>Nombre del titular<input name="nuevo" required maxlength="160" autocomplete="off" placeholder="Nombre y apellidos"></label><label>RUT del titular<input name="rutNuevo" required maxlength="20" autocomplete="off" placeholder="RUT"></label><label>Vigente desde<input name="fecha" type="date" required value="${safe(c.desde || fechaHoy())}" min="${safe((estado.cargos.find(x => x.cargo === 'PRESIDENTE') || {}).desde || '')}" max="${fechaHoy()}"></label><label>Motivo o referencia (opcional)<input name="motivo" maxlength="240" placeholder="Elección, renuncia, reemplazo…"></label></div><div class="gvs-actions"><button type="submit" class="access-button">Aceptar cambio</button><button type="button" class="secondary-button" data-action="cancelar-reemplazo">Cancelar</button></div></form>` : ''}<div class="gvs-cargo-actions"><button type="button" class="secondary-button" data-action="reemplazo" ${pendiente || cargando || guardando || ((!c.titular || !c.rut) && !(c.titular === 'Vacante' && c.desde)) ? 'disabled' : ''}>${pendiente ? 'Cambio aceptado' : (c.titular === 'Vacante' ? 'Asignar nuevo titular' : 'Registrar reemplazo')}</button>${c.titular && c.titular !== 'Vacante' ? `<button type="button" class="gvs-remove" data-action="terminar" ${cargando || guardando || cambiosPendientes.length ? 'disabled' : ''}>Finalizar vigencia</button>` : ''}</div>`}${!c.fijo ? `<div class="gvs-cargo-actions"><button type="button" class="gvs-remove" data-action="quitar" ${cargando || guardando || cambiosPendientes.length ? 'disabled' : ''}>Quitar cargo</button></div>` : ''}
      </article>`;
    }).join('');
    const renovacion = $('gvs-renovacion');
    const principales = estado.cargos.filter(c => ['PRESIDENTE','SECRETARIO','TESORERO'].includes(c.cargo));
    const todosVencidos = principales.length === 3 && principales.every(c => c.hasta && c.hasta < fechaHoy() && c.titular && c.titular !== 'Vacante' && c.rut);
    if (renovacion) {
      renovacion.classList.toggle('hidden', !todosVencidos || cambiosPendientes.length > 0);
      if (todosVencidos && cambiosPendientes.length === 0) {
        renovacion.innerHTML = `<form id="gvs-renovacion-form" class="gvs-reemplazo" novalidate>
          <h3>Renovar período institucional</h3>
          <p>La vigencia de los tres cargos principales está vencida. Revisa los titulares y registra el nuevo término del período. Puedes reelegir a las mismas personas o cambiar una o varias titularidades.</p>
          <div class="gvs-form-grid">
            ${principales.map(c => `<label>${safe(c.etiqueta)} · nuevo titular<input name="titular_${safe(c.cargo)}" value="${safe(c.titular)}" required maxlength="160"></label><label>${safe(c.etiqueta)} · RUT<input name="rut_${safe(c.cargo)}" value="${safe(c.rut)}" required maxlength="20"></label>`).join('')}
            <label>Nuevo término institucional<input name="hasta" type="date" min="${fechaHoy()}" required></label>
          </div>
          <div class="gvs-actions"><button type="submit" class="access-button">Aceptar nueva directiva</button></div>
        </form>`;
      } else renovacion.innerHTML = '';
    }
    const historialNode = $('gvs-historial');
    if (historialNode) {
      historialNode.innerHTML = estado.historial.length ? estado.historial.slice().reverse().map(h => `<article class="gvs-evento"><div class="gvs-evento-heading"><strong>${safe(h.cargoEtiqueta || h.cargo)}</strong><span>Registro histórico n.º ${safe(h.numeroHistorico || '—')}</span></div><p><strong>${safe(h.anterior || 'Sin titular anterior')}</strong>${h.rutAnterior ? ' · ' + safe(h.rutAnterior) : ''} <span class="gvs-flecha">→</span> <strong>${safe(h.nuevo || '')}</strong>${h.rutNuevo ? ' · ' + safe(h.rutNuevo) : ''}</p><p>Fecha efectiva: ${safe(h.fechaEfectiva || '')} · Registrado: ${safe(h.registrado ? String(h.registrado).slice(0,10) : '')}</p>${h.motivo ? `<small>${safe(h.motivo)}</small>` : ''}<div class="gvs-evento-actions"><button type="button" class="gvs-remove" data-history-delete="${safe(h.id)}" ${cargando || guardando || cambiosPendientes.length ? 'disabled' : ''}>Eliminar registro</button></div></article>`).join('') : '<p class="gvs-vacio">Todavía no hay sucesiones registradas para esta organización.</p>';
    }
    const borrarTodo = $('gvs-eliminar-historial');
    if (borrarTodo) borrarTodo.disabled = !estado.historial.length || cargando || guardando || cambiosPendientes.length > 0;
    $('gvs-nuevo-cargo').value = '';
    actualizarControles();
  }
  async function eliminarRegistroHistorial(id) {
    if (cargando || guardando || cambiosPendientes.length || !id) return;
    const registro = estado.historial.find(h => String(h.id) === String(id));
    if (!registro) { estadoMensaje('El registro seleccionado ya no está en la lista. Recarga el historial.'); return; }
    if (!confirm(`¿Eliminar definitivamente el registro histórico n.º ${registro.numeroHistorico || '—'} de ${registro.cargoEtiqueta || registro.cargo}? Si pertenece a un intercambio de titularidades, también se eliminará su registro vinculado. La directiva vigente no será modificada.`)) return;
    const db = window.NEOMEC_SUPABASE;
    if (!db || !clave()) { estadoMensaje('No hay una sesión autenticada o un contexto válido para eliminar el registro.'); return; }
    guardando = true; actualizarControles();
    try {
      const {data,error} = await db.rpc('neomec_vigencia_historial_eliminar_registro', {
        p_nivel:nivel, p_organizacion_id:organizacionId, p_historial_id:id
      });
      if (error) throw error;
      if (!data || data.ok !== true || !Number.isInteger(Number(data.eliminados)) || Number(data.eliminados) < 1) {
        throw new Error('Supabase no confirmó la eliminación del registro.');
      }
      const ok = await cargar();
      if (!ok) { estadoMensaje('Supabase confirmó la eliminación, pero no se pudo verificar el historial recargado. No repitas la operación; vuelve a cargar la herramienta.'); return; }
      render();
      estadoMensaje(Number(data.eliminados) === 2
        ? 'Movimiento eliminado definitivamente. Se eliminaron las dos entradas vinculadas del intercambio; la directiva vigente permanece intacta.'
        : 'Registro histórico eliminado definitivamente en Supabase. La directiva vigente permanece intacta.');
    } catch (error) {
      estadoMensaje('No se pudo eliminar el registro histórico: ' + (error.message || String(error)));
    } finally { guardando = false; actualizarControles(); render(); }
  }
  async function eliminarTodoHistorial() {
    if (cargando || guardando || cambiosPendientes.length || !estado.historial.length) return;
    if (!confirm(`Vas a eliminar DEFINITIVAMENTE los ${estado.historial.length} registros del historial de sucesiones de ${nombreOrganizacion || 'la organización activa'}. Esta acción no se puede deshacer. No se modificarán los cargos ni la directiva vigente. ¿Continuar?`)) return;
    const db = window.NEOMEC_SUPABASE;
    if (!db || !clave()) { estadoMensaje('No hay una sesión autenticada o un contexto válido para limpiar el historial.'); return; }
    guardando = true; actualizarControles();
    try {
      const {data,error} = await db.rpc('neomec_vigencia_historial_eliminar_todo', {
        p_nivel:nivel, p_organizacion_id:organizacionId
      });
      if (error) throw error;
      if (!data || data.ok !== true || !Number.isInteger(Number(data.eliminados))) {
        throw new Error('Supabase no confirmó la limpieza del historial.');
      }
      const ok = await cargar();
      if (!ok) { estadoMensaje('Supabase confirmó la limpieza, pero no se pudo verificar el resultado. No repitas la operación; vuelve a cargar la herramienta.'); return; }
      render();
      if (estado.historial.length !== 0) throw new Error('La consulta posterior todavía devuelve registros; revisa el historial antes de continuar.');
      estadoMensaje(`Historial de sucesiones eliminado definitivamente en Supabase (${data.eliminados} registros). La directiva vigente y sus cargos permanecen intactos.`);
    } catch (error) {
      estadoMensaje('No se pudo limpiar el historial de sucesiones: ' + (error.message || String(error)));
    } finally { guardando = false; actualizarControles(); render(); }
  }

  async function crearCargo() {
    if (cargando || guardando) return;
    if (!window.NEOMEC_SUPABASE || !clave()) { estadoMensaje('No hay una sesión autenticada o un contexto válido para crear cargos.'); return; }
    if (cambiosPendientes.length) { estadoMensaje('Guarda o descarta primero los reemplazos pendientes antes de crear otro cargo.'); return; }
    const input=$('gvs-nuevo-cargo'), etiqueta=input.value.trim();
    if (!etiqueta) { estadoMensaje('Escribe el nombre del cargo que quieres agregar.'); input.focus(); return; }
    if (estado.cargos.some(c => String(c.etiqueta || c.cargo).trim().toLocaleLowerCase() === etiqueta.toLocaleLowerCase())) { estadoMensaje('Ese cargo ya existe en esta organización.'); return; }
    const slug=etiqueta.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,'_').replace(/^_|_$/g,'')||'CARGO';
    const codigo='ADICIONAL_'+slug+'_'+Date.now().toString(36).toUpperCase();
    guardando=true; actualizarControles();
    const crear=$('gvs-crear-cargo');
    if (crear) crear.disabled=true;
    let creacionConfirmada=false;
    try {
      const {data,error}=await window.NEOMEC_SUPABASE.rpc('neomec_vigencia_crear_cargo_adicional',{p_nivel:nivel,p_organizacion_id:organizacionId,p_cargo:codigo,p_etiqueta:etiqueta});
      if (error) { estadoMensaje('No se pudo crear el cargo adicional: '+error.message); return; }
      if (!data || !Array.isArray(data.cargos)) { estadoMensaje('Supabase no confirmó la creación del cargo. Recarga la pantalla antes de volver a intentarlo.'); return; }
      const ok=await cargar();
      if (!ok) { estadoMensaje('Supabase creó el cargo, pero no se pudo recargar la ficha. No vuelvas a crearlo; vuelve a abrir la herramienta para consultar el resultado.'); return; }
      const creado=estado.cargos.find(c=>c.cargo===codigo && !c.fijo);
      if (!creado) { estadoMensaje('Supabase respondió, pero el cargo recién creado no apareció en la consulta posterior. No repitas la creación; revisa la lista al volver a abrir la herramienta.'); return; }
      cargoAdicionalEditando=codigo;
      creacionConfirmada=true;
    } catch (error) {
      estadoMensaje('No se pudo completar la creación del cargo adicional: '+(error.message || String(error)));
    } finally {
      guardando=false; actualizarControles();
      if (creacionConfirmada) {
        render();
        const form=document.querySelector(`[data-form-reemplazo="${CSS.escape(codigo)}"]`);
        const primero=form && form.querySelector('[name="nuevo"]');
        if (primero) { primero.focus(); primero.scrollIntoView({behavior:'smooth',block:'center'}); }
        estadoMensaje(`Cargo adicional ${etiqueta} creado y verificado. La ficha quedó lista para ingresar titular, RUT y vigencia.`);
      }
    }
  }
  async function quitarCargo(card) {
    if (cargando || guardando) return;
    if (!window.NEOMEC_SUPABASE || !clave()) { estadoMensaje('No hay una sesión autenticada o un contexto válido para quitar cargos.'); return; }
    if (cambiosPendientes.length) { estadoMensaje('Guarda o descarta primero los reemplazos pendientes antes de quitar un cargo.'); return; }
    if (!confirm('¿Quitar este cargo adicional? Su historial se conservará.')) return;
    const {data,error}=await window.NEOMEC_SUPABASE.rpc('neomec_vigencia_quitar_cargo',{p_nivel:nivel,p_organizacion_id:organizacionId,p_cargo:card.dataset.cargo});
    if (error) { estadoMensaje('No se pudo quitar el cargo adicional: '+error.message); return; }
    if (!data || !Array.isArray(data.cargos)) { estadoMensaje('Supabase no confirmó la operación. Recarga la pantalla.'); return; }
    if (await cargar()) { render(); estadoMensaje('Cargo adicional retirado; la operación y su historial fueron recargados desde Supabase.'); }
  }
  async function terminarVigencia(card) {
    if (cargando || guardando || cambiosPendientes.length) return;
    if (!window.NEOMEC_SUPABASE || !clave()) { estadoMensaje('No hay una sesión autenticada o un contexto válido para finalizar la titularidad.'); return; }
    const cargo = card.dataset.cargo;
    const actual = estado.cargos.find(c => c.cargo === cargo);
    if (!actual || !actual.fijo || !actual.titular || actual.titular === 'Vacante') return;
    if (!confirm(`¿Finalizar la titularidad de ${actual.etiqueta || cargo} (${actual.titular}) desde hoy, dejando el cargo vacante y conservando su vigencia institucional? La operación quedará registrada en el historial.`)) return;
    guardando = true; actualizarControles();
    try {
      const {data,error}=await window.NEOMEC_SUPABASE.rpc('neomec_vigencia_terminar_cargo',{
        p_nivel:nivel,p_organizacion_id:organizacionId,p_cargo:cargo,
        p_motivo:'Término de titularidad sin reemplazo inmediato'
      });
      if (error) { estadoMensaje('No se pudo finalizar la titularidad: '+error.message); return; }
      if (!data || !Array.isArray(data.cargos) || !Array.isArray(data.historial)) {
        estadoMensaje('Supabase no confirmó el término de vigencia. Recarga antes de repetir la operación.'); return;
      }
      const ok=await cargar();
      if (ok) {
        render();
        const vacante=estado.cargos.find(c=>c.cargo===cargo);
        estadoMensaje(vacante && vacante.titular==='Vacante'
          ? `La titularidad de ${actual.etiqueta || cargo} finalizó. El cargo permanece vacante y conserva su término institucional.`
          : 'La operación fue aceptada, pero no se pudo verificar el estado vacante en la consola.');
      } else {
        estadoMensaje('Supabase confirmó el término, pero no se pudo volver a consultar el resultado. No repitas la operación.');
      }
    } finally { guardando=false; actualizarControles(); render(); }
  }
  async function prepararRenovacion(form) {
    if (cargando || guardando || cambiosPendientes.length) return;
    const fd=new FormData(form);
    const hasta=String(fd.get('hasta')||'').trim();
    if (!fechaValida(hasta) || hasta<=fechaHoy()) {
      estadoMensaje('El nuevo término institucional debe ser una fecha válida posterior a hoy.'); return;
    }
    const principales=['PRESIDENTE','SECRETARIO','TESORERO'];
    const propuestas=principales.map(codigo=>{
      const actual=estado.cargos.find(c=>c.cargo===codigo);
      return {
        cargo:codigo, etiqueta:actual.etiqueta || codigo,
        anterior:actual.titular, rutAnterior:actual.rut,
        nuevo:String(fd.get('titular_'+codigo)||'').trim(),
        rutNuevo:String(fd.get('rut_'+codigo)||'').trim(),
        fecha:fechaHoy(), motivo:'Renovación de período institucional'
      };
    });
    if (propuestas.some(x=>!x.nuevo||!x.rutNuevo)) {
      estadoMensaje('Completa el nombre y RUT de Presidente, Secretario y Tesorero.'); return;
    }
    const normaliza=v=>String(v||'').toUpperCase().replace(/[^0-9K]/g,'');
    const ruts=propuestas.map(x=>normaliza(x.rutNuevo));
    if (new Set(ruts).size!==3) { estadoMensaje('Una persona no puede ocupar dos cargos principales simultáneamente.'); return; }
    const draft=clonarEstado(estado);
    propuestas.forEach(x=>{
      const cargo=draft.cargos.find(c=>c.cargo===x.cargo);
      cargo.titular=x.nuevo; cargo.rut=x.rutNuevo; cargo.desde=fechaHoy(); cargo.hasta=hasta;
    });
    estado=draft;
    cambiosPendientes=propuestas;
    render();
    estadoMensaje('Nueva directiva aceptada para los tres cargos. Todavía no se ha guardado; pulsa «Guardar directiva» para confirmar la renovación en una sola operación.');
  }
  async function registrarReemplazo(form) {
    const cargoId = form.dataset.formReemplazo;
    const actual = estado.cargos.find(c => c.cargo === cargoId);
    if (!actual || cambiosPendientes.some(x => x.cargo === cargoId) || guardando || cargando) return;
    if (cargosResultadoIncierto.has(cargoId)) { estadoMensaje('El resultado del último guardado no pudo comprobarse. No repitas la operación; vuelve a abrir la herramienta para consultar el estado real en Supabase.'); return; }
    const fd = new FormData(form);
    const nuevo = String(fd.get('nuevo') || '').trim();
    const rutNuevo = String(fd.get('rutNuevo') || '').trim();
    const fecha = String(fd.get('fecha') || '').trim();
    const hasta = String(fd.get('hasta') || '').trim();
    const motivo = String(fd.get('motivo') || '').trim();
    if (!nuevo || !rutNuevo || !fechaValida(fecha)) { estadoMensaje('Completa el nombre, el RUT y una fecha efectiva válida.'); return; }
    if (fecha > fechaHoy()) { estadoMensaje('La fecha efectiva no puede ser futura. Puedes registrar un cambio de hoy o uno anterior, indicando la fecha real en que ocurrió.'); return; }
    if (!actual.fijo) {
      if (!window.NEOMEC_SUPABASE || !clave()) { estadoMensaje('No se guardó: falta conexión autenticada a Supabase o contexto organizacional válido.'); return; }
      if (fecha > fechaHoy() || (hasta && (!fechaValida(hasta) || hasta < fecha || hasta < fechaHoy()))) {
        estadoMensaje('Revisa las fechas: el inicio no puede ser futuro y el término debe ser válido, igual o posterior al inicio y no anterior a hoy.'); return;
      }
      const normaliza=v=>String(v||'').toUpperCase().replace(/[^0-9K]/g,'');
      const mismoTitular=String(actual.titular||'').trim()===nuevo && normaliza(actual.rut)===normaliza(rutNuevo);
      const mismoDesde=String(actual.desde||'')===fecha;
      const mismoHasta=String(actual.hasta||'')===hasta;
      if (mismoTitular && mismoDesde && mismoHasta) {
        estadoMensaje(`No hay cambios en ${actual.etiqueta || cargoId}. No se creó otro registro histórico.`);
        return;
      }
      const estadoAntes=clonarEstado(estado);
      const originalAntes=estadoOriginal ? clonarEstado(estadoOriginal) : null;
      const submit=form.querySelector('button[type="submit"]');
      guardando=true; actualizarControles();
      if (submit) submit.disabled=true;
      let guardadoVerificado=false;
      try {
        const {data,error}=await window.NEOMEC_SUPABASE.rpc('neomec_vigencia_guardar_titular_adicional',{
          p_nivel:nivel,p_organizacion_id:organizacionId,p_cargo:cargoId,
          p_nuevo:nuevo,p_rut_nuevo:rutNuevo,p_fecha:fecha,p_hasta:hasta || null,
          p_motivo:motivo || (actual.titular && actual.titular !== 'Vacante' ? 'Reemplazo de titular en cargo adicional' : 'Asignación inicial de titular a cargo adicional')
        });
        if (error) {
          estadoMensaje('Supabase rechazó el cambio: '+error.message+'. Lo que escribiste sigue en la ficha para que puedas corregirlo.');
          return;
        }
        if (!data || !Array.isArray(data.cargos) || !Array.isArray(data.historial)) {
          cargosResultadoIncierto.add(cargoId);
          estadoMensaje('Supabase respondió sin confirmación completa. No vuelvas a guardar todavía: vuelve a abrir la herramienta para comprobar si el cambio quedó registrado. Los campos escritos se mantienen en pantalla.');
          return;
        }
        const recargado=await cargar();
        if (!recargado) {
          cargosResultadoIncierto.add(cargoId);
          estado=estadoAntes; estadoOriginal=originalAntes;
          estadoMensaje('Supabase aceptó el cambio, pero no se pudo comprobar con una nueva consulta. No repitas el guardado; los datos escritos se mantienen en la ficha.');
          return;
        }
        const confirmado=estado.cargos.find(c=>c.cargo===cargoId);
        const coincide=confirmado && String(confirmado.titular||'').trim()===nuevo && normaliza(confirmado.rut)===normaliza(rutNuevo) && String(confirmado.desde||'')===fecha && String(confirmado.hasta||'')===hasta;
        if (!coincide) {
          cargosResultadoIncierto.add(cargoId);
          estadoMensaje('La consulta posterior no coincide con todos los datos enviados. La ficha conserva los valores que escribiste; revisa antes de volver a guardar.');
          return;
        }
        cargosResultadoIncierto.delete(cargoId);
        guardadoVerificado=true;
        cargoAdicionalEditando=null;
        estadoMensaje(`Titularidad de ${confirmado.etiqueta || cargoId} guardada y verificada en Supabase.`);
      } catch (error) {
        cargosResultadoIncierto.add(cargoId);
        estado=estadoAntes; estadoOriginal=originalAntes;
        estadoMensaje('No se pudo completar el guardado: '+(error.message || String(error))+'. Lo que escribiste sigue en la ficha.');
      } finally {
        guardando=false; actualizarControles();
        // Solo se vuelve a dibujar después de confirmar el guardado. En caso de error,
        // no se reemplaza el formulario y no se pierden los valores escritos.
        if (guardadoVerificado) render();
        else if (submit && submit.isConnected) submit.disabled=cargosResultadoIncierto.has(cargoId);
      }
      return;
    }
    const normaliza=v=>String(v||'').toUpperCase().replace(/[^0-9K]/g,'');
    const rutNormalizado=normaliza(rutNuevo);
    const cargoOrigen=estado.cargos.find(c=>c.cargo!==cargoId && c.fijo && c.titular && c.titular!=='Vacante' && normaliza(c.rut)===rutNormalizado);
    if (actual.titular !== 'Vacante' && fecha < actual.desde) { estadoMensaje('La fecha efectiva no puede ser anterior al inicio de la titularidad actual.'); return; }
    if (actual.hasta && fecha > actual.hasta) { estadoMensaje('La fecha efectiva no puede quedar después del término institucional del cargo.'); return; }
    if (cargoOrigen && ((cargoOrigen.desde && fecha < cargoOrigen.desde) || (cargoOrigen.hasta && fecha > cargoOrigen.hasta))) {
      estadoMensaje('La fecha efectiva debe estar dentro de la vigencia del cargo que actualmente ocupa el nuevo titular.'); return;
    }
    guardando=true; actualizarControles();
    let guardadoVerificado=false;
    let mensajeFinal='';
    try {
      const rpc = cargoOrigen ? 'neomec_vigencia_reubicar_titular' : (actual.titular === 'Vacante' ? 'neomec_vigencia_asignar_vacante' : 'neomec_vigencia_reemplazar');
      const args = cargoOrigen
        ? {p_nivel:nivel,p_organizacion_id:organizacionId,p_cargo_destino:cargoId,p_cargo_origen:cargoOrigen.cargo,p_nuevo:nuevo,p_rut_nuevo:rutNuevo,p_fecha:fecha,p_motivo:motivo || 'Intercambio o traslado de titularidad entre cargos principales'}
        : (actual.titular === 'Vacante'
          ? {p_nivel:nivel,p_organizacion_id:organizacionId,p_cargo:cargoId,p_nuevo:nuevo,p_rut_nuevo:rutNuevo,p_fecha:fecha,p_motivo:motivo || 'Asignación de titular a cargo vacante'}
          : {p_nivel:nivel,p_organizacion_id:organizacionId,p_cargo:cargoId,p_nuevo:nuevo,p_rut_nuevo:rutNuevo,p_fecha:fecha,p_motivo:motivo});
      const {data,error}=await window.NEOMEC_SUPABASE.rpc(rpc,args);
      if (error) { estadoMensaje('Supabase rechazó el cambio de titularidad: '+error.message+'. El formulario se mantiene para corregirlo.'); return; }
      if (!data || !Array.isArray(data.cargos) || !Array.isArray(data.historial)) {
        estadoMensaje('Supabase no devolvió la confirmación completa. No repitas el cambio; vuelve a consultar la directiva antes de intentarlo nuevamente. El formulario se mantiene en pantalla.'); return;
      }
      const ok=await cargar();
      if (ok) {
        const confirmado=estado.cargos.find(c=>c.cargo===cargoId);
        const coincideDestino=confirmado && normaliza(confirmado.rut)===normaliza(rutNuevo) && String(confirmado.titular||'').trim()===nuevo && String(confirmado.desde||'')===fecha;
        const confirmadoOrigen=cargoOrigen ? estado.cargos.find(c=>c.cargo===cargoOrigen.cargo) : null;
        // En un intercambio, el cargo de origen recibe al titular que ocupaba el destino.
        // Compararlo con cargoOrigen (el titular anterior del origen) invierte la comprobación
        // y provoca un falso error aunque la transacción y ambos historiales estén correctos.
        const coincideOrigen=!cargoOrigen || (confirmadoOrigen && normaliza(confirmadoOrigen.rut)===normaliza(actual.rut) && String(confirmadoOrigen.titular||'').trim()===String(actual.titular||'').trim() && String(confirmadoOrigen.desde||'')===fecha);
        const historialDestino=cargoOrigen && estado.historial.some(h=>normalizarCargo(h.cargo)===normalizarCargo(cargoId) && normaliza(h.rutAnterior)===normaliza(actual.rut) && normaliza(h.rutNuevo)===rutNormalizado && String(h.fechaEfectiva||'')===fecha);
        const historialOrigen=cargoOrigen && estado.historial.some(h=>normalizarCargo(h.cargo)===normalizarCargo(cargoOrigen.cargo) && normaliza(h.rutAnterior)===normaliza(cargoOrigen.rut) && normaliza(h.rutNuevo)===normaliza(actual.rut) && String(h.fechaEfectiva||'')===fecha);
        const historialCompleto=!cargoOrigen || (historialDestino && historialOrigen);
        if (coincideDestino && coincideOrigen && historialCompleto) {
          guardadoVerificado=true;
          editorCargo=null;
          mensajeFinal=cargoOrigen
            ? `Movimiento de titularidad registrado y verificado: ${cargoOrigen.etiqueta || cargoOrigen.cargo} ↔ ${actual.etiqueta || cargoId}. Ambas titularidades fueron verificadas con fecha efectiva ${formatoFecha(fecha)} y sus eventos históricos se guardaron en una sola operación.`
            : `Titularidad registrada y verificada para ${actual.etiqueta || cargoId}, con fecha efectiva ${formatoFecha(fecha)}.`;
        } else {
          // La recarga sí obtuvo el estado persistido: actualizar la vista evita dejar
          // tarjetas e historial obsoletos cuando falla una comprobación de consistencia.
          render();
          const formularioRecargado=document.querySelector(`form[data-form-reemplazo="${CSS.escape(cargoId)}"]`);
          if (formularioRecargado) {
            formularioRecargado.elements.namedItem('nuevo').value=nuevo;
            formularioRecargado.elements.namedItem('rutNuevo').value=rutNuevo;
            formularioRecargado.elements.namedItem('fecha').value=fecha;
            formularioRecargado.elements.namedItem('motivo').value=motivo;
          }
          mensajeFinal='La operación está guardada en Supabase, pero la verificación de los dos cargos o de sus eventos históricos detectó una diferencia. La pantalla se actualizó con los datos reales y conservó el formulario; no repitas la operación.';
        }
      } else {
        mensajeFinal='Supabase confirmó la operación, pero no se pudo verificar la recarga. No repitas el cambio; vuelve a consultar la directiva.';
      }
    } catch (error) {
      mensajeFinal='No se pudo completar el cambio de titularidad: '+(error && error.message ? error.message : String(error))+'. No se pudo confirmar el resultado. Consulta nuevamente la directiva antes de volver a intentarlo.';
    } finally {
      guardando=false;
      actualizarControles();
      // No reconstruir el formulario cuando hay error: conserva los datos ingresados.
      if (guardadoVerificado) render();
      if (mensajeFinal) estadoMensaje(mensajeFinal);
    }
    return;
  }
  async function guardarDirectiva() {
    if (guardando || cargando) return;
    if (!cambiosPendientes.length) {
      estadoMensaje('No hay cambios aceptados. La consulta no requiere guardar ni modifica Supabase.');
      actualizarControles(); return;
    }
    const pendientes = cambiosPendientes.length;
    if (!confirm(`Vas a confirmar ${pendientes} cambio(s) de titularidad en ${nombreOrganizacion}. Supabase actualizará la directiva, el historial y los registros de compatibilidad en una sola operación. ¿Continuar?`)) return;
    guardando = true; actualizarControles();
    try {
      const ok = await guardarEstado('Directiva guardada, consultada nuevamente y verificada desde Supabase.');
      if (ok) {
        editorCargo = null;
        estadoMensaje(`Se guardaron y verificaron ${pendientes} cambio(s). La consola muestra los datos recuperados nuevamente desde Supabase.`);
      }
    } finally {
      guardando = false; actualizarControles(); render();
    }
  }
  async function descartarCambios() {
    if (guardando || cargando || !cambiosPendientes.length) return;
    if (!cambiosPendientes.length) return;
    if (!confirm('¿Descartar los cambios aceptados que todavía no se han guardado?')) return;
    editorCargo = null;
    const ok = await cargar();
    if (ok) { render(); estadoMensaje('Cambios pendientes descartados. Se recuperó nuevamente la directiva original desde Supabase.'); }
  }
  async function abrir(c) {
    if (!cargarContexto(c)) { alert('Esta herramienta requiere un contexto activo de sindicato o federación con organización identificable.'); return; }
    const cargoUsuario = String(c.cargo || '').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '_');
    if (!["PRESIDENTE","PRESIDENTA","SECRETARIO","SECRETARIA","SECRETARIO/A","SECRETARIA/O","TESORERO","TESORERA","TESORERO/A","TESORERA/O","VIGENCIA_PENDIENTE"].includes(cargoUsuario)) { alert('La gestión de vigencia está disponible para Presidencia, Secretaría y Tesorería.'); return; }
    estado = nuevoEstado(); estadoOriginal = null; cambiosPendientes = []; editorCargo = null; cargoAdicionalEditando = null; cargosResultadoIncierto.clear();
    fechaActualizacion = '';
    mostrarPantalla('vigenciaCard');
    estadoMensaje('Consultando la directiva vigente en Supabase. Esta consulta no modifica datos.');
    render();
    const ok = await cargar();
    if (ok) render();
  }
  function inicializar() {
    const cards = $('gvs-cargos');
    if (!cards) return;
    cards.addEventListener('click', async event => {
      const btn = event.target.closest('button[data-action]');
      if (!btn) return;
      const card = btn.closest('.gvs-cargo');
      if (!card) return;
      const action = btn.dataset.action;
      if (action === 'cancelar-reemplazo') { editorCargo = null; cargoAdicionalEditando = null; render(); return; }
      if (action === 'editar-adicional') { cargoAdicionalEditando = card.dataset.cargo; render(); const form=document.querySelector(`[data-form-reemplazo="${CSS.escape(cargoAdicionalEditando)}"]`); if (form) form.querySelector('[name="nuevo"]').focus(); return; }
      if (action === 'reemplazo') {
        const c = estado.cargos.find(x => x.cargo === card.dataset.cargo);
        if (!c || (c.fijo && (!c.desde || (c.titular !== 'Vacante' && (!c.titular || !c.rut))))) { estadoMensaje('No existe una titularidad o vacante válida para completar este cargo principal.'); return; }
        editorCargo = c.cargo; render();
        const form = document.querySelector(`[data-form-reemplazo="${CSS.escape(editorCargo)}"]`);
        if (form) form.querySelector('[name="nuevo"]').focus();
        return;
      }
      if (action === 'quitar') { await quitarCargo(card); return; }
      if (action === 'terminar') { await terminarVigencia(card); return; }
    });
    const historial = $('gvs-historial');
    if (historial) historial.addEventListener('click', async event => {
      const btn = event.target.closest('button[data-history-delete]');
      if (btn) await eliminarRegistroHistorial(btn.dataset.historyDelete);
    });
    const borrarTodo = $('gvs-eliminar-historial');
    if (borrarTodo) borrarTodo.addEventListener('click', () => eliminarTodoHistorial());
    const renovacion = $('gvs-renovacion');
    if (renovacion) renovacion.addEventListener('submit', async event => {
      const form=event.target.closest('#gvs-renovacion-form');
      if (!form) return;
      event.preventDefault(); await prepararRenovacion(form);
    });
    cards.addEventListener('submit', async event => {
      const form = event.target.closest('form[data-form-reemplazo]');
      if (!form) return;
      event.preventDefault(); await registrarReemplazo(form);
    });
    $('gvs-crear-cargo').addEventListener('click', () => crearCargo());
    $('gvs-guardar').addEventListener('click', () => guardarDirectiva());
    const descartar = $('gvs-descartar'); if (descartar) descartar.addEventListener('click', () => descartarCambios());
    actualizarControles();
    document.addEventListener('keydown', event => { if (event.key === 'Escape' && editorCargo) { editorCargo = null; render(); } });
  }
  window.NEOMECVigenciaSucesion = { abrir };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inicializar); else inicializar();
})();
