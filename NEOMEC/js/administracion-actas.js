/* NEOMEC · Administración de Actas.
 * Secretaría trabaja sobre el formulario institucional existente. El PDF
 * preparado desde ese formulario se guarda y se conserva idéntico durante la
 * revisión de Asamblea, la aceptación de Presidencia y el Archivo Oficial.
 */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const SECTION_META = {
    ACTAS: { title: "ACTAS · En elaboración" },
    ASAMBLEA: { title: "APROBACIÓN ASAMBLEA" },
    PRESIDENTE: { title: "ACEPTACIÓN INSTITUCIONAL" }
  };

  let activeSection = "ACTAS";
  let meetingRows = [];
  let selectedMeetingId = null;
  let selectedDetail = null;
  let loading = false;
  let detailLoading = false;
  let detailRequestToken = 0;
  const secretaryDrafts = new Map();
  const participationDrafts = new Map();
  let draftDirty = false;
  let draftSaving = false;
  let draftRevision = 0;
  let draftSavedAt = null;
  let pdfPresentacionPreparado = null;
  let pdfPresentacionActaId = null;
  let pdfPresentacionObjectUrl = null;
  let pdfBorradorInfo = null;
  let pdfInlineObjectUrl = null;
  let pdfInlineLoadToken = 0;

  function cargoNormalizado(cargo) {
    return typeof normalizarCargoSindical === "function"
      ? normalizarCargoSindical(cargo)
      : String(cargo || "").trim().toUpperCase();
  }

  function contextoValido() {
    const c = typeof NEOMEC !== "undefined" ? NEOMEC.contextoActivo : null;
    if (!c || !["SINDICATO", "FEDERACION"].includes(c.tipo) || !c.entidadId) return false;
    return ["SECRETARIO", "SECRETARIA", "SECRETARIO/A", "SECRETARIA/O", "PRESIDENTE", "PRESIDENTA", "PRESIDENTE/A", "TESORERO", "TESORERA", "TESORERO/A", "TESORERA/O"].includes(cargoNormalizado(c.cargo));
  }

  function mensaje(texto, error) {
    const el = $("administracionActasMensaje");
    if (!el) return;
    el.textContent = texto || "";
    el.classList.toggle("is-error", Boolean(error));
  }

  function fechaVisible(valor, incluirHora) {
    if (!valor) return "No registrada";
    const raw = String(valor);
    const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw + "T12:00:00" : raw);
    if (Number.isNaN(d.getTime())) return "No registrada";
    return new Intl.DateTimeFormat("es-CL", incluirHora
      ? { dateStyle: "medium", timeStyle: "short" }
      : { dateStyle: "medium" }).format(d);
  }

  function texto(valor, fallback) {
    const s = String(valor ?? "").trim();
    return s || fallback || "No registrado";
  }

  function normalizarComparacion(valor) {
    return String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleUpperCase("es-CL");
  }

  function etiquetaEstado(estado) {
    const map = {
      EN_PREPARACION: "NO INICIADA",
      EN_ELABORACION: "EN ELABORACIÓN",
      PENDIENTE_APROBACION: "PENDIENTE ASAMBLEA",
      APROBADA: "PENDIENTE ACEPTACIÓN",
      FIRMADA: "FIRMADA",
      RECHAZADA: "RECHAZADA · PENDIENTE ACEPTACIÓN INSTITUCIONAL"
    };
    return map[String(estado || "").toUpperCase()] || String(estado || "ESTADO NO IDENTIFICADO").replaceAll("_", " ");
  }

  function seccionDeFila(row) {
    if (row.aceptadaInstitucionalmente) return null;
    const estado = String(row.acta?.estado || "").toUpperCase();
    if (!row.acta) return "ACTAS";
    if (["EN_PREPARACION", "EN_ELABORACION"].includes(estado)) return "ACTAS";
    if (estado === "PENDIENTE_APROBACION") return "ASAMBLEA";
    if (estado === "APROBADA" || estado === "RECHAZADA") {
      // Las decisiones finales de Asamblea pasan a Presidencia para aceptación
      // institucional, tanto si fueron aprobadas como rechazadas definitivamente.
      return "PRESIDENTE";
    }
    return null;
  }

  function contar(seccion) {
    return meetingRows.filter((row) => {
      if (seccionDeFila(row) !== seccion || !row.acta) return false;
      const estado = String(row.acta.estado || "").toUpperCase();
      if (seccion === "ACTAS") return ["EN_PREPARACION", "EN_ELABORACION"].includes(estado);
      if (seccion === "ASAMBLEA") return estado === "PENDIENTE_APROBACION";
      if (seccion === "PRESIDENTE") return ["APROBADA", "RECHAZADA"].includes(estado);
      return false;
    }).length;
  }

  function crearElemento(tag, className, contenido) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (contenido !== undefined && contenido !== null) el.textContent = String(contenido);
    return el;
  }

  // Controles de ampliación visual. Solo modifican la presentación en pantalla;
  // no alteran los campos ni la copia utilizada para generar el PDF oficial.
  function agregarControlesZoom(toolbar, target, inicial = 1) {
    let zoom = inicial;
    const controls = crearElemento('div', 'neomec-actas-zoom-controls');
    const minus = crearElemento('button', 'neomec-actas-zoom-button', '−');
    minus.type = 'button';
    minus.setAttribute('aria-label', 'Disminuir tamaño');
    const value = crearElemento('span', 'neomec-actas-zoom-value', '100%');
    const plus = crearElemento('button', 'neomec-actas-zoom-button', '+');
    plus.type = 'button';
    plus.setAttribute('aria-label', 'Aumentar tamaño');
    const apply = () => {
      target.style.zoom = String(zoom);
      value.textContent = Math.round(zoom * 100) + '%';
      minus.disabled = zoom <= 0.7;
      plus.disabled = zoom >= 1.5;
    };
    minus.addEventListener('click', () => { zoom = Math.max(0.7, Math.round((zoom - 0.1) * 10) / 10); apply(); });
    plus.addEventListener('click', () => { zoom = Math.min(1.5, Math.round((zoom + 0.1) * 10) / 10); apply(); });
    controls.append(minus, value, plus);
    toolbar.appendChild(controls);
    apply();
    return controls;
  }

  function crearSeccion(numero, titulo) {
    const section = crearElemento("section", "neomec-actas-doc-section");
    const heading = crearElemento("h2", "neomec-actas-doc-section-title");
    heading.appendChild(crearElemento("span", "neomec-actas-doc-number", numero));
    heading.appendChild(crearElemento("span", "", titulo));
    section.appendChild(heading);
    return section;
  }

  function agregarCampo(parent, etiqueta, valor, className) {
    const field = crearElemento("div", "neomec-actas-doc-field" + (className ? " " + className : ""));
    field.appendChild(crearElemento("span", "neomec-actas-doc-label", etiqueta));
    field.appendChild(crearElemento("div", "neomec-actas-doc-value", valor));
    parent.appendChild(field);
    return field;
  }

  function agregarNota(parent, contenido) {
    parent.appendChild(crearElemento("p", "neomec-actas-doc-note", contenido));
  }

  function marcarBorradorModificado() {
    draftDirty = true;
    draftRevision += 1;
    invalidarPdfPresentacion();
    const status = $("administracionActasDraftStatus");
    if (status) status.textContent = "Hay cambios sin guardar.";
  }

  function agregarEditor(parent, clave, etiqueta, placeholder) {
    const value = secretaryDrafts.get(clave) || "";
    if (!puedeEditarBorrador()) {
      if (value) agregarCampo(parent, etiqueta, value);
      return null;
    }
    const wrap = crearElemento("label", "neomec-actas-editor");
    wrap.dataset.pdfDraftLabel = etiqueta;
    wrap.appendChild(crearElemento("span", "neomec-actas-editor-label", etiqueta));
    const area = document.createElement("textarea");
    area.rows = 3;
    area.maxLength = 3000;
    area.placeholder = placeholder || "Escriba una síntesis breve y fiel a los antecedentes…";
    area.value = value;
    area.dataset.actasDraft = clave;
    area.addEventListener("input", () => {
      secretaryDrafts.set(clave, area.value);
      marcarBorradorModificado();
    });
    wrap.appendChild(area);
    parent.appendChild(wrap);
    return area;
  }

  function agregarEditorLinea(parent, clave, etiqueta, placeholder) {
    const value = secretaryDrafts.get(clave) || "";
    if (!puedeEditarBorrador()) {
      agregarCampo(parent, etiqueta, texto(value, "No registrado"));
      return null;
    }
    const wrap = crearElemento("label", "neomec-actas-editor neomec-actas-editor-linea");
    wrap.dataset.pdfDraftLabel = etiqueta;
    wrap.appendChild(crearElemento("span", "neomec-actas-editor-label", etiqueta));
    const input = document.createElement("input");
    input.type = "text";
    input.maxLength = 240;
    input.className = "neomec-actas-editor-input";
    input.placeholder = placeholder || "Indique lugar o plataforma";
    input.value = value;
    input.dataset.actasDraft = clave;
    input.addEventListener("input", () => {
      secretaryDrafts.set(clave, input.value);
      marcarBorradorModificado();
    });
    wrap.appendChild(input);
    parent.appendChild(wrap);
    return input;
  }

  function renderNav() {
    document.querySelectorAll("[data-actas-seccion]").forEach((button) => {
      const section = button.dataset.actasSeccion;
      const active = section === activeSection;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
      const count = button.querySelector("[data-actas-count]");
      if (count) count.textContent = String(contar(section));
    });
  }

  function renderList() {
    const list = $("administracionActasLista");
    if (!list) return;
    list.replaceChildren();
    const rows = meetingRows.filter((row) => seccionDeFila(row) === activeSection);
    const ordered = rows.slice().sort((a, b) => new Date(b.cerrada_en || b.creada_en) - new Date(a.cerrada_en || a.creada_en));

    if (!ordered.length) {
      const emptyMessages = {
        ACTAS: "No hay reuniones cerradas pendientes de elaboración o continuación de acta en este contexto.",
        ASAMBLEA: "No hay actas pendientes de decisión de la Asamblea.",
        PRESIDENTE: "No hay actas pendientes de aceptación institucional."
      };
      list.appendChild(crearElemento("div", "neomec-actas-empty", emptyMessages[activeSection]));
      return;
    }

    ordered.forEach((row) => {
      const button = crearElemento("button", "neomec-actas-item");
      button.type = "button";
      button.setAttribute("aria-expanded", selectedMeetingId === row.id ? "true" : "false");
      const top = crearElemento("span", "neomec-actas-item-top");
      top.appendChild(crearElemento("span", "neomec-actas-item-title", row.titulo || "Reunión sin título"));
      const statusClass = !row.acta ? "is-warning" : (row.acta.estado === "PENDIENTE_APROBACION" || row.acta.estado === "APROBADA" || row.acta.estado === "RECHAZADA" ? "is-pending" : "is-work");
      top.appendChild(crearElemento("span", "neomec-actas-status " + statusClass, !row.acta ? "SIN ACTA ASOCIADA" : etiquetaEstado(row.acta.estado)));
      button.appendChild(top);
      const meta = crearElemento("span", "neomec-actas-item-meta");
      meta.appendChild(crearElemento("span", "", "Cierre: " + fechaVisible(row.cerrada_en)));
      meta.appendChild(crearElemento("span", "", "Modalidad: " + texto(row.modalidad_participacion || row.tipo_reunion).replaceAll("_", " ")));
      button.appendChild(meta);
      button.addEventListener("click", () => {
        if (draftDirty && !window.confirm('Hay cambios sin guardar. Si continúas, se perderán. ¿Deseas salir sin guardarlos?')) return;
        selectedMeetingId = selectedMeetingId === row.id ? null : row.id;
        invalidarPdfPresentacion();
        detailRequestToken += 1;
        detailLoading = false;
        selectedDetail = null;
        draftDirty = false;
        draftSavedAt = null;
        renderList();
        if (selectedMeetingId) cargarDetalleSeleccionado(row);
        else renderSelected();
      });
      list.appendChild(button);
    });
  }

  async function consultarAntecedentes(row) {
    const reunionId = row.id;
    if (["ASAMBLEA", "PRESIDENTE"].includes(activeSection) && row.acta?.id && ["PENDIENTE_APROBACION", "APROBADA", "RECHAZADA"].includes(String(row.acta.estado || "").toUpperCase())) {
      const { data: snapshot, error } = await supabaseClient.rpc("neomec_acta_obtener_version_presentada", { p_acta_id: row.acta.id });
      if (error) throw new Error("Versión presentada: " + error.message);
      if (!snapshot || !snapshot.antecedentes) throw new Error("Supabase no devolvió la instantánea documental presentada.");
      const source = snapshot.antecedentes;
      return {
        participantes: source.participantes || [],
        asistencia: source.asistencia || [],
        temario: source.temario || [],
        exposiciones: source.exposiciones || [],
        intervenciones: source.intervenciones || [],
        grabaciones: source.grabaciones || [],
        rolesParticipacion: new Map((snapshot.roles_participacion || []).filter(x => x.persona_id).map(x => [String(x.persona_id), { label: x.label || "", source: x.source || "NEOMEC" }])),
        opciones: source.opciones || [],
        acuerdos: source.acuerdos || [],
        votaciones: source.votaciones || [],
        votos: source.votos || [],
        snapshot
      };
    }
    const requests = await Promise.all([
      supabaseClient.from("neomec_mesa_participantes").select("id,nombre,persona_id,estado,ingreso_en,salida_en").eq("reunion_id", reunionId).order("ingreso_en", { ascending: true }),
      supabaseClient.from("neomec_mesa_asistencia_detalle").select("persona_id,socio_nombre,asistio").eq("reunion_id", reunionId),
      supabaseClient.from("neomec_mesa_temario").select("id,orden,titulo,expositor,detalle").eq("reunion_id", reunionId).order("orden", { ascending: true }),
      supabaseClient.from("neomec_mesa_exposiciones").select("id,orden,modalidad,nombre,institucion,tema,segundo_inicio,segundo_fin,inicio_en,fin_en").eq("reunion_id", reunionId).order("orden", { ascending: true }),
      supabaseClient.from("neomec_mesa_turnos").select("id,nombre,persona_id,estado,orden,solicitado_en,concedido_en,finalizado_en,segundo_exposicion_inicio").eq("reunion_id", reunionId).order("orden", { ascending: true }),
      supabaseClient.from("neomec_mesa_grabaciones").select("id,tipo,turno_id,exposicion_id,nombre,audio_path,mime_type,duracion_segundos,segundo_en_exposicion,creado_en").eq("reunion_id", reunionId).order("creado_en", { ascending: true }),
      supabaseClient.from("neomec_mesa_acuerdos").select("id,titulo,descripcion,creado_en").eq("reunion_id", reunionId).order("creado_en", { ascending: true })
    ]);
    const labels = ["Participantes", "Asistencia", "Temario", "Exposiciones", "Intervenciones", "Grabaciones", "Acuerdos"];
    requests.forEach((response, index) => {
      if (response.error) throw new Error(labels[index] + ": " + response.error.message);
    });
    const acuerdos = requests[6].data || [];
    let opciones = [], votaciones = [], votos = [];
    if (acuerdos.length) {
      const ids = acuerdos.map((item) => item.id);
      const [opResp, votResp] = await Promise.all([
        supabaseClient.from("neomec_mesa_acuerdo_opciones").select("id,acuerdo_id,orden,etiqueta").in("acuerdo_id", ids).order("orden", { ascending: true }),
        supabaseClient.from("neomec_mesa_votaciones").select("id,acuerdo_id,estado,resultado_estado,resultado,cerrada_en,tratamiento_blancos").in("acuerdo_id", ids)
      ]);
      if (opResp.error) throw new Error("Opciones de votación: " + opResp.error.message);
      if (votResp.error) throw new Error("Votaciones: " + votResp.error.message);
      opciones = opResp.data || [];
      votaciones = votResp.data || [];
      const cerradas = votaciones.filter((item) => item.cerrada_en).map((item) => item.id);
      if (cerradas.length) {
        const votosResp = await supabaseClient.from("neomec_mesa_votos").select("id,votacion_id,nombre_participante,opcion_id,tipo_voto").in("votacion_id", cerradas);
        if (votosResp.error) throw new Error("Votos: " + votosResp.error.message);
        votos = votosResp.data || [];
      }
    }
    const rolesParticipacion = new Map();
    const fechaReunion = String(row.creada_en || row.cerrada_en || new Date().toISOString()).slice(0, 10);
    const esFederativa = String(row.nivel_organizacion || '').toUpperCase() === 'FEDERACION' || !!row.federacion_id;
    const nombresSindicales = new Map();
    const nombreSindicato = (sindicatoId) => {
      const id = String(sindicatoId || '');
      if (nombresSindicales.has(id)) return nombresSindicales.get(id);
      const organizaciones = (typeof NEOMEC !== 'undefined' && Array.isArray(NEOMEC.organizaciones)) ? NEOMEC.organizaciones : [];
      const afiliaciones = (typeof NEOMEC !== 'undefined' && Array.isArray(NEOMEC.afiliacionesSindicales)) ? NEOMEC.afiliacionesSindicales : [];
      const org = organizaciones.find(x => String(x.id || x.organizacionId || '') === id);
      const afiliacion = afiliaciones.find(x => String(x.sindicato_id || '') === id);
      return (org && (org.nombre || org.nombreEntidad)) || (afiliacion && afiliacion.sindicato_nombre) || '';
    };
    if (esFederativa) {
      const { data: padron, error: padronError } = await supabaseClient.rpc('neomec_mesa_listar_padron_federativo', {
        p_federacion_id: row.federacion_id,
        p_tipo_reunion: row.tipo_reunion,
        p_fecha: fechaReunion
      });
      if (padronError) throw new Error('Calidades de participación federativa: ' + padronError.message);
      const sindicatosPadron = [...new Set((padron || []).map(x => x.sindicato_id).filter(Boolean))];
      if (sindicatosPadron.length) {
        // La consulta queda limitada a los sindicatos que la RPC autorizada ya devolvió.
        const { data: nombres, error: nombresError } = await supabaseClient.from('sindicatos').select('id,nombre').in('id', sindicatosPadron);
        if (!nombresError) (nombres || []).forEach(x => { if (x.id && x.nombre) nombresSindicales.set(String(x.id), x.nombre); });
      }
      (padron || []).forEach(person => {
        if (!person.persona_id) return;
        const tipo = String(person.tipo_integrante || '').toUpperCase();
        const sindicato = nombreSindicato(person.sindicato_id);
        let label = '';
        if (tipo === 'DIRECTOR_FEDERATIVO') label = 'Director/a de la Federación';
        else if (tipo === 'DIRECTOR_SINDICAL') label = 'Dirigente' + (sindicato ? ' ' + sindicato : ' sindical');
        else if (tipo === 'SOCIO') label = 'Socio' + (sindicato ? ' ' + sindicato : '');
        if (label) rolesParticipacion.set(String(person.persona_id), { label, source: 'NEOMEC' });
      });
    } else if (row.sindicato_id) {
      const { data: dirigentes, error: dirigentesError } = await supabaseClient.rpc('neomec_mesa_listar_dirigentes_vigentes', {
        p_nivel: 'SINDICATO',
        p_organizacion_id: row.sindicato_id,
        p_fecha: fechaReunion
      });
      if (dirigentesError) throw new Error('Cargos vigentes para el acta: ' + dirigentesError.message);
      const entidadSindical = (typeof NEOMEC !== 'undefined' && NEOMEC.contextoActivo && NEOMEC.contextoActivo.nombreEntidad) || '';
      (dirigentes || []).forEach(person => {
        if (person.persona_id) rolesParticipacion.set(String(person.persona_id), { label: texto(person.cargo, 'Dirigente sindical') + ' · Sindicato' + (entidadSindical ? ' ' + entidadSindical : ''), source: 'NEOMEC' });
      });
      // El padrón de asistencia sindical corresponde a socios y directiva; quienes
      // no tienen cargo vigente identificado se consignan como Socio.
      (requests[1].data || []).forEach(person => {
        if (person.persona_id && !rolesParticipacion.has(String(person.persona_id))) {
          rolesParticipacion.set(String(person.persona_id), { label: 'Socio', source: 'REGLA' });
        }
      });
    }
    return {
      participantes: requests[0].data || [],
      asistencia: requests[1].data || [],
      temario: requests[2].data || [],
      exposiciones: requests[3].data || [],
      intervenciones: requests[4].data || [],
      grabaciones: requests[5].data || [],
      rolesParticipacion,
      opciones,
      acuerdos,
      votaciones,
      votos
    };
  }


  function renderIdentificacion(doc, row, contexto) {
    const section = crearSeccion("01", "IDENTIFICACIÓN");
    const grid = crearElemento("div", "neomec-actas-doc-grid");
    agregarCampo(grid, "Reunión", texto(row.titulo));
    agregarCampo(grid, "Tipo", texto(row.tipo_reunion).replaceAll("_", " "));
    agregarCampo(grid, "Organización", (row.nivel_organizacion === "FEDERACION" ? "Federación" : "Sindicato") + " · " + texto(contexto.nombreEntidad));
    agregarCampo(grid, "Inicio registrado", fechaVisible(row.creada_en, true));
    agregarCampo(grid, "Fecha de cierre", fechaVisible(row.cerrada_en, true));
    agregarCampo(grid, "Modalidad", texto(row.modalidad_participacion).replaceAll("_", " "));
    agregarEditorLinea(grid, String(row.id) + ":lugar_plataforma", "Lugar o plataforma", "Ej.: Santiago / plataforma Zoom");
    agregarCampo(grid, "Estado del acta", row.acta ? etiquetaEstado(row.acta.estado) : "Sin acta asociada");
    section.appendChild(grid);
    agregarNota(section, "El lugar o plataforma es un dato complementario que Secretaría puede completar para esta acta; no modifica los datos originales de la reunión.");
    doc.appendChild(section);
  }

  function claveParticipacion(reunionId, person) {
    return String(reunionId) + ':participacion:' + (person.persona_id || normalizarComparacion(person.socio_nombre || person.nombre));
  }

  function valorParticipacion(data, reunionId, person) {
    const key = claveParticipacion(reunionId, person);
    if (participationDrafts.has(key)) return participationDrafts.get(key);
    const role = person.persona_id && data.rolesParticipacion?.get(String(person.persona_id));
    return role?.label || '';
  }

  function agregarEditorParticipacion(parent, data, reunionId, person) {
    const wrap = crearElemento('span', 'neomec-actas-participacion-editor');
    const current = valorParticipacion(data, reunionId, person);
    if (!puedeEditarBorrador()) {
      wrap.textContent = current;
      parent.appendChild(wrap);
      return;
    }
    const button = crearElemento('button', 'neomec-actas-participacion-value', current || 'Completar');
    button.dataset.pdfRoleValue = current;
    button.type = 'button';
    button.title = 'Presiona para completar o corregir el cargo o representación';
    button.setAttribute('aria-label', 'Editar cargo o representación de ' + texto(person.socio_nombre || person.nombre));
    button.addEventListener('click', () => {
      wrap.replaceChildren();
      const input = document.createElement('input');
      input.type = 'text'; input.maxLength = 140; input.className = 'neomec-actas-participacion-input';
      input.value = current; input.placeholder = 'Ej.: Secretario · Federación / Socio / Dirigente Sindicato Rancagua';
      const save = crearElemento('button', 'neomec-actas-participacion-save', 'Guardar'); save.type = 'button';
      const cancel = crearElemento('button', 'neomec-actas-participacion-cancel', 'Cancelar'); cancel.type = 'button';
      const commit = () => {
        const value = input.value.trim();
        if (!value) { input.focus(); input.setCustomValidity('Indica el cargo o representación, o cancela la edición.'); input.reportValidity(); return; }
        participationDrafts.set(claveParticipacion(reunionId, person), value);
        marcarBorradorModificado();
        wrap.replaceChildren();
        agregarEditorParticipacion(parent, data, reunionId, person);
      };
      save.addEventListener('click', commit);
      input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); commit(); } if (event.key === 'Escape') cancel.click(); });
      cancel.addEventListener('click', () => { wrap.replaceChildren(); agregarEditorParticipacion(parent, data, reunionId, person); });
      wrap.append(input, save, cancel); input.focus(); input.select();
    });
    wrap.appendChild(button); parent.appendChild(wrap);
  }

  function renderAsistencia(doc, data, reunionId) {
    const section = crearSeccion('02', 'ASISTENCIA');
    const rows = data.asistencia;
    if (!rows.length) {
      agregarNota(section, 'No existe una nómina consolidada de asistencia para esta reunión. Se muestran los participantes registrados en sala, sin calcular un porcentaje que no pueda respaldarse.');
      const list = data.participantes;
      if (list.length) {
        const ul = crearElemento('ul', 'neomec-actas-doc-list');
        list.forEach(person => {
          const li = crearElemento('li'); li.appendChild(crearElemento('span', '', texto(person.nombre) + ' · '));
          agregarEditorParticipacion(li, data, reunionId, { persona_id: person.persona_id, socio_nombre: person.nombre }); ul.appendChild(li);
        });
        section.appendChild(ul);
      }
      doc.appendChild(section); return;
    }
    const present = rows.filter(item => item.asistio);
    const absent = rows.filter(item => !item.asistio);
    const summary = crearElemento('div', 'neomec-actas-doc-kpis');
    summary.appendChild(crearElemento('div', '', 'Asistentes: ' + present.length));
    summary.appendChild(crearElemento('div', '', 'Ausentes: ' + absent.length));
    summary.appendChild(crearElemento('div', '', 'Total: ' + rows.length));
    summary.appendChild(crearElemento('div', '', 'Asistencia: ' + (present.length / rows.length * 100).toFixed(1).replace('.', ',') + '%'));
    section.appendChild(summary);
    [['ASISTENTES', present], ['AUSENTES', absent]].forEach(([title, people]) => {
      const group = crearElemento('div', 'neomec-actas-doc-subgroup');
      group.appendChild(crearElemento('h3', '', title + ' · ' + people.length));
      const ul = crearElemento('ul', 'neomec-actas-doc-list');
      people.slice().sort((a, b) => texto(a.socio_nombre).localeCompare(texto(b.socio_nombre), 'es'))
        .forEach(person => {
          const li = crearElemento('li');
          li.appendChild(crearElemento('span', '', texto(person.socio_nombre) + ' · '));
          agregarEditorParticipacion(li, data, reunionId, person);
          ul.appendChild(li);
        });
      group.appendChild(ul); section.appendChild(group);
    });
    const roleNote = crearElemento('p', 'neomec-actas-doc-note neomec-actas-editing-note', 'Los cargos y calidades se sugieren desde los registros vigentes de NEOMEC y pueden corregirse durante la elaboración.');
    section.appendChild(roleNote);
    doc.appendChild(section);
  }

  function renderTemario(doc, data, reunionId) {
    const section = crearSeccion("03", "TEMARIO Y EXPOSICIONES");
    const linkedExposureIds = new Set();
    if (!data.temario.length && !data.exposiciones.length) agregarNota(section, "No se registraron puntos de temario ni exposiciones en esta reunión.");
    data.temario.forEach((point) => {
      const card = crearElemento("article", "neomec-actas-doc-entry");
      card.appendChild(crearElemento("h3", "", "Punto " + point.orden + " · " + texto(point.titulo)));
      agregarCampo(card, "Detalle registrado en el temario", texto(point.detalle, "Sin detalle registrado"));
      agregarCampo(card, "Expositor u orador", texto(point.expositor));
      const matching = data.exposiciones.filter((exposure) => normalizarComparacion(exposure.tema) === normalizarComparacion(point.titulo));
      matching.forEach((exposure) => {
        linkedExposureIds.add(exposure.id);
        const exp = crearElemento("div", "neomec-actas-doc-related");
        exp.appendChild(crearElemento("strong", "", "Exposición registrada · " + texto(exposure.nombre)));
        exp.appendChild(crearElemento("p", "", "Tema: " + texto(exposure.tema) + (exposure.institucion ? " · " + exposure.institucion : "")));
        if (exposure.segundo_inicio != null && exposure.segundo_fin != null) exp.appendChild(crearElemento("p", "neomec-actas-doc-note", "Duración registrada: " + Math.max(0, exposure.segundo_fin - exposure.segundo_inicio) + " segundos"));
        card.appendChild(exp);
      });
      agregarEditor(card, reunionId + ":temario:" + point.id, "Síntesis de Secretaría", "Describa brevemente de qué trató la exposición o materia presentada.");
      section.appendChild(card);
    });
    const unmatched = data.exposiciones.filter((item) => !linkedExposureIds.has(item.id));
    if (unmatched.length) {
      const group = crearElemento("div", "neomec-actas-doc-subgroup");
      group.appendChild(crearElemento("h3", "", "EXPOSICIONES REGISTRADAS SIN VÍNCULO EXACTO CON UN PUNTO DEL TEMARIO"));
      unmatched.forEach((exposure) => {
        const card = crearElemento("article", "neomec-actas-doc-entry");
        card.appendChild(crearElemento("h4", "", "Exposición " + exposure.orden + " · " + texto(exposure.tema)));
        agregarCampo(card, "Expositor", texto(exposure.nombre) + (exposure.modalidad === "EXTERNO" ? " · Externo" : ""));
        if (exposure.institucion) agregarCampo(card, "Institución", exposure.institucion);
        agregarEditor(card, reunionId + ":exposicion:" + exposure.id, "Síntesis de Secretaría", "Describa brevemente de qué trató la exposición.");
        group.appendChild(card);
      });
      section.appendChild(group);
    }
    doc.appendChild(section);
  }

  function renderIntervenciones(doc, data, reunionId) {
    const section = crearSeccion("04", "INTERVENCIONES");
    const rows = data.intervenciones.filter((item) => item.concedido_en || item.finalizado_en).sort((a, b) => Number(a.orden) - Number(b.orden));
    if (!rows.length) agregarNota(section, "No se registran intervenciones concedidas durante esta reunión.");
    rows.forEach((turn) => {
      const card = crearElemento("article", "neomec-actas-doc-entry");
      card.appendChild(crearElemento("h3", "", "Intervención " + turn.orden + " · " + texto(turn.nombre)));
      const person = { persona_id: turn.persona_id, socio_nombre: turn.nombre };
      const roleWrap = crearElemento('div', 'neomec-actas-doc-field neomec-actas-role-field');
      agregarEditorParticipacion(roleWrap, data, reunionId, person);
      card.appendChild(roleWrap);
      agregarCampo(card, "Orden de intervención", String(turn.orden));
      const audio = data.grabaciones.find((item) => item.turno_id === turn.id && item.tipo === "INTERVENCION");
      if (audio) card.appendChild(crearElemento("p", "neomec-actas-doc-note", "Grabación asociada disponible en el apartado 07."));
      agregarEditor(card, reunionId + ":intervencion:" + turn.id, "Síntesis de Secretaría", "Describa brevemente qué planteó el interventor y los aspectos relevantes de su participación.");
      section.appendChild(card);
    });
    doc.appendChild(section);
  }

  function renderAcuerdos(doc, data, reunionId) {
    const section = crearSeccion("05", "ACUERDOS");
    if (!data.acuerdos.length) agregarNota(section, "No se registraron acuerdos en esta reunión.");
    data.acuerdos.forEach((agreement, index) => {
      const card = crearElemento("article", "neomec-actas-doc-entry");
      card.appendChild(crearElemento("h3", "", "Acuerdo " + (index + 1) + " · " + texto(agreement.titulo)));
      agregarCampo(card, "Materia y texto del acuerdo", texto(agreement.descripcion, "Sin descripción registrada"));
      agregarEditor(card, reunionId + ":acuerdo:" + agreement.id, "Responsables y plazos (si fueron establecidos)", "Indique responsables y plazos, si fueron acordados.");
      section.appendChild(card);
    });
    doc.appendChild(section);
  }

  function renderVotaciones(doc, data) {
    const section = crearSeccion("06", "VOTACIONES");
    const votations = data.votaciones;
    if (!votations.length) agregarNota(section, "No se registraron votaciones asociadas a los acuerdos de esta reunión.");
    votations.forEach((vote) => {
      const agreement = data.acuerdos.find((item) => item.id === vote.acuerdo_id);
      const card = crearElemento("article", "neomec-actas-doc-entry");
      card.appendChild(crearElemento("h3", "", "Votación del acuerdo · " + texto(agreement?.titulo)));
      const result = vote.resultado || {};
      const optionMap = new Map(data.opciones.filter((item) => item.acuerdo_id === vote.acuerdo_id).map((item) => [item.id, item.etiqueta]));
      const options = Array.isArray(result.opciones) ? result.opciones : [];
      const ballotRows = data.votos.filter((item) => item.votacion_id === vote.id);
      let tally = options.map((option) => ({
        id: option.opcion_id || null,
        label: optionMap.get(option.opcion_id) || option.opcion || "Opción",
        votes: Number(option.votos_propios ?? option.votos ?? 0)
      }));
      if (!tally.length) {
        const counts = new Map();
        ballotRows.filter(item => item.tipo_voto !== "BLANCO" && item.opcion_id).forEach(item => counts.set(item.opcion_id, (counts.get(item.opcion_id) || 0) + 1));
        tally = [...counts.entries()].map(([id, votes]) => ({ id, label: optionMap.get(id) || "Opción no identificada", votes }));
      }
      if (tally.length) {
        const list = crearElemento("ul", "neomec-actas-doc-list");
        tally.forEach((option) => list.appendChild(crearElemento("li", "", option.label + ": " + option.votes + " voto(s)")));
        card.appendChild(list);
      } else agregarNota(card, "No hay desglose de votos disponible.");

      const blancos = result.votos_blancos ?? ballotRows.filter((item) => item.tipo_voto === "BLANCO").length;
      agregarCampo(card, "Votos en blanco", String(blancos));
      const totalValidos = tally.reduce((sum, option) => sum + option.votes, 0);
      const maxVotes = tally.length ? Math.max(...tally.map(option => option.votes)) : 0;
      const winners = tally.filter(option => option.votes === maxVotes && maxVotes > 0);
      const storedState = String(vote.resultado_estado || result.resultado_estado || vote.estado || "").toUpperCase();
      let resultLabel = "Resultado no determinado";
      const isAnulada = storedState === "ANULADA";
      const isEmpate = storedState === "EMPATE" || winners.length > 1;
      if (isAnulada) resultLabel = "Anulada";
      else if (isEmpate) resultLabel = "Empate";
      else if (winners.length === 1 && maxVotes === totalValidos && totalValidos > 0) resultLabel = "Unanimidad";
      else if (winners.length === 1 && totalValidos > 0 && maxVotes > totalValidos / 2) resultLabel = "Mayoría simple";
      else if (winners.length === 1 && totalValidos > 0) resultLabel = "Mayoría relativa";
      agregarCampo(card, "Resultado final", resultLabel);
      if (isAnulada) {
        agregarNota(card, "La votación fue anulada; no se declara una opción ganadora.");
      } else if (isEmpate && winners.length > 1) {
        agregarCampo(card, "Opciones empatadas", winners.map(option => option.label).join(" / ") + " · " + maxVotes + " voto(s) cada una");
      } else if (isEmpate) {
        agregarNota(card, "El registro indica empate, pero el desglose disponible no permite identificar las opciones empatadas.");
      } else if (winners.length === 1) {
        const porcentaje = totalValidos ? (maxVotes / totalValidos * 100).toLocaleString("es-CL", { maximumFractionDigits: 1 }) : "0";
        agregarCampo(card, "Opción ganadora", winners[0].label + " · " + maxVotes + " voto(s) · " + porcentaje + "% de los votos válidos", "neomec-actas-vote-winner");
      } else if (storedState !== "ANULADA") {
        agregarNota(card, "No es posible identificar una opción ganadora con los datos disponibles.");
      }
      section.appendChild(card);
    });
    doc.appendChild(section);
  }

  function renderGrabaciones(doc, data) {
    const section = crearSeccion("07", "GRABACIONES Y RESPALDO DE AUDIO");
    if (!data.grabaciones.length) {
      agregarNota(section, "No hay grabaciones registradas para esta reunión.");
      doc.appendChild(section);
      return;
    }
    const player = document.createElement("audio");
    player.className = "neomec-actas-audio-player";
    player.controls = true;
    player.preload = "none";
    player.hidden = true;
    player.addEventListener("ended", () => {
      section.querySelectorAll(".neomec-actas-audio-play").forEach((item) => { item.disabled = false; item.textContent = "▶ Escuchar"; });
      player.hidden = true;
    });
    section.appendChild(player);

    const rows = data.grabaciones.slice();
    const exposiciones = data.exposiciones.slice().sort((a, b) => {
      const ta = Number(a.segundo_inicio), tb = Number(b.segundo_inicio);
      if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return ta - tb;
      return Number(a.orden || 0) - Number(b.orden || 0);
    });
    const idsExposiciones = new Set(exposiciones.map((item) => item.id));
    const usadas = new Set();

    function autorGrabacion(recording, exposure, turn, isIntervention) {
      const linkedAuthor = isIntervention ? turn?.nombre : exposure?.nombre;
      const recordedAuthor = String(recording.nombre || "").trim();
      return { author: String(linkedAuthor || recordedAuthor || "").trim(), linkedAuthor, recordedAuthor };
    }

    function crearFilaAudio(recording, exposure, index) {
      const turn = recording.turno_id
        ? data.intervenciones.find((item) => item.id === recording.turno_id)
        : null;
      const type = String(recording.tipo || "").toUpperCase();
      const isIntervention = type === "INTERVENCION" || Boolean(recording.turno_id);
      const identity = autorGrabacion(recording, exposure, turn, isIntervention);
      const relation = isIntervention
        ? (exposure?.tema ? "Intervención · durante " + exposure.tema : "Intervención")
        : exposure
          ? ((type === "EXPOSICION_PRINCIPAL" ? "Exposición principal" : "Exposición") + " · " + texto(exposure.tema, "Tema no identificado"))
          : type ? type.replaceAll("_", " ") : "Grabación " + (index + 1);
      const row = crearElemento("div", "neomec-actas-audio-row");
      const info = crearElemento("div", "neomec-actas-audio-info");
      info.appendChild(crearElemento("strong", "", relation));
      info.appendChild(crearElemento("span", "neomec-actas-audio-author", "Autor/a: " + texto(identity.author, "No identificado en los registros de NEOMEC")));
      if (identity.recordedAuthor && identity.linkedAuthor && normalizarComparacion(identity.recordedAuthor) !== normalizarComparacion(identity.linkedAuthor)) {
        info.appendChild(crearElemento("span", "neomec-actas-audio-warning", "Revisar atribución: la grabación registra también el nombre " + identity.recordedAuthor + "."));
      }
      if (isIntervention && turn?.orden != null) info.appendChild(crearElemento("span", "", "Intervención N.º " + turn.orden));
      const duration = Number(recording.duracion_segundos);
      info.appendChild(crearElemento("span", "", duration > 0 ? "Duración " + Math.floor(duration / 60) + ":" + String(duration % 60).padStart(2, "0") : "Duración no registrada"));
      row.appendChild(info);
      if (recording.audio_path) {
        const button = crearElemento("button", "neomec-actas-audio-play", "▶ Escuchar");
        button.type = "button";
        button.addEventListener("click", async () => {
          if (!player.paused && player.dataset.recordingId === recording.id) {
            player.pause(); player.currentTime = 0; button.textContent = "▶ Escuchar"; return;
          }
          player.pause(); player.removeAttribute("src"); player.load();
          section.querySelectorAll(".neomec-actas-audio-play").forEach((item) => { item.disabled = false; item.textContent = "▶ Escuchar"; });
          button.disabled = true; button.textContent = "Cargando…";
          try {
            const { data: signed, error } = await supabaseClient.storage.from("neomec-mesa-audios").createSignedUrl(recording.audio_path, 3600);
            if (error || !signed?.signedUrl) throw error || new Error("Audio no disponible");
            player.src = signed.signedUrl; player.dataset.recordingId = recording.id; player.hidden = false; player.load();
            await player.play(); button.textContent = "⏹ Detener";
          } catch (error) {
            console.error("NEOMEC · audio acta", error);
            button.textContent = "No disponible";
            mensaje("No fue posible reproducir una grabación. Vuelve a intentarlo.", true);
          } finally { button.disabled = false; }
        });
        row.appendChild(button);
      } else row.appendChild(crearElemento("span", "neomec-actas-audio-missing", "Archivo no disponible"));
      return row;
    }

    function offsetIntervencion(recording) {
      const turn = data.intervenciones.find((item) => item.id === recording.turno_id);
      const candidates = [turn?.segundo_exposicion_inicio, recording.segundo_en_exposicion];
      for (const value of candidates) {
        if (value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value))) return Number(value);
      }
      const granted = turn?.concedido_en ? new Date(turn.concedido_en).getTime() : NaN;
      return Number.isFinite(granted) ? granted : Number(turn?.orden || 0);
    }

    // Una tarjeta por exposición. Dentro de ella se presenta primero el audio
    // principal y luego las intervenciones según su posición temporal en ella.
    exposiciones.forEach((exposure) => {
      const linked = rows.filter((recording) => recording.exposicion_id === exposure.id);
      if (!linked.length) return;
      const principal = linked.filter((recording) => String(recording.tipo || "").toUpperCase() === "EXPOSICION_PRINCIPAL")
        .sort((a, b) => new Date(a.creado_en || 0) - new Date(b.creado_en || 0));
      const interventions = linked.filter((recording) => String(recording.tipo || "").toUpperCase() === "INTERVENCION" || Boolean(recording.turno_id))
        .sort((a, b) => offsetIntervencion(a) - offsetIntervencion(b));
      const other = linked.filter((recording) => !principal.includes(recording) && !interventions.includes(recording))
        .sort((a, b) => new Date(a.creado_en || 0) - new Date(b.creado_en || 0));
      const group = crearElemento("article", "neomec-actas-audio-group");
      group.appendChild(crearElemento("h3", "neomec-actas-audio-group-title", "Exposición " + texto(exposure.orden) + " · " + texto(exposure.tema, "Tema no identificado")));
      const ordered = [...principal, ...interventions, ...other];
      ordered.forEach((recording) => {
        usadas.add(recording.id);
        group.appendChild(crearFilaAudio(recording, exposure, rows.indexOf(recording)));
      });
      section.appendChild(group);
    });

    // Los registros sin una exposición relacionada no se mezclan ni se atribuyen
    // artificialmente a un grupo: quedan identificados en una sección separada.
    const unlinked = rows.filter((recording) => !usadas.has(recording.id) || !recording.exposicion_id || !idsExposiciones.has(recording.exposicion_id))
      .filter((recording) => !usadas.has(recording.id))
      .sort((a, b) => new Date(a.creado_en || 0) - new Date(b.creado_en || 0));
    if (unlinked.length) {
      const group = crearElemento("article", "neomec-actas-audio-group neomec-actas-audio-group-unlinked");
      group.appendChild(crearElemento("h3", "neomec-actas-audio-group-title", "Grabaciones sin exposición asociada"));
      unlinked.forEach((recording) => group.appendChild(crearFilaAudio(recording, null, rows.indexOf(recording))));
      section.appendChild(group);
    }
    agregarNota(section, "Las grabaciones se presentan agrupadas por exposición y en el orden del desarrollo de la reunión: primero la exposición principal y luego sus intervenciones, ordenadas por el momento en que ocurrieron. Los registros sin vínculo de exposición se muestran por separado. Las grabaciones originales permanecen en NEOMEC y no se incrustan dentro del PDF.");
    doc.appendChild(section);
  }

  function rolesContextoActual() {
    const contexto = typeof NEOMEC !== 'undefined' ? (NEOMEC.contextoActivo || {}) : {};
    return [...new Set([contexto.cargo, contexto.rol, contexto.cargoActual, contexto.rolInstitucional]
      .filter(Boolean).map(cargoNormalizado))];
  }

  function rolActual() {
    return rolesContextoActual()[0] || '';
  }

  function esSecretaria() {
    return rolesContextoActual().some(rol => ['SECRETARIO', 'SECRETARIA', 'SECRETARIO/A', 'SECRETARIA/O'].includes(rol));
  }

  function esPresidencia() {
    return rolesContextoActual().some(rol => [
      'PRESIDENTE', 'PRESIDENTA', 'PRESIDENTE/A',
      'PRESIDENTE_SINDICAL', 'PRESIDENTE_FEDERATIVO',
      'PRESIDENTE_DEL_SINDICATO', 'PRESIDENTE_DE_SINDICATO',
      'PRESIDENTE_DE_LA_FEDERACION', 'PRESIDENTE_DE_FEDERACION'
    ].includes(rol));
  }

  function puedeEditarBorrador() {
    const row = meetingRows.find(item => item.id === selectedMeetingId);
    return Boolean(esSecretaria() && activeSection === 'ACTAS' && row?.acta && ['EN_PREPARACION', 'EN_ELABORACION'].includes(String(row.acta.estado || '').toUpperCase()));
  }

  function limpiarContenidoEnMemoria(reunionId) {
    const prefix = String(reunionId) + ':';
    for (const key of secretaryDrafts.keys()) if (key.startsWith(prefix)) secretaryDrafts.delete(key);
    for (const key of participationDrafts.keys()) if (key.startsWith(prefix)) participationDrafts.delete(key);
  }

  function restaurarContenidoActa(reunionId, contenido, savedAt) {
    limpiarContenidoEnMemoria(reunionId);
    const synthesis = contenido?.sintesis && typeof contenido.sintesis === 'object' ? contenido.sintesis : {};
    const participation = contenido?.participacion && typeof contenido.participacion === 'object' ? contenido.participacion : {};
    Object.entries(synthesis).forEach(([key, value]) => { if (typeof value === 'string') secretaryDrafts.set(key, value); });
    Object.entries(participation).forEach(([key, value]) => { if (typeof value === 'string') participationDrafts.set(key, value); });
    draftDirty = false;
    draftSaving = false;
    draftSavedAt = savedAt || null;
  }

  async function guardarBorradorActa(button, opciones = {}) {
    const row = meetingRows.find(item => item.id === selectedMeetingId);
    if (!row?.acta?.id || !puedeEditarBorrador() || draftSaving) return;
    const reunionId = String(row.id);
    const prefix = reunionId + ':';
    const contenido = {
      sintesis: Object.fromEntries([...secretaryDrafts.entries()].filter(([key]) => key.startsWith(prefix))),
      participacion: Object.fromEntries([...participationDrafts.entries()].filter(([key]) => key.startsWith(prefix)))
    };
    const revisionAtStart = draftRevision;
    draftSaving = true;
    if (button) { button.disabled = true; button.textContent = 'GUARDANDO…'; }
    const status = $("administracionActasDraftStatus");
    let contenidoGuardado = false;
    try {
      // El PDF oficial se genera únicamente al guardar; VER PDF solo muestra
      // la copia visual del formulario y no genera archivos temporales.
      const pdfBlob = await crearPdfDesdeFormulario(row);
      if (status) status.textContent = 'Guardando el contenido y el PDF que corresponde a esta versión…';
      const { data, error } = await supabaseClient.rpc('neomec_acta_guardar_borrador', {
        p_acta_id: row.acta.id,
        p_contenido: contenido
      });
      if (error) throw error;
      const result = Array.isArray(data) ? data[0] : data;
      if (result?.ok === false) throw new Error(result.mensaje || 'Supabase no confirmó el guardado.');
      row.acta.estado = result?.estado || 'EN_ELABORACION';
      row.acta.actualizado_en = result?.actualizado_en || new Date().toISOString();
      draftSavedAt = row.acta.actualizado_en;
      contenidoGuardado = true;
      if (draftRevision === revisionAtStart) draftDirty = false;
      await guardarPdfTrabajo(row, pdfBlob);
      mensaje('Contenido y PDF de esta versión guardados correctamente.');
      render();
      const currentStatus = $("administracionActasDraftStatus");
      if (currentStatus) currentStatus.textContent = draftDirty ? 'Hay cambios nuevos sin guardar; vuelve a revisar la vista previa y guarda otra versión.' : 'Contenido y PDF guardados en Supabase.';
    } catch (error) {
      console.error('NEOMEC · Guardado de borrador de acta', error);
      mensaje((contenidoGuardado ? 'El contenido del acta sí quedó guardado, pero no se pudo conservar su PDF. ' : 'No fue posible guardar el borrador. Tus cambios siguen visibles en esta sesión. ') + (error.message || ''), true);
      if (button) { button.disabled = false; button.textContent = 'GUARDAR CAMBIOS'; }
      if (status) status.textContent = contenidoGuardado ? 'Contenido guardado; falta conservar el PDF.' : 'No se pudo guardar. Los cambios siguen pendientes.';
      if (opciones.propagarError) throw error;
    } finally {
      draftSaving = false;
      const saveButton = document.querySelector('#administracionActasSeleccion [data-actas-save-draft]');
      if (saveButton) { saveButton.disabled = draftSaving; saveButton.textContent = 'GUARDAR CAMBIOS'; }
      if (selectedMeetingId) render();
    }
  }

  function invalidarPdfPresentacion() {
    if (pdfPresentacionObjectUrl) URL.revokeObjectURL(pdfPresentacionObjectUrl);
    pdfPresentacionObjectUrl = null;
    pdfPresentacionPreparado = null;
    pdfPresentacionActaId = null;
    pdfBorradorInfo = null;
  }

  function rutaPdfTrabajo(row) {
    const actaId = row?.acta?.id;
    // La organización y el bucket se determinan desde la reunión seleccionada.
    // No se depende de helpers externos ni de variables de otro ámbito.
    const esFederacion = String(row?.nivel_organizacion || '').toUpperCase() === 'FEDERACION' || Boolean(row?.federacion_id);
    const organizacionId = esFederacion ? row?.federacion_id : row?.sindicato_id;
    const bucket = esFederacion ? 'neomec-documentos-federativos' : 'neomec-documentos-sindicales';
    if (!actaId || !organizacionId) throw new Error("No se pudo identificar el acta y su organización para guardar el PDF.");
    return { bucket, path: String(organizacionId) + "/" + actaId + "/" + window.crypto.randomUUID() + ".pdf" };
  }

  // El PDF oficial y el PDF descargado desde la vista previa usan exactamente
  // el mismo procedimiento y la misma copia visual del formulario de Secretaría.
  // Asamblea, Presidencia y Archivo reciben este binario almacenado, sin regenerarlo.
  async function crearPdfDesdeFormulario(row) {
    const card = document.querySelector('#administracionActasCard');
    if (!card) throw new Error('No está disponible el panel de Administración de Actas.');
    const copy = crearCopiaVisualFormulario();
    const overlay = crearElemento('div', 'neomec-actas-preview-overlay');
    overlay.setAttribute('aria-hidden', 'true');
    const panel = crearElemento('section', 'neomec-actas-preview-panel');
    const head = crearElemento('div', 'neomec-actas-preview-head');
    head.appendChild(crearElemento('strong', '', 'VISTA PREVIA DEL FORMULARIO'));
    panel.appendChild(head);
    const viewport = crearElemento('div', 'neomec-actas-preview-viewport');
    viewport.appendChild(copy);
    panel.appendChild(viewport);
    overlay.appendChild(panel);
    card.appendChild(overlay);
    try {
      const resultado = await crearPdfDescargableDesdeVista(row, copy);
      const blob = resultado?.blob;
      if (!(blob instanceof Blob) || blob.size < 1000) throw new Error('No se pudo crear un PDF válido desde el formulario revisado por Secretaría.');
      if (blob.size > 25 * 1024 * 1024) throw new Error('El PDF supera el límite de 25 MB.');
      const header = new TextDecoder().decode(await blob.slice(0, 5).arrayBuffer());
      if (header !== '%PDF-') throw new Error('El archivo creado no tiene formato PDF válido.');
      return blob;
    } finally {
      overlay.remove();
    }
  }

  async function sha256Blob(blob) {
    if (!window.crypto?.subtle) throw new Error("Este navegador no permite verificar la integridad del PDF.");
    const digest = await window.crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  }

  async function guardarPdfTrabajo(row, blob) {
    if (!(blob instanceof Blob) || blob.size < 1000) throw new Error("No hay un PDF válido para guardar.");
    const { bucket, path } = rutaPdfTrabajo(row);
    const { data: upload, error: uploadError } = await supabaseClient.storage.from(bucket).upload(path, blob, {
      contentType: "application/pdf", upsert: false, cacheControl: "0"
    });
    if (uploadError) throw uploadError;
    const hash = await sha256Blob(blob);
    const { data, error } = await supabaseClient.rpc("neomec_acta_guardar_pdf_borrador", {
      p_acta_id: row.acta.id,
      p_bucket_id: bucket,
      p_documento_pdf_path: upload?.path || path,
      p_documento_pdf_bytes: blob.size,
      p_documento_pdf_sha256: hash
    });
    if (error) throw error;
    const registro = Array.isArray(data) ? data[0] : data;
    if (!registro?.id || registro.vigente !== true) throw new Error("Supabase no confirmó el registro vigente del PDF de trabajo.");
    invalidarPdfPresentacion();
    pdfPresentacionPreparado = blob;
    pdfPresentacionActaId = row.acta.id;
    pdfPresentacionObjectUrl = URL.createObjectURL(blob);
    pdfBorradorInfo = registro;
    return blob;
  }

  async function obtenerPdfPresentacion(row) {
    const actaId = row?.acta?.id;
    if (!actaId) throw new Error("No hay un acta seleccionada.");
    if (draftDirty || draftSaving) throw new Error("Hay cambios del formulario que todavía no están guardados.");
    if (pdfPresentacionPreparado && pdfPresentacionActaId === actaId && pdfBorradorInfo?.vigente) return pdfPresentacionPreparado;
    invalidarPdfPresentacion();
    const { data: registro, error: consultaError } = await supabaseClient.rpc("neomec_acta_obtener_pdf_borrador", { p_acta_id: actaId });
    if (consultaError) throw consultaError;
    if (!registro?.vigente || !registro?.bucket_id || !registro?.documento_pdf_path) {
      throw new Error("Todavía no existe un PDF oficial guardado para esta versión. Primero guarda los cambios.");
    }
    const { data: archivo, error } = await supabaseClient.storage.from(registro.bucket_id).download(registro.documento_pdf_path);
    if (error) throw error;
    if (!(archivo instanceof Blob) || archivo.size < 5) throw new Error("El archivo almacenado no es un PDF válido.");
    const header = new TextDecoder().decode(await archivo.slice(0, 5).arrayBuffer());
    if (header !== "%PDF-") throw new Error("El archivo almacenado no tiene formato PDF.");
    pdfPresentacionPreparado = archivo;
    pdfPresentacionActaId = actaId;
    pdfPresentacionObjectUrl = URL.createObjectURL(archivo);
    pdfBorradorInfo = registro;
    return archivo;
  }

  function crearCopiaVisualFormulario() {
    const paper = document.querySelector('#administracionActasSeleccion .neomec-actas-paper');
    if (!paper) throw new Error('No está visible el formulario de Secretaría.');

    // Una sola fuente visual para VER PDF y DESCARGAR PDF: copia directa del
    // formulario actual, con los valores vivos de sus controles.
    const copy = paper.cloneNode(true);
    const sourceControls = paper.querySelectorAll('input, textarea, select');
    const copiedControls = copy.querySelectorAll('input, textarea, select');
    sourceControls.forEach((source, index) => {
      const target = copiedControls[index];
      if (!target) return;
      if (source instanceof HTMLTextAreaElement) target.value = source.value;
      else if (source instanceof HTMLInputElement) {
        target.value = source.value;
        if (source.type === 'checkbox' || source.type === 'radio') target.checked = source.checked;
      } else if (source instanceof HTMLSelectElement) target.value = source.value;
      target.disabled = true;
    });
    copy.querySelectorAll('button').forEach(button => button.remove());
    return copy;
  }

  function abrirVistaPreviaFormulario() {
    const card = document.querySelector('#administracionActasCard');
    if (!card) throw new Error('No está disponible el panel de Administración de Actas.');

    // La vista previa y el PDF descargado parten de la misma copia visual.
    const overlay = crearElemento('div', 'neomec-actas-preview-overlay');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Vista previa del formulario del acta');
    const panel = crearElemento('section', 'neomec-actas-preview-panel');
    const head = crearElemento('div', 'neomec-actas-preview-head');
    head.appendChild(crearElemento('strong', '', 'VISTA PREVIA DEL FORMULARIO'));
    const copy = crearCopiaVisualFormulario();
    const previewActions = crearElemento('div', 'neomec-actas-actions');
    const download = crearElemento('button', 'primary-button neomec-actas-action-button', 'DESCARGAR PDF');
    download.type = 'button';
    download.addEventListener('click', async () => {
      const row = meetingRows.find(item => item.id === selectedMeetingId);
      if (!row?.acta?.id || download.disabled) return;
      download.disabled = true;
      download.textContent = 'GENERANDO PDF…';
      try {
        const resultado = await crearPdfDescargableDesdeVista(row, copy);
        const url = URL.createObjectURL(resultado.blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = resultado.filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        mensaje('Se descargó el PDF mostrado en esta vista previa.');
      } catch (error) {
        console.error('NEOMEC · Descarga desde el visor', error);
        mensaje('No se pudo descargar el PDF: ' + (error.message || 'error desconocido'), true);
      } finally {
        if (download.isConnected) { download.disabled = false; download.textContent = 'DESCARGAR PDF'; }
      }
    });
    previewActions.appendChild(download);
    agregarControlesZoom(previewActions, copy);
    const close = crearElemento('button', 'secondary-button neomec-actas-action-button', 'CERRAR');
    close.type = 'button';
    close.addEventListener('click', () => overlay.remove());
    previewActions.appendChild(close);
    head.appendChild(previewActions);
    panel.appendChild(head);

    const viewport = crearElemento('div', 'neomec-actas-preview-viewport');
    viewport.appendChild(copy);
    panel.appendChild(viewport);
    overlay.appendChild(panel);
    card.appendChild(overlay);
    close.focus();
    overlay.addEventListener('click', event => { if (event.target === overlay) overlay.remove(); });
    const onKey = event => {
      if (event.key === 'Escape' && overlay.isConnected) {
        overlay.remove();
        document.removeEventListener('keydown', onKey);
      }
    };
    document.addEventListener('keydown', onKey);
    close.addEventListener('click', () => document.removeEventListener('keydown', onKey), { once: true });
  }

  async function cargarDependenciaActas(src, disponible) {
    if (disponible()) return;
    await new Promise((resolve, reject) => {
      const existente = Array.from(document.scripts).find(script => script.src === src);
      if (existente) {
        existente.addEventListener('load', resolve, { once: true });
        existente.addEventListener('error', () => reject(new Error('No se pudo cargar el componente para generar el PDF.')), { once: true });
        return;
      }
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.onload = resolve;
      script.onerror = () => reject(new Error('No se pudo cargar el componente para generar el PDF. Comprueba tu conexión.'));
      document.head.appendChild(script);
    });
    if (!disponible()) throw new Error('El componente para generar el PDF no quedó disponible.');
  }

  async function crearPdfDescargableDesdeVista(row, copy) {
    // Capturamos la misma copia DOM que presenta VER PDF, dentro del mismo
    // contenedor y con las mismas reglas CSS. No se mueve a un contenedor
    // auxiliar fuera de la jerarquía de Administración de Actas.
    await cargarDependenciaActas(
      'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js',
      () => typeof window.html2canvas === 'function'
    );
    await cargarDependenciaActas(
      'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
      () => typeof window.jspdf?.jsPDF === 'function'
    );

    if (!copy?.isConnected || !copy.matches('.neomec-actas-paper')) {
    throw new Error('La vista previa ya no está disponible. Vuelve a abrir VER PDF.');
    }

    // El zoom es exclusivamente visual. Al capturar para PDF se restablece
    // momentáneamente el tamaño base y luego se devuelve el nivel elegido.
    const zoomVisual = copy.style.zoom;
    let canvas;
    try {
      copy.style.zoom = '1';
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const rect = copy.getBoundingClientRect();
      if (!rect.width || !rect.height) throw new Error('No se pudo medir el formulario completo para descargarlo.');
      canvas = await window.html2canvas(copy, {
        backgroundColor: '#ffffff',
        scale: 2,
        useCORS: true,
        logging: false,
        width: Math.ceil(rect.width),
        height: Math.ceil(Math.max(copy.scrollHeight, rect.height)),
        windowWidth: document.documentElement.clientWidth,
        windowHeight: document.documentElement.clientHeight,
        scrollX: 0,
        scrollY: 0
      });
    } finally {
      copy.style.zoom = zoomVisual;
    }
    if (!canvas.width || !canvas.height) throw new Error('La captura visual del formulario quedó vacía.');

    // La captura no vuelve a maquetar ni reconstruir el acta: se escala
    // proporcionalmente al ancho imprimible y se divide verticalmente en
    // páginas A4. Así se conserva el diseño y no se desborda horizontalmente.
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const marginX = 12;
    const marginY = 12;
    const printableWidth = pageWidth - marginX * 2;
    const printableHeight = pageHeight - marginY * 2;
    const maxSlicePx = Math.max(1, Math.floor(printableHeight * canvas.width / printableWidth));
    const safeTitle = texto(row?.titulo, 'Acta NEOMEC').replace(/[\\/:*?"<>|]+/g, '-') + '.pdf';
    const pixels = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height).data;

    // Busca una franja blanca próxima al final de cada página para evitar
    // partir títulos, líneas o párrafos cuando existe un espacio natural.
    function filaEnBlanco(y) {
      const step = Math.max(1, Math.floor(canvas.width / 140));
      let claros = 0;
      let total = 0;
      for (let x = 0; x < canvas.width; x += step) {
        const offset = (y * canvas.width + x) * 4;
        if (pixels[offset] > 246 && pixels[offset + 1] > 246 && pixels[offset + 2] > 246) claros += 1;
        total += 1;
      }
      return total > 0 && claros / total >= 0.985;
    }

    let top = 0;
    let page = 0;
    while (top < canvas.height) {
      let bottom = Math.min(canvas.height, top + maxSlicePx);
      if (bottom < canvas.height) {
        const minBreak = Math.min(bottom, top + Math.floor(maxSlicePx * 0.65));
        const maxBreak = Math.min(canvas.height - 1, bottom + 120);
        let best = -1;
        let bestDistance = Infinity;
        for (let y = minBreak; y <= maxBreak; y += 2) {
          if (filaEnBlanco(y)) {
            const distance = Math.abs(y - bottom);
            if (distance < bestDistance) { best = y; bestDistance = distance; }
          }
        }
        if (best > top) bottom = best;
      }
      const sliceHeight = bottom - top;
      const pageCanvas = document.createElement('canvas');
      pageCanvas.width = canvas.width;
      pageCanvas.height = sliceHeight;
      pageCanvas.getContext('2d').drawImage(canvas, 0, top, canvas.width, sliceHeight, 0, 0, canvas.width, sliceHeight);
      const image = pageCanvas.toDataURL('image/jpeg', 0.96);
      if (page > 0) pdf.addPage('a4', 'portrait');
      const imageHeightMm = sliceHeight * printableWidth / canvas.width;
      pdf.addImage(image, 'JPEG', marginX, marginY, printableWidth, imageHeightMm, undefined, 'FAST');
      top = bottom;
      page += 1;
    }
    const blob = pdf.output('blob');
    if (!(blob instanceof Blob) || blob.size < 1000) throw new Error('No se pudo crear un PDF válido desde la vista previa.');
    return { blob, filename: safeTitle };
  }
  async function abrirDocumentoPDF(descargar) {
    const row = meetingRows.find(item => item.id === selectedMeetingId);
    if (!row?.acta?.id) { mensaje('Primero abre una reunión para preparar la vista previa de su acta.', true); return; }
    if (!descargar) {
      try {
        abrirVistaPreviaFormulario();
        mensaje('Vista previa del mismo formulario que completa Secretaría. No se ha generado ni guardado otro documento.');
      } catch (error) {
        console.error('NEOMEC · Vista previa del formulario', error);
        mensaje('No se pudo mostrar el formulario: ' + (error.message || 'error desconocido'), true);
      }
      return;
    }
    mensaje('La descarga está disponible dentro del visor de VER PDF.');
  }

  async function abrirPdfPresentado(descargar) {
    const row = meetingRows.find(item => item.id === selectedMeetingId);
    const actaId = row?.acta?.id;
    if (!actaId) { mensaje('No hay un acta seleccionada.', true); return; }
    if (descargar) {
      mensaje('La descarga del PDF presentado está disponible dentro de VER PDF.');
      return;
    }

    let overlay = null;
    let objectUrl = null;
    try {
      mensaje('Cargando el PDF original presentado a la Asamblea…');
      const { data: pdf, error: pdfError } = await supabaseClient.rpc('neomec_acta_obtener_pdf_presentado', { p_acta_id: actaId });
      if (pdfError) throw pdfError;
      if (!pdf?.documento_pdf_path || !pdf?.bucket_id) throw new Error('No existe el PDF original asociado a la versión presentada.');
      const { data: archivo, error } = await supabaseClient.storage.from(pdf.bucket_id).download(pdf.documento_pdf_path);
      if (error) throw error;
      if (!(archivo instanceof Blob) || archivo.size < 5) throw new Error('El PDF presentado no se pudo recuperar correctamente.');
      const header = new TextDecoder().decode(await archivo.slice(0, 5).arrayBuffer());
      if (header !== '%PDF-') throw new Error('El archivo presentado no tiene formato PDF válido.');

      objectUrl = URL.createObjectURL(archivo);
      const card = document.querySelector('#administracionActasCard');
      if (!card) throw new Error('No está disponible el panel de Administración de Actas.');
      overlay = crearElemento('div', 'neomec-actas-preview-overlay');
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-label', 'PDF oficial presentado a la Asamblea');
      const panel = crearElemento('section', 'neomec-actas-preview-panel');
      const head = crearElemento('div', 'neomec-actas-preview-head');
      head.appendChild(crearElemento('strong', '', 'PDF OFICIAL PRESENTADO'));
      const actions = crearElemento('div', 'neomec-actas-actions');
      const download = crearElemento('button', 'primary-button neomec-actas-action-button', 'DESCARGAR PDF');
      download.type = 'button';
      download.addEventListener('click', () => {
        const link = document.createElement('a');
        link.href = objectUrl;
        link.download = (texto(row.titulo, 'Acta NEOMEC').replace(/[\\/:*?"<>|]+/g, '-') || 'Acta NEOMEC') + '.pdf';
        document.body.appendChild(link);
        link.click();
        link.remove();
      });
      actions.appendChild(download);
      const close = crearElemento('button', 'secondary-button neomec-actas-action-button', 'CERRAR');
      close.type = 'button';
      const cerrar = () => {
        if (overlay?.isConnected) overlay.remove();
        if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null; }
        document.removeEventListener('keydown', onKey);
      };
      close.addEventListener('click', cerrar);
      actions.appendChild(close);
      head.appendChild(actions);
      panel.appendChild(head);
      const viewport = crearElemento('div', 'neomec-actas-preview-viewport');
      const frame = document.createElement('iframe');
      frame.title = 'PDF oficial presentado a la Asamblea';
      frame.src = objectUrl;
      frame.style.width = '100%';
      frame.style.height = '78vh';
      frame.style.minHeight = '560px';
      frame.style.border = '0';
      frame.style.background = '#fff';
      let zoomPdf = 100;
      const zoomControls = crearElemento('div', 'neomec-actas-zoom-controls');
      const zoomMinus = crearElemento('button', 'neomec-actas-zoom-button', '−');
      zoomMinus.type = 'button';
      const zoomValue = crearElemento('span', 'neomec-actas-zoom-value', '100%');
      const zoomPlus = crearElemento('button', 'neomec-actas-zoom-button', '+');
      zoomPlus.type = 'button';
      const applyPdfZoom = () => {
        const factor = zoomPdf / 100;
        zoomValue.textContent = zoomPdf + '%';
        zoomMinus.disabled = zoomPdf <= 70;
        zoomPlus.disabled = zoomPdf >= 180;
        frame.style.transform = `scale(${factor})`;
        frame.style.transformOrigin = 'top left';
      };
      zoomMinus.addEventListener('click', () => { zoomPdf = Math.max(70, zoomPdf - 10); applyPdfZoom(); });
      zoomPlus.addEventListener('click', () => { zoomPdf = Math.min(180, zoomPdf + 10); applyPdfZoom(); });
      zoomControls.append(zoomMinus, zoomValue, zoomPlus);
      actions.appendChild(zoomControls);
      applyPdfZoom();
      viewport.style.overflow = 'auto';
      viewport.appendChild(frame);
      panel.appendChild(viewport);
      overlay.appendChild(panel);
      card.appendChild(overlay);
      const onKey = event => { if (event.key === 'Escape' && overlay?.isConnected) cerrar(); };
      document.addEventListener('keydown', onKey);
      overlay.addEventListener('click', event => { if (event.target === overlay) cerrar(); });
      mensaje('PDF oficial presentado. La descarga disponible en este visor corresponde al mismo archivo original.');
    } catch (error) {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      if (overlay?.isConnected) overlay.remove();
      console.error('NEOMEC · PDF original presentado', error);
      mensaje('No se pudo abrir el PDF original presentado: ' + (error.message || 'error desconocido'), true);
    }
  }

  function crearBotonAccion(label, clase, accion, habilitado, explicacion) {
    const button = crearElemento('button', clase, label);
    button.type = 'button';
    button.disabled = !habilitado;
    if (explicacion) button.title = explicacion;
    if (habilitado && accion) button.addEventListener('click', accion);
    return button;
  }

  async function presentarActaAAsamblea(actaId, boton) {
    if (!actaId || !selectedMeetingId || !esSecretaria()) return;
    const row = meetingRows.find(item => item.id === selectedMeetingId);
    if (!row || row.acta?.id !== actaId || String(row.acta?.estado || '').toUpperCase() !== 'EN_ELABORACION') {
      mensaje('El acta ya no está en condiciones de presentarse. Actualiza la bandeja y vuelve a revisar.', true);
      return;
    }
    if (draftSaving) {
      mensaje('El guardado está en curso. Espera a que termine antes de enviar el acta.', true);
      return;
    }

    const requiereGuardado = Boolean(draftDirty);
    const pregunta = requiereGuardado
      ? 'Hay cambios del formulario que todavía no están guardados. Para enviar el acta a la Asamblea, NEOMEC guardará el contenido y generará el PDF oficial con esta misma versión. ¿Deseas continuar?'
      : 'Vas a enviar a la Asamblea el PDF oficial guardado por Secretaría. Esta acción inicia la revisión de la Asamblea y no equivale a su aprobación. ¿Deseas continuar?';
    if (!window.confirm(pregunta)) return;

    if (boton) { boton.disabled = true; boton.textContent = requiereGuardado ? 'GUARDANDO Y ENVIANDO…' : 'ENVIANDO…'; }
    try {
      if (requiereGuardado) {
        mensaje('Guardando los cambios de Secretaría y generando el PDF oficial antes del envío…');
        await guardarBorradorActa(null, { propagarError: true });
      }

      // Se exige el PDF oficial vigente. Si no existe (por ejemplo, un acta
      // antigua cuyo contenido ya estaba guardado), se guarda ahora para que
      // el envío nunca dependa de un archivo inexistente.
      try {
        await obtenerPdfPresentacion(row);
      } catch (errorPdf) {
        if (!/Todavía no existe un PDF oficial guardado para esta versión/.test(errorPdf.message || '')) throw errorPdf;
        mensaje('Preparando el PDF oficial del acta antes de enviarla…');
        await guardarBorradorActa(null, { propagarError: true });
        await obtenerPdfPresentacion(row);
      }

      if (!pdfBorradorInfo?.id || !pdfBorradorInfo?.vigente) throw new Error('No existe un PDF oficial vigente para presentar a la Asamblea.');
      mensaje('Enviando a la Asamblea el PDF oficial guardado por Secretaría…');
      const { data, error } = await supabaseClient.rpc('neomec_acta_presentar_asamblea_desde_pdf_borrador', {
        p_acta_id: actaId,
        p_pdf_borrador_id: pdfBorradorInfo.id
      });
      if (error) throw error;
      if (data?.ok === false) throw new Error(data.mensaje || 'Supabase no confirmó la presentación.');
      invalidarPdfPresentacion();
      await cargar();
      activeSection = 'ASAMBLEA';
      render();
      mensaje('Acta y PDF presentados a la Asamblea. Se conserva el mismo archivo para las etapas siguientes.');
    } catch (error) {
      console.error('NEOMEC · Presentación de acta', error);
      mensaje('No fue posible guardar y enviar el acta. No se confirmó el cambio de estado: ' + (error.message || 'error desconocido'), true);
    } finally {
      if (boton?.isConnected) { boton.disabled = false; boton.textContent = 'GUARDAR Y ENVIAR A ASAMBLEA'; }
      if (selectedMeetingId) render();
    }
  }

  async function cargarOpcionesDelegacion(actaId, select, boton) {
    try {
      const { data, error } = await supabaseClient.rpc("neomec_acta_listar_delegables_federacion", { p_acta_id: actaId });
      if (error) throw error;
      (data || []).forEach((item) => {
        const option = document.createElement("option");
        option.value = item.cargo;
        option.textContent = item.cargo === "SECRETARIO" ? "Secretario · " + item.nombre : "Tesorero · " + item.nombre;
        select.appendChild(option);
      });
      if (select.options.length > 1) boton.disabled = !select.value;
      else {
        const option = document.createElement("option"); option.value = ""; option.textContent = "No hay delegados disponibles"; select.appendChild(option);
      }
    } catch (error) {
      console.error("NEOMEC · Delegados disponibles", error);
      const option = document.createElement("option"); option.value = ""; option.textContent = "No fue posible consultar delegados"; select.appendChild(option);
    }
  }

  async function delegarFirmaInstitucional(actaId, select, boton) {
    const cargo = String(select?.value || "").trim();
    if (!actaId || !esPresidencia() || activeSection !== "PRESIDENTE" || !["SECRETARIO", "TESORERO"].includes(cargo)) {
      mensaje("Selecciona Secretaría o Tesorería para esta delegación excepcional.", true); return;
    }
    const nombreCargo = cargo === "SECRETARIO" ? "Secretaría" : "Tesorería";
    if (!window.confirm("Vas a delegar exclusivamente la firma de esta acta a " + nombreCargo + ". La persona designada deberá firmar desde su propia sesión. ¿Confirmas la delegación?")) return;
    boton.disabled = true; boton.textContent = "DELEGANDO…";
    try {
      const { data, error } = await supabaseClient.rpc("neomec_acta_delegar_firma", { p_acta_id: actaId, p_cargo_destino: cargo });
      if (error) throw error;
      if (data?.ok === false) throw new Error(data.mensaje || "Supabase no confirmó la delegación.");
      await cargar();
      mensaje("Delegación excepcional registrada para " + nombreCargo + ". El botón de firma aparecerá únicamente en la sesión de la persona designada.");
    } catch (error) {
      console.error("NEOMEC · Delegación de firma", error);
      boton.disabled = false; boton.textContent = "DELEGAR FIRMA";
      mensaje("No fue posible registrar la delegación. No se modificó el estado del acta: " + (error.message || "error desconocido"), true);
    }
  }



  async function firmarActaInstitucional(actaId, boton) {
    if (!actaId || activeSection !== "PRESIDENTE") return;
    if (!esPresidencia()) {
      const contexto = NEOMEC.contextoActivo || {};
      mensaje('La aceptación institucional está reservada a Presidencia. Cargo reconocido en este contexto: ' + texto(contexto.cargo || contexto.rol, 'no identificado') + '.', true);
      return;
    }
    const row = meetingRows.find((item) => item.acta?.id === actaId);
    const contexto = NEOMEC.contextoActivo || {};
    const estado = String(row?.acta?.estado || '').toUpperCase();
    const orgId = contexto.tipo === 'FEDERACION' ? row?.federacion_id : row?.sindicato_id;
    if (!row || !['APROBADA', 'RECHAZADA'].includes(estado) || !orgId || String(contexto.entidadId || '') !== String(orgId)) {
      mensaje('El contexto, la organización o el resultado de Asamblea no corresponde a esta acta.', true);
      return;
    }
    const decision = estado === 'APROBADA' ? 'aprobada' : 'rechazada definitivamente';
    if (!window.confirm('Presidencia registrará la aceptación institucional del acta ' + decision + ' por la Asamblea y la incorporará al Archivo Oficial en la categoría que corresponde. Se conservará el PDF exacto presentado. ¿Confirmas?')) return;
    if (boton) { boton.disabled = true; boton.textContent = 'ACEPTANDO Y ARCHIVANDO…'; }
    try {
      const { data, error } = await supabaseClient.rpc('neomec_acta_aceptar_institucional', { p_acta_id: actaId });
      if (error) throw error;
      if (data?.ok === false || data?.publicada === false) throw new Error(data?.mensaje || 'Supabase no confirmó la aceptación y publicación.');
      await cargar();
      activeSection = 'PRESIDENTE';
      render();
      mensaje('Aceptación institucional registrada. El mismo PDF quedó publicado en el Archivo Oficial como ' + (estado === 'APROBADA' ? 'acta aceptada' : 'acta rechazada por Asamblea') + '.');
    } catch (error) {
      console.error('NEOMEC · Aceptación institucional', error);
      if (boton) { boton.disabled = false; boton.textContent = 'ACEPTAR Y ARCHIVAR ACTA'; }
      mensaje('No fue posible aceptar institucionalmente el acta. No se confirmó su publicación: ' + (error.message || 'error desconocido'), true);
    }
  }

  async function registrarDecisionAsamblea(actaId, decision, boton) {
    if (!actaId || !esSecretaria() || activeSection !== "ASAMBLEA") return;
    const labels = { APROBADA: "aprobar el acta", DEVUELTA_CORRECCION: "devolver el acta para corrección", RECHAZADA_DEFINITIVA: "rechazar definitivamente el acta" };
    let observacion = "";
    if (decision !== "APROBADA") {
      observacion = window.prompt(decision === "DEVUELTA_CORRECCION" ? "Indica qué debe corregir Secretaría:" : "Indica el motivo del rechazo definitivo:");
      if (observacion === null) return;
      observacion = observacion.trim();
      if (!observacion) { mensaje("Debes indicar una observación para esta decisión.", true); return; }
    }
    if (!window.confirm("Vas a registrar la decisión de la Asamblea: " + labels[decision] + ". Esta acción quedará registrada. ¿Deseas continuar?")) return;
    if (boton) { boton.disabled = true; boton.textContent = "REGISTRANDO…"; }
    try {
      const { data, error } = await supabaseClient.rpc("neomec_acta_registrar_decision_asamblea_pdf", {
        p_acta_id: actaId, p_decision: decision, p_observacion: observacion
      });
      if (error) throw error;
      if (data?.ok === false) throw new Error(data.mensaje || "Supabase no confirmó la decisión.");
      activeSection = decision === "DEVUELTA_CORRECCION" ? "ACTAS" : "PRESIDENTE";
      await cargar();
      mensaje(decision === "APROBADA" ? "Acta aprobada por la Asamblea. Pasa a Presidencia para aceptación institucional." : decision === "DEVUELTA_CORRECCION" ? "Acta devuelta a Secretaría. Se corrige el mismo documento y se conserva la versión presentada." : "Rechazo definitivo registrado. Pasa a Presidencia para aceptación institucional y clasificación en el Archivo Oficial.");
    } catch (error) {
      console.error("NEOMEC · Decisión de Asamblea", error);
      if (boton) { boton.disabled = false; boton.textContent = "REINTENTAR"; }
      mensaje("No fue posible registrar la decisión de la Asamblea. El estado del acta no se cambió: " + (error.message || "error desconocido"), true);
    }
  }

  let pdfJsLoaderPromise = null;
  function cargarPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (pdfJsLoaderPromise) return pdfJsLoaderPromise;
    pdfJsLoaderPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
      script.async = true;
      script.onload = () => {
        if (!window.pdfjsLib) { reject(new Error('La biblioteca de visualización PDF no quedó disponible.')); return; }
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        resolve(window.pdfjsLib);
      };
      script.onerror = () => reject(new Error('No se pudo cargar el visor compatible de PDF.'));
      document.head.appendChild(script);
    });
    return pdfJsLoaderPromise;
  }

  async function cargarPdfOficialEnVisor(row, visor) {
    const token = ++pdfInlineLoadToken;
    if (!row?.acta?.id || !visor) return;
    visor.textContent = 'Cargando el PDF oficial presentado…';
    let pdfFallbackUrl = null;
    try {
      const { data: pdf, error: pdfError } = await supabaseClient.rpc('neomec_acta_obtener_pdf_presentado', { p_acta_id: row.acta.id });
      if (pdfError) throw pdfError;
      if (!pdf?.documento_pdf_path || !pdf?.bucket_id) throw new Error('No existe el PDF original asociado a esta versión presentada.');
      const { data: archivo, error } = await supabaseClient.storage.from(pdf.bucket_id).download(pdf.documento_pdf_path);
      if (error) throw error;
      if (!(archivo instanceof Blob) || archivo.size < 5) throw new Error('El PDF presentado no se pudo recuperar correctamente.');
      const header = new TextDecoder().decode(await archivo.slice(0, 5).arrayBuffer());
      if (header !== '%PDF-') throw new Error('El archivo presentado no tiene formato PDF válido.');
      if (token !== pdfInlineLoadToken || !visor.isConnected) return;

      if (pdfInlineObjectUrl) URL.revokeObjectURL(pdfInlineObjectUrl);
      pdfInlineObjectUrl = URL.createObjectURL(archivo);
      pdfFallbackUrl = pdfInlineObjectUrl;
      try {
        const { data: signed } = await supabaseClient.storage.from(pdf.bucket_id).createSignedUrl(pdf.documento_pdf_path, 600);
        if (signed?.signedUrl) pdfFallbackUrl = signed.signedUrl;
      } catch (_) { /* El visor integrado puede funcionar aunque no se emita un enlace alternativo. */ }
      visor.replaceChildren();
      visor.classList.remove('is-error');
      visor.style.overflow = 'visible';

      const tools = crearElemento('div', 'neomec-actas-pdf-viewer-tools');
      if (activeSection !== 'ASAMBLEA') {
        const download = crearElemento('button', 'primary-button neomec-actas-action-button', 'DESCARGAR PDF');
        download.type = 'button';
        download.addEventListener('click', () => {
          if (!pdfInlineObjectUrl) return;
          const link = document.createElement('a');
          link.href = pdfInlineObjectUrl;
          link.download = (texto(row.titulo, 'Acta NEOMEC').replace(/[\\/:*?"<>|]+/g, '-') || 'Acta NEOMEC') + '.pdf';
          document.body.appendChild(link); link.click(); link.remove();
        });
        tools.appendChild(download);
      }
      let zoomPdf = 100;
      const controls = crearElemento('div', 'neomec-actas-zoom-controls');
      const minus = crearElemento('button', 'neomec-actas-zoom-button', '−');
      minus.type = 'button'; minus.setAttribute('aria-label', 'Disminuir tamaño del PDF');
      const value = crearElemento('span', 'neomec-actas-zoom-value', '100%');
      const plus = crearElemento('button', 'neomec-actas-zoom-button', '+');
      plus.type = 'button'; plus.setAttribute('aria-label', 'Aumentar tamaño del PDF');
      controls.append(minus, value, plus);
      tools.append(controls);
      visor.appendChild(tools);

      const stage = crearElemento('div', 'neomec-actas-pdf-pages');
      stage.setAttribute('aria-label', 'Documento PDF original');
      visor.appendChild(stage);
      let pdfDocument = null;
      let baseScale = 1;
      const renderPages = async () => {
        if (!pdfDocument || token !== pdfInlineLoadToken || !visor.isConnected) return;
        value.textContent = zoomPdf + '%';
        minus.disabled = zoomPdf <= 70; plus.disabled = zoomPdf >= 180;
        stage.replaceChildren();
        const availableWidth = Math.max(280, stage.clientWidth - 32);
        for (let pageNumber = 1; pageNumber <= pdfDocument.numPages; pageNumber += 1) {
          if (token !== pdfInlineLoadToken || !visor.isConnected) return;
          const page = await pdfDocument.getPage(pageNumber);
          const natural = page.getViewport({ scale: 1 });
          baseScale = Math.min(1.5, availableWidth / natural.width);
          const viewport = page.getViewport({ scale: baseScale * zoomPdf / 100 });
          const sheet = crearElemento('div', 'neomec-actas-pdf-page');
          const canvas = document.createElement('canvas');
          const context = canvas.getContext('2d', { alpha: false });
          const outputScale = Math.min(window.devicePixelRatio || 1, 2);
          canvas.width = Math.floor(viewport.width * outputScale);
          canvas.height = Math.floor(viewport.height * outputScale);
          canvas.style.width = viewport.width + 'px';
          canvas.style.height = viewport.height + 'px';
          sheet.appendChild(canvas);
          stage.appendChild(sheet);
          await page.render({ canvasContext: context, viewport, transform: outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : null, background: '#ffffff' }).promise;
        }
      };
      const pdfjs = await cargarPdfJs();
      if (token !== pdfInlineLoadToken || !visor.isConnected) return;
      pdfDocument = await pdfjs.getDocument({ data: await archivo.arrayBuffer() }).promise;
      await renderPages();
      minus.addEventListener('click', async () => { zoomPdf = Math.max(70, zoomPdf - 10); await renderPages(); });
      plus.addEventListener('click', async () => { zoomPdf = Math.min(180, zoomPdf + 10); await renderPages(); });
      window.addEventListener('resize', () => { if (visor.isConnected && pdfDocument) renderPages(); }, { passive: true, once: true });
    } catch (error) {
      if (token !== pdfInlineLoadToken || !visor.isConnected) return;
      console.error('NEOMEC · Visor PDF oficial', error);
      visor.replaceChildren();
      visor.classList.add('is-error');
      visor.appendChild(crearElemento('p', '', 'No se pudo mostrar el PDF dentro de esta página. Puedes abrir el documento original en el visor PDF del celular.'));
      const open = crearElemento('a', 'neomec-actas-mobile-pdf-open', 'ABRIR PDF ORIGINAL');
      open.href = pdfFallbackUrl || pdfInlineObjectUrl || '#';
      open.target = '_blank';
      open.rel = 'noopener';
      open.addEventListener('click', event => { if (!pdfInlineObjectUrl) event.preventDefault(); });
      visor.appendChild(open);
      const download = crearElemento('a', 'neomec-actas-mobile-pdf-open', 'DESCARGAR PDF');
      download.href = pdfInlineObjectUrl || '#';
      download.download = (texto(row.titulo, 'Acta NEOMEC').replace(/[\\/:*?"<>|]+/g, '-') || 'Acta NEOMEC') + '.pdf';
      visor.appendChild(download);
    }
  }

  function renderSelected() {
    pdfInlineLoadToken += 1;
    if (pdfInlineObjectUrl) { URL.revokeObjectURL(pdfInlineObjectUrl); pdfInlineObjectUrl = null; }
    const target = $("administracionActasSeleccion");
    if (!target) return;
    const previousPlayer = target.querySelector("audio");
    if (previousPlayer) { previousPlayer.pause(); previousPlayer.removeAttribute("src"); previousPlayer.load(); }
    const row = meetingRows.find((item) => item.id === selectedMeetingId);
    target.replaceChildren();
    target.classList.toggle("hidden", !row);
    if (!row) return;
    if (detailLoading) {
      target.appendChild(crearElemento("p", "neomec-actas-loading", "Cargando antecedentes de la reunión…"));
      return;
    }
    if (!selectedDetail) {
      target.appendChild(crearElemento("p", "neomec-actas-loading", "No fue posible cargar los antecedentes. Cierra y vuelve a abrir el documento."));
      return;
    }
    const context = NEOMEC.contextoActivo || {};
    const estadoActa = String(row.acta?.estado || "").toUpperCase();
    const wrapper = crearElemento("div", "neomec-actas-document");
    const toolbar = crearElemento("div", "neomec-actas-document-toolbar");
    const statusLabel = activeSection === "ASAMBLEA" ? "VERSIÓN PRESENTADA · PENDIENTE ASAMBLEA"
      : activeSection === "PRESIDENTE" ? (estadoActa === "RECHAZADA" ? "RECHAZO DE ASAMBLEA · PENDIENTE ACEPTACIÓN INSTITUCIONAL" : "APROBADA POR ASAMBLEA · PENDIENTE ACEPTACIÓN INSTITUCIONAL")
      : "DOCUMENTO DE TRABAJO · " + (row.acta ? etiquetaEstado(row.acta.estado) : "SIN ACTA ASOCIADA");
    // En Asamblea no se agrega una etiqueta redundante sobre el PDF:
    // el documento original debe ocupar directamente el visor.
    if (activeSection !== "ASAMBLEA") {
      const status = crearElemento("span", "neomec-actas-document-state", statusLabel);
      toolbar.appendChild(status);
    }
    const actions = crearElemento("div", "neomec-actas-actions");
    const esVersionInstitucional = activeSection === "ASAMBLEA" || activeSection === "PRESIDENTE";
    if (!esVersionInstitucional) {
      actions.appendChild(crearBotonAccion("VER PDF", "secondary-button neomec-actas-action-button", () => abrirDocumentoPDF(false), true));
    }
    let workflowHint = "";
    if (puedeEditarBorrador()) {
      const saveButton = crearBotonAccion("GUARDAR CAMBIOS", "primary-button neomec-actas-action-button", (event) => guardarBorradorActa(event.currentTarget), !draftSaving);
      saveButton.dataset.actasSaveDraft = "true";
      actions.appendChild(saveButton);
    }
    if (esSecretaria() && activeSection === "ASAMBLEA" && estadoActa === "PENDIENTE_APROBACION") {
      actions.appendChild(crearBotonAccion("APROBAR ACTA", "primary-button neomec-actas-action-button", (event) => registrarDecisionAsamblea(row.acta.id, "APROBADA", event.currentTarget), true));
      actions.appendChild(crearBotonAccion("DEVOLVER ACTA", "primary-button neomec-actas-action-button", (event) => registrarDecisionAsamblea(row.acta.id, "DEVUELTA_CORRECCION", event.currentTarget), true));
      actions.appendChild(crearBotonAccion("RECHAZAR ACTA", "primary-button neomec-actas-action-button", (event) => registrarDecisionAsamblea(row.acta.id, "RECHAZADA_DEFINITIVA", event.currentTarget), true));
      workflowHint = "Selecciona cada acta de la lista para abrir y revisar aquí su PDF original. Desde el visor puedes descargarlo y luego registrar la decisión de la Asamblea.";
    }
    if (esSecretaria() && activeSection === "ACTAS" && estadoActa === "EN_ELABORACION") {
      actions.appendChild(crearBotonAccion("GUARDAR Y ENVIAR A ASAMBLEA", "primary-button neomec-actas-action-button", (event) => presentarActaAAsamblea(row.acta.id, event.currentTarget), !draftSaving));
      workflowHint = "GUARDAR Y ENVIAR A ASAMBLEA conserva automáticamente los cambios pendientes, genera el PDF oficial desde el formulario de Secretaría y presenta ese mismo archivo. Si no hay cambios pendientes, utiliza el PDF oficial ya guardado.";
    }
    if (activeSection === "PRESIDENTE" && ["APROBADA", "RECHAZADA"].includes(estadoActa)) {
      actions.appendChild(crearBotonAccion("ACEPTAR INSTITUCIONALMENTE Y ENVIAR A ARCHIVO", "primary-button neomec-actas-action-button", (event) => firmarActaInstitucional(row.acta.id, event.currentTarget), true));
      workflowHint = estadoActa === "APROBADA" ? "Presidencia registra la aceptación institucional y publica el PDF original como documento vigente en Actas Aceptadas." : "Presidencia registra la aceptación institucional y publica el mismo PDF en Actas Rechazadas, conservando expresamente el resultado de la Asamblea.";
    }
    const close = crearElemento("button", "secondary-button neomec-actas-document-close neomec-actas-action-button", "CERRAR DOCUMENTO");
    close.type = "button";
    close.addEventListener("click", () => { if (draftDirty && !window.confirm('Hay cambios sin guardar. ¿Deseas cerrar sin guardarlos?')) return; draftDirty = false; selectedMeetingId = null; detailRequestToken += 1; detailLoading = false; selectedDetail = null; renderList(); renderSelected(); });
    actions.appendChild(close);
    toolbar.appendChild(actions);
    if (workflowHint) toolbar.appendChild(crearElemento("p", "neomec-actas-action-hint", workflowHint));
    wrapper.appendChild(toolbar);

    if (activeSection === "ACTAS") {
      // Solo Secretaría ve el formulario editable que constituye el documento
      // de trabajo. Asamblea y Presidencia reciben exclusivamente el PDF.
      const documentPage = crearElemento("article", "neomec-actas-paper");
      const header = crearElemento("header", "neomec-actas-paper-header");
      header.appendChild(crearElemento("p", "neomec-actas-paper-kicker", context.tipo === "FEDERACION" ? "FEDERACIÓN" : "SINDICATO"));
      header.appendChild(crearElemento("h2", "", "ACTA DE REUNIÓN"));
      header.appendChild(crearElemento("h3", "", texto(row.titulo).toLocaleUpperCase("es-CL")));
      header.appendChild(crearElemento("p", "", texto(row.tipo_reunion).replaceAll("_", " ")));
      documentPage.appendChild(header);

      renderIdentificacion(documentPage, row, context);
      renderAsistencia(documentPage, selectedDetail, row.id);
      renderTemario(documentPage, selectedDetail, row.id);
      renderIntervenciones(documentPage, selectedDetail, row.id);
      renderAcuerdos(documentPage, selectedDetail, row.id);
      renderVotaciones(documentPage, selectedDetail);
      renderGrabaciones(documentPage, selectedDetail);
      const documentZoomToolbar = crearElemento('div', 'neomec-actas-document-zoom-toolbar');
      documentZoomToolbar.appendChild(crearElemento('span', '', 'TAMAÑO DE VISUALIZACIÓN'));
      agregarControlesZoom(documentZoomToolbar, documentPage);
      wrapper.appendChild(documentZoomToolbar);
      wrapper.appendChild(documentPage);
    } else {
      // Asamblea y Presidencia muestran directamente el PDF en el visor,
      // sin una tarjeta intermedia que vuelva a contener otro recuadro.
      const visor = crearElemento("div", "neomec-actas-pdf-inline-viewer");
      wrapper.appendChild(visor);
      cargarPdfOficialEnVisor(row, visor);
    }
    const note = crearElemento("p", "neomec-actas-draft-notice", activeSection === 'ACTAS'
      ? (draftDirty ? 'Hay cambios sin guardar.' : (draftSavedAt ? 'Contenido y PDF guardados en Supabase.' : 'Puedes revisar en pantalla el mismo formulario antes de guardar. GUARDAR CAMBIOS conserva el contenido y el PDF de esta versión en Supabase.'))
      : (activeSection === 'ASAMBLEA' || activeSection === 'PRESIDENTE' ? 'Esta vista corresponde al PDF original y a la versión exacta presentada a la Asamblea, con su decisión registrada.' : 'Documento de trabajo institucional.'));
    note.id = 'administracionActasDraftStatus';
    wrapper.appendChild(note);
    target.appendChild(wrapper);
  }

  async function cargarDetalleSeleccionado(row) {
    if (!row) return;
    const token = ++detailRequestToken;
    detailLoading = true;
    selectedDetail = null;
    renderSelected();
    try {
      if (!row.acta && activeSection === 'ACTAS') {
        const { data: recuperada, error: errorRecuperacion } = await supabaseClient.rpc('neomec_acta_recuperar_reunion', { p_reunion_id: row.id });
        if (errorRecuperacion) throw new Error('Recuperación del acta de la reunión: ' + errorRecuperacion.message);
        if (!recuperada?.acta_id) throw new Error('Supabase no devolvió el acta recuperada para esta reunión.');
        row.acta = { id: recuperada.acta_id, reunion_id: row.id, estado: recuperada.estado || 'EN_PREPARACION' };
        renderList();
      }
      if (row.acta?.id && activeSection === 'ACTAS') {
        const { data: contenido, error } = await supabaseClient.rpc('neomec_acta_obtener_borrador', { p_acta_id: row.acta.id });
        if (error) throw new Error('Borrador de Secretaría: ' + error.message);
        restaurarContenidoActa(row.id, contenido || {}, String(row.acta.estado || '').toUpperCase() === 'EN_ELABORACION' ? row.acta.actualizado_en : null);
      }
      const detail = await consultarAntecedentes(row);
      if (token !== detailRequestToken || selectedMeetingId !== row.id) return;
      if (detail.snapshot?.contenido) {
        restaurarContenidoActa(row.id, detail.snapshot.contenido, detail.snapshot.presentada_en);
        if (detail.snapshot.reunion) { const actaActual = row.acta; Object.assign(row, detail.snapshot.reunion); row.acta = actaActual; }
      }
      selectedDetail = detail;
    } catch (error) {
      if (token !== detailRequestToken || selectedMeetingId !== row.id) return;
      console.error("NEOMEC · Administración de Actas: antecedentes", error);
      mensaje("No fue posible cargar todos los antecedentes de esta reunión: " + (error.message || "error desconocido"), true);
    } finally {
      if (token === detailRequestToken) {
        detailLoading = false;
        renderSelected();
      }
    }
  }

  function render() {
    renderNav();
    const meta = SECTION_META[activeSection];
    $("administracionActasSeccionTitulo").textContent = meta.title;
    renderList();
    renderSelected();
  }

  async function cargar() {
    if (loading) return;
    if (draftDirty && !window.confirm('Hay cambios sin guardar. ¿Deseas actualizar y descartarlos?')) return;
    if (!contextoValido()) {
      mensaje("Administración de Actas no está habilitada para este cargo o contexto.", true);
      return;
    }
    loading = true;
    detailRequestToken += 1;
    detailLoading = false;
    selectedMeetingId = null;
    selectedDetail = null;
    draftDirty = false;
    draftSavedAt = null;
    mensaje("Consultando reuniones cerradas y sus actas…");
    const c = NEOMEC.contextoActivo;
    const contextoNombre = c.nombreEntidad || (c.tipo === "FEDERACION" ? "Federación" : "Sindicato");
    $("administracionActasContexto").textContent = (c.tipo === "FEDERACION" ? "Federación" : "Sindicato") + " · " + contextoNombre + " · " + (c.cargo || "");
    try {
      let query = supabaseClient.from("neomec_mesa_reuniones")
        .select("id,titulo,tipo_reunion,estado,creada_en,cerrada_en,nivel_organizacion,modalidad_participacion,sindicato_id,federacion_id")
        .eq("estado", "CERRADA");
      if (c.tipo === "SINDICATO") query = query.eq("sindicato_id", c.entidadId).eq("nivel_organizacion", "SINDICATO");
      else query = query.eq("federacion_id", c.entidadId).eq("nivel_organizacion", "FEDERACION");
      const { data: meetings, error: meetingError } = await query.order("cerrada_en", { ascending: false });
      if (meetingError) throw meetingError;
      const ids = (meetings || []).map((row) => row.id);
      let acts = [];
      if (ids.length) {
        const { data, error } = await supabaseClient.from("neomec_mesa_actas").select("id,reunion_id,estado,actualizado_en").in("reunion_id", ids);
        if (error) throw error;
        acts = data || [];
      }
      const byMeeting = new Map(acts.map((act) => [act.reunion_id, act]));
      let pendingDelegations = [];
      if (c.tipo === "FEDERACION" && ["SECRETARIO", "TESORERO"].includes(cargoNormalizado(c.cargo))) {
        const { data: delegatedData, error: delegatedError } = await supabaseClient.rpc("neomec_acta_listar_delegaciones_pendientes", { p_federacion_id: c.entidadId });
        if (delegatedError) throw new Error("Delegaciones de firma: " + delegatedError.message);
        pendingDelegations = Array.isArray(delegatedData) ? delegatedData : [];
      }
      const { data: acceptedRows, error: acceptedError } = await supabaseClient.rpc('neomec_acta_listar_aceptaciones_contexto', {
        p_tipo: c.tipo,
        p_organizacion_id: c.entidadId
      });
      if (acceptedError) throw new Error('Actas ya aceptadas institucionalmente: ' + acceptedError.message);
      const acceptedIds = new Set((acceptedRows || []).map(item => String(item.acta_id)));
      const byDelegation = new Map(pendingDelegations.map((item) => [item.acta_id, item]));
      meetingRows = (meetings || []).map((meeting) => {
        const acta = byMeeting.get(meeting.id) || null;
        return { ...meeting, acta, aceptadaInstitucionalmente: Boolean(acta && acceptedIds.has(String(acta.id))), delegacionPendiente: acta ? (byDelegation.get(acta.id) || null) : null };
      });
      selectedMeetingId = null;
      selectedDetail = null;
      mensaje(meetingRows.length ? "" : "No se encontraron reuniones cerradas para este contexto.");
      render();
    } catch (error) {
      console.error("NEOMEC · Administración de Actas: error de consulta", error);
      meetingRows = [];
      selectedMeetingId = null;
      selectedDetail = null;
      render();
      mensaje("No fue posible consultar las reuniones o sus actas. Verifica los permisos y vuelve a intentar.", true);
    } finally {
      loading = false;
    }
  }

  function seleccionarSeccion(section) {
    if (!SECTION_META[section]) return;
    if (draftDirty && !window.confirm('Hay cambios sin guardar. ¿Deseas salir sin guardarlos?')) return;
    draftDirty = false;
    draftSavedAt = null;
    activeSection = section;
    selectedMeetingId = null;
    detailRequestToken += 1;
    detailLoading = false;
    selectedDetail = null;
    render();
  }

  function abrirAdministracionActas() {
    if (draftDirty && !window.confirm('Hay cambios sin guardar. ¿Deseas salir sin guardarlos?')) return;
    if (!contextoValido()) {
      if (typeof establecerMensaje === "function") establecerMensaje("contextMessage", "Administración de Actas disponible para Secretaría, Presidencia y Tesorería del Sindicato o Federación activo.");
      return;
    }
    activeSection = "ACTAS";
    selectedMeetingId = null;
    detailRequestToken += 1;
    detailLoading = false;
    selectedDetail = null;
    if (typeof mostrarPantalla === "function") mostrarPantalla("administracionActasCard");
    render();
    cargar();
  }

  document.addEventListener("DOMContentLoaded", () => {
    const nav = $("administracionActasNavegacion");
    if (nav) nav.addEventListener("click", (event) => {
      const button = event.target.closest("[data-actas-seccion]");
      if (button) seleccionarSeccion(button.dataset.actasSeccion);
    });
    const refresh = $("administracionActasActualizar");
    if (refresh) refresh.addEventListener("click", cargar);
  });

  window.abrirAdministracionActas = abrirAdministracionActas;
})();
