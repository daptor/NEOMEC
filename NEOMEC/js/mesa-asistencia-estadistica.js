/* NEOMEC · Reuniones y Estadísticas · consulta histórica parametrizada por nivel organizacional. */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  let reuniones = [], reunionAbierta = null, cargando = false, afiliadosActivos = [], afiliadosCargaError = null, sindicatoPersonaSeleccionado = null, vistaParticipacion = false, filtroTipoReunion = "TODAS", canalReuniones = null, temporizadorActualizacion = null;
  const contexto = () => typeof NEOMEC !== "undefined" ? NEOMEC.contextoActivo : null;
  const nivelFederacion = () => contexto()?.tipo === "FEDERACION";
  const organizacionId = () => nivelFederacion() ? contexto()?.entidadId : (contexto()?.tipo === "SINDICATO" ? contexto().entidadId : (contexto()?.tipo === "PERSONA" ? sindicatoPersonaSeleccionado : null));
  const sindicatoId = () => !nivelFederacion() ? organizacionId() : null;
  // En contexto sindical se muestran también las plenarias federativas autorizadas,
  // pero nunca se incorporan al universo estadístico sindical.
  const esReunionFederativa = r => String(r?.nivel_organizacion || "").toUpperCase() === "FEDERACION" || (!!r?.federacion_id && !r?.sindicato_id);
  const reunionesDeNivel = () => nivelFederacion()
    ? reuniones.filter(esReunionFederativa)
    : reuniones.filter(r => (String(r?.sindicato_id || "") === String(organizacionId() || "") && !esReunionFederativa(r)) || esReunionFederativa(r));
  const safe = v => String(v == null ? "" : v);
  const fmtFecha = v => { if (!v) return "—"; const d = new Date(v); return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short" }); };
  const fmtDuracion = v => { const n = Math.max(0, Math.floor(Number(v) || 0)); return [Math.floor(n/3600),Math.floor(n%3600/60),n%60].map(x=>String(x).padStart(2,"0")).join(":"); };
  function nodo(tag, cls, text) { const e=document.createElement(tag); if(cls)e.className=cls; if(text!=null)e.textContent=text; return e; }
  function mensaje(texto, error=false) { const e=$("mesaHistorialMensaje"); if(e){e.textContent=texto||"";e.classList.toggle("mesa-error",!!error);} }
  function abrirMesaAsistenciaEstadistica() {
    const c=contexto();
    if(c?.tipo === "PERSONA") {
      const afiliaciones=(NEOMEC.afiliacionesSindicales||[]).filter(a=>a && a.sindicato_id && String(a.estado||"").toUpperCase()==="ACTIVA");
      if(!afiliaciones.length) { const m=$("contextMessage"); if(m)m.textContent="No hay una afiliación sindical activa para consultar Reuniones y Estadísticas."; return; }
      if(afiliaciones.length===1) sindicatoPersonaSeleccionado=afiliaciones[0].sindicato_id;
      else {
        const opciones=afiliaciones.map((a,i)=>`${i+1}. ${a.sindicato_nombre||"Sindicato"}`).join("\n");
        const respuesta=window.prompt("Elige el sindicato que quieres consultar escribiendo su número:\n"+opciones,"1");
        if(respuesta===null)return;
        const idx=Number(respuesta)-1;
        if(!Number.isInteger(idx)||idx<0||idx>=afiliaciones.length) { const m=$("contextMessage"); if(m)m.textContent="Selección no válida. Vuelve a abrir Reuniones y Estadísticas."; return; }
        sindicatoPersonaSeleccionado=afiliaciones[idx].sindicato_id;
      }
    }
    if (!organizacionId()) { const m=$("contextMessage"); if(m)m.textContent="Selecciona un contexto sindical o federativo."; return; }
    const titulo=$("mesaAsistenciaTitulo"), kicker=document.querySelector("#mesaAsistenciaCard .mesa-historial-kicker"), layout=$("mesaHistorialGeneralLayout");
    if(layout){layout.classList.toggle("is-federacion",nivelFederacion());layout.classList.toggle("is-sindicato",!nivelFederacion());}
    const participacionVista=$("mesaHistorialParticipacionVista");
    const columnaEstadisticas=document.querySelector("#mesaHistorialVistaGeneral .mesa-historial-general-columna-estadisticas");
    const shell=document.querySelector("#mesaAsistenciaCard .mesa-historial-shell");
    if(columnaEstadisticas && participacionVista){
      columnaEstadisticas.appendChild(participacionVista);
      participacionVista.classList.add("mesa-participacion-integrada");
      participacionVista.classList.add("hidden");
    }
    const volverParticipacion=$("mesaHistorialCerrarParticipacion");
    if(volverParticipacion){volverParticipacion.classList.add("hidden");volverParticipacion.textContent="";}
    const abrirParticipacion=$("mesaHistorialAbrirParticipacion");
    if(abrirParticipacion){abrirParticipacion.setAttribute("aria-expanded","false");abrirParticipacion.textContent=nivelFederacion()?"Ver participación registrada":"Ver participación de socios";}
    if(titulo)titulo.textContent=nivelFederacion()?"Estadísticas · Federación":"Reuniones y Estadísticas";
    if(kicker)kicker.textContent=nivelFederacion()?"NEOMEC · SECRETARÍA FEDERATIVA":"NEOMEC · SECRETARÍA SINDICAL";
    const filtro=$("mesaHistorialFiltroTipo");if(filtro){filtro.innerHTML=nivelFederacion()?'<option value="TODAS">Filtrar por tipo</option><option value="DIRECTORIO_FEDERATIVO">Plenarias</option><option value="ASAMBLEA_FEDERATIVA_AMPLIADA">Plenarias ampliadas</option>':'<option value="TODAS">Filtrar por tipo</option><option value="ASAMBLEA">Asambleas</option><option value="DIRECTORIO_SINDICAL">Directorios</option><option value="DIRECTORIO_FEDERATIVO">Plenarias federativas</option><option value="ASAMBLEA_FEDERATIVA_AMPLIADA">Plenarias ampliadas</option>';filtroTipoReunion="TODAS";filtro.value="TODAS";}
    const participacion=document.querySelector("#mesaHistorialAbrirParticipacion")?.parentElement;
    if(participacion){const h=participacion.querySelector("h3"),p=participacion.querySelector("p"),b=$("mesaHistorialAbrirParticipacion");if(h)h.textContent=nivelFederacion()?"Participación en reuniones federativas":"Participación de socios";if(p)p.textContent=nivelFederacion()?"Consulta la participación registrada en las reuniones de esta Federación.":"Consulta las asistencias, inasistencias y el porcentaje individual.";if(b)b.textContent=nivelFederacion()?"Ver participación registrada":"Ver participación de socios";}
    if(typeof mostrarPantalla==="function")mostrarPantalla("mesaAsistenciaCard");
    prepararVistaInicial();
    cargarReuniones();
    suscribirCambiosReuniones();
  }
  window.abrirMesaAsistenciaEstadistica=abrirMesaAsistenciaEstadistica;
  async function cargarAfiliados() {
    const sid=sindicatoId(); if(!sid) return [];
    // RPC segura: no requiere abrir lectura directa de afiliaciones_sindicales al navegador.
    const {data,error}=await supabaseClient.rpc("neomec_mesa_listar_afiliados_activos",{p_sindicato_id:sid});
    if(error) throw error;
    return (data||[]).map(a=>({persona_id:a.persona_id,nombre:a.nombre||"Socio sin nombre",rut:a.rut||""}));
  }
  function detenerAudio() {
    document.querySelectorAll("#mesaHistorialAudios audio, #mesaHistorialAudios .mesa-historial-reproductor-continuo").forEach(player=>{
      // El reproductor continuo es un contenedor HTML personalizado, no un
      // elemento <audio>. Primero detenemos su controlador propio, si existe.
      if(typeof player.__detenerContinuo==="function")player.__detenerContinuo();
      // Solo los medios nativos implementan pause/load y administran src.
      // No llamar esos métodos sobre el DIV del reproductor continuo.
      if(typeof player.pause==="function")player.pause();
      if(typeof player.removeAttribute==="function")player.removeAttribute("src");
      if(typeof player.load==="function")player.load();
    });
  }
  function prepararVistaInicial() {
    vistaParticipacion=false; reunionAbierta=null;
    $("mesaHistorialGeneralLayout")?.classList.remove("mesa-detalle-abierto");
    $("mesaHistorialVistaGeneral")?.classList.remove("hidden");
    $("mesaHistorialParticipacionVista")?.classList.add("hidden");
    $("mesaHistorialDetalle")?.classList.add("hidden");
    $("mesaHistorialLista")?.classList.remove("hidden");
    const botonParticipacion=$("mesaHistorialAbrirParticipacion");
    if(botonParticipacion){botonParticipacion.textContent=nivelFederacion()?"Ver participación registrada":"Ver participación de socios";botonParticipacion.setAttribute("aria-expanded","false");}
    detenerAudio();
  }
  function suscribirCambiosReuniones() {
    if(typeof supabaseClient==="undefined" || !supabaseClient.channel)return;
    const oid=organizacionId(); if(!oid)return;
    if(canalReuniones){try{supabaseClient.removeChannel(canalReuniones);}catch(_){} canalReuniones=null;}
    canalReuniones=supabaseClient.channel("neomec-reuniones-estadisticas-"+(nivelFederacion()?"federacion-":"sindicato-")+oid)
      .on("postgres_changes",{event:"*",schema:"public",table:"neomec_mesa_reuniones"},payload=>{
        const fila=payload?.new||payload?.old;
        const coincide = nivelFederacion()
          ? String(fila?.federacion_id || "") === String(oid)
          : (String(fila?.sindicato_id || "") === String(oid) || String(fila?.federacion_id || "") !== "");
        if(!coincide)return;
        clearTimeout(temporizadorActualizacion);
        temporizadorActualizacion=setTimeout(()=>cargarReuniones({silencioso:true}),250);
      }).subscribe();
  }
  async function cargarReuniones(opciones={}) {
    if(cargando)return; if(typeof supabaseClient==="undefined")return mensaje("No hay conexión con Supabase.",true);
    const oid=organizacionId(); if(!oid)return mensaje("Selecciona un contexto sindical o federativo.",true);
    const silencioso=!!opciones.silencioso;
    cargando=true; const list=$("mesaHistorialLista"); if(!silencioso&&list)list.replaceChildren(nodo("p","mesa-historial-vacio","Cargando reuniones…"));
    if(!silencioso)mensaje("");
    try {
      let consulta=supabaseClient.from("neomec_mesa_reuniones").select("id,sindicato_id,federacion_id,nivel_organizacion,modalidad_participacion,titulo,tipo_reunion,codigo,estado,creador_nombre,creada_en,cerrada_en,agenda_fecha,agenda_tipo_reunion_id,agenda_condiciones_snapshot");
      consulta=nivelFederacion()?consulta.eq("federacion_id",oid):consulta.eq("sindicato_id",oid);
      const rr=await consulta.order("creada_en",{ascending:false}).limit(100);
      if(rr.error)throw new Error("Reuniones: "+rr.error.message);
      let filas=rr.data||[];
      if(!nivelFederacion()){
        // RPC devuelve únicamente plenarias federativas visibles para esta afiliación.
        const {data:plenarias,error:plenariasError}=await supabaseClient.rpc("neomec_mesa_listar_plenarias_visibles",{p_sindicato_id:oid});
        if(plenariasError)throw new Error("Plenarias federativas visibles: "+plenariasError.message);
        const unicas=new Map(filas.map(x=>[String(x.id),x]));
        (plenarias||[]).forEach(x=>unicas.set(String(x.id),x));
        filas=[...unicas.values()];
      }
      reuniones=filas.sort((a,b)=>new Date(b.cerrada_en||b.creada_en||0)-new Date(a.cerrada_en||a.creada_en||0));
      if(reunionAbierta && !reuniones.some(r=>r.id===reunionAbierta.id)){prepararVistaInicial();}
      renderReuniones();
      if(nivelFederacion()){afiliadosActivos=[];afiliadosCargaError=null;}
      else {try { afiliadosActivos=await cargarAfiliados(); afiliadosCargaError=null; } catch(e) { afiliadosActivos=[]; afiliadosCargaError=e; }}
      await renderEstadisticasGlobales();
      if(afiliadosCargaError) mensaje("Se cargaron las reuniones, pero no el padrón de socios. Ejecuta el SQL NEOMEC_MESA_ASISTENCIA_ESTADISTICA_V3_PERMISOS_AFILIADOS.sql en Supabase de NEOMEC.",true);
      else if(!reuniones.length) mensaje("No hay reuniones registradas.");
      else if(!silencioso) mensaje("");
    } catch(e){if(!silencioso){reuniones=[];renderReuniones();mensaje("No se pudieron cargar las reuniones: "+(e.message||"error desconocido"),true);}}
    finally{cargando=false;}
  }

  function normalizarCargo(valor) { return String(valor || "").trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Z]/g, ""); }
  function esSecretariaActiva(c) {
    const valores=[c?.cargo,c?.rol,c?.cargoNombre,c?.nombreCargo,c?.funcion].map(normalizarCargo);
    return valores.some(cargo=>cargo.includes("SECRETARIO") || cargo.includes("SECRETARIA"));
  }
  function puedeEliminarEstaReunion(c, r) {
    if (!esSecretariaActiva(c)) return false;
    const tipo=String(c?.tipo||"").trim().toUpperCase();
    if (tipo === "FEDERACION") return !!r.federacion_id && String(c.entidadId) === String(r.federacion_id) && (String(r.nivel_organizacion || "").toUpperCase() === "FEDERACION" || !r.sindicato_id);
    if (tipo === "SINDICATO") return !!r.sindicato_id && String(c.entidadId) === String(r.sindicato_id) && String(r.nivel_organizacion || "").toUpperCase() !== "FEDERACION";
    return false;
  }
  async function eliminarReunion(r) {
    const c=contexto();
    if(!puedeEliminarEstaReunion(c,r)) { mensaje("Solo la Secretaría de la misma organización puede eliminar reuniones.",true); return; }
    if(!window.confirm("¿Eliminar definitivamente la reunión «"+(r.titulo||"sin título")+"»? Se eliminarán también su registro en Agenda, participantes, asistencia, intervenciones, acuerdos, actas, firmas, delegaciones, versiones PDF, documentos archivados y archivos asociados. Esta acción no se puede deshacer.")) return;
    try {
      mensaje("Preparando la eliminación integral de la reunión y sus archivos…");
      const prep=await supabaseClient.rpc("neomec_mesa_preparar_eliminacion",{p_reunion_id:r.id});
      if(prep.error) throw prep.error;
      const archivosPreparados=Array.isArray(prep.data?.storage_files)
        ? prep.data.storage_files.filter(f=>f?.bucket_id && f?.path)
        : (Array.isArray(prep.data?.audio_paths)?prep.data.audio_paths.filter(Boolean).map(path=>({bucket_id:"neomec-mesa-audios",path})):[]);
      // Primero se confirma la eliminación transaccional en PostgreSQL. Storage se limpia solo si la BD confirmó.
      const {data,error}=await supabaseClient.rpc("neomec_mesa_eliminar_reunion",{p_reunion_id:r.id});
      if(error) throw error;
      if(!data?.eliminada) throw new Error("Supabase no confirmó la eliminación integral de la reunión.");
      const storageFiles=Array.isArray(data.storage_files)?data.storage_files.filter(f=>f?.bucket_id && f?.path):archivosPreparados;
      const porBucket=new Map();
      storageFiles.forEach(f=>{if(!porBucket.has(f.bucket_id))porBucket.set(f.bucket_id,[]);porBucket.get(f.bucket_id).push(f.path);});
      const erroresStorage=[];
      for(const [bucket,paths] of porBucket) {
        const result=await supabaseClient.storage.from(bucket).remove([...new Set(paths)]);
        if(result.error) erroresStorage.push(bucket+": "+result.error.message);
      }
      reuniones=reuniones.filter(x=>x.id!==r.id);
      if(reunionAbierta?.id===r.id)prepararVistaInicial();
      await cargarReuniones({silencioso:true});
      if(erroresStorage.length) {
        mensaje("La reunión fue eliminada, pero quedaron archivos pendientes de retirar en Storage: "+erroresStorage.join("; "),true);
        return;
      }
      mensaje("Reunión eliminada definitivamente junto con su registro en Agenda, actas, firmas, documentos, registros y archivos asociados.");
    } catch(e) { mensaje("No se eliminó la reunión. Detalle: "+(e.message||String(e)),true); }
  }
  function etiquetaTipoReunion(r){
    if(r.nivel_organizacion==="FEDERACION"||r.federacion_id){return r.agenda_condiciones_snapshot?.tipo_reunion_nombre|| (r.tipo_reunion==="ASAMBLEA_FEDERATIVA_AMPLIADA"||r.modalidad_participacion==="AMPLIADA"?"Plenaria ampliada":"Plenaria federativa");}
    return r.tipo_reunion==="DIRECTORIO_SINDICAL"?"Directorio":"Asamblea";
  }
  function renderReuniones(){
    const list=$("mesaHistorialLista"); if(!list)return; list.replaceChildren();
    const filtro=$("mesaHistorialFiltroTipo"); if(filtro && filtro.value!==filtroTipoReunion)filtro.value=filtroTipoReunion;
    const nivelRows=reunionesDeNivel();
    const rows=filtroTipoReunion==="TODAS"?nivelRows:nivelRows.filter(r=>r.tipo_reunion===filtroTipoReunion);
    if(!rows.length){list.appendChild(nodo("p","mesa-historial-vacio",reuniones.length?"No hay reuniones de ese tipo.":"No hay reuniones registradas."));return;}
    rows.forEach(r=>{
      const card=nodo("article","mesa-historial-item mesa-reunion-fila");
      const tipo=nodo("div","mesa-reunion-tipo-fecha");
      tipo.append(nodo("strong","mesa-reunion-tipo",etiquetaTipoReunion(r)),nodo("span","mesa-historial-meta","Fecha: "+fmtFecha(r.agenda_fecha||r.cerrada_en||r.creada_en)));
      const main=nodo("div","mesa-historial-item-main mesa-reunion-titulo-moderador");
      main.append(nodo("h3","",r.titulo||(nivelFederacion()?"Reunión federativa":"Reunión sindical")),nodo("p","mesa-historial-meta","Moderador: "+(r.creador_nombre||"No informado")));
      const actions=nodo("div","mesa-historial-item-actions");
      actions.appendChild(nodo("span","mesa-historial-estado "+(r.estado==="CERRADA"?"cerrada":"activa"),r.estado==="CERRADA"?"Cerrada":"En curso"));
      const btn=nodo("button","secondary-button","Ver desglose");btn.type="button";btn.addEventListener("click",()=>cargarDetalle(r));actions.appendChild(btn);
      const ctx=contexto();
      if(puedeEliminarEstaReunion(ctx,r)) { const del=nodo("button","danger-button","Eliminar reunión"); del.type="button"; del.addEventListener("click",()=>eliminarReunion(r)); actions.appendChild(del); }
      card.append(tipo,main,actions);card.tabIndex=0;card.setAttribute("aria-label",`Reunión ${r.titulo||"sin título"}. Ver desglose.`);
      card.addEventListener("click",e=>{if(!e.target.closest("button"))cargarDetalle(r);});
      card.addEventListener("keydown",e=>{if(e.target===card&&(e.key==="Enter"||e.key===" ")){e.preventDefault();cargarDetalle(r);}});
      list.appendChild(card);
    });
  }

  async function consultarDetalle(r){
    const [parts,audios,expos,turnosResp,snapshot]=await Promise.all([
      supabaseClient.from("neomec_mesa_participantes").select("id,nombre,persona_id,estado,ingreso_en,salida_en").eq("reunion_id",r.id).order("ingreso_en",{ascending:true}),
      supabaseClient.from("neomec_mesa_grabaciones").select("id,tipo,turno_id,exposicion_id,nombre,audio_path,mime_type,duracion_segundos,segundo_en_exposicion,creado_en").eq("reunion_id",r.id).order("creado_en",{ascending:true}),
      supabaseClient.from("neomec_mesa_exposiciones").select("id,orden,modalidad,nombre,institucion,tema,segundo_inicio,segundo_fin,inicio_en,fin_en").eq("reunion_id",r.id).order("orden",{ascending:true}),
      supabaseClient.from("neomec_mesa_turnos").select("id,reunion_id,auth_user_id,nombre,estado,concedido_en,finalizado_en,grabacion_inicio_en,grabacion_fin_en,segundo_exposicion_inicio").eq("reunion_id",r.id).order("concedido_en",{ascending:true}),
      supabaseClient.from("neomec_mesa_asistencia_detalle").select("persona_id,socio_nombre,asistio").eq("reunion_id",r.id)
    ]);
    if(parts.error)throw new Error("Asistencia: "+parts.error.message); if(audios.error)throw new Error("Grabaciones: "+audios.error.message); if(expos.error)throw new Error("Exposiciones: "+expos.error.message); if(turnosResp.error)throw new Error("Tiempos de intervenciones: "+turnosResp.error.message);
    const asistentes=parts.data||[], grabaciones=deduplicarAudios(audios.data||[]), exposiciones=expos.data||[], turnos=turnosResp.data||[];
    const acuerdosResp=await supabaseClient.from("neomec_mesa_acuerdos")
      .select("id,titulo,descripcion,creado_en").eq("reunion_id",r.id).order("creado_en",{ascending:true});
    if(acuerdosResp.error)throw new Error("Acuerdos: "+acuerdosResp.error.message);
    const acuerdos=acuerdosResp.data||[];
    let opciones=[],votaciones=[],votos=[];
    if(acuerdos.length){
      const ids=acuerdos.map(x=>x.id);
      const [opResp,votResp]=await Promise.all([
        supabaseClient.from("neomec_mesa_acuerdo_opciones").select("id,acuerdo_id,orden,etiqueta").in("acuerdo_id",ids).order("orden",{ascending:true}),
        supabaseClient.from("neomec_mesa_votaciones").select("id,acuerdo_id,estado,tratamiento_blancos,anular_si_blancos_superan,resultado_estado,resultado,iniciada_en,cerrada_en").in("acuerdo_id",ids)
      ]);
      if(opResp.error)throw new Error("Opciones de votación: "+opResp.error.message);
      if(votResp.error)throw new Error("Votaciones: "+votResp.error.message);
      opciones=opResp.data||[];votaciones=votResp.data||[];
      const cerradas=votaciones.filter(v=>v.cerrada_en).map(v=>v.id);
      if(cerradas.length){
        const votosResp=await supabaseClient.from("neomec_mesa_votos").select("id,votacion_id,nombre_participante,auth_user_id,persona_id,opcion_id,tipo_voto,emitido_en").in("votacion_id",cerradas).order("emitido_en",{ascending:true});
        if(votosResp.error)throw new Error("Detalle individual de votos: "+votosResp.error.message);
        votos=votosResp.data||[];
      }
    }
    const acuerdosVotaciones={acuerdos,opciones,votaciones,votos,detalleDisponible:String(r.estado||"").toUpperCase()==="CERRADA"};
    const esFederativa = r.nivel_organizacion==="FEDERACION" || (!!r.federacion_id && !r.sindicato_id);
    const presentes=new Map();
    asistentes.forEach(p=>{if(p.persona_id)presentes.set(String(p.persona_id),p);});
    const fechaBase = String(r.agenda_fecha || r.creada_en || r.cerrada_en || new Date().toISOString()).slice(0,10);
    let detalle=[];

    if(esFederativa){
      const tipo=String(r.tipo_reunion||"").toUpperCase();
      if(!["DIRECTORIO_FEDERATIVO","ASAMBLEA_FEDERATIVA_AMPLIADA"].includes(tipo))
        throw new Error("El tipo de reunión federativa no tiene una regla de asistencia definida.");
      // La RPC valida el contexto Federación. Solo la Plenaria ampliada recibe el padrón de socios afiliados.
      const {data:padron,error:padronError}=await supabaseClient.rpc("neomec_mesa_listar_padron_federativo",{
        p_federacion_id:r.federacion_id,
        p_tipo_reunion:tipo
        // La autorización se valida con la vigencia actual del cargo, igual que RLS.
        // No se envía la fecha histórica de la reunión como sustituto de vigencia.
      });
      if(padronError)throw new Error("Padrón federativo para asistencia: "+padronError.message);
      const porPersona=new Map((padron||[]).filter(x=>x.persona_id).map(x=>[String(x.persona_id),{
        persona_id:x.persona_id,
        socio_nombre:x.nombre||"Integrante sin nombre",
        asistio:presentes.has(String(x.persona_id)),
        tipo_integrante:x.tipo_integrante,
        sindicato_id:x.sindicato_id||null
      }]));
      // En ambos tipos, toda persona conectada debe figurar como asistente,
      // aunque no pertenezca al padrón usado para calcular las inasistencias.
      // El padrón conserva exclusivamente el universo correspondiente a cada reunión.
      asistentes.forEach(p=>{
        if(!p.persona_id)return;
        const id=String(p.persona_id);
        if(!porPersona.has(id))porPersona.set(id,{persona_id:p.persona_id,socio_nombre:p.nombre||"Participante conectado",asistio:true,tipo_integrante:"PARTICIPANTE_CONECTADO",sindicato_id:null});
        else porPersona.get(id).asistio=true;
      });
      detalle=[...porPersona.values()];
    } else {
      // En reuniones sindicales se conserva el padrón/snapshot propio del sindicato.
      detalle=snapshot.error?null:(snapshot.data||null);
      if(!detalle?.length){
        detalle=afiliadosCargaError
          ? asistentes.map(p=>({persona_id:p.persona_id,socio_nombre:p.nombre,asistio:true}))
          : afiliadosActivos.map(a=>({persona_id:a.persona_id,socio_nombre:a.nombre,asistio:presentes.has(String(a.persona_id))}));
      }
      const {data:dirigentes,error:dirigentesError}=await supabaseClient.rpc("neomec_mesa_listar_dirigentes_vigentes",{
        p_nivel:"SINDICATO",
        p_organizacion_id:r.sindicato_id,
        p_fecha:fechaBase
      });
      if(dirigentesError)throw new Error("Directiva vigente para asistencia: "+dirigentesError.message);
      const porPersona=new Map(detalle.map(x=>[String(x.persona_id),x]));
      (dirigentes||[]).forEach(d=>{
        if(!d.persona_id)return;
        const id=String(d.persona_id),existente=porPersona.get(id);
        if(existente){if(!existente.socio_nombre)existente.socio_nombre=d.nombre;return;}
        porPersona.set(id,{persona_id:d.persona_id,socio_nombre:d.nombre,asistio:presentes.has(id)});
      });
      detalle=[...porPersona.values()];
    }
    return {asistentes,grabaciones,exposiciones,turnos,detalle,acuerdosVotaciones};
  }
  function deduplicarAudios(rows){
    const map=new Map(); rows.forEach(g=>{const key=g.tipo==="INTERVENCION"&&g.turno_id?"turno:"+g.turno_id:"audio:"+g.id;const old=map.get(key);if(!old||Number(g.duracion_segundos)>Number(old.duracion_segundos))map.set(key,g);});
    return [...map.values()].sort((a,b)=>new Date(a.creado_en||0)-new Date(b.creado_en||0));
  }
  async function renderEstadisticasGlobales(){
    const el=$("mesaHistorialGlobalKpis"); if(!el)return;el.replaceChildren();
    // La lista y las estadísticas obedecen al mismo filtro. En Sindicato,
    // "Todas" conserva el universo estadístico propio; al elegir una plenaria,
    // las cifras corresponden exclusivamente a esa categoría federativa.
    const visibles=reunionesDeNivel().filter(r=>filtroTipoReunion==="TODAS"||r.tipo_reunion===filtroTipoReunion);
    const universo=nivelFederacion()?visibles:(filtroTipoReunion==="TODAS"
      ?visibles.filter(r=>!esReunionFederativa(r)&&String(r.sindicato_id||"")===String(organizacionId()||""))
      :visibles);
    const cerradas=universo.filter(r=>String(r.estado||"").toUpperCase()==="CERRADA"); let totalAsistencia=0,totalPresentes=0,conDatos=0,ultimaPct=null;
    const mapaSocios=new Map();
    for(const r of cerradas){
      try{const d=await consultarDetalle(r);const presentes=d.detalle.filter(x=>x.asistio).length;const total=d.detalle.length;
        if(total){const pct=presentes/total*100;totalAsistencia+=pct;totalPresentes+=presentes;conDatos++;ultimaPct=pct;}
        d.detalle.forEach(x=>{const id=String(x.persona_id||x.socio_nombre||x.nombre);if(!mapaSocios.has(id))mapaSocios.set(id,{nombre:x.socio_nombre||x.nombre||"Socio",asistencias:0,inasistencias:0,total:0});const m=mapaSocios.get(id);m.total++;if(x.asistio)m.asistencias++;else m.inasistencias++;});
      }catch(_){/* una reunión sin permisos/detalle no debe impedir mostrar las demás */}
    }
    const values=[["Asistencia promedio",conDatos?(totalAsistencia/conDatos).toFixed(1)+"%":"—"],["Reuniones consideradas",String(cerradas.length)],[nivelFederacion()?"Promedio participantes":"Promedio asistentes",conDatos?String(Math.round(totalPresentes/conDatos)):"—"],["Asistencia última reunión",ultimaPct===null?"—":ultimaPct.toFixed(1)+"%"]];
    values.forEach(([label,value])=>{const item=nodo("div","mesa-historial-kpi");item.append(nodo("span","",label),nodo("strong","",String(value)));el.appendChild(item);});
    window.neomecParticipacionGlobal=[...mapaSocios.values()];
    if(vistaParticipacion && !reunionAbierta)renderTablaParticipacion($("mesaHistorialRankingSocios"),window.neomecParticipacionGlobal,nivelFederacion()?"participantes":"socios");
  }
  const paginasParticipacion = new WeakMap();
  const normalizarNombre = v => safe(v).normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/\s+/g," ").trim().toLocaleLowerCase("es-CL");
  function renderTablaParticipacion(el,rows,tipo){
    if(!el)return;el.replaceChildren();
    const label=tipo==="dirigentes"?"dirigente":(tipo==="participantes"?"participante":"socio");
    const ordenados=[...rows].sort((a,b)=>safe(a.nombre).localeCompare(safe(b.nombre),"es-CL"));
    if(!ordenados.length){el.appendChild(nodo("p","mesa-historial-vacio",tipo==="dirigentes"?"No hay dirigentes con datos de asistencia para las reuniones registradas.":(tipo==="participantes"?"No hay participantes registrados para las reuniones cerradas.":"Sin datos suficientes.")));return;}
    const toolbar=nodo("div","mesa-participacion-toolbar");
    const lab=nodo("label","mesa-participacion-label",`Buscar ${label}`);lab.htmlFor=`mesaBuscar${tipo}`;
    const search=nodo("input","mesa-participacion-search");search.type="search";search.id=`mesaBuscar${tipo}`;search.placeholder=`Escribe el nombre del ${label}…`;search.autocomplete="off";search.setAttribute("aria-label",`Buscar ${label} por nombre`);
    const count=nodo("p","mesa-participacion-count"," ");count.setAttribute("aria-live","polite");toolbar.append(lab,search,count);el.appendChild(toolbar);
    const tableWrap=nodo("div","mesa-participacion-table-wrap");
    const table=nodo("table","mesa-historial-tabla");const thead=nodo("thead"),trh=nodo("tr");
    [tipo==="dirigentes"?"Dirigente":(tipo==="participantes"?"Participante":"Socio"),"Asistió","Faltó","% asistencia"].forEach((t,i)=>{const th=nodo("th","",t);if(i>0)th.classList.add("mesa-participacion-numero");trh.appendChild(th);});
    thead.appendChild(trh);table.appendChild(thead);const body=nodo("tbody");table.appendChild(body);tableWrap.appendChild(table);el.appendChild(tableWrap);
    const nav=nodo("div","mesa-participacion-paginacion");const prev=nodo("button","secondary-button","Anterior");prev.type="button";const info=nodo("span","mesa-participacion-pagina","");info.setAttribute("aria-live","polite");const next=nodo("button","secondary-button","Siguiente");next.type="button";nav.append(prev,info,next);el.appendChild(nav);
    const pageSize=10;
    const state={page:0,filtered:ordenados};paginasParticipacion.set(el,state);
    nav.setAttribute("aria-label",`Navegación de páginas de ${label}s`);
    prev.setAttribute("aria-label",`Mostrar ${label}s anteriores`);
    next.setAttribute("aria-label",`Mostrar ${label}s siguientes`);
    function paint(){
      const q=normalizarNombre(search.value);state.filtered=ordenados.filter(x=>!q||normalizarNombre(x.nombre).includes(q));
      const pages=Math.max(1,Math.ceil(state.filtered.length/pageSize));state.page=Math.min(state.page,pages-1);
      const begin=state.page*pageSize,shown=state.filtered.slice(begin,begin+pageSize);body.replaceChildren();
      shown.forEach(x=>{const tr=nodo("tr");const name=nodo("td","mesa-participacion-nombre",x.nombre||"Socio sin nombre");tr.appendChild(name);[String(x.asistencias),String(x.inasistencias),(x.total?(x.asistencias/x.total*100):0).toFixed(1)+"%"].forEach(v=>tr.appendChild(nodo("td","mesa-participacion-numero",v)));body.appendChild(tr);});
      if(!shown.length){const tr=nodo("tr"),td=nodo("td","mesa-participacion-vacio","No hay coincidencias con esa búsqueda.");td.colSpan=4;tr.appendChild(td);body.appendChild(tr);}
      count.textContent=`${state.filtered.length.toLocaleString("es-CL")} ${state.filtered.length===1?label+" encontrado":label+"s encontrados"}`;
      info.textContent=state.filtered.length?`Mostrando ${begin+1}–${Math.min(begin+pageSize,state.filtered.length)} de ${state.filtered.length.toLocaleString("es-CL")}`:"Página 0 de 0";
      prev.disabled=state.page===0;next.disabled=state.page>=pages-1||!state.filtered.length;
      nav.classList.toggle("hidden",state.filtered.length<=pageSize);
    }
    search.addEventListener("input",()=>{state.page=0;paint();});
    prev.addEventListener("click",()=>{if(state.page>0){state.page--;paint();}});
    next.addEventListener("click",()=>{if((state.page+1)*pageSize<state.filtered.length){state.page++;paint();}});
    paint();
  }
    async function cargarDetalle(r){
    detenerAudio();
    reunionAbierta=r;
    const lista=$("mesaHistorialLista"), section=$("mesaHistorialDetalle");
    $("mesaHistorialVistaGeneral")?.classList.add("hidden");
    $("mesaHistorialParticipacionVista")?.classList.add("hidden");
    if(lista) lista.classList.add("hidden");
    section?.classList.remove("hidden");
    $("mesaHistorialGeneralLayout")?.classList.add("mesa-detalle-abierto");
    $("mesaHistorialAsistencia")?.classList.add("hidden");
    const asistenciaBtn=$("mesaHistorialVerAsistenciaReunion");if(asistenciaBtn){asistenciaBtn.textContent="Ver asistencia de esta reunión";asistenciaBtn.setAttribute("aria-expanded","false");}
    $("mesaHistorialDetalleTitulo").textContent=r.titulo||"Detalle de reunión";
    $("mesaHistorialDetalleMeta").textContent=`${r.codigo||"—"} · ${fmtFecha(r.cerrada_en||r.creada_en)}`;
    ["mesaHistorialKpis","mesaHistorialExposiciones","mesaHistorialAudios","mesaHistorialAcuerdosVotaciones"].forEach(id=>$(id)?.replaceChildren(nodo("p","mesa-historial-vacio","Cargando…")));
    mensaje("");
    try{
      const d=await consultarDetalle(r);
      const totalSocios=d.detalle.length;
      const k=$("mesaHistorialKpis");
      if(k){
        k.replaceChildren();
        [[nivelFederacion()?"Participantes registrados":"Socios considerados",totalSocios],["Exposiciones",d.exposiciones.length],["Intervenciones grabadas",d.grabaciones.filter(g=>g.tipo==="INTERVENCION").length]].forEach(([a,b])=>{
          const n=nodo("div","mesa-historial-kpi");
          n.append(nodo("span","",a),nodo("strong","",String(b)));
          k.appendChild(n);
        });
      }
      renderAsistencia(d.detalle);
      renderExposiciones(d.exposiciones);
      reunionAbierta.exposiciones=d.exposiciones;
      await renderAudios(d.grabaciones,d.turnos);
      renderAcuerdosVotaciones(d.acuerdosVotaciones);
      mensaje("");
    }catch(e){mensaje("No se pudo cargar el detalle de la reunión: "+(e.message||"error desconocido"),true);}
  }
  function renderAcuerdosVotaciones(data){
    const el=$("mesaHistorialAcuerdosVotaciones");if(!el)return;el.replaceChildren();
    const acuerdos=data?.acuerdos||[];
    const desplegable=document.createElement("details");desplegable.className="mesa-historial-acuerdos-desplegable";
    const resumen=nodo("summary","mesa-historial-acuerdos-resumen",`Mostrar acuerdos y votaciones (${acuerdos.length})`);
    desplegable.appendChild(resumen);
    const contenido=nodo("div","mesa-historial-acuerdos-contenido");
    desplegable.appendChild(contenido);el.appendChild(desplegable);
    if(!acuerdos.length){contenido.appendChild(nodo("p","mesa-historial-vacio","Esta reunión no registró acuerdos."));return;}
    const opciones=data.opciones||[],votaciones=data.votaciones||[],votos=data.votos||[];
    acuerdos.forEach(ac=>{
      const card=nodo("article","mesa-historial-acuerdo-card");
      card.appendChild(nodo("h4","",ac.titulo));
      if(ac.descripcion)card.appendChild(nodo("p","",ac.descripcion));
      const vot=votaciones.find(v=>v.acuerdo_id===ac.id);
      if(!vot){card.appendChild(nodo("p","mesa-historial-meta","Acuerdo registrado sin votación."));contenido.appendChild(card);return;}
      const estado=vot.resultado_estado||vot.estado||"—";
      card.appendChild(nodo("p","mesa-historial-meta","Estado de votación: "+(estado==="MAYORIA"?"Mayoría":estado==="EMPATE"?"Empate":estado==="ANULADA"?"Anulada":estado)));
      const res=vot.resultado||{};
      (res.opciones||[]).forEach(op=>card.appendChild(nodo("p","mesa-historial-meta",`${op.opcion}: ${op.votos} voto(s)${op.blancos_sumados?` (incluye ${op.blancos_sumados} blanco(s) sumado(s))`:""}`)));
      card.appendChild(nodo("p","mesa-historial-meta",`Votos en blanco: ${res.votos_blancos||0} · No participaron: ${res.no_participaron||0} · Tratamiento: ${vot.tratamiento_blancos==="SUMAR_MAYORIA"?"sumados a la alternativa mayoritaria":"neutros"} · Regla de anulación: ${vot.anular_si_blancos_superan?"activada":"no activada"}`));
      if(!data.detalleDisponible){card.appendChild(nodo("p","mesa-historial-meta","El detalle individual se habilita una vez cerrada la reunión."));contenido.appendChild(card);return;}
      const optionMap=new Map(opciones.filter(o=>o.acuerdo_id===ac.id).map(o=>[o.id,o.etiqueta]));
      const ballots=votos.filter(v=>v.votacion_id===vot.id);
      const details=document.createElement("details");details.className="mesa-historial-votos-individuales";
      details.appendChild(nodo("summary","",`Detalle individual de votación (${ballots.length})`));
      if(!ballots.length)details.appendChild(nodo("p","mesa-historial-meta","No hay votos individuales disponibles."));
      else{
        const ul=document.createElement("ul");
        ballots.forEach(v=>ul.appendChild(nodo("li","",`${v.nombre_participante||"Participante"}: ${v.tipo_voto==="BLANCO"?"VOTO EN BLANCO":(optionMap.get(v.opcion_id)||"Opción no identificada")}`)));
        details.appendChild(ul);
      }
      card.appendChild(details);contenido.appendChild(card);
    });
  }

  function renderAsistencia(rows){
    const el=$("mesaHistorialAsistencia");if(!el)return;el.replaceChildren();if(!rows.length){el.appendChild(nodo("p","mesa-historial-vacio","No hay datos de socios para esta reunión."));return;}
    const asistentes=rows.filter(x=>x.asistio),ausentes=rows.filter(x=>!x.asistio);
    const resumen=nodo("p","mesa-historial-resumen",`Asistentes: ${asistentes.length} · Inasistentes: ${ausentes.length} · Total: ${rows.length} · Asistencia: ${(asistentes.length/rows.length*100).toFixed(1)}%`);el.appendChild(resumen);
    [["Asistentes",asistentes],["Inasistentes",ausentes]].forEach(([titulo,lista])=>{const details=document.createElement("details");details.className="mesa-historial-lista-socios";const summary=nodo("summary","",`${titulo} (${lista.length})`);details.appendChild(summary);const ul=document.createElement("ul");lista.sort((a,b)=>safe(a.socio_nombre||a.nombre).localeCompare(safe(b.socio_nombre||b.nombre),"es"));lista.forEach(x=>ul.appendChild(nodo("li","",x.socio_nombre||x.nombre||"Socio sin nombre")));details.appendChild(ul);el.appendChild(details);});
  }
  function renderExposiciones(rows){
    const el=$("mesaHistorialExposiciones");if(!el)return;el.replaceChildren();if(!rows.length){el.appendChild(nodo("p","mesa-historial-vacio","Sin segmentos registrados."));return;}
    const ol=nodo("ol","mesa-historial-expos-list");rows.forEach(x=>{const nombre=(x.nombre||"Orador")+(x.modalidad==="EXTERNO"?" (externo)":"")+(x.institucion?" · "+x.institucion:"");const dur=x.segundo_inicio!=null&&x.segundo_fin!=null?fmtDuracion(Math.max(0,x.segundo_fin-x.segundo_inicio)):"—";ol.appendChild(nodo("li","",`${x.tema||"Exposición"} — ${nombre} · ${dur}`));});el.appendChild(ol);
  }
  async function renderAudios(rows,turnos=[]){
    const el=$("mesaHistorialAudios");if(!el)return;
    const reproductorAnterior=el.querySelector("audio");
    if(reproductorAnterior){reproductorAnterior.pause();reproductorAnterior.removeAttribute("src");reproductorAnterior.load();}
    el.replaceChildren();
    const exposiciones=(reunionAbierta?.exposiciones||[]).slice().sort((a,b)=>Number(a.orden)-Number(b.orden));
    if(!rows.length&&!exposiciones.length){el.appendChild(nodo("p","mesa-historial-vacio","Sin grabaciones guardadas."));return;}
    const principales=rows.filter(g=>g.tipo==="EXPOSICION_PRINCIPAL").sort((a,b)=>new Date(a.creado_en||0)-new Date(b.creado_en||0));
    const intervenciones=rows.filter(g=>g.tipo==="INTERVENCION").sort((a,b)=>new Date(a.creado_en||0)-new Date(b.creado_en||0));

    // Motor de audio individual oculto: cada grabación tiene su propio botón visible.
    // Se reutiliza un único elemento HTMLAudioElement para garantizar que nunca
    // suenen dos grabaciones individuales al mismo tiempo.
    const player=document.createElement("audio");
    player.preload="metadata"; player.playsInline=true; player.hidden=true;
    player.setAttribute("controlsList","nodownload");
    el.appendChild(player);
    const duracionesVisibles=new Map();
    let solicitudCarga=0, botonActivo=null, grabacionActiva=null;
    function actualizarBotonActivo(detener=false){
      if(!botonActivo)return;
      botonActivo.textContent="▶";
      botonActivo.setAttribute("aria-label","Reproducir grabación");
      botonActivo.title="Reproducir";
      botonActivo.classList.remove("reproduciendo");
      if(detener){botonActivo=null;grabacionActiva=null;}
    }
    player.addEventListener("pause",()=>{if(botonActivo)actualizarBotonActivo(false);});
    player.addEventListener("ended",()=>actualizarBotonActivo(true));
    player.addEventListener("error",()=>{actualizarBotonActivo(true);mensaje("El navegador no pudo cargar o leer esta grabación. Comprueba el formato y vuelve a intentarlo.",true);});
    function crearBotonAudio(g,label){
      const b=nodo("button","mesa-audio-individual-boton","▶");
      b.type="button";b.title="Reproducir";b.setAttribute("aria-label","Reproducir: "+label);
      b.addEventListener("click",async()=>{
        if(grabacionActiva===String(g.id)&&!player.paused){player.pause();try{player.currentTime=0;}catch(_){}actualizarBotonActivo(true);return;}
        const miSolicitud=++solicitudCarga;
        detenerReproduccionContinua();
        player.pause();actualizarBotonActivo(true);
        player.removeAttribute("src");player.load();
        b.textContent="…";b.disabled=true;b.title="Cargando audio";
        try{
          const {data,error}=await supabaseClient.storage.from("neomec-mesa-audios").createSignedUrl(g.audio_path,3600);
          if(miSolicitud!==solicitudCarga)return;
          if(error||!data?.signedUrl)throw error||new Error("Audio no disponible");
          player.src=data.signedUrl;player.dataset.grabacionId=String(g.id);player.load();
          await player.play();
          if(miSolicitud!==solicitudCarga)return;
          botonActivo=b;grabacionActiva=String(g.id);
          b.textContent="⏹";b.title="Detener";b.setAttribute("aria-label","Detener: "+label);
          b.classList.add("reproduciendo");
        }catch(error){
          if(miSolicitud===solicitudCarga){b.textContent="▶";b.title="Reproducir";mensaje("No se pudo reproducir esta grabación. Vuelve a intentarlo.",true);}
        }finally{b.disabled=false;}
      });
      return b;
    }


    // Reproducción continua comprimida: omite intervalos entre grabaciones y
    // detecta pausas largas dentro de cada segmento. Los archivos originales
    // y los reproductores individuales no se modifican.
    const continuo=nodo("section","mesa-historial-audio mesa-historial-reproductor-continuo");
    continuo.appendChild(nodo("strong","","Reproducción continua de la reunión"));
    const controlesContinuos=nodo("div","mesa-audio-controls mesa-audio-controls-iconos");
    const iniciarContinuo=nodo("button","mesa-continuo-control mesa-continuo-play","▶"); iniciarContinuo.type="button"; iniciarContinuo.title="Preparar y reproducir la reunión"; iniciarContinuo.setAttribute("aria-label","Preparar y reproducir la reunión");
    const pausarContinuo=nodo("button","mesa-continuo-control mesa-continuo-pause","⏸"); pausarContinuo.type="button"; pausarContinuo.title="Pausar"; pausarContinuo.setAttribute("aria-label","Pausar reproducción continua"); pausarContinuo.disabled=true;
    const detenerContinuo=nodo("button","mesa-continuo-control mesa-continuo-stop","⏹"); detenerContinuo.type="button"; detenerContinuo.title="Detener y volver al inicio"; detenerContinuo.setAttribute("aria-label","Detener reproducción continua"); detenerContinuo.disabled=true;
    controlesContinuos.append(iniciarContinuo,pausarContinuo,detenerContinuo);
    const barraContinuo=document.createElement("input"); barraContinuo.type="range"; barraContinuo.min="0"; barraContinuo.max="0"; barraContinuo.step="0.1"; barraContinuo.value="0"; barraContinuo.disabled=true;
    barraContinuo.className="mesa-audio-progreso-continuo"; barraContinuo.setAttribute("aria-label","Posición de reproducción continua de la reunión");
    const estadoContinuo=nodo("p","mesa-audio-times","Prepara la reunión para escucharla sin pausas largas.");
    continuo.append(controlesContinuos,barraContinuo,estadoContinuo);
    el.appendChild(continuo);
    let colaContinua=[],indiceContinuo=0,solicitudContinua=0,contextoContinuo=null,bufferContinuo=null,fuenteContinua=null;
    let inicioContextoContinuo=0,desplazamientoContinuo=0,temporizadorProgreso=null,estaReproduciendo=false;
    let estaBuscandoContinuo=false,reproducirTrasBusqueda=false;
    const cacheUrls=new Map();
    async function urlAudio(g){
      if(cacheUrls.has(g.id))return cacheUrls.get(g.id);
      const {data,error}=await supabaseClient.storage.from("neomec-mesa-audios").createSignedUrl(g.audio_path,3600);
      if(error||!data?.signedUrl)throw error||new Error("No se pudo preparar el audio de "+(g.nombre||"la grabación"));
      cacheUrls.set(g.id,data.signedUrl);return data.signedUrl;
    }
    function formatoTiempoAudio(segundos){
      const n=Math.max(0,Math.floor(Number(segundos)||0));
      return `${Math.floor(n/60)}:${String(n%60).padStart(2,"0")}`;
    }
    function tiempoActualContinuo(){
      if(!bufferContinuo)return 0;
      return Math.min(bufferContinuo.duration,estaReproduciendo&&contextoContinuo
        ? desplazamientoContinuo+(contextoContinuo.currentTime-inicioContextoContinuo)
        : desplazamientoContinuo);
    }
    function actualizarProgresoContinuo(){
      if(!bufferContinuo)return;
      const actual=tiempoActualContinuo();
      if(!estaBuscandoContinuo)barraContinuo.value=String(actual);
      estadoContinuo.textContent=`${formatoTiempoAudio(estaBuscandoContinuo?(Number(barraContinuo.value)||0):actual)} / ${formatoTiempoAudio(bufferContinuo.duration)} · Reproducción continua`;
      if(estaReproduciendo&&actual>=bufferContinuo.duration-0.03){
        detenerFuenteContinuo();desplazamientoContinuo=bufferContinuo.duration;
        barraContinuo.value=String(desplazamientoContinuo);estaReproduciendo=false;
        pausarContinuo.disabled=true;pausarContinuo.textContent="⏸";pausarContinuo.title="Pausar";pausarContinuo.setAttribute("aria-label","Pausar reproducción continua");detenerContinuo.disabled=false;
        estadoContinuo.textContent=`Reunión terminada · ${formatoTiempoAudio(bufferContinuo.duration)}`;
      }
    }
    function detenerFuenteContinuo(){
      if(temporizadorProgreso){clearInterval(temporizadorProgreso);temporizadorProgreso=null;}
      if(fuenteContinua){try{fuenteContinua.onended=null;fuenteContinua.stop();}catch(_){}try{fuenteContinua.disconnect();}catch(_){}fuenteContinua=null;}
      estaReproduciendo=false;
    }
    function iniciarDesdeContinuo(segundo){
      if(!bufferContinuo||!contextoContinuo)return;
      detenerFuenteContinuo();
      desplazamientoContinuo=Math.max(0,Math.min(Number(segundo)||0,bufferContinuo.duration));
      if(desplazamientoContinuo>=bufferContinuo.duration){actualizarProgresoContinuo();return;}
      fuenteContinua=contextoContinuo.createBufferSource();fuenteContinua.buffer=bufferContinuo;fuenteContinua.connect(contextoContinuo.destination);
      inicioContextoContinuo=contextoContinuo.currentTime;estaReproduciendo=true;
      fuenteContinua.onended=()=>{if(estaReproduciendo&&tiempoActualContinuo()>=bufferContinuo.duration-0.05)actualizarProgresoContinuo();};
      fuenteContinua.start(0,desplazamientoContinuo);
      pausarContinuo.disabled=false;pausarContinuo.textContent="⏸";pausarContinuo.title="Pausar";pausarContinuo.setAttribute("aria-label","Pausar reproducción continua");detenerContinuo.disabled=false;
      temporizadorProgreso=setInterval(actualizarProgresoContinuo,120);actualizarProgresoContinuo();
    }
    function detenerReproduccionContinua(){
      solicitudContinua++;detenerFuenteContinuo();bufferContinuo=null;colaContinua=[];indiceContinuo=0;desplazamientoContinuo=0;estaBuscandoContinuo=false;reproducirTrasBusqueda=false;
      barraContinuo.value="0";barraContinuo.max="0";barraContinuo.disabled=true;
      pausarContinuo.disabled=true;pausarContinuo.textContent="⏸";pausarContinuo.title="Pausar";pausarContinuo.setAttribute("aria-label","Pausar reproducción continua");detenerContinuo.disabled=true;iniciarContinuo.disabled=false;
      estadoContinuo.textContent="Reproducción detenida.";
    }
    continuo.__detenerContinuo=detenerReproduccionContinua;

    // Valores configurables de la reproducción continua.
    const UMBRAL_PAUSA_LARGA_MS=7000; // Solo las pausas mayores a 7 segundos se reducen.
    const DURACION_PAUSA_DENTRO_GRABACION_SEGUNDOS=5; // Duración que se conserva de esas pausas.
    const SEPARACION_ENTRE_GRABACIONES_SEGUNDOS=2; // Cambia este valor para ajustar la separación entre audios.

    function detectarTramosConAudio(audioBuffer){
      const sr=audioBuffer.sampleRate,ventana=Math.max(1,Math.floor(sr*0.10)),total=audioBuffer.length;
      const canales=Array.from({length:audioBuffer.numberOfChannels},(_,i)=>audioBuffer.getChannelData(i));
      const activos=[];
      for(let inicio=0;inicio<total;inicio+=ventana){
        const fin=Math.min(total,inicio+ventana);let suma=0,muestras=0;
        for(const canal of canales){for(let j=inicio;j<fin;j+=4){const v=canal[j];suma+=v*v;muestras++;}}
        const rms=muestras?Math.sqrt(suma/muestras):0;
        activos.push(rms>=0.010);
      }
      // Las pausas mayores al umbral se reducen; las de 7 segundos o menos se conservan.
      const tramos=[];let inicioActivo=null,ultimoActivo=-1;
      for(let i=0;i<activos.length;i++){
        if(activos[i]){if(inicioActivo===null)inicioActivo=i;ultimoActivo=i;}
        else if(inicioActivo!==null&&(i-ultimoActivo)*(ventana/sr*1000)>UMBRAL_PAUSA_LARGA_MS){
          const a=Math.max(0,inicioActivo*ventana-Math.floor(sr*0.16));
          const b=Math.min(total,(ultimoActivo+1)*ventana+Math.floor(sr*0.16));
          if(b>a)tramos.push([a,b]);inicioActivo=null;ultimoActivo=-1;
        }
      }
      if(inicioActivo!==null){const a=Math.max(0,inicioActivo*ventana-Math.floor(sr*0.16));const b=Math.min(total,(ultimoActivo+1)*ventana+Math.floor(sr*0.16));if(b>a)tramos.push([a,b]);}
      if(!tramos.length&&total)tramos.push([0,total]);
      // Une segmentos separados por menos de 350 ms para evitar cortes artificiales.
      const unidos=[];for(const tramo of tramos){const ultimo=unidos[unidos.length-1];if(ultimo&&tramo[0]-ultimo[1]<sr*0.35)ultimo[1]=tramo[1];else unidos.push(tramo.slice());}
      return unidos;
    }
    async function prepararColaContinua(){
      const cola=[];let noSincronizados=0;
      const exposicionesOrdenadas=exposiciones.slice().sort((a,b)=>Number(a.orden)-Number(b.orden));
      let ultimoFinReunion=NaN;
      for(const e of exposicionesOrdenadas){
        const inicioExposicion=Date.parse(e.inicio_en||""),finExposicion=Date.parse(e.fin_en||"");
        if(!Number.isFinite(inicioExposicion)){noSincronizados++;continue;}
        const principal=principales.find(g=>g.exposicion_id===e.id);
        if(!principal){if(Number.isFinite(finExposicion))ultimoFinReunion=finExposicion;continue;}
        const duracionPrincipal=Math.max(0,Number(principal.duracion_segundos)||0),urlPrincipal=await urlAudio(principal);
        const turnosExposicion=turnos.filter(t=>{const concedido=Date.parse(t.concedido_en||"");return Number.isFinite(concedido)&&concedido>=inicioExposicion&&(!Number.isFinite(finExposicion)||concedido<=finExposicion);}).sort((a,b)=>Date.parse(a.concedido_en)-Date.parse(b.concedido_en));
        let pausaAcumuladaMs=0,cursorAudio=0;
        for(const t of turnosExposicion){
          const concedido=Date.parse(t.concedido_en||""),finalizado=Date.parse(t.finalizado_en||"");
          if(!Number.isFinite(finalizado)||finalizado<concedido){noSincronizados++;continue;}
          const intervencion=intervenciones.find(g=>g.turno_id===t.id&&g.exposicion_id===e.id);
          const registrada=t.segundo_exposicion_inicio!=null?Number(t.segundo_exposicion_inicio):(intervencion&&intervencion.segundo_en_exposicion!=null?Number(intervencion.segundo_en_exposicion):null);
          const calculada=(concedido-inicioExposicion-pausaAcumuladaMs)/1000;
          const posicion=Math.max(cursorAudio,Math.min(duracionPrincipal,Number.isFinite(registrada)?registrada:calculada));
          if(posicion>cursorAudio+0.03)cola.push({tipo:"audio",url:urlPrincipal,inicio:cursorAudio,fin:posicion,etiqueta:`Exposición · ${e.tema||e.nombre||"Orador principal"}`});
          if(intervencion&&t.grabacion_inicio_en&&t.grabacion_fin_en){
            const ia=Date.parse(t.grabacion_inicio_en),fa=Date.parse(t.grabacion_fin_en);
            if(Number.isFinite(ia)&&Number.isFinite(fa)&&fa>=ia)cola.push({tipo:"audio",url:await urlAudio(intervencion),inicio:0,fin:Number(intervencion.duracion_segundos)||Math.max(0,(fa-ia)/1000),etiqueta:`Intervención · ${intervencion.nombre||t.nombre||"Participante"}`});
            else noSincronizados++;
          }else noSincronizados++;
          cursorAudio=posicion;pausaAcumuladaMs+=finalizado-concedido;
        }
        if(duracionPrincipal>cursorAudio+0.03)cola.push({tipo:"audio",url:urlPrincipal,inicio:cursorAudio,fin:duracionPrincipal,etiqueta:`Exposición · ${e.tema||e.nombre||"Orador principal"}`});
        if(Number.isFinite(finExposicion))ultimoFinReunion=finExposicion;
        else ultimoFinReunion=inicioExposicion+(duracionPrincipal+pausaAcumuladaMs/1000)*1000;
      }
      return {cola,noSincronizados};
    }
    async function construirAudioContinuo(items,idSolicitud){
      const AudioContextClase=window.AudioContext||window.webkitAudioContext;
      if(!AudioContextClase)throw new Error("Este navegador no permite procesar el audio continuo.");
      if(!contextoContinuo)contextoContinuo=new AudioContextClase();
      await contextoContinuo.resume();
      const fragmentos=[];let framesTotales=0;const sr=contextoContinuo.sampleRate,canalesSalida=2;
      for(let indiceItem=0;indiceItem<items.length;indiceItem++){
        const item=items[indiceItem];
        if(idSolicitud!==solicitudContinua)return null;
        const respuesta=await fetch(item.url);if(!respuesta.ok)throw new Error("No se pudo descargar temporalmente una grabación.");
        const datos=await respuesta.arrayBuffer();const decodificado=await contextoContinuo.decodeAudioData(datos);
        const desde=Math.max(0,Math.floor(item.inicio*sr)),hasta=Math.min(decodificado.length,Math.ceil(item.fin*sr));
        if(hasta<=desde)continue;
        const recortado=contextoContinuo.createBuffer(canalesSalida,hasta-desde,sr);
        for(let c=0;c<canalesSalida;c++)recortado.copyToChannel(decodificado.getChannelData(Math.min(c,decodificado.numberOfChannels-1)).subarray(desde,hasta),c);
        const tramos=detectarTramosConAudio(recortado);
        for(const [a,b] of tramos){const longitud=b-a;if(longitud<=0)continue;fragmentos.push({buffer:recortado,inicio:a,longitud,grupoAudio:indiceItem});framesTotales+=longitud;}
      }
      if(!fragmentos.length)return null;
      const pausaDentroAudio=Math.floor(sr*DURACION_PAUSA_DENTRO_GRABACION_SEGUNDOS),pausaEntreAudios=Math.floor(sr*SEPARACION_ENTRE_GRABACIONES_SEGUNDOS);
      let silenciosTotales=0;
      for(let i=0;i<fragmentos.length-1;i++)silenciosTotales+=fragmentos[i].grupoAudio===fragmentos[i+1].grupoAudio?pausaDentroAudio:pausaEntreAudios;
      const total=framesTotales+silenciosTotales;
      const combinado=contextoContinuo.createBuffer(canalesSalida,total,sr);let cursor=0;
      for(let i=0;i<fragmentos.length;i++){
        const f=fragmentos[i];
        for(let c=0;c<canalesSalida;c++)combinado.getChannelData(c).set(f.buffer.getChannelData(c).subarray(f.inicio,f.inicio+f.longitud),cursor);
        cursor+=f.longitud;
        if(i<fragmentos.length-1)cursor+=f.grupoAudio===fragmentos[i+1].grupoAudio?pausaDentroAudio:pausaEntreAudios;
      }
      return combinado;
    }
    iniciarContinuo.addEventListener("click",async()=>{
      player.pause();actualizarBotonActivo(true);++solicitudCarga;detenerReproduccionContinua();
      iniciarContinuo.disabled=true;estadoContinuo.textContent="Preparando los audios y eliminando silencios…";
      const idSolicitud=solicitudContinua;
      try{
        const preparado=await prepararColaContinua();if(idSolicitud!==solicitudContinua)return;
        colaContinua=preparado.cola;indiceContinuo=0;
        if(!colaContinua.length){estadoContinuo.textContent="No hay suficientes marcas temporales para reconstruir esta reunión. Los audios individuales siguen disponibles abajo.";iniciarContinuo.disabled=false;return;}
        bufferContinuo=await construirAudioContinuo(colaContinua,idSolicitud);if(idSolicitud!==solicitudContinua)return;
        if(!bufferContinuo){estadoContinuo.textContent="No se encontraron segmentos de audio reproducibles.";iniciarContinuo.disabled=false;return;}
        barraContinuo.max=String(bufferContinuo.duration);barraContinuo.value="0";barraContinuo.disabled=false;
        iniciarContinuo.disabled=false;detenerContinuo.disabled=false;
        estadoContinuo.textContent=preparado.noSincronizados
          ? `Audio preparado; ${preparado.noSincronizados} tramo(s) sin sincronización se omitieron. Iniciando…`
          : "Audio preparado sin silencios largos. Iniciando…";
        iniciarDesdeContinuo(0);
      }catch(error){if(idSolicitud===solicitudContinua){estadoContinuo.textContent="No se pudo preparar la reproducción continua: "+(error.message||"error desconocido");iniciarContinuo.disabled=false;}}
    });
    pausarContinuo.addEventListener("click",()=>{
      if(!bufferContinuo)return;
      if(estaReproduciendo){
        desplazamientoContinuo=tiempoActualContinuo();detenerFuenteContinuo();
        pausarContinuo.textContent="▶";pausarContinuo.title="Continuar";pausarContinuo.setAttribute("aria-label","Continuar reproducción continua");
        pausarContinuo.disabled=false;actualizarProgresoContinuo();
      }else iniciarDesdeContinuo(desplazamientoContinuo);
    });
    detenerContinuo.addEventListener("click",()=>{
      detenerFuenteContinuo();estaBuscandoContinuo=false;reproducirTrasBusqueda=false;desplazamientoContinuo=0;barraContinuo.value="0";
      pausarContinuo.disabled=true;pausarContinuo.textContent="⏸";pausarContinuo.title="Pausar";pausarContinuo.setAttribute("aria-label","Pausar reproducción continua");
      detenerContinuo.disabled=true;estadoContinuo.textContent=`0:00 / ${formatoTiempoAudio(bufferContinuo?.duration||0)} · Reproducción detenida`;
    });
    barraContinuo.addEventListener("input",()=>{
      if(!bufferContinuo)return;
      if(!estaBuscandoContinuo){estaBuscandoContinuo=true;reproducirTrasBusqueda=estaReproduciendo;}
      const destino=Number(barraContinuo.value)||0;
      estadoContinuo.textContent=`${formatoTiempoAudio(destino)} / ${formatoTiempoAudio(bufferContinuo.duration)} · Suelta para saltar a este punto`;
    });
    barraContinuo.addEventListener("change",()=>{
      if(!bufferContinuo)return;
      const destino=Number(barraContinuo.value)||0;
      const reanudar=estaBuscandoContinuo?reproducirTrasBusqueda:estaReproduciendo;
      estaBuscandoContinuo=false;reproducirTrasBusqueda=false;
      if(reanudar)iniciarDesdeContinuo(destino);
      else{desplazamientoContinuo=destino;actualizarProgresoContinuo();}
    });


    function agregarGrupo(parent,titulo,audios,clase){
      if(!audios.length)return;
      const card=nodo("article","mesa-historial-audio");card.appendChild(nodo("strong","",titulo));
      const ol=nodo("ol","mesa-historial-intervenciones");
      audios.forEach((g,i)=>{
        const li=nodo("li","mesa-historial-intervencion");
        const detalle=exposiciones.find(e=>e.id===g.exposicion_id)||null;
        const prefijo=clase==="exposicion"?(detalle?.orden?`#${detalle.orden} · `:`#${i+1} · `):`#${i+1} · `;
        let partes=[];
        if(clase==="exposicion"){
          const titulo=detalle?.tema||g.nombre||"Exposición sin título";
          const expositor=detalle?.nombre||"Expositor no registrado";
          partes=[prefijo+"Exposición: "+titulo,"Expositor: "+expositor];
          if(detalle?.institucion)partes.push("Institución: "+detalle.institucion);
        }else{
          partes=[prefijo+"Intervención: "+(g.nombre||"Participante no identificado")];
          if(detalle?.tema)partes.push("Tema: "+detalle.tema);
        }
        partes.push("Duración: "+fmtDuracion(g.duracion_segundos));
        const etiqueta=partes.join(" · ");
        const texto=nodo("span","mesa-historial-audio-etiqueta",etiqueta);
        // Este texto se había creado, pero no se incorporaba a la fila: por eso
        // la grabación parecía un botón vacío y no mostraba nombres.
        li.appendChild(texto);
        li.appendChild(crearBotonAudio(g,etiqueta));
        duracionesVisibles.set(String(g.id),texto);
        ol.appendChild(li);
      });
      card.appendChild(ol);parent.appendChild(card);
    }
    const idsExposiciones=new Set(exposiciones.map(e=>e.id));
    const ordenadas=exposiciones.slice().sort((a,b)=>Number(a.orden)-Number(b.orden));
    const columnasAudios=nodo("div","mesa-historial-listas-grid");
    const exposicionesDetails=document.createElement("details");
    exposicionesDetails.className="mesa-historial-audios-details";
    exposicionesDetails.appendChild(nodo("summary","",`Exposiciones del orador (${exposiciones.length})`));
    const listaExposiciones=nodo("section","mesa-historial-audio mesa-historial-audios-lista");
    ordenadas.forEach((e,i)=>{
      const card=nodo("article","mesa-historial-audio mesa-historial-exposicion-grupo");
      const principal=principales.find(g=>g.exposicion_id===e.id);
      const encabezado=`#${e.orden||i+1} · Exposición: ${e.tema||e.nombre||"Exposición sin título"} · Expositor: ${e.nombre||"No informado"} · Duración: ${fmtDuracion(principal?.duracion_segundos ?? (e.segundo_inicio!=null&&e.segundo_fin!=null?Math.max(0,e.segundo_fin-e.segundo_inicio):0))}`;
      if(principal){
        const li=nodo("div","mesa-historial-intervencion");
        const etiqueta=nodo("span","mesa-historial-audio-etiqueta mesa-historial-exposicion-titulo",encabezado);
        li.appendChild(etiqueta);
        li.appendChild(crearBotonAudio(principal,encabezado));
        duracionesVisibles.set(String(principal.id),etiqueta);
        card.appendChild(li);
      } else card.appendChild(nodo("strong","mesa-historial-exposicion-titulo",encabezado));
      listaExposiciones.appendChild(card);
    });
    if(!ordenadas.length)listaExposiciones.appendChild(nodo("p","mesa-historial-vacio","No hay exposiciones registradas."));
    exposicionesDetails.appendChild(listaExposiciones);
    columnasAudios.appendChild(exposicionesDetails);

    const sinVinculo=intervenciones.filter(g=>!g.exposicion_id||!idsExposiciones.has(g.exposicion_id));
    const intervencionesDetails=document.createElement("details");
    intervencionesDetails.className="mesa-historial-audios-details";
    intervencionesDetails.appendChild(nodo("summary","",`Intervenciones (${intervenciones.length})`));
    const listaIntervenciones=nodo("section","mesa-historial-audio mesa-historial-audios-lista");
    ordenadas.forEach((e,i)=>{
      const vinculadas=intervenciones.filter(g=>g.exposicion_id===e.id);
      if(!vinculadas.length)return;
      const grupo=nodo("article","mesa-historial-audio mesa-historial-exposicion-grupo");
      grupo.appendChild(nodo("strong","",`Exposición #${e.orden||i+1} · ${e.tema||e.nombre||"Sin título"} (${vinculadas.length})`));
      const ol=nodo("ol","mesa-historial-intervenciones");
      vinculadas.forEach((g,j)=>{
        const li=nodo("li","mesa-historial-intervencion");
        const etiqueta=nodo("span","mesa-historial-audio-etiqueta",`#${j+1} · Intervención: ${g.nombre||"Participante no identificado"} · Tema: ${e.tema||"—"} · Duración: ${fmtDuracion(g.duracion_segundos)}`);
        li.appendChild(etiqueta);
        li.appendChild(crearBotonAudio(g,etiqueta.textContent));
        duracionesVisibles.set(String(g.id),etiqueta);
        ol.appendChild(li);
      });
      grupo.appendChild(ol);listaIntervenciones.appendChild(grupo);
    });
    if(sinVinculo.length)agregarGrupo(listaIntervenciones,`Intervenciones generales o sin exposición asociada (${sinVinculo.length})`,sinVinculo,"intervencion");
    if(!intervenciones.length)listaIntervenciones.appendChild(nodo("p","mesa-historial-vacio","No hay intervenciones grabadas."));
    intervencionesDetails.appendChild(listaIntervenciones);
    columnasAudios.appendChild(intervencionesDetails);
    columnasAudios.classList.add("mesa-historial-listas-individuales");
    const destinoIndividuales=$("mesaHistorialAudiosIndividuales")||el;
    destinoIndividuales.replaceChildren(columnasAudios);
  }
  function abrirVistaParticipacion(rows,titulo,meta,desdeDetalle=false){
    vistaParticipacion=true;
    if(!desdeDetalle){
      const destino=document.querySelector("#mesaHistorialVistaGeneral .mesa-historial-general-columna-estadisticas");
      if(destino)destino.appendChild($("mesaHistorialParticipacionVista"));
      $("mesaHistorialParticipacionVista")?.classList.remove("hidden");
      const boton=$("mesaHistorialAbrirParticipacion");
      if(boton){boton.textContent="Ocultar participación";boton.setAttribute("aria-expanded","true");}
    }else{
      const shell=document.querySelector("#mesaAsistenciaCard .mesa-historial-shell");
      if(shell)shell.appendChild($("mesaHistorialParticipacionVista"));
      $("mesaHistorialVistaGeneral")?.classList.add("hidden");
      $("mesaHistorialDetalle")?.classList.add("hidden");
      $("mesaHistorialParticipacionVista")?.classList.remove("hidden");
    }
    $("mesaHistorialParticipacionTitulo").textContent=titulo;
    $("mesaHistorialParticipacionMeta").textContent=meta;
    renderTablaParticipacion($("mesaHistorialRankingSocios"),rows,nivelFederacion()?"participantes":"socios");
    const back=$("mesaHistorialCerrarParticipacion"); if(back){back.dataset.desdeDetalle=desdeDetalle?"si":"no";back.classList.toggle("hidden",!desdeDetalle);}
  }
  document.addEventListener("DOMContentLoaded",()=>{
    $("mesaHistorialAbrirParticipacion")?.addEventListener("click",()=>{
      if(!$("mesaHistorialParticipacionVista")?.classList.contains("hidden")){
        $("mesaHistorialParticipacionVista")?.classList.add("hidden");
        const boton=$("mesaHistorialAbrirParticipacion");if(boton){boton.textContent=nivelFederacion()?"Ver participación registrada":"Ver participación de socios";boton.setAttribute("aria-expanded","false");}
        vistaParticipacion=false;return;
      }
      abrirVistaParticipacion(window.neomecParticipacionGlobal||[],nivelFederacion()?"Participación federativa":"Participación de socios",nivelFederacion()?"Participación registrada en las reuniones de esta Federación.":"Asistencia acumulada en reuniones registradas.");
    });
    $("mesaHistorialCerrarParticipacion")?.addEventListener("click",()=>{
      const desdeDetalle=$("mesaHistorialCerrarParticipacion")?.dataset.desdeDetalle==="si";
      $("mesaHistorialParticipacionVista")?.classList.add("hidden");
      if(desdeDetalle)$("mesaHistorialDetalle")?.classList.remove("hidden");
      else {
        $("mesaHistorialVistaGeneral")?.classList.remove("hidden");
        const boton=$("mesaHistorialAbrirParticipacion");if(boton){boton.textContent=nivelFederacion()?"Ver participación registrada":"Ver participación de socios";boton.setAttribute("aria-expanded","false");}
      }
      vistaParticipacion=false;
    });
    $("mesaHistorialVerAsistenciaReunion")?.addEventListener("click",()=>{
      const panel=$("mesaHistorialAsistencia"),boton=$("mesaHistorialVerAsistenciaReunion");
      if(!panel||!boton)return;
      const mostrar=panel.classList.contains("hidden");
      panel.classList.toggle("hidden",!mostrar);
      boton.textContent=mostrar?"Ocultar asistencia de esta reunión":"Ver asistencia de esta reunión";
      boton.setAttribute("aria-expanded",mostrar?"true":"false");
    });
    $("mesaHistorialFiltroTipo")?.addEventListener("change",e=>{filtroTipoReunion=e.target.value||"TODAS";renderReuniones();renderEstadisticasGlobales();});
    $("mesaHistorialCerrarDetalle")?.addEventListener("click",()=>{
      detenerAudio();reunionAbierta=null;
      $("mesaHistorialDetalle")?.classList.add("hidden");
      $("mesaHistorialGeneralLayout")?.classList.remove("mesa-detalle-abierto");
      $("mesaHistorialVistaGeneral")?.classList.remove("hidden");
      $("mesaHistorialLista")?.classList.remove("hidden");
    });
    $("mesaHistorialVolver")?.addEventListener("click",()=>{
      $("mesaHistorialGeneralLayout")?.classList.remove("mesa-detalle-abierto");
      prepararVistaInicial();
      $("mesaHistorialFiltroTipo").value="TODAS";filtroTipoReunion="TODAS";renderReuniones();mensaje("");
      cargarReuniones({silencioso:true});
    });
  });
})();
