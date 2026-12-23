/* NEOMEC · Mesa Sindical · Etapa A
 * Reunión persistida, ingreso por código, participantes compartidos y cierre.
 * Sin localStorage, identidades ficticias, historial/estadísticas ni audio simulado.
 */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const normalizarCargoMesa = cargo => {
    const v = String(cargo || "").trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\s_-]+/g, " ").trim();
    if (["SECRETARIO", "SECRETARIA", "SECRETARIO/A", "SECRETARIA/O"].includes(v)) return "SECRETARIO";
    if (["TESORERO", "TESORERA", "TESORERO/A", "TESORERA/O"].includes(v)) return "TESORERO";
    if (["PRESIDENTE", "PRESIDENTA", "PRESIDENTE/A"].includes(v)) return "PRESIDENTE";
    return v.replace(/\s+/g, "_");
  };
  let reunion = null;
  // Temario de evaluación: memoria de esta sesión, aún sin persistencia ni sincronización.
  let temarioBorrador = [];
  let canal = null;
  let recargando = false;
  let authUserId = null;
  let syncTimer = null;
  let turnosTimer = null;
  let turnos = [];
  let participantes = [];
  // Evita reconstruir la lista visual si los participantes visibles no cambiaron.
  let participantesRenderKey = null;
  let grabaciones = [];
  let operacionTurnos = false;
  let modoOradorTocado = false;
  let temaOradorTocado = false;
  let oradorFormAbierto = false;
  let audioStream = null;
  let principalGrabacion = null;
  let intervencionGrabacion = null;
  // Conserva en memoria el audio capturado si Storage o la tabla rechazan el guardado.
  // El cierre de la reunión reintenta estos registros y no permite un cierre silencioso.
  let grabacionesPendientesGuardar = [];
  let acuerdosActuales = [];
  let acuerdosRenderKey = null;
  let resultadosVotacionesExpandido = true;
  let operacionAcuerdos = false;
  // Bloqueo inmediato por votación: impide dobles clics y solicitudes concurrentes.
  const votacionesEnviando = new Set();
  let principalPausadaPorTurno = false;
  let intervencionPausadaPorReloj = false;
  const nombresTipo = {
    ASAMBLEA_SINDICAL: "Asamblea sindical",
    DIRECTORIO_SINDICAL: "Reunión de directorio sindical",
    DIRECTORIO_FEDERATIVO: "Nivel federación, reunión Plenaria",
    ASAMBLEA_FEDERATIVA_AMPLIADA: "Nivel federación, Plenaria ampliada"
  };
  let mesaMatrizFederacion = { personas: [], reuniones: [], version: 0, cargada: false };

  function fechaLocalISO(){const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");}
  function mesaRenderParticipantesMatriz(){
    const cont=$("mesaAgendaParticipantes"),sel=$("mesaTipoMatrizReunion");if(!cont||!sel)return;
    const tipo=mesaMatrizFederacion.reuniones.find(r=>r.id===sel.value);
    if(!tipo){cont.innerHTML='<p class="mesa-mec-small">Selecciona un tipo de reunión.</p>';return;}
    cont.innerHTML=mesaMatrizFederacion.personas.map(p=>{
      const celda=tipo.celdas?.[p.id]||{},def=celda.autorizado===true;
      return '<label class="agenda-participante-opcion '+(def?'is-definido':'is-adicional')+'"><input type="checkbox" data-mesa-matriz-persona value="'+escapeHtml(p.id)+'" '+(def?'checked':'')+'><span class="agenda-participante-datos"><strong title="'+escapeHtml(p.nombre)+'">'+escapeHtml(p.nombre)+'</strong><small title="'+escapeHtml(p.cargo)+'">'+escapeHtml(p.cargo)+'</small><em>'+(def?'Autorizado en matriz':'Participación adicional')+'</em><b>$'+Number(celda.valor||0).toLocaleString('es-CL')+'</b></span></label>';
    }).join("")||'<p class="mesa-mec-small">La matriz no tiene personas registradas.</p>';
    if($("mesaTitulo")&&(["Reunión sindical",""].includes($("mesaTitulo").value.trim())||mesaMatrizFederacion.reuniones.some(r=>r.nombre===$("mesaTitulo").value.trim())))$("mesaTitulo").value=tipo.nombre;
  }
  async function mesaCargarMatrizFederacion(){
    const c=contexto(),estado=$("mesaAgendaMatrizEstado"),selector=$("mesaTipoMatrizReunion");
    if(!c||!["FEDERACION","SINDICATO"].includes(c.tipo)||!c.entidadId)return;
    const orgField=c.tipo==="SINDICATO"?"sindicato_id":"federacion_id";
    if(estado)estado.textContent="Consultando la matriz de esta organización…";
    if(selector)selector.innerHTML='<option value="">Cargando tipos de reunión…</option>';
    try{
      const {data,error}=await supabaseClient.from("neomec_agenda_matrices").select("estructura,version").eq(orgField,c.entidadId).maybeSingle();
      if(error)throw error;
      if(!data)throw new Error("Esta organización aún no tiene una matriz de reuniones guardada.");
      const e=data.estructura||{};
      mesaMatrizFederacion={personas:Array.isArray(e.personas)?e.personas:[],reuniones:Array.isArray(e.reuniones)?e.reuniones:[],version:data.version||1,cargada:true};
      if(!mesaMatrizFederacion.reuniones.length)throw new Error("La matriz no contiene tipos de reunión.");
      selector.innerHTML='<option value="">Selecciona un tipo de reunión</option>'+mesaMatrizFederacion.reuniones.map(r=>'<option value="'+escapeHtml(r.id)+'">'+escapeHtml(r.nombre)+'</option>').join("");
      mesaRenderParticipantesMatriz();
      if($("mesaAgendaFecha")&&!$("mesaAgendaFecha").value)$("mesaAgendaFecha").value=fechaLocalISO();
      if(estado)estado.textContent="";
    }catch(err){mesaMatrizFederacion.cargada=false;if(selector)selector.innerHTML='<option value="">Matriz no disponible</option>';if(estado)estado.textContent=err.message||String(err);message(err.message||String(err),true,"create");}
  }
  const contexto = () => typeof NEOMEC !== "undefined" ? NEOMEC.contextoActivo : null;
  const persona = () => typeof NEOMEC !== "undefined" ? NEOMEC.persona : null;
  const afiliacionesActivas = () => ((typeof NEOMEC !== "undefined" && NEOMEC.afiliacionesSindicales) || []).filter(a => String(a.estado || "").toUpperCase() === "ACTIVA");
  // Comparar UUIDs en forma canónica: tolera mayúsculas, espacios y llaves
  // de representación sin cambiar la identidad ni los permisos del servidor.
  const normalizarAuthId = value => String(value || "").trim().replace(/^\{|\}$/g, "").replace(/-/g, "").toLowerCase();
  const esCreador = () => {
    const idCreador = normalizarAuthId(reunion?.creador_auth_user_id);
    const idSesion = normalizarAuthId(window.__neomecMesaAuthId || authUserId);
    return Boolean(idCreador && idSesion && idCreador === idSesion);
  };
  const esOradorPrincipal = () => Boolean(normalizarAuthId(reunion?.orador_principal_auth_user_id) && normalizarAuthId(reunion.orador_principal_auth_user_id) === normalizarAuthId(window.__neomecMesaAuthId || authUserId));
  const turnoActual = () => turnos.find(t => t.estado === "HABLANDO") || null;
  const cargosAutorizados = ["PRESIDENTE","SECRETARIO","SECRETARIA","TESORERO","TESORERA"];
  const puedeCrearReunion = () => { const c=contexto(); return Boolean(c && ["SINDICATO","FEDERACION"].includes(c.tipo) && cargosAutorizados.includes(String(c.cargo||"").trim().toUpperCase())); };
  const set = (id, value) => { const el=$(id); if(el) el.textContent = value == null ? "" : String(value); };
  const show = (id, visible) => {
    const el = $(id);
    if (!el) return;
    // Sincronizar los tres mecanismos de visibilidad evita que una clase CSS
    // o el atributo HTML hidden de versiones anteriores deje el botón oculto.
    el.hidden = !visible;
    el.classList.toggle("hidden", !visible);
    if (visible) el.removeAttribute("hidden");
    // El botón de cierre tiene una regla explícita para evitar que estilos
    // heredados de otras pantallas prevalezcan sobre el estado calculado.
    if (id === "mesaCerrarButton") {
      el.style.setProperty("display", visible ? "inline-flex" : "none", "important");
    }
  };
  function message(text, error=false, target="auto") {
    let ids;
    if (reunion) ids = ["mesaSalaMessage"];
    else if (target === "create") ids = ["mesaMessage"];
    else if (target === "join") ids = ["mesaMessageJoin"];
    else ids = ["mesaMessage", "mesaMessageJoin"];
    ids.forEach(id=>{ const el=$(id); if(el){el.textContent=text||"";el.classList.toggle("mesa-error",Boolean(error));} });
  }
  function escapeHtml(value) { return String(value || "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }

  async function usuarioAuthId() {
    // Consultar la identidad validada por Supabase, no solo la sesión cacheada.
    const { data, error } = await supabaseClient.auth.getUser();
    if (error) throw error;
    const user = data?.user;
    if (!user?.id) {
      authUserId = null;
      window.__neomecMesaAuthId = null;
      throw new Error("No hay una sesión autenticada válida de NEOMEC. Vuelve a ingresar.");
    }
    authUserId = user.id;
    window.__neomecMesaAuthId = user.id;
    return user.id;
  }

  async function cargarReunionPersistida(reunionId) {
    const sindicatoNombrePrevio = reunion?.sindicato_nombre;
    const federacionNombrePrevio = reunion?.federacion_nombre;
    const { data, error } = await supabaseClient
      .from("neomec_mesa_reuniones")
      .select("*")
      .eq("id", reunionId)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("Supabase no devolvió la reunión persistida para esta cuenta.");
    reunion = { ...data, sindicato_nombre: data.sindicato_nombre || sindicatoNombrePrevio || null, federacion_nombre: data.federacion_nombre || federacionNombrePrevio || null };
    return reunion;
  }

  function pintarEstadoSala() {
    if (!reunion) return;
    const esActiva = reunion.estado === "ACTIVA";
    const creador = esCreador();
    set("mesaSalaEstado", esActiva ? "En curso" : "Cerrada");
    show("mesaCerrarButton", creador && esActiva);
    show("mesaSalirButton", esActiva);
    if (!esActiva) {
      set("mesaSalaMessage", "La reunión fue cerrada por su creador. Esta sala ya no admite actividad.");
      show("mesaSalirButton", false);
      if (syncTimer) { clearInterval(syncTimer); syncTimer = null; }
    } else if (!creador) {
      // El permiso de cierre se aplica silenciosamente; no mostrar advertencias irrelevantes a los socios.
      set("mesaSalaMessage", "");
    } else {
      // La conectividad se gestiona en segundo plano; no ocupar espacio con un mensaje técnico.
      set("mesaSalaMessage", "");
    }
  }

  window.abrirMesaSindical = async function abrirMesaSindical() {
    const c=contexto();
    if (!c) { set("contextMessage","Selecciona primero un contexto NEOMEC."); return; }
    if (c.tipo !== "FEDERACION" && c.tipo !== "SINDICATO" && !(c.tipo === "PERSONA" && afiliacionesActivas().length)) {
      set("contextMessage","Mesa Sindical está disponible para dirigentes sindicales autorizados y personas con afiliación sindical activa verificada.");
      return;
    }
    const isUnionContext = c.tipo === "SINDICATO";
    const isFederationContext = c.tipo === "FEDERACION";
    const canCreate=puedeCrearReunion();
    show("mesaCrearPanel",canCreate);
    show("mesaUnirsePanel",true);
    show("mesaSalaPanel",false);
    set("mesaMessage",""); set("mesaSalaMessage","");
    if ($("mesaTipoReunion")) {
      [...$("mesaTipoReunion").options].forEach(o=>{
        const unionOption = ["ASAMBLEA_SINDICAL","DIRECTORIO_SINDICAL"].includes(o.value);
        const federationOption = ["ORDINARIA","AMPLIADA"].includes(o.value);
        o.disabled = !(isUnionContext ? unionOption : isFederationContext ? federationOption : false);
        o.hidden = o.disabled;
      });
      $("mesaTipoReunion").value = isFederationContext ? "ORDINARIA" : "ASAMBLEA_SINDICAL";
    }
    show("mesaTipoSindicalWrap",!isFederationContext);
    show("mesaAgendaFederacionCampos",isFederationContext||isUnionContext);
    const alcanceSelect=$("mesaAlcanceFederacion");if(alcanceSelect)alcanceSelect.required=!!isFederationContext;const alcanceField=alcanceSelect?.closest(".mesa-federation-field");if(alcanceField)alcanceField.hidden=!isFederationContext;
    const matrizLabel=$("mesaTipoMatrizReunion")?.previousElementSibling;if(matrizLabel)matrizLabel.textContent="Tipo de reunión definido por la organización";
    if(isFederationContext||isUnionContext){mesaMatrizFederacion={personas:[],reuniones:[],version:0,cargada:false};if($("mesaAgendaFecha"))$("mesaAgendaFecha").value=fechaLocalISO();await mesaCargarMatrizFederacion();}
    const header=$("mesaContextoActivo");
    if(header) header.textContent = (c.tipo === "SINDICATO" || isFederationContext) ? (c.nombreEntidad||(isFederationContext?"Federación":"Sindicato")) : (afiliacionesActivas().length+" afiliación(es) activa(s)");
    mostrarPantalla("mesaSindicalCard");
  };


  function pintarTemarioBorrador(){
    const list=$("mesaTemarioBorradorLista"); if(!list) return; list.replaceChildren();
    if(!temarioBorrador.length){const p=document.createElement("p");p.className="mesa-mec-small";p.textContent="No has agregado exposiciones. El temario es opcional.";list.appendChild(p);return;}
    temarioBorrador.forEach((item,index)=>{
      const card=document.createElement("article");card.className="mesa-temario-card";
      const title=document.createElement("strong");title.textContent=`${index+1}. ${item.titulo}`;
      const speaker=document.createElement("p");speaker.textContent=`Expositor asignado: ${item.expositor}`;
      const detail=document.createElement("p");detail.textContent=item.detalle||"Sin detalle adicional.";
      const actions=document.createElement("div");actions.className="mesa-mec-actions";
      [["↑","Subir"],["↓","Bajar"],["Quitar","Quitar"]].forEach(([label,action])=>{const b=document.createElement("button");b.type="button";b.className="secondary-button";b.textContent=label;b.dataset.temarioAction=action;b.dataset.temarioIndex=String(index);b.disabled=(action==="Subir"&&index===0)||(action==="Bajar"&&index===temarioBorrador.length-1);actions.appendChild(b);});
      card.append(title,speaker,detail,actions);list.appendChild(card);
    });
  }
  function mensajeTemario(t){set("mesaTemarioMessage",t);}
  function agregarItemTemario(){
    const titulo=$("mesaTemarioTitulo")?.value.trim()||"", expositor=$("mesaTemarioExpositor")?.value.trim()||"", detalle=$("mesaTemarioDetalle")?.value.trim()||"";
    if(titulo.length<3)return mensajeTemario("Escribe un título de al menos 3 caracteres.");
    if(expositor.length<2)return mensajeTemario("Indica el nombre del expositor asignado.");
    temarioBorrador.push({titulo,expositor,detalle});
    ["mesaTemarioTitulo","mesaTemarioExpositor","mesaTemarioDetalle"].forEach(id=>{if($(id))$(id).value="";});
    pintarTemarioBorrador();mensajeTemario("Exposición agregada al temario de esta reunión.");
  }
  function gestionarItemTemario(action,index){
    if(!Number.isInteger(index)||index<0||index>=temarioBorrador.length)return;
    if(action==="Quitar")temarioBorrador.splice(index,1);
    if(action==="Subir"&&index>0)[temarioBorrador[index-1],temarioBorrador[index]]=[temarioBorrador[index],temarioBorrador[index-1]];
    if(action==="Bajar"&&index<temarioBorrador.length-1)[temarioBorrador[index+1],temarioBorrador[index]]=[temarioBorrador[index],temarioBorrador[index+1]];
    pintarTemarioBorrador();
  }
  function abrirPreparacionTemario(){
    const titulo=$("mesaTitulo")?.value.trim()||"";if(titulo.length<3)return message("Escribe un nombre de reunión de al menos 3 caracteres.",true,"create");
    if(["SINDICATO","FEDERACION"].includes(contexto()?.tipo)){
      if(!mesaMatrizFederacion.cargada)return message("No se pudo cargar la matriz de reuniones de la organización.",true,"create");
      if(!$("mesaTipoMatrizReunion")?.value)return message("Selecciona el tipo de reunión definido en la matriz.",true,"create");
      if(!$("mesaAgendaFecha")?.value)return message("Indica la fecha de la reunión.",true,"create");
      if(!document.querySelectorAll("[data-mesa-matriz-persona]:checked").length)return message("Selecciona al menos una persona convocada.",true,"create");
      const inicio=$("mesaAgendaHoraInicio")?.value,fin=$("mesaAgendaHoraFin")?.value;if(inicio&&fin&&fin<=inicio)return message("La hora de término debe ser posterior a la hora de inicio.",true,"create");
    }
    set("mesaTemarioReunionTitulo",titulo);show("mesaCrearPanel",false);show("mesaTemarioPanel",true);pintarTemarioBorrador();
  }
  function pintarTemarioEnSala(){
    const section=$("mesaTemarioOperativo"),list=$("mesaTemarioOperativoLista");if(!section||!list)return;list.replaceChildren();
    if(!temarioBorrador.length){show("mesaTemarioOperativo",false);return;}show("mesaTemarioOperativo",true);
    temarioBorrador.forEach((item,index)=>{
      const card=document.createElement("article");card.className="mesa-temario-card";
      const toggle=document.createElement("button");toggle.type="button";toggle.className="mesa-temario-expand";toggle.textContent=`${index+1}. ${item.titulo} — ${item.expositor}`;
      const detail=document.createElement("div");detail.className="mesa-temario-detail";detail.hidden=true;
      const p=document.createElement("p");p.textContent=item.detalle||"Sin detalle adicional.";
      const use=document.createElement("button");use.type="button";use.className="secondary-button";use.textContent="Preparar esta exposición";use.dataset.temarioUse=String(index);
      detail.append(p,use);toggle.addEventListener("click",()=>{detail.hidden=!detail.hidden;});card.append(toggle,detail);list.appendChild(card);
    });
  }
  async function prepararExposicionTemario(index){
    const item=temarioBorrador[index];if(!item||!reunion||!esCreador())return;
    if(principalGrabacion&&principalGrabacion.recorder.state!=="inactive")return audioMessage("Finaliza la exposición actual antes de preparar la siguiente.",true);
    if(turnoActual())return audioMessage("Finaliza la intervención actual antes de cambiar la exposición.",true);
    const nombre=item.expositor.trim().toLocaleLowerCase("es");
    const participante=participantes.find(x=>x.estado==="DENTRO"&&String(x.nombre||"").trim().toLocaleLowerCase("es")===nombre);
    $("mesaOradorPrincipalSelect").value=participante?participante.auth_user_id:"EXTERNO";modoOradorTocado=true;
    if($("mesaOradorExternoNombre"))$("mesaOradorExternoNombre").value=participante?"":item.expositor;
    if($("mesaOradorTema"))$("mesaOradorTema").value=item.titulo;temaOradorTocado=true;oradorFormAbierto=true;pintarAudioUI();
    await asignarOradorPrincipal();
    if(!participante)audioMessage("Se preparó como expositor externo. Verifica su identidad antes de iniciar la grabación.");
  }

  async function crearReunion() {
    const c=contexto();
    if(!c || !["SINDICATO","FEDERACION"].includes(c.tipo) || !c.entidadId) return message("Para crear una reunión debes estar en el contexto real de un Sindicato o Federación.",true);
    if (!puedeCrearReunion()) return message("Tu cargo no está autorizado para convocar reuniones en este contexto.",true);
    const titulo=$("mesaTitulo").value.trim();
    if(titulo.length<3) return message("Escribe un nombre de reunión de al menos 3 caracteres.",true);
    const btn=$("mesaCrearRealButton") || $("mesaCrearButton"); btn.disabled=true;
    try {
      await usuarioAuthId();
      const esFederacion = c.tipo === "FEDERACION";
      const {data,error}=await supabaseClient.rpc(esFederacion ? "neomec_mesa_crear_reunion_federacion_agenda" : "neomec_mesa_crear_reunion_sindicato_agenda", esFederacion ? {
        p_federacion_id:c.entidadId,
        p_titulo:titulo,
        p_modalidad:$("mesaAlcanceFederacion").value,
        p_tipo_matriz_id:$("mesaTipoMatrizReunion").value,
        p_fecha:$("mesaAgendaFecha").value,
        p_hora_inicio:$("mesaAgendaHoraInicio").value||null,
        p_hora_fin:$("mesaAgendaHoraFin").value||null,
        p_detalle:$("mesaAgendaDetalle").value.trim()||null,
        p_participantes:[...document.querySelectorAll("[data-mesa-matriz-persona]:checked")].map(x=>x.value)
      } : {
        p_sindicato_id:c.entidadId,
        p_titulo:titulo,
        p_tipo_reunion:$("mesaTipoReunion").value,
        p_tipo_matriz_id:$("mesaTipoMatrizReunion").value,
        p_fecha:$("mesaAgendaFecha").value,
        p_hora_inicio:$("mesaAgendaHoraInicio").value||null,
        p_hora_fin:$("mesaAgendaHoraFin").value||null,
        p_detalle:$("mesaAgendaDetalle").value.trim()||null,
        p_participantes:[...document.querySelectorAll("[data-mesa-matriz-persona]:checked")].map(x=>x.value)
      });
      if(error) throw error;
      reunion=data;
      await entrarSala();
    } catch(e) { message(e.message||"No se pudo crear la reunión.",true,"create"); }
    finally { btn.disabled=false; }
  }

  async function ingresarPorCodigo() {
    const codigo=$("mesaCodigoEntrada").value.trim().toUpperCase();
    if(!codigo) return message("Ingresa el código de la reunión.",true);
    const btn=$("mesaIngresarCodigoButton"); btn.disabled=true;
    try {
      await usuarioAuthId();
      const {data,error}=await supabaseClient.rpc("neomec_mesa_ingresar_codigo",{p_codigo:codigo});
      if(error) throw error;
      reunion=data;
      await entrarSala();
    } catch(e) { message(e.message||"No se pudo ingresar a la reunión.",true,"join"); }
    finally { btn.disabled=false; }
  }

  async function entrarSala() {
    if (!reunion || !reunion.id) throw new Error("Supabase no devolvió la reunión creada o encontrada.");
    // Cada reunión empieza con estado de interfaz propio, sin arrastrar selecciones anteriores.
    oradorFormAbierto=false;
    modoOradorTocado=false;
    temaOradorTocado=false;
    turnos=[];
    participantes=[];
    participantesRenderKey=null;
    grabaciones=[];
    operacionTurnos=false;
    const campoTema = $("mesaOradorTema");
    if (campoTema) campoTema.value = "";
    const selectorOrador = $("mesaOradorPrincipalSelect");
    if (selectorOrador) selectorOrador.value = "";
    const reunionId = reunion.id;
    // La respuesta RPC puede no reflejar todas las columnas de la tabla. Para
    // decidir quién ve el botón, leer siempre la fila canónica persistida.
    await usuarioAuthId();
    await cargarReunionPersistida(reunionId);
    // Transición de etapa: la preparación no debe permanecer visible detrás
    // de la sala, porque ambas secciones comparten la tarjeta de Mesa Sindical.
    show("mesaCrearPanel", false);
    show("mesaTemarioPanel", false);
    show("mesaUnirsePanel", false);
    show("mesaSalaPanel", true);
    show("mesaAcuerdosPanel", true);
    show("mesaCrearAcuerdoPanel", false);
    set("mesaSalaCodigo", reunion.codigo);
    set("mesaMecMeetingTitle", reunion.titulo);
    set("mesaTipoVisible", reunion.agenda_condiciones_snapshot?.tipo_reunion_nombre || nombresTipo[reunion.tipo_reunion] || reunion.tipo_reunion);
    const detalleAgenda=$("mesaSalaAgendaDetalle");if(detalleAgenda){detalleAgenda.textContent=reunion.agenda_detalle?"Temario inicial: "+reunion.agenda_detalle:"";show("mesaSalaAgendaDetalle",Boolean(reunion.agenda_detalle));}
    set("mesaContextoActivo", (reunion.nivel_organizacion === "FEDERACION" ? reunion.federacion_nombre : reunion.sindicato_nombre) || contexto()?.nombreEntidad || "Sindicato");
    pintarEstadoSala();
    await cargarParticipantes();
    await cargarTurnos();
    await cargarAcuerdos();
    try { await cargarGrabaciones(); }
    catch (audioError) { audioMessage(audioError.message || "No se pudo verificar el estado del audio.", true); }
    pintarAudioUI();
    pintarTemarioEnSala();
    // La suscripción se establece aunque la consulta inicial de audio falle;
    // el sondeo compartido mantiene la sala utilizable mientras se recupera.
    await conectarTiempoReal();
    iniciarActualizacionTurnos();
    // Llevar la vista a la sala recién abierta para que la transición sea
    // perceptible y no parezca que la reunión apareció al final de la página.
    requestAnimationFrame(() => $("mesaSalaPanel")?.scrollIntoView({block:"start", behavior:"smooth"}));
  }

  // Matriz aprobada: crear acuerdos y preparar opciones corresponde exclusivamente a Secretaría.
  const puedeGestionarAcuerdosUI = () => {
    return normalizarCargoMesa(contexto()?.cargo) === "SECRETARIO";
  };
  // Los tres cargos principales pueden eliminar acuerdos durante la reunión activa.
  const puedeEliminarAcuerdosUI = () => {
    return ["PRESIDENTE", "SECRETARIO", "TESORERO"].includes(normalizarCargoMesa(contexto()?.cargo));
  };
  const puedeControlarVotacionesUI = () => {
    return normalizarCargoMesa(contexto()?.cargo) === "SECRETARIO";
  };
  function configurarOpcionesAcuerdo(){
    const yes=$("mesaAcuerdoConVotacion")?.value === "SI";
    show("mesaAcuerdoVotacionConfig",yes);
  }
  function agregarOpcionAcuerdo(){
    const wrap=$("mesaAcuerdoOpciones"); if(!wrap)return;
    const count=wrap.querySelectorAll(".mesa-acuerdo-opcion").length;
    const input=document.createElement("input");input.className="mesa-acuerdo-opcion";input.maxLength=240;input.placeholder="Opción "+(count+1);
    wrap.appendChild(input);
  }
  async function crearAcuerdoMesa(){
    if(!reunion || operacionAcuerdos)return;
    const titulo=$("mesaAcuerdoTitulo")?.value.trim()||"";
    const descripcion=$("mesaAcuerdoDescripcion")?.value.trim()||"";
    const conVotacion=$("mesaAcuerdoConVotacion")?.value === "SI";
    const opciones=conVotacion?[...document.querySelectorAll("#mesaAcuerdoOpciones .mesa-acuerdo-opcion")].map(x=>x.value.trim()).filter(Boolean):[];
    if(titulo.length<3){set("mesaAcuerdosAviso","Escribe un título de al menos 3 caracteres.");return;}
    if(conVotacion && opciones.length<2){set("mesaAcuerdosAviso","Agrega al menos dos opciones para iniciar una votación.");return;}
    if(conVotacion && !["SUMAR_MAYORIA","NEUTROS"].includes($("mesaAcuerdoTratamientoBlancos")?.value)){set("mesaAcuerdosAviso","Selecciona el tratamiento de los votos en blanco antes de guardar la votación.");return;}
    const btn=$("mesaAcuerdoGuardarButton"); if(btn)btn.disabled=true; operacionAcuerdos=true;
    try{
      await usuarioAuthId();
      const {error}=await supabaseClient.rpc("neomec_mesa_crear_acuerdo",{
        p_reunion_id:reunion.id,p_titulo:titulo,p_descripcion:descripcion,
        p_opciones:opciones,p_tratamiento_blancos:conVotacion?$("mesaAcuerdoTratamientoBlancos").value:null,
        p_anular_si_blancos_superan:conVotacion?Boolean($("mesaAcuerdoAnularBlancos")?.checked):false
      });
      if(error)throw error;
      $("mesaAcuerdoTitulo").value="";$("mesaAcuerdoDescripcion").value="";
      if($("mesaAcuerdoConVotacion"))$("mesaAcuerdoConVotacion").value="NO";
      if($("mesaAcuerdoOpciones"))$("mesaAcuerdoOpciones").innerHTML='<input class="mesa-acuerdo-opcion" maxlength="240" placeholder="Opción 1"><input class="mesa-acuerdo-opcion" maxlength="240" placeholder="Opción 2">';
      if($("mesaAcuerdoAnularBlancos"))$("mesaAcuerdoAnularBlancos").checked=false;
      if($("mesaAcuerdoTratamientoBlancos"))$("mesaAcuerdoTratamientoBlancos").value="";
      configurarOpcionesAcuerdo();
      set("mesaAcuerdosAviso","Acuerdo guardado en la reunión.");
      show("mesaCrearAcuerdoPanel",false);
      await cargarAcuerdos();
    }catch(e){set("mesaAcuerdosAviso",e.message||"No se pudo guardar el acuerdo.");}
    finally{operacionAcuerdos=false;if(btn)btn.disabled=false;}
  }
  async function ejecutarAccionVotacion(nombre,id,mensajeExito){
    try{await usuarioAuthId();const {data,error}=await supabaseClient.rpc(nombre,{p_votacion_id:id});if(error)throw error;set("mesaAcuerdosAviso",mensajeExito);await cargarAcuerdos();return data;}
    catch(e){set("mesaAcuerdosAviso",e.message||"No se pudo actualizar la votación.");}
  }
  async function emitirVotoMesa(votacionId,opcionId,slot){
    const clave=String(votacionId||"");
    // Esta comprobación ocurre antes del primer await: un segundo clic no
    // puede iniciar otra llamada RPC mientras la primera sigue pendiente.
    if(!clave||votacionesEnviando.has(clave))return;
    votacionesEnviando.add(clave);
    const botones=slot?[...slot.querySelectorAll("button")]:[];
    botones.forEach(b=>{b.disabled=true;b.setAttribute("aria-busy","true");});
    set("mesaAcuerdosAviso","Registrando tu voto…");
    let registrado=false;
    try{
      await usuarioAuthId();
      const {error}=await supabaseClient.rpc("neomec_mesa_emitir_voto",{p_votacion_id:votacionId,p_opcion_id:opcionId});
      if(error)throw error;
      registrado=true;
      if(slot?.isConnected){
        const info=slot.previousElementSibling;
        if(info?.textContent==="Selecciona una alternativa. Solo puedes votar una vez.")info.remove();
        slot.replaceChildren();
        const p=document.createElement("p");p.className="mesa-mec-small";p.textContent="Voto Registrado";slot.appendChild(p);
      }
      set("mesaAcuerdosAviso","Voto Registrado");
      await cargarAcuerdos();
    }catch(e){
      set("mesaAcuerdosAviso",e?.message||"No se pudo registrar tu voto.");
      botones.forEach(b=>{if(b.isConnected){b.disabled=false;b.removeAttribute("aria-busy");}});
    }finally{
      votacionesEnviando.delete(clave);
      if(!registrado)botones.forEach(b=>b.removeAttribute("aria-busy"));
    }
  }
  function renderAcuerdos(){
    const list=$("mesaAcuerdosLista");if(!list)return;
    const resultados=$("mesaAcuerdosResultados");
    list.replaceChildren();
    if(resultados)resultados.replaceChildren();
    const activos=reunion?.estado==="ACTIVA";
    const puedeCrear=activos&&puedeGestionarAcuerdosUI();
    show("mesaAcuerdoNuevoButton",puedeCrear);
    const votosCerrados=[];
    if(!acuerdosActuales.length){const p=document.createElement("p");p.className="mesa-mec-small";p.textContent="Todavía no hay acuerdos registrados.";list.appendChild(p);}
    acuerdosActuales.forEach(ac=>{
      const card=document.createElement("article");card.className="mesa-acuerdo-card";
      const title=document.createElement("h4");title.textContent=ac.titulo;card.appendChild(title);
      if(ac.descripcion){const desc=document.createElement("p");desc.textContent=ac.descripcion;card.appendChild(desc);}
      const vote=Array.isArray(ac.neomec_mesa_votaciones)?ac.neomec_mesa_votaciones[0]:ac.neomec_mesa_votaciones;
      const options=(ac.neomec_mesa_acuerdo_opciones||[]).slice().sort((a,b)=>a.orden-b.orden);
      if(!vote){const p=document.createElement("p");p.className="mesa-mec-small";p.textContent="Acuerdo registrado sin votación.";card.appendChild(p);}
      else if(vote.estado==="PREPARADA"){
        const p=document.createElement("p");p.className="mesa-mec-small";p.textContent="Votación preparada · pendiente de autorización del Secretario.";card.appendChild(p);
        if(activos&&puedeControlarVotacionesUI()){const b=document.createElement("button");b.type="button";b.className="access-button mesa-acuerdo-accion";b.textContent="Iniciar votación";b.addEventListener("click",()=>ejecutarAccionVotacion("neomec_mesa_iniciar_votacion",vote.id,"La votación se inició."));card.appendChild(b);}
      }else if(vote.estado==="ABIERTA"){
        const started=vote.iniciada_en?new Date(vote.iniciada_en).getTime():Date.now();
        const remaining=Math.max(0,180-Math.floor((Date.now()-started)/1000));
        const clock=document.createElement("p");clock.className="mesa-votacion-reloj";clock.dataset.votacionStarted=vote.iniciada_en||"";clock.textContent=remaining>0?"Tiempo referencial: "+String(Math.floor(remaining/60)).padStart(2,"0")+":"+String(remaining%60).padStart(2,"0"):"Tiempo referencial cumplido · La votación sigue abierta";card.appendChild(clock);
        const slot=document.createElement("div");slot.className="mesa-voto-acciones";card.appendChild(slot);
        supabaseClient.rpc("neomec_mesa_mi_voto",{p_votacion_id:vote.id}).then(({data,error})=>{
          if(error||!slot.isConnected)return;
          slot.replaceChildren();
          if(data){const p=document.createElement("p");p.className="mesa-mec-small";p.textContent="Voto Registrado";slot.appendChild(p);return;}
          if(!activos)return;
          const info=document.createElement("p");info.className="mesa-mec-small";info.textContent="Selecciona una alternativa. Solo puedes votar una vez.";card.insertBefore(info,slot);
          options.forEach(op=>{const b=document.createElement("button");b.type="button";b.className="access-button mesa-acuerdo-accion";b.textContent=op.etiqueta;b.addEventListener("click",()=>emitirVotoMesa(vote.id,op.id,slot));slot.appendChild(b);});
        });
        if(activos&&puedeControlarVotacionesUI()){const b=document.createElement("button");b.type="button";b.className="danger-button mesa-acuerdo-accion";b.textContent="Terminar votación";b.addEventListener("click",()=>ejecutarAccionVotacion("neomec_mesa_terminar_votacion",vote.id,"La votación terminó. El resultado quedó registrado."));card.appendChild(b);}
      }else{
        const estado=vote.resultado_estado||vote.estado||"CERRADA";
        if(estado==="ANULADA"||estado==="EMPATE"){const p=document.createElement("p");p.className="mesa-mec-small mesa-acuerdo-estado-cerrado";p.textContent=estado==="ANULADA"?"Votación anulada":"Resultado: empate";card.appendChild(p);}
        votosCerrados.push({acuerdo:ac,votacion:vote});
      }
      if(activos&&puedeEliminarAcuerdosUI()){
        const del=document.createElement("button");del.type="button";del.className="secondary-button mesa-acuerdo-accion";del.textContent="Eliminar acuerdo";del.addEventListener("click",async()=>{if(!confirm("¿Eliminar este acuerdo? Si tiene una votación, también se anulará y se eliminarán sus opciones y votos. Esta acción no elimina la reunión."))return;const {error}=await supabaseClient.rpc("neomec_mesa_eliminar_acuerdo",{p_acuerdo_id:ac.id});if(error)set("mesaAcuerdosAviso",error.message);else{set("mesaAcuerdosAviso","Acuerdo eliminado.");await cargarAcuerdos();}});card.appendChild(del);
      }
      list.appendChild(card);
    });
    if(resultados){
      if(!votosCerrados.length){resultados.hidden=true;}
      else{
        resultados.hidden=false;
        const heading=document.createElement("button");heading.type="button";heading.className="mesa-resultados-toggle";
        heading.setAttribute("aria-expanded",String(resultadosVotacionesExpandido));
        const headingText=document.createElement("span");headingText.textContent="Resultados de votaciones";
        const headingArrow=document.createElement("span");headingArrow.className="mesa-resultados-toggle-flecha";headingArrow.setAttribute("aria-hidden","true");
        heading.append(headingText,headingArrow);resultados.appendChild(heading);
        const tarjetasResultado=[];
        const actualizarToggleResultados=()=>{
          heading.setAttribute("aria-expanded",String(resultadosVotacionesExpandido));
          headingArrow.textContent=resultadosVotacionesExpandido?"🔺":"🔻";
          headingArrow.setAttribute("aria-label",resultadosVotacionesExpandido?"Ocultar resultados":"Mostrar resultados");
          tarjetasResultado.forEach(tarjeta=>{tarjeta.hidden=!resultadosVotacionesExpandido;});
        };
        heading.addEventListener("click",()=>{resultadosVotacionesExpandido=!resultadosVotacionesExpandido;actualizarToggleResultados();});
        votosCerrados.forEach(({acuerdo,votacion})=>{
          const box=document.createElement("article");box.className="mesa-acuerdo-resultado-card";
          const h=document.createElement("h4");h.textContent=acuerdo.titulo;box.appendChild(h);
          if(acuerdo.descripcion){const d=document.createElement("p");d.className="mesa-mec-small";d.textContent=acuerdo.descripcion;box.appendChild(d);}
          const res=votacion.resultado||{};
          const estado=votacion.resultado_estado||res.resultado_estado||votacion.estado||"CERRADA";
          const status=document.createElement("p");status.className="mesa-acuerdo-resultado-estado";status.textContent=estado==="ANULADA"?"Votación anulada":estado==="EMPATE"?"Resultado: empate":"Resultado: mayoría";box.appendChild(status);
          const tabla=document.createElement("div");tabla.className="mesa-acuerdo-resultado-opciones";
          (res.opciones||[]).forEach(op=>{
            const row=document.createElement("div");row.className="mesa-acuerdo-resultado-opcion";
            const name=document.createElement("strong");name.textContent=op.opcion||"Opción";
            const count=document.createElement("span");count.textContent=String(op.votos??0)+" voto(s)";
            row.append(name,count);
            if(Number(op.blancos_sumados||0)>0){const note=document.createElement("small");note.textContent="Incluye "+op.blancos_sumados+" voto(s) en blanco";row.appendChild(note);}
            tabla.appendChild(row);
          });
          box.appendChild(tabla);
          if(reunion?.estado==="CERRADA"){
            const votos=Array.isArray(votacion.neomec_mesa_votos)?votacion.neomec_mesa_votos:[];
            const detalle=document.createElement("section");detalle.className="mesa-acuerdo-resultado-votantes";
            const detalleTitulo=document.createElement("h5");detalleTitulo.textContent="Desglose de votantes";detalle.appendChild(detalleTitulo);
            const opcionesDetalle=[...(acuerdo.neomec_mesa_acuerdo_opciones||[])].sort((a,b)=>a.orden-b.orden);
            opcionesDetalle.forEach(op=>{
              const grupo=document.createElement("div");grupo.className="mesa-acuerdo-votantes-grupo";
              const subtitulo=document.createElement("strong");subtitulo.textContent=op.etiqueta;grupo.appendChild(subtitulo);
              const nombres=votos.filter(v=>v.tipo_voto==="OPCION"&&v.opcion_id===op.id).map(v=>v.nombre_participante).filter(Boolean);
              const lista=document.createElement("ul");
              if(nombres.length){nombres.forEach(nombre=>{const li=document.createElement("li");li.textContent=nombre;lista.appendChild(li);});}
              else{const li=document.createElement("li");li.className="mesa-mec-small";li.textContent="Sin votos";lista.appendChild(li);}
              grupo.appendChild(lista);detalle.appendChild(grupo);
            });
            const blancos=votos.filter(v=>v.tipo_voto==="BLANCO").map(v=>v.nombre_participante).filter(Boolean);
            if(blancos.length){const grupo=document.createElement("div");grupo.className="mesa-acuerdo-votantes-grupo mesa-acuerdo-votantes-blancos";const subtitulo=document.createElement("strong");subtitulo.textContent="Votos en blanco";grupo.appendChild(subtitulo);const lista=document.createElement("ul");blancos.forEach(nombre=>{const li=document.createElement("li");li.textContent=nombre;lista.appendChild(li);});grupo.appendChild(lista);detalle.appendChild(grupo);}
            if(!votos.length){const aviso=document.createElement("p");aviso.className="mesa-mec-small";aviso.textContent="No hay votos individuales disponibles para esta votación.";detalle.appendChild(aviso);}
            box.appendChild(detalle);
          }else{
            const avisoDetalle=document.createElement("p");avisoDetalle.className="mesa-mec-small mesa-acuerdo-detalle-pendiente";avisoDetalle.textContent="El desglose de votantes se habilitará al cerrar la reunión y estará disponible en su historial.";box.appendChild(avisoDetalle);
          }
          const totals=document.createElement("p");totals.className="mesa-mec-small mesa-acuerdo-resultado-totales";totals.textContent="Votos en blanco: "+(res.votos_blancos??0)+" · No participaron: "+(res.no_participaron??0);box.appendChild(totals);
          const rules=document.createElement("p");rules.className="mesa-mec-small";rules.textContent="Tratamiento de votos en blanco: "+(votacion.tratamiento_blancos==="SUMAR_MAYORIA"?"sumados a la alternativa mayoritaria":"neutros")+" · Anulación si los blancos superan una alternativa: "+(votacion.anular_si_blancos_superan?"Sí":"No");box.appendChild(rules);
          resultados.appendChild(box);
          tarjetasResultado.push(box);
        });
        actualizarToggleResultados();
      }
    }
  }
  async function cargarAcuerdos(){
    if(!reunion)return;
    const {data,error}=await supabaseClient.from("neomec_mesa_acuerdos")
      .select("id,reunion_id,titulo,descripcion,creado_en,neomec_mesa_acuerdo_opciones(id,orden,etiqueta),neomec_mesa_votaciones(id,estado,tratamiento_blancos,anular_si_blancos_superan,iniciada_en,cerrada_en,resultado,resultado_estado,neomec_mesa_votos(id,nombre_participante,tipo_voto,opcion_id,emitido_en))")
      .eq("reunion_id",reunion.id).order("creado_en",{ascending:true});
    if(error)throw error;
    const siguientes=data||[];
    const renderKey=JSON.stringify(siguientes);
    if(renderKey!==acuerdosRenderKey){acuerdosActuales=siguientes;acuerdosRenderKey=renderKey;renderAcuerdos();}
  }

  async function cargarParticipantes() {
    if (!reunion) return;
    const list = $("mesaParticipantes");
    if (!list) return;
    try {
      const { data, error } = await supabaseClient.from("neomec_mesa_participantes")
        .select("id,persona_id,nombre,estado,ingreso_en,salida_en,auth_user_id")
        .eq("reunion_id", reunion.id)
        .order("ingreso_en", { ascending: true });
      if (error) throw error;
      participantes = data || [];
      const dentro = participantes.filter(p => p.estado === "DENTRO");
      set("mesaParticipantesContador", "Participantes en Sala: " + dentro.length);
      // El sondeo de respaldo consulta cada 3 segundos. Si la lista no cambió,
      // conservar sus nodos evita el parpadeo que causaba vaciarla y reconstruirla.
      const renderKey = JSON.stringify(dentro.map(p => [p.id, p.persona_id, p.nombre, p.auth_user_id]));
      if (renderKey !== participantesRenderKey) {
        list.replaceChildren();
        if (!dentro.length) {
          const li = document.createElement("li");
          li.className = "mesa-participant-empty";
          li.textContent = "Todavía no hay participantes conectados.";
          list.appendChild(li);
        } else {
          dentro.forEach(p => {
            const li = document.createElement("li");
            li.className = "mesa-participant-row";
            const name = document.createElement("span");
            name.className = "mesa-participant-name";
            name.textContent = p.nombre || "Participante";
            const status = document.createElement("span");
            status.className = "mesa-participant-status";
            status.textContent = "En sala";
            li.append(name, status);
            list.appendChild(li);
          });
        }
        participantesRenderKey = renderKey;
      }
    } catch (error) {
      // Si falla una consulta ocasional, mantener la lista anterior visible.
      set("mesaParticipantesContador", "Lista no disponible");
      if (participantesRenderKey !== "__error__" && !participantes.length) {
        list.replaceChildren();
        const li = document.createElement("li");
        li.className = "mesa-participant-empty mesa-participant-error";
        li.textContent = "No se pudo cargar la lista de participantes. Comprueba la conexión y los permisos de la reunión.";
        list.appendChild(li);
        participantesRenderKey = "__error__";
      }
      message(error?.message || "No se pudo cargar la lista de participantes.", true);
    }
    pintarAudioUI();
  }

  async function volverAlContextoTrasCierre() {
    // Cerrar primero las grabaciones locales para intentar guardar el audio antes
    // de abandonar la sala. No se eliminan actas, turnos ni grabaciones históricas.
    await detenerGrabacion("principal");
    await detenerGrabacion("intervencion");
    if (canal) { await supabaseClient.removeChannel(canal); canal = null; }
    if (syncTimer) { clearInterval(syncTimer); syncTimer = null; }
    if (turnosTimer) { clearInterval(turnosTimer); turnosTimer = null; }

    // Vaciar únicamente el estado de esta pantalla. Los registros persistidos
    // permanecen vinculados a su reunión y no contaminan una reunión nueva.
    reunion = null;
    turnos = [];
    participantes = [];
    grabaciones = [];
    operacionTurnos = false;
    modoOradorTocado = false;
    temaOradorTocado = false;
    oradorFormAbierto = false;
    principalPausadaPorTurno = false;
    intervencionPausadaPorReloj = false;
    show("mesaSalaPanel", false);
    show("mesaUnirsePanel", true);
    show("mesaCrearPanel", puedeCrearReunion());
    ["mesaTitulo", "mesaCodigoEntrada", "mesaOradorTema"].forEach(id => {
      const campo = $(id);
      if (campo) campo.value = "";
    });
    const selector = $("mesaOradorPrincipalSelect");
    if (selector) selector.value = "";
    set("mesaMessage", "");
    set("mesaMessageJoin", "");
    set("mesaSalaMessage", "");

    // Mesa Sindical se abrió desde el contexto; el botón global vuelve a esa pantalla.
    const back = $("neomecGlobalBackButton");
    if (back && !back.classList.contains("hidden")) back.click();
  }

  async function recargarReunion() {
    if (!reunion || recargando) return;
    recargando = true;
    try {
      try { await usuarioAuthId(); }
      catch (_) { authUserId = null; window.__neomecMesaAuthId = null; }
      await cargarReunionPersistida(reunion.id);
      if (reunion.estado === "CERRADA") {
        await volverAlContextoTrasCierre();
        return;
      }
      pintarEstadoSala();
      await cargarParticipantes();
      await cargarTurnos();
      pintarAudioUI();
    } catch (e) {
      message(e.message || "No se pudo actualizar el estado.", true);
    } finally {
      recargando = false;
    }
  }

  async function conectarTiempoReal() {
    if (canal) { await supabaseClient.removeChannel(canal); canal = null; }
    if (syncTimer) { clearInterval(syncTimer); syncTimer = null; }
    canal = supabaseClient.channel("neomec-mesa-" + reunion.id)
      .on("postgres_changes", { event: "*", schema: "public", table: "neomec_mesa_reuniones", filter: "id=eq." + reunion.id }, () => recargarReunion())
      .on("postgres_changes", { event: "*", schema: "public", table: "neomec_mesa_participantes", filter: "reunion_id=eq." + reunion.id }, () => cargarParticipantes().catch(e => message(e.message, true)))
      .on("postgres_changes", { event: "*", schema: "public", table: "neomec_mesa_turnos", filter: "reunion_id=eq." + reunion.id }, () => cargarTurnos().catch(e => turnoMessage(e.message, true)))
      .on("postgres_changes", { event: "*", schema: "public", table: "neomec_mesa_grabaciones", filter: "reunion_id=eq." + reunion.id }, () => cargarGrabaciones().then(pintarAudioUI).catch(e => audioMessage(e.message, true)))
      .subscribe(status => { if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") message("La sala sigue abierta; se comprobará el estado automáticamente.", true); });
    // Respaldo si Supabase Realtime no entrega el evento de cierre.
    syncTimer = window.setInterval(async () => {
      if (!reunion || reunion.estado !== "ACTIVA") return;
      // El respaldo consulta solo el estado de cierre. No vuelve a pintar
      // participantes, turnos ni controles cada tres segundos.
      try {
        const {data,error}=await supabaseClient.from("neomec_mesa_reuniones").select("estado").eq("id",reunion.id).maybeSingle();
        if(error)throw error;
        if(data?.estado==="CERRADA") { await recargarReunion(); return; }
        await cargarAcuerdos();
      } catch(e) { set("mesaAcuerdosAviso",e.message||"No se pudieron actualizar los acuerdos."); }
    }, 3000);
  }

  async function salirSala() {
    if(!reunion) return;
    try {
      await detenerGrabacion("principal");
      await detenerGrabacion("intervencion");
      const {error}=await supabaseClient.rpc("neomec_mesa_salir_reunion",{p_reunion_id:reunion.id});
      if(error) throw error;
    } catch(e) { message("No se pudo registrar tu salida: "+(e.message||"error"),true); return; }
    if(canal) { await supabaseClient.removeChannel(canal); canal=null; }
    if(syncTimer) { clearInterval(syncTimer); syncTimer=null; }
    reunion=null;
    show("mesaSalaPanel",false); show("mesaUnirsePanel",true); show("mesaCrearPanel",puedeCrearReunion());
    set("mesaCodigoEntrada",""); message("Saliste de la sala.");
  }

  function turnoMessage(text, error=false) {
    const el=$("mesaTurnoMessage");
    if(el){el.textContent=text||"";el.classList.toggle("mesa-error",Boolean(error));}
  }
  const esModeradorTurnos = () => esCreador() && reunion?.estado === "ACTIVA";
  function segundosRestantes(turno) {
    const base=Math.max(0,Number(turno?.segundos_restantes)||0);
    if(!turno?.reloj_activo || !turno?.reloj_inicio_en) return base;
    const elapsed=Math.floor((Date.now()-new Date(turno.reloj_inicio_en).getTime())/1000);
    return Math.max(0,base-Math.max(0,elapsed));
  }
  function formatoReloj(value) {
    const sec=Math.max(0,Math.floor(value||0));
    return String(Math.floor(sec/60)).padStart(2,"0")+":"+String(sec%60).padStart(2,"0");
  }
  function pintarTurnos() {
    const cola=$("mesaColaPalabra"); if(!cola) return;
    cola.replaceChildren();
    const pendientes=turnos.filter(t=>t.estado==="EN_COLA");
    const actual=turnos.find(t=>t.estado==="HABLANDO")||null;
    const yo=normalizarAuthId(window.__neomecMesaAuthId||authUserId);
    const miTurno=turnos.find(t=>normalizarAuthId(t.auth_user_id)===yo && ["EN_COLA","HABLANDO"].includes(t.estado));
    set("mesaColaContador",pendientes.length+(pendientes.length===1?" solicitud":" solicitudes"));
    // La persona a quien se concedió la palabra sigue visible en la cola,
    // diferenciada claramente de quienes todavía esperan.
    if(actual){
      const li=document.createElement("li");
      li.className="mesa-queue-item is-speaking";
      li.textContent="En intervención: "+actual.nombre+(normalizarAuthId(actual.auth_user_id)===yo?" (tú)":"");
      cola.appendChild(li);
    }
    if(!pendientes.length){const li=document.createElement("li");li.className="mesa-queue-empty";li.textContent=actual?"No hay más solicitudes en espera.":"No hay solicitudes en espera.";cola.appendChild(li);}
    pendientes.forEach((t,i)=>{const li=document.createElement("li");li.className="mesa-queue-item";li.textContent=(i+1)+". "+t.nombre+(normalizarAuthId(t.auth_user_id)===yo?" (tú)":"");cola.appendChild(li);});
    set("mesaHablandoNombre",actual?"Tiene la palabra: "+actual.nombre:"Nadie tiene la palabra");
    set("mesaRelojTurno",actual?formatoReloj(segundosRestantes(actual)):"03:00");
    const reloj=$("mesaRelojTurno"); if(reloj) reloj.classList.toggle("is-overtime",Boolean(actual&&segundosRestantes(actual)===0&&actual.reloj_activo));
    set("mesaEstadoReloj",!actual?"Esperando que se conceda un turno.":actual.reloj_activo?"Turno en curso.":"Turno pausado.");
    const requestButton=$("mesaPedirPalabraButton");
    if(requestButton){requestButton.disabled=!reunion||reunion.estado!=="ACTIVA"||Boolean(miTurno);requestButton.textContent=miTurno?(miTurno.estado==="HABLANDO"?"Tienes la palabra":"Solicitud registrada"):"Pedir la palabra";}
    show("mesaControlesModerador",esModeradorTurnos());
    const grant=$("mesaConcederPalabraButton"); if(grant) grant.disabled=!esModeradorTurnos()||!pendientes.length||Boolean(actual);
    const relojButton=$("mesaPausarTurnoButton");
    if(relojButton){relojButton.textContent=actual&&actual.reloj_activo?"Pausar reloj":"Reanudar reloj";relojButton.disabled=!esModeradorTurnos()||!actual;}
    const finish=$("mesaFinalizarTurnoButton"); if(finish) finish.disabled=!esModeradorTurnos()||!actual;
    syncAudioConTurno();
    pintarAudioUI();
  }
  async function cargarTurnos() {
    if(!reunion||!$("mesaColaPalabra")) return;
    const {data,error}=await supabaseClient.from("neomec_mesa_turnos").select("id,reunion_id,auth_user_id,persona_id,nombre,estado,orden,solicitado_en,concedido_en,finalizado_en,duracion_segundos,segundos_restantes,reloj_activo,reloj_inicio_en").eq("reunion_id",reunion.id).order("orden",{ascending:true});
    if(error) throw error;
    turnos=data||[]; pintarTurnos();
  }
  function audioMessage(text, error=false) {
    const el=$("mesaAudioMessage");
    if(el){el.textContent=text||"";el.classList.toggle("mesa-error",Boolean(error));}
  }
  function pintarAudioUI(){
    if(!reunion || !$("mesaOradorPrincipalSelect")) return;
    const actual=turnoActual();
    const select=$("mesaOradorPrincipalSelect");
    const anterior=select.value;
    select.replaceChildren();
    const placeholder=document.createElement("option"); placeholder.value=""; placeholder.textContent="Selecciona un expositor"; select.appendChild(placeholder);
    participantes.filter(p=>p.estado==="DENTRO").forEach(p=>{
      const opt=document.createElement("option"); opt.value=p.auth_user_id; opt.textContent=p.nombre; select.appendChild(opt);
    });
    const externo=document.createElement("option"); externo.value="EXTERNO"; externo.textContent="Orador externo (sin cuenta NEOMEC)"; select.appendChild(externo);
    if(anterior && [...select.options].some(o=>o.value===anterior)) select.value=anterior;
    else if(!modoOradorTocado && reunion.orador_principal_modalidad==="EXTERNO") select.value="EXTERNO";
    else if(reunion.orador_principal_auth_user_id && [...select.options].some(o=>o.value===reunion.orador_principal_auth_user_id)) select.value=reunion.orador_principal_auth_user_id;
    const creador=esCreador() && reunion.estado==="ACTIVA";
    const principalGuardandose=Boolean(principalGrabacion && principalGrabacion.recorder.state==="inactive");
    const puedeEditarOrador=creador && !principalGrabacion && !principalGuardandose && !actual;
    show("mesaAsignarOradorToggle",puedeEditarOrador);
    show("mesaAsignarOradorPanel",puedeEditarOrador && oradorFormAbierto);
    const toggleOrador=$("mesaAsignarOradorToggle");
    if(toggleOrador) toggleOrador.textContent=oradorFormAbierto ? "Ocultar formulario" : (reunion.orador_principal_nombre ? "Cambiar orador o tema" : "Asignar orador");
    show("mesaControlExposicionPrincipal",creador && reunion.estado==="ACTIVA");
    const modo=select.value==="EXTERNO" ? "EXTERNO" : "CONECTADO";
    show("mesaOradorExternoFields",modo==="EXTERNO");
    const nombre=reunion.orador_principal_nombre||"sin asignar";
    const modalidad=reunion.orador_principal_modalidad==="EXTERNO" ? " (externo)" : "";
    const temaInput=$("mesaOradorTema");
    if(!temaOradorTocado && temaInput) temaInput.value=reunion.orador_principal_tema || "";
    set("mesaOradorPrincipalNombre","Expositor: "+nombre+modalidad+(esOradorPrincipal()?" (tú)":""));
    set("mesaOradorPrincipalTemaVisible","Tema: "+(reunion.orador_principal_tema || "sin definir"));
    const cantidadExposiciones=grabaciones.filter(g=>g.tipo==="EXPOSICION_PRINCIPAL").length;
    const principalLocal=Boolean(principalGrabacion);
    const principalGrabando=Boolean(principalGrabacion && principalGrabacion.recorder.state!=="inactive");
    const principalIniciada=Boolean(reunion.exposicion_principal_iniciada_en);
    let estadoPrincipal="La exposición aún no comienza.";
    if(principalGrabacion && !principalGrabando) estadoPrincipal="Finalizando y guardando la exposición…";
    else if(principalGrabando) estadoPrincipal=principalGrabacion.recorder.state==="paused"?"Exposición pausada durante una intervención.":"Exposición grabándose.";
    else if(cantidadExposiciones) estadoPrincipal=`${cantidadExposiciones} exposición${cantidadExposiciones===1?"":"es"} guardada${cantidadExposiciones===1?"":"s"} en Supabase.`;
    else if(principalIniciada) estadoPrincipal="La exposición se inició; falta completar o guardar el audio.";
    else if(reunion.orador_principal_nombre) estadoPrincipal="Expositor asignado. La exposición aún no comienza.";
    set("mesaExposicionEstado",estadoPrincipal);
    // La grabación principal es una operación de la reunión: la controla el creador,
    // incluso si el orador es externo y no tiene cuenta NEOMEC.
    const puedeIniciarPrincipal=creador && Boolean(reunion.orador_principal_nombre) && !principalLocal && !actual && reunion.estado==="ACTIVA";
    show("mesaIniciarExposicionButton",puedeIniciarPrincipal);
    const puedeFinalizarPrincipal=creador && principalGrabando;
    show("mesaFinalizarExposicionButton",puedeFinalizarPrincipal);
    const yo=normalizarAuthId(window.__neomecMesaAuthId||authUserId);
    const soyTurno=Boolean(actual && normalizarAuthId(actual.auth_user_id)===yo);
    const grabacionTurno=actual && grabaciones.some(g=>g.tipo==="INTERVENCION" && g.turno_id===actual.id);
    const intervLocal=Boolean(intervencionGrabacion);
    const intervGrabando=Boolean(intervencionGrabacion && intervencionGrabacion.recorder.state!=="inactive");
    if(intervencionGrabacion && !intervGrabando) set("mesaIntervencionEstado","Finalizando y guardando la intervención…");
    else if(intervGrabando) set("mesaIntervencionEstado",intervencionGrabacion.recorder.state==="paused"?"Grabación de intervención pausada con el reloj.":"Grabando tu intervención.");
    else if(grabacionTurno) set("mesaIntervencionEstado","La intervención de este turno ya quedó guardada.");
    else if(soyTurno && actual.reloj_activo) set("mesaIntervencionEstado","Tienes la palabra. Puedes activar el micrófono y grabar tu intervención.");
    else if(soyTurno) set("mesaIntervencionEstado","Tienes la palabra. Puedes iniciar la grabación aunque el reloj esté pausado.");
    else if(actual) set("mesaIntervencionEstado","Tiene la palabra: "+actual.nombre+".");
    else set("mesaIntervencionEstado","La grabación individual se habilita cuando tienes la palabra.");
    show("mesaIniciarIntervencionButton",soyTurno && !grabacionTurno && !intervLocal && reunion.estado==="ACTIVA");
    show("mesaFinalizarIntervencionButton",intervGrabando);
    const asignar=$("mesaAsignarOradorButton");
    const temaIngresado=$("mesaOradorTema")?.value.trim() || "";
    if(asignar) asignar.disabled=modo==="CONECTADO"
      ? (!select.value || temaIngresado.length<2 || (select.value===reunion.orador_principal_auth_user_id && temaIngresado===(reunion.orador_principal_tema||"")))
      : (!$("mesaOradorExternoNombre")?.value.trim() || temaIngresado.length<2 || ($("mesaOradorExternoNombre")?.value.trim()===reunion.orador_principal_nombre && temaIngresado===(reunion.orador_principal_tema||"")));
  }
  function segundosExposicionActual(){
    const state=principalGrabacion;
    if(!state) return null;
    const now=Date.now();
    const pausaActual=state.pausedAt ? now-state.pausedAt : 0;
    return Math.max(0,Math.floor((now-state.startedAt-state.pausedTotal-pausaActual)/1000));
  }
  async function asignarOradorPrincipal(){
    if(!reunion || !esCreador()) return audioMessage("Solo quien creó la reunión puede asignar al orador.",true);
    const seleccion=$("mesaOradorPrincipalSelect")?.value || "";
    const modo=seleccion==="EXTERNO" ? "EXTERNO" : "CONECTADO";
    const authId=modo==="CONECTADO" ? seleccion : null;
    const nombreExterno=$("mesaOradorExternoNombre")?.value.trim() || "";
    const institucionExterna="";
    const temaExposicion=$("mesaOradorTema")?.value.trim() || "";
    if(modo==="CONECTADO" && !authId) return audioMessage("Selecciona un participante conectado.",true);
    if(modo==="EXTERNO" && nombreExterno.length<2) return audioMessage("Escribe el nombre del orador externo.",true);
    if(temaExposicion.length<2) return audioMessage("Escribe el tema de la exposición.",true);
    if(turnoActual()) return audioMessage("Termina la intervención en curso antes de cambiar el orador o el tema.",true);
    const btn=$("mesaAsignarOradorButton"); if(btn) btn.disabled=true;
    try{
      await usuarioAuthId();
      const {error}=await supabaseClient.rpc("neomec_mesa_asignar_orador_principal",{
        p_reunion_id:reunion.id,
        p_auth_user_id:authId,
        p_nombre_externo:modo==="EXTERNO"?nombreExterno:null,
        p_institucion_externa:modo==="EXTERNO"?institucionExterna:null,
        p_tema_exposicion:temaExposicion,
        p_segundo_en_exposicion:segundosExposicionActual()
      });
      if(error) throw error;
      await cargarReunionPersistida(reunion.id);
      oradorFormAbierto=false;
      await cargarParticipantes();
      try { await cargarExposiciones(); } catch (_) {}
      pintarAudioUI();
      audioMessage("Orador principal asignado y compartido con la sala.");
    }catch(e){audioMessage(e.message||"No se pudo asignar al orador.",true);}
    finally{pintarAudioUI();}
  }
  function tipoMimeAudio(){
    if(typeof MediaRecorder==="undefined") return "";
    return ["audio/webm;codecs=opus","audio/webm","audio/mp4","audio/ogg;codecs=opus","audio/ogg"]
      .find(t=>MediaRecorder.isTypeSupported?.(t))||"";
  }
  async function obtenerStreamAudio(){
    if(!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder==="undefined") throw new Error("Este navegador no permite grabar audio. Usa una versión actual de Chrome, Edge o Safari y habilita el micrófono.");
    if(!audioStream || !audioStream.getAudioTracks().some(t=>t.readyState==="live")){
      audioStream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
    }
    return audioStream;
  }
  function liberarStreamSiCorresponde(){
    const activo=state=>state && state.recorder && state.recorder.state!=="inactive";
    if(!activo(principalGrabacion) && !activo(intervencionGrabacion) && audioStream){audioStream.getTracks().forEach(t=>t.stop());audioStream=null;}
  }
  async function duracionRealAudio(blob, duracionCronometrada){
    // La duración guardada debe reflejar el archivo de audio y no solo el tiempo de pared.
    // Algunos formatos/navegadores no entregan metadatos; en ese caso se conserva el cronómetro.
    const fallback=Math.max(0,Math.round(Number(duracionCronometrada)||0));
    if(!blob || !blob.size || typeof URL.createObjectURL!=="function") return fallback;
    const url=URL.createObjectURL(blob);
    try{
      const audio=document.createElement("audio"); audio.preload="metadata"; audio.src=url;
      const duracion=await new Promise(resolve=>{
        let terminado=false;
        const cerrar=valor=>{if(terminado)return;terminado=true;clearTimeout(timer);audio.removeAttribute("src");audio.load();resolve(valor);};
        const timer=setTimeout(()=>cerrar(null),2500);
        audio.addEventListener("loadedmetadata",()=>cerrar(Number.isFinite(audio.duration)&&audio.duration>0?audio.duration:null),{once:true});
        audio.addEventListener("error",()=>cerrar(null),{once:true});
        audio.load();
      });
      return duracion==null?fallback:Math.max(0,Math.round(duracion));
    }catch(_){return fallback;}
    finally{URL.revokeObjectURL(url);}
  }

  function crearGrabadora(tipo,turno,identidad){
    const mime=tipoMimeAudio();
    const recorder=mime?new MediaRecorder(audioStream,{mimeType:mime}):new MediaRecorder(audioStream);
    const state={tipo,turnoId:turno?.id||null,exposicionId:identidad.exposicion_id||null,exposicionOrden:identidad.exposicion_orden||null,authUserId:identidad.auth_user_id,personaId:identidad.persona_id,nombre:identidad.nombre||"Participante",mimeType:recorder.mimeType||mime||"audio/webm",recorder,chunks:[],startedAt:Date.now(),pausedAt:null,pausedTotal:0,autoPausada:false,principalOffsetSegundos:tipo==="INTERVENCION"?(identidad.exposicion_id?segundosExposicionActual():null):(Number(identidad.segundo_inicio)||0),donePromise:null,resolveDone:null,pendingBlob:null,audioPath:null,audioSubido:false,saveError:null,saved:false};
    state.donePromise=new Promise(resolve=>{state.resolveDone=resolve;});
    recorder.ondataavailable=e=>{if(e.data&&e.data.size)state.chunks.push(e.data);};
    recorder.onpause=()=>{state.pausedAt=Date.now();pintarAudioUI();};
    recorder.onresume=()=>{if(state.pausedAt){state.pausedTotal+=Date.now()-state.pausedAt;state.pausedAt=null;}pintarAudioUI();};
    recorder.onerror=e=>audioMessage("Error del grabador: "+(e.error?.message||"no se pudo continuar"),true);
    recorder.onstop=async()=>{
      try{
        // Marca el término en el reloj del servidor antes de subir el archivo.
        // Así el tiempo de carga a Storage no desplaza el instante real del audio.
        if(tipo==="INTERVENCION" && state.temporalInicioMarcado && !state.temporalFinMarcado){
          const {error:marcaFinError}=await supabaseClient.rpc("neomec_mesa_marcar_audio_intervencion",{p_turno_id:state.turnoId,p_evento:"FIN"});
          if(marcaFinError) state.temporalError="No se pudo registrar el término temporal: "+marcaFinError.message;
          else state.temporalFinMarcado=true;
        }
        const blob=new Blob(state.chunks,{type:state.mimeType});
        if(!blob.size) throw new Error("El navegador no generó audio. Comprueba el micrófono y vuelve a intentarlo.");
        state.pendingBlob=blob;
        const ahora=Date.now();
        const pausadoAhora=state.pausedAt?ahora-state.pausedAt:0;
        const duracionCronometrada=Math.max(0,(ahora-state.startedAt-state.pausedTotal-pausadoAhora)/1000);
        state.duracionSegundos=await duracionRealAudio(blob,duracionCronometrada);
        await guardarGrabacion(state,blob,state.duracionSegundos);
        state.saved=true;state.pendingBlob=null;state.saveError=null;
        grabacionesPendientesGuardar=grabacionesPendientesGuardar.filter(x=>x!==state);
        if(tipo==="EXPOSICION_PRINCIPAL"){
          const {error:finalizarError}=await supabaseClient.rpc("neomec_mesa_finalizar_exposicion_principal",{p_reunion_id:reunion.id,p_segundo_en_exposicion:(Number(state.principalOffsetSegundos)||0)+state.duracionSegundos});
          if(finalizarError) throw finalizarError;
        }
        audioMessage(state.temporalError
          ? "Audio guardado, pero su posición temporal no quedó confirmada. Se conservará el reproductor individual: "+state.temporalError
          : (tipo==="INTERVENCION"?"Intervención guardada y confirmada en Supabase.":"Exposición guardada y confirmada en Supabase."),Boolean(state.temporalError));
      }catch(e){
        state.saveError=e;
        if(!state.saved && !grabacionesPendientesGuardar.includes(state))grabacionesPendientesGuardar.push(state);
        const detalle=state.saved
          ? "El audio sí quedó guardado, pero falló una actualización secundaria: "
          : "NO SE CONFIRMÓ EL GUARDADO DEL AUDIO: ";
        audioMessage(detalle+(e.message||"error desconocido")+(state.saved?".":". La grabación se conserva temporalmente para reintentar. No cierres la reunión hasta que el guardado se confirme."),true);
      }
      finally{
        if(tipo==="EXPOSICION_PRINCIPAL"){if(principalGrabacion===state)principalGrabacion=null;principalPausadaPorTurno=false;}
        else {if(intervencionGrabacion===state)intervencionGrabacion=null;intervencionPausadaPorReloj=false;}
        state.resolveDone?.({saved:state.saved,error:state.saveError});
        liberarStreamSiCorresponde();
        try{await cargarGrabaciones();}catch(e){audioMessage("Audio procesado, pero no se pudo actualizar la lista: "+(e.message||"error desconocido"),true);}
        if(tipo==="EXPOSICION_PRINCIPAL"){try{await cargarExposiciones();}catch(e){audioMessage(e.message||"No se pudo actualizar el temario de exposiciones.",true);}}
        pintarAudioUI();
      }
    };
    return state;
  }
  async function guardarGrabacion(state,blob,duracion){
    if(!reunion || !state.personaId || !state.authUserId) throw new Error("Falta la identidad validada del participante.");
    const ext=state.mimeType.includes("mp4")?"m4a":state.mimeType.includes("ogg")?"ogg":"webm";
    const safeNombre=String(state.nombre||"participante").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-zA-Z0-9_-]/g,"_").slice(0,60);
    const etiquetaExposicion=state.tipo==="INTERVENCION"
      ? (state.exposicionId ? `exp${String(state.exposicionOrden||0).padStart(2,"0")}` : "general")
      : (state.exposicionId ? `exp${String(state.exposicionOrden||0).padStart(2,"0")}` : "exposicion");
    const path=state.audioPath||(state.audioPath=`${reunion.id}/${etiquetaExposicion}_${state.tipo.toLowerCase()}_${Date.now()}_${safeNombre}.${ext}`);
    if(!state.audioSubido){
      const {error:uploadError}=await supabaseClient.storage.from("neomec-mesa-audios").upload(path,blob,{cacheControl:"3600",upsert:false,contentType:state.mimeType.split(";")[0]});
      if(uploadError) throw uploadError;
      state.audioSubido=true;
    }
    // El principal se pausa mientras se concede la palabra; por eso su reloj activo
    // conserva el punto exacto en que comienza la intervención, sin sumar las pausas.
    const segundos=state.tipo==="INTERVENCION" ? state.principalOffsetSegundos : null;
    const payload={reunion_id:reunion.id,tipo:state.tipo,turno_id:state.turnoId,exposicion_id:state.exposicionId,auth_user_id:state.authUserId,persona_id:state.personaId,nombre:state.nombre,audio_path:path,mime_type:state.mimeType,duracion_segundos:duracion,segundo_en_exposicion:segundos};
    const {data:registro,error:insertError}=await supabaseClient.from("neomec_mesa_grabaciones")
      .insert(payload).select("id").single();
    if(insertError) throw insertError;
    if(!registro?.id) throw new Error("Supabase no confirmó el registro de la grabación.");
    state.registroGuardado=true;
  }
  async function iniciarExposicionPrincipal(){
    if(!reunion || !esCreador()) return audioMessage("Solo el creador autorizado puede iniciar la grabación de la exposición.",true);
    if(!reunion.orador_principal_nombre) return audioMessage("Primero asigna el orador principal.",true);
    try{
      await usuarioAuthId(); await obtenerStreamAudio();
      const {error}=await supabaseClient.rpc("neomec_mesa_iniciar_exposicion_principal",{p_reunion_id:reunion.id});
      if(error) throw error;
      const {data:segmento,error:segmentoError}=await supabaseClient.from("neomec_mesa_exposiciones")
        .select("id,orden,segundo_inicio").eq("reunion_id",reunion.id).is("segundo_fin",null).order("orden",{ascending:false}).limit(1).maybeSingle();
      if(segmentoError) throw segmentoError;
      if(!segmento?.id) throw new Error("No se pudo identificar la exposición que acaba de iniciar.");
      await cargarReunionPersistida(reunion.id);
      const state=crearGrabadora("EXPOSICION_PRINCIPAL",null,{auth_user_id:authUserId,persona_id:reunion.creador_persona_id,nombre:reunion.orador_principal_nombre,exposicion_id:segmento.id,exposicion_orden:segmento.orden,segundo_inicio:segmento.segundo_inicio});
      principalGrabacion=state; state.recorder.start(1000);
      audioMessage("Exposición en curso. El audio se guardará al finalizar.");
      syncAudioConTurno(); pintarAudioUI();
    }catch(e){
      if(principalGrabacion && principalGrabacion.recorder.state==="inactive") principalGrabacion=null;
      audioMessage(e.message||"No se pudo iniciar la exposición principal.",true);liberarStreamSiCorresponde();pintarAudioUI();
    }
  }
  async function iniciarGrabacionIntervencion(){
    const actual=turnoActual();
    if(!reunion || !actual || normalizarAuthId(actual.auth_user_id)!==normalizarAuthId(authUserId)) return audioMessage("Solo quien tiene la palabra puede grabar su intervención.",true);
    if(grabaciones.some(g=>g.tipo==="INTERVENCION"&&g.turno_id===actual.id)) return audioMessage("Este turno ya tiene una intervención guardada.",true);
    let marcaTemporalIniciada=false;
    try{
      await usuarioAuthId(); await obtenerStreamAudio();
      // Captura el segmento activo al comenzar la intervención. Si no hay uno abierto,
      // queda como intervención general de la reunión, sin asignación inventada.
      let exposicionActiva=null;
      // El vínculo con una exposición es opcional. Si la consulta no está disponible,
      // la intervención igualmente se graba como parte general de la reunión.
      try{
        const {data,error}=await supabaseClient.from("neomec_mesa_exposiciones")
          .select("id,orden,tema").eq("reunion_id",reunion.id).is("segundo_fin",null)
          .order("orden",{ascending:false}).limit(1).maybeSingle();
        if(error) console.warn("No se pudo consultar la exposición activa; se guardará la intervención como general.",error);
        else exposicionActiva=data||null;
      }catch(error){
        console.warn("La consulta de exposición no está disponible; se guardará la intervención como general.",error);
      }
      const state=crearGrabadora("INTERVENCION",actual,{
        auth_user_id:authUserId,persona_id:actual.persona_id,nombre:actual.nombre,
        exposicion_id:exposicionActiva?.id||null,exposicion_orden:exposicionActiva?.orden||null
      });
      const {error:marcaInicioError}=await supabaseClient.rpc("neomec_mesa_marcar_audio_intervencion",{p_turno_id:actual.id,p_evento:"INICIO"});
      state.temporalInicioMarcado=!marcaInicioError;
      marcaTemporalIniciada=state.temporalInicioMarcado;
      if(marcaInicioError) console.warn("La intervención se grabará normalmente, pero sin marca para reproducción continua.",marcaInicioError);
      intervencionGrabacion=state; state.recorder.start(1000);
      audioMessage(marcaInicioError
        ? "Grabación de intervención iniciada. No se pudo registrar su posición temporal; el audio individual seguirá disponible."
        : "Grabación de intervención iniciada.",Boolean(marcaInicioError)); pintarAudioUI();
    }catch(e){
      if(marcaTemporalIniciada){
        try{await supabaseClient.rpc("neomec_mesa_marcar_audio_intervencion",{p_turno_id:actual.id,p_evento:"FIN"});}catch(_){}
      }
      if(intervencionGrabacion && intervencionGrabacion.recorder.state==="inactive") intervencionGrabacion=null;
      audioMessage(e.message||"No se pudo iniciar la grabación de intervención.",true);liberarStreamSiCorresponde();pintarAudioUI();
    }
  }
  async function detenerGrabacion(tipo){
    const state=tipo==="principal"?principalGrabacion:intervencionGrabacion;
    if(!state) return;
    if(state.recorder.state!=="inactive") state.recorder.stop();
    const resultado=await state.donePromise;
    if(!resultado?.saved) throw resultado?.error || new Error("Supabase no confirmó el guardado de esta grabación.");
    if(resultado.error) throw resultado.error;
  }
  async function reintentarGrabacionesPendientes(){
    const pendientes=[...grabacionesPendientesGuardar];
    for(const state of pendientes){
      if(!state.pendingBlob) throw new Error("Hay una grabación pendiente sin audio recuperable. No se cerrará la reunión para evitar ocultar la pérdida.");
      try{
        if(!state.registroGuardado) await guardarGrabacion(state,state.pendingBlob,state.duracionSegundos||0);
        state.saved=true;state.pendingBlob=null;
        if(state.tipo==="EXPOSICION_PRINCIPAL"){
          const {error}=await supabaseClient.rpc("neomec_mesa_finalizar_exposicion_principal",{p_reunion_id:reunion.id,p_segundo_en_exposicion:(Number(state.principalOffsetSegundos)||0)+(state.duracionSegundos||0)});
          if(error) throw error;
        }
        state.saved=true;state.saveError=null;state.pendingBlob=null;
        grabacionesPendientesGuardar=grabacionesPendientesGuardar.filter(x=>x!==state);
        audioMessage("Audio pendiente guardado y confirmado en Supabase.");
      }catch(e){
        state.saveError=e;
        throw new Error("Todavía no se pudo guardar una grabación pendiente: "+(e.message||"error desconocido")+". La reunión sigue abierta; corrige el problema e intenta cerrar nuevamente.");
      }
    }
    await cargarGrabaciones();pintarAudioUI();
  }
  function syncAudioConTurno(){
    const actual=turnoActual();
    if(reunion?.estado!=="ACTIVA"){
      if(principalGrabacion && principalGrabacion.recorder.state!=="inactive") principalGrabacion.recorder.stop();
      if(intervencionGrabacion && intervencionGrabacion.recorder.state!=="inactive") intervencionGrabacion.recorder.stop();
      return;
    }
    if(principalGrabacion){
      if(actual && principalGrabacion.recorder.state==="recording"){
        const posicionPausa=segundosExposicionActual();
        if(Number.isFinite(posicionPausa)){
          // El creador registra la posición exacta que alcanzó el audio principal
          // justo antes de pausarlo; los demás dispositivos no necesitan su reloj.
          supabaseClient.rpc("neomec_mesa_registrar_posicion_exposicion",{p_turno_id:actual.id,p_segundo:Math.max(0,Math.floor(posicionPausa))})
            .then(({error})=>{if(error)console.warn("No se pudo registrar la posición exacta de la exposición; se usará la referencia temporal del servidor.",error);})
            .catch(error=>console.warn("No se pudo registrar la posición exacta de la exposición.",error));
        }
        try{principalGrabacion.recorder.pause();principalPausadaPorTurno=true;}catch(_){}
      }else if(!actual && principalPausadaPorTurno && principalGrabacion.recorder.state==="paused"){
        try{principalGrabacion.recorder.resume();principalPausadaPorTurno=false;}catch(_){}
      }
    }
    if(intervencionGrabacion){
      // La grabación depende de la orden explícita del participante, no de que
      // exista una exposición ni de que el reloj esté corriendo. Se detiene al
      // terminar/cambiar el turno y onstop guarda el audio en Supabase.
      if(!actual || actual.id!==intervencionGrabacion.turnoId){
        if(intervencionGrabacion.recorder.state!=="inactive") intervencionGrabacion.recorder.stop();
      }
    }
  }
  async function cargarGrabaciones(){
    if(!reunion) return;
    const {data,error}=await supabaseClient.from("neomec_mesa_grabaciones")
      .select("id,reunion_id,tipo,turno_id,exposicion_id,auth_user_id,persona_id,nombre,audio_path,mime_type,duracion_segundos,segundo_en_exposicion,creado_en")
      .eq("reunion_id",reunion.id).order("creado_en",{ascending:true});
    if(error) throw error;
    // Cada exposición principal es un registro independiente; solo se deduplican
    // posibles filas antiguas repetidas del mismo turno.
    const unicas=new Map();
    (data||[]).forEach(g=>{
      const key=g.tipo==="INTERVENCION" && g.turno_id ? "turno:"+g.turno_id : "id:"+g.id;
      if(!unicas.has(key)) unicas.set(key,g);
    });
    grabaciones=[...unicas.values()];
    // Los audios completos se consultan y reproducen en Asistencia y Estadística,
    // nunca en la pantalla que dirige la reunión en vivo.
    pintarAudioUI();
  }
  async function cargarExposiciones(){
    if(!reunion || !$("mesaExposicionesLista")) return;
    const {data,error}=await supabaseClient.from("neomec_mesa_exposiciones")
      .select("id,orden,modalidad,nombre,institucion,tema,segundo_inicio,segundo_fin,inicio_en,fin_en")
      .eq("reunion_id",reunion.id).order("orden",{ascending:true});
    if(error) throw error;
    const list=$("mesaExposicionesLista"); list.replaceChildren();
    if(!data?.length){list.textContent="No hay segmentos de exposición registrados todavía.";return;}
    const fmt=value=>{const n=Math.max(0,Number(value)||0);return String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");};
    const title=document.createElement("strong"); title.textContent="Oradores y temas"; list.appendChild(title);
    const ol=document.createElement("ol");
    data.forEach(item=>{
      const li=document.createElement("li");
      const topic=item.tema || "Exposición";
      const who=item.nombre+(item.modalidad==="EXTERNO"?" (externo)":"")+(item.institucion?" · "+item.institucion:"");
      li.textContent=topic+" — "+who+" · "+fmt(item.segundo_inicio)+"–"+(item.segundo_fin==null?"en curso":fmt(item.segundo_fin));
      ol.appendChild(li);
    });
    list.appendChild(ol);
  }
  function actualizarRelojVotacion(){
    document.querySelectorAll(".mesa-votacion-reloj[data-votacion-started]").forEach(el=>{
      const started=new Date(el.dataset.votacionStarted).getTime();
      if(!Number.isFinite(started))return;
      const remaining=Math.max(0,180-Math.floor((Date.now()-started)/1000));
      el.textContent=remaining>0?"Tiempo referencial: "+String(Math.floor(remaining/60)).padStart(2,"0")+":"+String(remaining%60).padStart(2,"0"):"Tiempo referencial cumplido · La votación sigue abierta";
    });
  }
  function iniciarActualizacionTurnos(){
    if(turnosTimer) clearInterval(turnosTimer);
    turnosTimer=window.setInterval(()=>{if(reunion&&reunion.estado==="ACTIVA"){pintarTurnos();actualizarRelojVotacion();}},1000);
  }
  async function ejecutarRpcTurno(nombre,args,exito){
    if(operacionTurnos) return;
    operacionTurnos=true; turnoMessage("");
    ["mesaPedirPalabraButton","mesaConcederPalabraButton","mesaPausarTurnoButton","mesaFinalizarTurnoButton"].forEach(id=>{const b=$(id);if(b)b.disabled=true;});
    try{
      await usuarioAuthId();
      const {data,error}=await supabaseClient.rpc(nombre,args);
      if(error) throw error;
      await cargarTurnos();
      turnoMessage(exito ?? "Cambio guardado y sincronizado.");
      return data;
    }catch(e){turnoMessage(e.message||"No se pudo actualizar el turno.",true);}
    finally{operacionTurnos=false;pintarTurnos();}
  }
  async function pedirPalabra(){
    if(!reunion)return;
    await ejecutarRpcTurno("neomec_mesa_pedir_palabra",{p_reunion_id:reunion.id},"Tu solicitud quedó registrada en la cola compartida.");
  }
  async function concederPalabra(){
    if(!reunion)return;
    const min=Math.max(1,Math.min(10,Number($("mesaDuracionTurno")?.value||3)));
    await ejecutarRpcTurno("neomec_mesa_conceder_palabra",{p_reunion_id:reunion.id,p_duracion_segundos:Math.round(min*60)},"");
  }
  async function controlarTurno(accion){
    const actual=turnos.find(t=>t.estado==="HABLANDO");
    if(!actual)return turnoMessage("No hay un turno activo para controlar.",true);
    const textos={PAUSAR:"Reloj pausado.",REANUDAR:"Reloj reanudado.",FINALIZAR:""};
    const resultado=await ejecutarRpcTurno("neomec_mesa_controlar_turno",{p_turno_id:actual.id,p_accion:accion},textos[accion]);
    if(accion==="FINALIZAR" && resultado && intervencionGrabacion && intervencionGrabacion.turnoId===actual.id){
      try{await detenerGrabacion("intervencion");}catch(e){audioMessage("El turno terminó, pero falta confirmar el guardado del audio: "+(e.message||"error"),true);}
    }
  }
  async function finalizarIntervencionSocio(){
    const actual=turnoActual();
    if(!reunion||!actual||normalizarAuthId(actual.auth_user_id)!==normalizarAuthId(authUserId))
      return audioMessage("Solo quien tiene la palabra puede finalizar su intervención.",true);
    const btn=$("mesaFinalizarIntervencionButton"); if(btn)btn.disabled=true;
    let guardadoAudio=null,turnoFinalizado=false;
    try{
      // Detener el micrófono inmediatamente; el reloj compartido se finaliza sin esperar la subida.
      guardadoAudio=detenerGrabacion("intervencion");
      const {data:sesion,error:authError}=await supabaseClient.auth.getUser();
      if(authError||!sesion?.user?.id)throw authError||new Error("La sesión NEOMEC ya no está activa.");
      const {error}=await supabaseClient.rpc("neomec_mesa_controlar_turno",{p_turno_id:actual.id,p_accion:"FINALIZAR"});
      if(error)throw error;
      turnoFinalizado=true;
      await cargarTurnos();
      await guardadoAudio;
      turnoMessage("Intervención guardada y turno finalizado para todos.");
    }catch(e){
      if(guardadoAudio){try{await guardadoAudio;}catch(_){}}
      audioMessage(turnoFinalizado
        ? "El reloj quedó finalizado en ambas sesiones, pero no se confirmó el guardado del audio. No cierres la reunión hasta reintentar el guardado. Detalle: "+(e.message||"error desconocido")
        : "La grabación se detuvo, pero no se pudo finalizar el reloj compartido. Detalle: "+(e.message||"error desconocido"),true);
    }
    finally{if(btn)btn.disabled=false;pintarAudioUI();}
  }

  async function cerrarReunion() {
    if (!reunion) return;
    const btn = $("mesaCerrarButton");
    if (btn) btn.disabled = true;
    try {
      const actualAuthId = await usuarioAuthId();
      if (!normalizarAuthId(reunion.creador_auth_user_id) || normalizarAuthId(reunion.creador_auth_user_id) !== normalizarAuthId(actualAuthId)) {
        pintarEstadoSala();
        throw new Error("Solo la cuenta que creó esta reunión puede cerrarla.");
      }
      if (!confirm("¿Cerrar la reunión para todos los participantes?")) return;
      // Finalizar las grabaciones locales antes del cierre remoto para darles
      // oportunidad de guardarse. Si el usuario canceló, no se interrumpe audio.
      await detenerGrabacion("principal");
      await detenerGrabacion("intervencion");
      // No se cierra la reunión si algún audio no quedó confirmado en Supabase.
      await reintentarGrabacionesPendientes();
      const reunionId = reunion.id;
      const { error } = await supabaseClient.rpc("neomec_mesa_cerrar_reunion", { p_reunion_id: reunionId });
      if (error) throw error;
      // Leer la fila canónica: el cierre debe quedar confirmado en Supabase.
      await cargarReunionPersistida(reunionId);
      if (reunion.estado !== "CERRADA") throw new Error("Supabase no confirmó que la reunión quedó CERRADA.");
      await volverAlContextoTrasCierre();
    } catch (e) {
      message(e.message || "No se pudo cerrar la reunión.", true);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  document.addEventListener("DOMContentLoaded",()=>{
    $("mesaCrearButton")?.addEventListener("click",abrirPreparacionTemario);
    $("mesaTipoMatrizReunion")?.addEventListener("change",mesaRenderParticipantesMatriz);
    $("mesaCrearRealButton")?.addEventListener("click",crearReunion);
    $("mesaTemarioAgregarButton")?.addEventListener("click",agregarItemTemario);
    $("mesaTemarioVolverButton")?.addEventListener("click",()=>{show("mesaTemarioPanel",false);show("mesaCrearPanel",true);});
    $("mesaTemarioBorradorLista")?.addEventListener("click",e=>{const b=e.target.closest("[data-temario-action]");if(b)gestionarItemTemario(b.dataset.temarioAction,Number(b.dataset.temarioIndex));});
    $("mesaTemarioOperativoLista")?.addEventListener("click",e=>{const b=e.target.closest("[data-temario-use]");if(b)prepararExposicionTemario(Number(b.dataset.temarioUse));});
    $("mesaIngresarCodigoButton")?.addEventListener("click",ingresarPorCodigo);
    $("mesaCodigoEntrada")?.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();ingresarPorCodigo();}});
    $("mesaSalirButton")?.addEventListener("click",salirSala);
    $("mesaCerrarButton")?.addEventListener("click", cerrarReunion);
    $("mesaAcuerdoNuevoButton")?.addEventListener("click",()=>{
      const visible=$("mesaCrearAcuerdoPanel")?.hidden;
      show("mesaCrearAcuerdoPanel",Boolean(visible));
      if(visible) $("mesaAcuerdoTitulo")?.focus();
    });
    $("mesaAcuerdoConVotacion")?.addEventListener("change",configurarOpcionesAcuerdo);
    $("mesaAcuerdoAgregarOpcion")?.addEventListener("click",agregarOpcionAcuerdo);
    $("mesaAcuerdoGuardarButton")?.addEventListener("click",crearAcuerdoMesa);
    $("mesaPedirPalabraButton")?.addEventListener("click", pedirPalabra);
    $("mesaConcederPalabraButton")?.addEventListener("click", concederPalabra);
    $("mesaPausarTurnoButton")?.addEventListener("click",()=>controlarTurno(turnoActual()?.reloj_activo ? "PAUSAR" : "REANUDAR"));
    $("mesaFinalizarTurnoButton")?.addEventListener("click",()=>controlarTurno("FINALIZAR"));
    $("mesaAsignarOradorToggle")?.addEventListener("click",()=>{
      oradorFormAbierto=!oradorFormAbierto;
      pintarAudioUI();
    });
    $("mesaAsignarOradorButton")?.addEventListener("click",asignarOradorPrincipal);
    $("mesaOradorPrincipalSelect")?.addEventListener("change",()=>{modoOradorTocado=true;pintarAudioUI();});
    $("mesaDuracionTurno")?.addEventListener("change",()=>{
      const campo=$("mesaDuracionTurno");
      if(campo){const valor=Number(campo.value||3);campo.value=String(Math.max(1,Math.min(10,valor)));}
    });
    $("mesaOradorExternoNombre")?.addEventListener("input",pintarAudioUI);
    $("mesaOradorTema")?.addEventListener("input",()=>{temaOradorTocado=true;pintarAudioUI();});
    $("mesaIniciarExposicionButton")?.addEventListener("click",iniciarExposicionPrincipal);
    $("mesaFinalizarExposicionButton")?.addEventListener("click",()=>detenerGrabacion("principal"));
    $("mesaIniciarIntervencionButton")?.addEventListener("click",iniciarGrabacionIntervencion);
    $("mesaFinalizarIntervencionButton")?.addEventListener("click",finalizarIntervencionSocio);
    supabaseClient.auth.onAuthStateChange((_event, session) => {
      authUserId = session?.user?.id || null;
      window.__neomecMesaAuthId = authUserId;
      if (reunion) pintarEstadoSala();
    });
    $("mesaVolverMenuButton")?.addEventListener("click",async()=>{ if(reunion) await salirSala(); const back=$("neomecGlobalBackButton"); if(back&&!back.classList.contains("hidden")) back.click(); });
    window.addEventListener("beforeunload",(event)=>{ if(principalGrabacion||intervencionGrabacion){event.preventDefault();event.returnValue="Hay una grabación en curso. Finalízala para guardar el audio.";} if(canal) supabaseClient.removeChannel(canal); if(syncTimer) clearInterval(syncTimer); if(turnosTimer) clearInterval(turnosTimer); });
  });
})();
