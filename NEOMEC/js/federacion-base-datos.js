/* Base de datos de sindicatos en contexto Federación. Configuración aditiva y análisis de solo lectura. */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const state = { fields: [], records: [], federacionId: null, dirty: false, result: null };
  const BASE_KEYS = new Set(["nombre","rsu","fecha_afiliacion","total_socios","total_dirigentes","total_desvinculados"]);
  const escapeHtml = value => String(value == null ? "" : value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const norm = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g,"_").replace(/^_|_$/g,"");
  function context() { const c = window.NEOMEC && window.NEOMEC.contextoActivo; return c && c.tipo === "FEDERACION" && c.entidadId && typeof window.puedeAdministrarCentroFederacion === "function" && window.puedeAdministrarCentroFederacion(c.cargo) ? c : null; }
  function setStatus(id, message, error=false) {
    const node=$(id);
    if(node){node.textContent=message;node.classList.toggle("is-error",!!error);}
    // El estado principal permanece visible incluso antes de entrar a configurar.
    if(id==="federacionBaseConfigStatus"){
      const main=$("federacionBaseDatosStatus");
      if(main){main.textContent=message;main.classList.toggle("is-error",!!error);}
    }
  }
  function setView(view) {
    const ids={options:"federacionBaseDatosPanel",config:"federacionBaseConfigPanel",pivot:"federacionBasePivotPanel"};
    Object.entries(ids).forEach(([key,id])=>$(id)?.classList.toggle("hidden",key!==view));
    $("federacionSociosStartOptions")?.classList.toggle("hidden",view!=="none");
    $("federacionSindicatosListPanel")?.classList.add("hidden");
    $("federacionSindicatoAffiliationPanel")?.classList.add("hidden");
  }
  function toField(row) { return {key:String(row.campo_key),label:String(row.etiqueta||row.campo_key),type:row.tipo||"text",visible:row.visible!==false,custom:row.es_personalizado===true,active:row.activo!==false,order:Number(row.orden)||0}; }
  async function loadData() {
    const c=context(); if(!c){setStatus("federacionBaseConfigStatus","Acceso reservado a directores vigentes de la Federación.",true);return false;}
    state.federacionId=c.entidadId;
    setStatus("federacionBaseConfigStatus","Consultando la base de datos federativa…");
    try {
      const {data,error}=await window.NEOMEC_SUPABASE.rpc("neomec_federacion_base_sindicatos_listar",{p_federacion_id:c.entidadId});
      if(error)throw error;
      state.fields=(Array.isArray(data?.campos)?data.campos:[]).map(toField);
      state.records=(Array.isArray(data?.listado)?data.listado:[]).map(row=>({...row,...(row.datos_personalizados||{})}));
      setStatus("federacionBaseConfigStatus",`${state.records.length} sindicato(s) y ${state.fields.length} campo(s) disponibles. La configuración no elimina los datos originales.`);
      return true;
    } catch(e) { setStatus("federacionBaseConfigStatus","No se pudo consultar la base federativa: "+(e.message||e),true);return false; }
  }
  function renderConfig() {
    const box=$("federacionBaseConfigFields"); if(!box)return;box.replaceChildren();
    state.fields.sort((a,b)=>a.order-b.order||a.label.localeCompare(b.label,"es-CL"));
    state.fields.forEach(field=>{
      const row=document.createElement("div");row.className="federacion-base-config-row";row.dataset.key=field.key;
      const label=document.createElement("label");label.textContent="Nombre del campo";
      const name=document.createElement("input");name.type="text";name.maxLength=100;name.value=field.label;name.disabled=!field.custom&&BASE_KEYS.has(field.key);name.addEventListener("input",()=>{field.label=name.value;state.dirty=true;});label.append(name);
      const type=document.createElement("span");type.className="federacion-base-field-type";type.textContent=field.custom?`Campo nuevo · ${field.type}`:"Campo institucional";
      const visible=document.createElement("label");visible.className="federacion-base-visible";
      const check=document.createElement("input");check.type="checkbox";check.checked=field.key==="nombre"?true:field.visible;check.disabled=field.key==="nombre";if(field.key==="nombre")field.visible=true;check.addEventListener("change",()=>{field.visible=check.checked;state.dirty=true;});visible.append(check,document.createTextNode(field.key==="nombre"?" Identificador principal (siempre visible)":" Mostrar en la ficha/base"));
      row.append(label,type,visible);box.append(row);
    });
  }
  function renderCustomValues() {
    const host=$("federacionBaseCustomValues");if(!host)return;host.replaceChildren();
    const custom=state.fields.filter(f=>f.custom&&f.active);
    if(!custom.length||!state.records.length){host.textContent=custom.length?"No hay sindicatos afiliados para completar.":"Agrega campos personalizados para registrar nuevos antecedentes.";return;}
    state.records.forEach(record=>{
      const card=document.createElement("article");card.className="federacion-base-value-card";
      const title=document.createElement("strong");title.textContent=record.nombre||"Sindicato";card.append(title);
      custom.forEach(field=>{
        const label=document.createElement("label");label.textContent=field.label;
        const input=document.createElement("input");input.type=field.type==="number"?"number":field.type==="date"?"date":field.type==="boolean"?"checkbox":"text";
        if(input.type==="checkbox")input.checked=record[field.key]===true||record[field.key]==="true";else input.value=record[field.key]??"";
        input.dataset.field=field.key;input.addEventListener("change",()=>{record[field.key]=input.type==="checkbox"?input.checked:input.value;});
        label.append(input);card.append(label);
      });
      const save=document.createElement("button");save.type="button";save.className="secondary-button";save.textContent="Guardar valores";
      save.addEventListener("click",()=>saveRecordValues(record,save));card.append(save);host.append(card);
    });
  }
  async function saveRecordValues(record,button) {
    const c=context();if(!c)return;const custom=state.fields.filter(f=>f.custom&&f.active);const data={};custom.forEach(f=>{const v=record[f.key];data[f.key]=v===undefined||v===""?null:v;});
    button.disabled=true;try{const {data:result,error}=await window.NEOMEC_SUPABASE.rpc("neomec_federacion_base_sindicatos_guardar_datos",{p_federacion_id:c.entidadId,p_sindicato_id:record.id,p_datos:data});if(error)throw error;if(!result?.ok)throw new Error("Supabase no confirmó el guardado.");setStatus("federacionBaseConfigStatus","Valores personalizados guardados para "+record.nombre+".");}catch(e){setStatus("federacionBaseConfigStatus","No se pudieron guardar los valores: "+(e.message||e),true);}finally{button.disabled=false;}
  }
  async function openConfig(){setView("config");if(await loadData()){renderConfig();renderCustomValues();}}
  async function saveConfig(){
    const c=context();if(!c)return;
    const labels=state.fields.map(f=>norm(f.label));if(state.fields.some(f=>!f.label.trim())||new Set(labels).size!==labels.length){setStatus("federacionBaseConfigStatus","Cada campo debe tener un nombre y no puede repetirse.",true);return;}
    const button=$("federacionBaseSaveConfig");button.disabled=true;
    try{const payload=state.fields.map((f,i)=>({campo_key:f.key,etiqueta:f.label.trim(),tipo:f.type,visible:f.visible,es_personalizado:f.custom,orden:i}));const {data,error}=await window.NEOMEC_SUPABASE.rpc("neomec_federacion_base_sindicatos_guardar_config",{p_federacion_id:c.entidadId,p_campos:payload});if(error)throw error;if(!data?.ok)throw new Error("Supabase no confirmó la configuración.");state.dirty=false;await loadData();renderConfig();renderCustomValues();setStatus("federacionBaseConfigStatus",`Configuración guardada. ${data.campos_guardados} campo(s) actualizados. Los valores anteriores se conservaron.`);}catch(e){setStatus("federacionBaseConfigStatus","No se pudo guardar la configuración: "+(e.message||e),true);}finally{button.disabled=false;}
  }
  function addField(){const name=window.prompt("Nombre del nuevo campo:");if(!name||!name.trim())return;const label=name.trim();if(state.fields.some(f=>norm(f.label)===norm(label))){window.alert("Ya existe un campo con ese nombre.");return;}let key=norm(label)||"campo_nuevo",n=2;while(state.fields.some(f=>f.key===key))key=`${norm(label)}_${n++}`;const type=window.prompt("Tipo de dato: texto, numero, fecha o si_no","texto")||"texto";const map={texto:"text",numero:"number",fecha:"date",si_no:"boolean"};state.fields.push({key,label,type:map[norm(type)]||"text",visible:true,custom:true,active:true,order:state.fields.length+1});state.dirty=true;renderConfig();renderCustomValues();}
  function fillSelect(id,fields){const select=$(id);if(!select)return;select.replaceChildren();fields.forEach(f=>{const option=new Option(f.label,f.key);select.add(option);});}
  async function openPivot(){
    setView("pivot");
    const c=context();
    if(!c){setStatus("federacionPivotStatus","Acceso reservado a directores vigentes de la Federación.",true);return;}
    const engine=window.NEOMEC_PIVOT_ENGINE;
    if(!engine?.buildFieldCatalog||!engine?.computePivot){setStatus("federacionPivotStatus","No está disponible el motor de tablas dinámicas.",true);return;}
    setStatus("federacionPivotStatus","Consultando los socios activos de todos los sindicatos afiliados…");
    try{
      const {data,error}=await window.NEOMEC_SUPABASE.rpc("neomec_federacion_base_socios_listar",{p_federacion_id:c.entidadId});
      if(error)throw error;
      const payload=data||{};
      state.records=Array.isArray(payload.listado)?payload.listado:[];
      state.fields=engine.buildFieldCatalog(Array.isArray(payload.campos)?payload.campos:[],state.records);
      state.result=null;
      const fields=state.fields.map(f=>({...f,dimension:true}));
      ["federacionPivotRows","federacionPivotColumns","federacionPivotFilters"].forEach(id=>fillSelect(id,fields));
      fillSelect("federacionPivotValueField",fields.filter(f=>f.type==="number"));
      ["federacionPivotRows","federacionPivotColumns","federacionPivotFilters"].forEach(id=>{const el=$(id);if(el)Array.from(el.options).forEach(o=>o.selected=false);});
      const resultHost=$("federacionPivotResult");if(resultHost)resultHost.textContent=state.records.length?"Selecciona los campos que deseas cruzar.":"No hay socios activos registrados en los sindicatos afiliados a esta Federación.";
      $("federacionPivotExport").disabled=true;
      setStatus("federacionPivotStatus",`${Number(payload.total_socios)||state.records.length} socios activos de ${Number(payload.total_sindicatos)||0} sindicatos afiliados. ${fields.length} campos analíticos disponibles. Consulta de solo lectura.`);
    }catch(e){state.records=[];state.fields=[];state.result=null;setStatus("federacionPivotStatus","No fue posible consultar la base agregada de socios: "+(e.message||e),true);const host=$("federacionPivotResult");if(host)host.textContent="No se muestran datos de ejemplo ni resultados simulados.";}
  }
  function selected(id){return Array.from($(id)?.selectedOptions||[]).map(o=>o.value);}
  function renderFilterControls(){const host=$("federacionPivotFilterControls");if(!host)return;host.replaceChildren();const keys=selected("federacionPivotFilters");const engine=window.NEOMEC_PIVOT_ENGINE;keys.forEach(key=>{const field=state.fields.find(f=>f.key===key);if(!field)return;const label=document.createElement("label");label.textContent="Filtrar · "+field.label;const select=document.createElement("select");select.dataset.filterKey=key;select.add(new Option("Todos","__ALL__"));const values=new Set();state.records.forEach(record=>{const raw=engine?.getRaw?engine.getRaw(record,key):record[key];(Array.isArray(raw)?raw:[raw]).forEach(v=>{if(v!==null&&v!==undefined&&String(v).trim()!=="")values.add(String(v));});});Array.from(values).sort((a,b)=>a.localeCompare(b,"es-CL",{numeric:true})).forEach(v=>select.add(new Option(v,v)));label.append(select);host.append(label);});}
  function runPivot(){const engine=window.NEOMEC_PIVOT_ENGINE;if(!engine?.computePivot){setStatus("federacionPivotStatus","No está disponible el motor de tablas dinámicas.",true);return;}
    const fields=state.fields.map(f=>({...f,dimension:true}));const operation=$("federacionPivotOperation").value;const valueField=$("federacionPivotValueField").value;
    if(["sum","average","min","max"].includes(operation)&&!valueField){setStatus("federacionPivotStatus","Selecciona un campo numérico para esta operación.",true);return;}
    const filters=Array.from($("federacionPivotFilterControls")?.querySelectorAll("select[data-filter-key]")||[]).map(select=>({key:select.dataset.filterKey,value:select.value}));
    try{const result=engine.computePivot(state.records,fields,{rows:selected("federacionPivotRows"),columns:selected("federacionPivotColumns"),filters,operation,valueField});state.result=result;renderPivotResult(result);$("federacionPivotExport").disabled=!result.rows.length;setStatus("federacionPivotStatus",`${result.filteredCount} de ${result.totalCount} socios considerados.`);}catch(e){setStatus("federacionPivotStatus",e.message||"No se pudo construir la tabla dinámica.",true);}}
  function renderPivotResult(result){const host=$("federacionPivotResult");host.replaceChildren();const table=document.createElement("table");table.className="socio-pivot-table";const thead=document.createElement("thead"),tr=document.createElement("tr");result.headers.forEach(h=>{const th=document.createElement("th");th.textContent=h;tr.append(th);});thead.append(tr);const tbody=document.createElement("tbody");result.rows.forEach(row=>{const r=document.createElement("tr"),first=document.createElement("td");first.textContent=row.label;r.append(first);row.values.forEach(v=>{const td=document.createElement("td");td.textContent=v==null?"—":new Intl.NumberFormat("es-CL",{maximumFractionDigits:2}).format(v);r.append(td);});const total=document.createElement("td");total.textContent=row.total==null?"—":new Intl.NumberFormat("es-CL",{maximumFractionDigits:2}).format(row.total);r.append(total);tbody.append(r);});table.append(thead,tbody);host.append(table);}
  function exportPivot(){if(!state.result)return;const rows=[state.result.headers,...state.result.rows.map(r=>[r.label,...r.values,r.total])];const csv="\ufeff"+rows.map(row=>row.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(";")).join("\r\n");const blob=new Blob([csv],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="NEOMEC_base_socios_federacion.csv";a.click();URL.revokeObjectURL(url);}
  function bind(){
    // Delegación sobre document: el acceso no depende del orden de inicialización
    // de los módulos ni de que el botón haya estado visible al enlazar eventos.
    document.addEventListener("click",async(event)=>{
      const button=event.target&&event.target.closest?event.target.closest("#federacionBaseDatosChoiceButton"):null;
      if(!button)return;
      event.preventDefault();
      setView("options");
      setStatus("federacionBaseConfigStatus","Abriendo la base de datos federativa…");
      const c=context();
      if(!c){setStatus("federacionBaseConfigStatus","Acceso reservado a directores vigentes de la Federación. Verifica que estés en el contexto de la Federación y con un cargo vigente.",true);return;}
      await loadData();
    },true);
    $("federacionBaseConfigChoice")?.addEventListener("click",openConfig);
    $("federacionBaseConfigDirect")?.addEventListener("click",openConfig);
    $("federacionBaseBackOptions")?.addEventListener("click",()=>{setView("none");});$("federacionBaseConfigBack")?.addEventListener("click",()=>setView("none"));
    $("federacionBaseAddField")?.addEventListener("click",addField);$("federacionBaseSaveConfig")?.addEventListener("click",saveConfig);

  }
  window.NEOMEC_FEDERACION_BASE_DATOS={loadData};
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",bind);else bind();
})();
