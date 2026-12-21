/* NEOMEC · Tesorería · Catálogo DATOS PRE.
   Consulta fuentes institucionales de Agenda y Mesa según el nivel activo de NEOMEC. */
(function(){'use strict';
const $=id=>document.getElementById(id);
const client=()=>window.NEOMEC_SUPABASE;
async function fetchAllRows(factory,pageSize=500){const rows=[];for(let from=0;;from+=pageSize){const {data,error}=await factory().range(from,from+pageSize-1);if(error)throw error;const page=data||[];rows.push(...page);if(page.length<pageSize)break;}return rows;}
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es-CL').trim();
const fmt=v=>{if(v===null||v===undefined||v==='')return '—';if(typeof v==='boolean')return v?'Sí':'No';if(typeof v==='number')return new Intl.NumberFormat('es-CL').format(v);return String(v)};
const SOURCES=[
 {key:'agenda_reuniones',labelField:'titulo',group:'Agenda',name:'Reuniones programadas',description:'Reuniones programadas por la organización activa, con fecha, horario y estado.',table:'neomec_agenda_eventos',fields:[['fecha','Fecha','date'],['titulo','Reunión','text'],['reunion_tipo_nombre','Tipo de reunión','text'],['reunion_tipo_id','ID tipo de reunión','text'],['matriz_version','Versión matriz','number'],['matriz_id','ID matriz','text'],['estado','Estado Agenda','text'],['hora_inicio','Hora inicio','text'],['hora_fin','Hora término','text'],['mesa_reunion_id','ID reunión Mesa','text'],['monto','Monto registrado','number'],['id','Identificador Agenda','text']]},
 {key:'agenda_participantes',labelField:'persona',group:'Agenda',name:'Participantes programados',description:'Personas convocadas y condiciones económicas asignadas a cada reunión.',table:'neomec_agenda_eventos.participantes',fields:[['fecha','Fecha reunión','date'],['titulo','Reunión','text'],['tipo_reunion','Tipo de reunión','text'],['estado','Estado Agenda','text'],['persona_matriz_id','ID persona en matriz','text'],['persona_id','ID persona','text'],['persona','Participante','text'],['cargo','Cargo','text'],['vinculo_persona','Vínculo con persona','text'],['valor_matriz','Valor de matriz','number'],['autorizado','Autorizado','boolean'],['definido_en_matriz','Definido en matriz','boolean'],['matriz_version','Versión matriz','number'],['matriz_id','ID matriz','text'],['tipo_reunion_id','ID tipo de reunión','text'],['evento_id','ID evento Agenda','text'],['mesa_reunion_id','ID reunión Mesa','text']]},
 {key:'agenda_matriz',labelField:'persona',group:'Agenda',name:'Matriz de reuniones',description:'Tipos de reunión, participantes, autorizaciones y valores aprobados.',table:'neomec_agenda_matrices',fields:[['tipo_reunion','Tipo de reunión','text'],['persona','Persona de matriz','text'],['cargo','Cargo institucional','text'],['vinculo_persona','Vínculo con persona','text'],['valor','Valor matriz','number'],['autorizado','Autorizado en matriz','boolean'],['definido_en_matriz','Definido en matriz','boolean'],['persona_id','ID persona','text'],['persona_matriz_id','ID persona en matriz','text'],['tipo_reunion_id','ID tipo reunión','text'],['matriz_version','Versión matriz','number'],['matriz_id','ID matriz','text']]},
 {key:'mesa_reuniones',labelField:'titulo',group:'Mesa',name:'Reuniones operativas',description:'Reuniones operativas del nivel institucional activo, con su ámbito, estado y vínculo con Agenda.',table:'neomec_mesa_reuniones',fields:[['agenda_fecha','Fecha reunión','date'],['titulo','Título','text'],['agenda_tipo_reunion_nombre','Tipo de reunión','text'],['tipo_reunion','Clasificación Mesa','text'],['nivel_organizacion','Ámbito institucional','text'],['modalidad_participacion','Participación','text'],['agenda_tipo_reunion_id','ID tipo matriz','text'],['estado','Estado Mesa','text'],['reunion_vinculada_agenda','Vinculada a Agenda','boolean'],['snapshot_economico_disponible','Condiciones económicas guardadas','boolean'],['codigo','Código reunión','text'],['id','Identificador Mesa','text']]},
 {key:'mesa_condiciones_matriz',labelField:'persona',group:'Mesa Sindical',name:'Condiciones de matriz aplicadas',description:'Valores y autorizaciones aplicados al crear cada reunión.',table:'neomec_mesa_reuniones.agenda_condiciones_snapshot',fields:[['fecha_reunion','Fecha reunión','date'],['tipo_reunion','Tipo de reunión','text'],['persona_matriz_id','ID persona en matriz','text'],['persona_id','ID persona','text'],['persona','Participante','text'],['cargo','Cargo','text'],['valor','Valor autorizado en matriz','number'],['autorizado','Autorizado','boolean'],['definido_en_matriz','Definido en matriz','boolean'],['reunion_id','ID reunión Mesa','text'],['matriz_version','Versión matriz','number'],['matriz_id','ID matriz','text']]},
 {key:'mesa_participantes',labelField:'nombre',group:'Mesa Sindical',name:'Participantes e ingreso',description:'Participantes y horarios de ingreso y salida. No equivale a asistencia efectiva.',table:'neomec_mesa_participantes',fields:[['fecha_reunion','Fecha reunión','date'],['tipo_reunion','Tipo de reunión','text'],['nombre','Participante','text'],['estado','Estado en Mesa','text'],['ingreso_en','Ingreso en Mesa','datetime'],['salida_en','Salida de Mesa','datetime'],['estado_reunion','Estado de la reunión','text'],['reunion_vinculada_agenda','Vinculada a Agenda','boolean'],['persona_id','ID persona','text'],['reunion_id','ID reunión','text']]},
 {key:'mesa_asistencia',labelField:'socio_nombre',group:'Mesa Sindical',name:'Asistencia efectiva',description:'Asistencia registrada por persona y reunión.',table:'neomec_mesa_asistencia_detalle',fields:[['fecha_reunion','Fecha reunión','date'],['tipo_reunion','Tipo de reunión','text'],['socio_nombre','Persona','text'],['asistio','Asistencia efectiva','boolean'],['estado_reunion','Estado de la reunión','text'],['reunion_vinculada_agenda','Vinculada a Agenda','boolean'],['persona_id','ID persona','text'],['reunion_id','ID reunión','text'],['sindicato_id','ID sindicato','text']]},
 {key:'economia_reuniones',labelField:'persona',group:'Tesorería · datos derivados',name:'Costos efectivos y proyectados de reuniones',description:'Resultados derivados de Agenda, matriz, Mesa y asistencia. Los importes solo se calculan cuando las relaciones, autorizaciones y valores están verificados.',table:'Agenda + neomec_agenda_matrices + Mesa + neomec_mesa_asistencia_detalle',fields:[['fecha_reunion','Fecha reunión','date'],['periodo_mes','Período mensual','text'],['tipo_reunion','Tipo de reunión','text'],['estado_reunion','Estado económico','text'],['organizacion','Ámbito','text'],['persona','Persona','text'],['cargo','Cargo','text'],['valor_matriz','Valor de matriz','number'],['autorizado','Autorizado','boolean'],['definido_en_matriz','Definido en matriz','boolean'],['asistencia_efectiva','Asistencia efectiva','boolean'],['monto_proyectado','Monto proyectado','number'],['monto_efectivo','Monto efectivo','number'],['tratamiento_economico','Tratamiento económico','text'],['calidad_vinculo','Calidad del vínculo','text'],['observacion_datos','Observación de datos','text'],['matriz_version','Versión matriz','number'],['matriz_id','ID matriz','text'],['evento_id','ID evento Agenda','text'],['reunion_id','ID reunión Mesa','text'],['persona_id','ID persona','text']]},
 {key:'actas_acuerdos',labelField:'titulo',group:'Actas',name:'Acuerdos con posible incidencia económica',description:'Acuerdos registrados en Actas. La fuente actual contiene título, descripción y estado; no contiene importes económicos estructurados.',table:'neomec_mesa_acuerdos',fields:[['fecha_reunion','Fecha reunión','date'],['tipo_reunion','Tipo de reunión','text'],['titulo','Acuerdo','text'],['descripcion','Descripción','text'],['estado','Estado acuerdo','text'],['estado_acta','Estado del acta','text'],['reunion_vinculada_agenda','Vinculada a Agenda','boolean'],['acta_id','ID acta','text'],['reunion_id','ID reunión','text']]}
].map(s=>({...s,levels:s.key==='economia_reuniones'?['FEDERACION']:['FEDERACION','SINDICATO']})).filter(s=>!['actas_acuerdos','economia_reuniones'].includes(s.key));
const CATALOG_GROUPS=[
 {section:'1. Agenda',groups:[
  {id:'1.1',name:'Reuniones y fechas',items:[
   {code:'1.1.1',source:'agenda_reuniones',fields:['titulo'],name:'Reuniones',question:'¿Cuáles?',value:'Cualitativo',period:'Mensual'},
   {code:'1.1.2',source:'agenda_reuniones',fields:['fecha'],name:'Fecha de reunión',question:'¿Cuándo?',value:'Cualitativo',period:'Mensual'},
   {code:'1.1.3',source:'agenda_participantes',fields:['persona','autorizado'],filters:[{field:'autorizado',op:'eq',value:true}],name:'Persona autorizada',question:'¿Quiénes y dónde?',value:'Cuantitativo',period:'Mensual'},
   {code:'1.1.4',source:'agenda_participantes',fields:['persona'],name:'Persona convocada',question:'¿Quiénes?',value:'Cuantitativo',period:'Mensual'}]},
  {id:'1.2',name:'Tipo de reunión y organización',items:[
   {code:'1.2.1',source:'agenda_reuniones',fields:['reunion_tipo_nombre'],name:'Tipo de reunión',question:'¿Cuáles?',value:'Cualitativo',period:'Mensual'},
  ]},
  {id:'1.3',name:'Estado de la reunión',items:[
   {code:'1.3.1',source:'agenda_reuniones',fields:['estado'],name:'Estado de reunión',question:'¿Cuáles?',value:'Cualitativo',period:'Mensual'},
   {code:'1.3.2',source:'agenda_reuniones',fields:['estado'],name:'Reuniones realizadas',question:'¿Cuántas?',value:'Cuantitativo',period:'Mensual',filters:[{field:'estado',op:'eq',value:'REALIZADA'}]},
   {code:'1.3.3',source:'agenda_reuniones',fields:['estado'],name:'Reuniones planificadas',question:'¿Cuántas?',value:'Cuantitativo',period:'Mensual',filters:[{field:'estado',op:'eq',value:'PROGRAMADA'}]}]},
  {id:'1.4',name:'Matriz de reuniones',items:[
   {code:'1.4.1',source:'agenda_matriz',fields:['tipo_reunion','persona','cargo','valor','autorizado'],name:'Matriz de reuniones',question:'Tabla de pago',value:'Cualitativo',period:'Mensual'},
   {code:'1.4.2',source:'agenda_matriz',fields:['persona'],name:'Persona incluida en la matriz',question:'¿Quiénes?',value:'Cuantitativo',period:'Mensual'}]}
 ]},
 {section:'2. Mesa · Federación',groups:[
  {id:'2.1',name:'Participantes e identificación institucional',subtopics:['Identificación de participantes','Cargo o categoría institucional'],items:[
   {code:'2.1.1',source:'mesa_participantes',fields:['nombre'],name:'Nombre',question:'¿Quiénes?',value:'Cuantitativo',period:'Mensual'},
   {code:'2.1.2',source:'mesa_participantes',fields:['ingreso_en'],name:'Registro de ingreso a Mesa',question:'¿Quiénes?',value:'Cuantitativo',period:'Mensual'},
   {code:'2.1.3',source:'mesa_participantes',fields:['nombre'],name:'Persona que ingresó a Mesa',question:'¿Quiénes?',value:'Cuantitativo',period:'Mensual'},
   {code:'2.1.4',source:'mesa_asistencia',fields:['socio_nombre','asistio'],filters:[{field:'asistio',op:'eq',value:true}],name:'Persona que efectivamente asistió',question:'¿Quiénes?',value:'Cuantitativo',period:'Mensual'}]},
  {id:'2.2',name:'Asistencia efectiva',items:[
   {code:'2.2.1',source:'mesa_asistencia',fields:['socio_nombre','asistio'],filters:[{field:'asistio',op:'eq',value:true}],name:'Asistencia efectiva',question:'¿Quiénes?',value:'Cuantitativo',period:'Mensual'},
   {code:'2.2.2',source:'mesa_asistencia',fields:['socio_nombre','asistio'],filters:[{field:'asistio',op:'eq',value:false}],name:'Inasistencias',question:'¿Quiénes?',value:'Cuantitativo',period:'Mensual'}]}
 ]}
];
const SINDICATO_CATALOG_GROUPS=[{section:'1. Mesa Sindical',groups:[{...CATALOG_GROUPS[1].groups[0],id:'1.1'},{...CATALOG_GROUPS[1].groups[1],id:'1.2'}]}];
const state={context:null};
function catalogFor(context){if(context?.tipo==='FEDERACION')return CATALOG_GROUPS;if(context?.tipo==='SINDICATO')return SINDICATO_CATALOG_GROUPS;return [];}
function sourcesFor(context){return SOURCES.filter(s=>s.levels?.includes(context?.tipo));}
function source(key,context=state.context){return sourcesFor(context).find(x=>x.key===key)||null;}
function selectedFields(def){const available=visibleFields(source(def?.source_key));const wanted=Array.isArray(def?.fields)?def.fields:[];return available.filter(f=>wanted.includes(f[0]));}
const isInternalField=f=>f[0]==='id'||f[0].endsWith('_id')||/^ID\b/i.test(f[1]);
const visibleFields=s=>(s?.fields||[]).filter(f=>!isInternalField(f));
const TELEMEETING_TYPES=new Set(['ASAMBLEAS PLENARIAS ZOOM','PLENARIA AMPLIADA','PLENARIA AMPLIADA ZOOM','PLENARIA ZOOM AMPLIADA']);
function classifyEconomicType(name,typeCode){const n=norm(name).toUpperCase().replace(/\s+/g,' ');if(TELEMEETING_TYPES.has(n)||typeCode==='ASAMBLEA_FEDERATIVA_AMPLIADA')return {kind:'SIN_COSTO_TELEMATICO',review:false};if(n==='PLENARIAS DIRECTOR S/SB')return {kind:'PLENARIA_FISICA_ESPECIAL',review:false};return {kind:'MATRIZ_Y_ASISTENCIA',review:false};}
function computeEconomicAmount(typeName,typeCode,person,authorized,matrixValue,attended,phase){const rule=classifyEconomicType(typeName,typeCode);if(rule.review)return {amount:0,rule:rule.kind};if(rule.kind==='SIN_COSTO_TELEMATICO')return {amount:0,rule:rule.kind};if(!authorized)return {amount:0,rule:'NO_AUTORIZADO'};if(phase==='EN_CURSO')return {amount:0,rule:'REUNION_EN_CURSO_SIN_CIERRE'};if(phase==='EFECTIVO'&&!attended)return {amount:0,rule:'SIN_ASISTENCIA_EFECTIVA'};if(rule.kind==='PLENARIA_FISICA_ESPECIAL'){const who=norm(person).toUpperCase();const special=/^PATRICIO BUSTOS(?:\s|$)/.test(who)||/^VICTOR TEJO(?:\s|$)/.test(who);if(!special)return {amount:0,rule:'PLENARIA_FISICA_SIN_PAGO_PARA_RESTO'};return {amount:20000,rule:Number(matrixValue)===20000?'PLENARIA_FISICA_20000_DIA':'PLENARIA_FISICA_20000_DIA_REVISAR_VALOR_MATRIZ'};}return {amount:Math.max(0,Number(matrixValue)||0),rule:'VALOR_MATRIZ'};}
async function computeEconomicRows(context){
 const c=client(),fid=context?.entidadId,orgField=context?.tipo==='SINDICATO'?'sindicato_id':'federacion_id';if(!c||!fid)throw Error('No se identificó la organización activa.');
 const [events,meetings,matrixResult]=await Promise.all([
  fetchAllRows(()=>c.from('neomec_agenda_eventos').select('id,titulo,fecha,reunion_tipo_id,reunion_tipo_nombre,estado,mesa_reunion_id,participantes,condiciones_snapshot').eq(orgField,fid).eq('tipo_registro','REUNION').order('fecha',{ascending:true})),
  fetchContextMesaMeetings(c,context),
  c.from('neomec_agenda_matrices').select('id,estructura,version').eq(orgField,fid).maybeSingle()
 ]);
 if(matrixResult.error)throw matrixResult.error;
 const meetingIds=meetings.map(m=>m.id),attendance=meetingIds.length?await fetchAllRows(()=>c.from('neomec_mesa_asistencia_detalle').select('reunion_id,persona_id,socio_nombre,asistio').in('reunion_id',meetingIds)):[];
 const matrix=matrixResult.data,mesaById=new Map(meetings.map(m=>[m.id,m]));
 const matrixPeople=new Map((Array.isArray(matrix?.estructura?.personas)?matrix.estructura.personas:[]).map(p=>[String(p.id),p]));
 const matrixMeetings=new Map((Array.isArray(matrix?.estructura?.reuniones)?matrix.estructura.reuniones:[]).map(m=>[String(m.id),m]));
 const attendanceByMeeting=new Map();
 attendance.forEach(a=>{if(!attendanceByMeeting.has(a.reunion_id))attendanceByMeeting.set(a.reunion_id,new Map());if(a.persona_id){const byPerson=attendanceByMeeting.get(a.reunion_id);const key=String(a.persona_id);if(!byPerson.has(key))byPerson.set(key,[]);byPerson.get(key).push(a);}});
 const rows=[],seenMeetings=new Set();
 const own=(obj,key)=>Object.prototype.hasOwnProperty.call(obj||{},key);
 const makeRow=(base,participant,phase,meetingTypeCode,cell={},fallback={})=>{
  const matrixPersonId=participant.persona_matriz_id??participant.id??null;
  const matrixPerson=matrixPersonId===null?null:matrixPeople.get(String(matrixPersonId));
  const person=participant.nombre||participant.persona||participant.socio_nombre||matrixPerson?.nombre||'';
  const personaId=participant.persona_id||matrixPerson?.persona_id||null;
  const attendanceMatches=personaId?(attendanceByMeeting.get(base.reunion_id)?.get(String(personaId))||[]):[];
  const attendanceRow=attendanceMatches.length===1?attendanceMatches[0]:null;
  const authorizationRaw=own(participant,'autorizado')?participant.autorizado:cell.autorizado;
  const hasAuthorization=authorizationRaw===true||authorizationRaw===false;
  const authorized=hasAuthorization?authorizationRaw:null;
  const rawMatrixValue=own(participant,'valor')?participant.valor:own(participant,'valor_matriz')?participant.valor_matriz:cell.valor;
  const hasValue=rawMatrixValue!==undefined&&rawMatrixValue!==null&&rawMatrixValue!=='';
  const matrixValue=hasValue?Number(rawMatrixValue):null;
  const attended=phase==='EFECTIVO'?(attendanceRow?attendanceRow.asistio===true:null):null;
  let result={amount:null,rule:'NO_CALCULABLE'},quality='INCOMPLETO',observation='';
  if(phase==='EFECTIVO'&&attendanceMatches.length>1){result.rule='ASISTENCIA_AMBIGUA';quality='ASISTENCIA_DUPLICADA';observation='Hay más de un registro de asistencia para la misma persona y reunión; se requiere revisar antes de calcular.';}
  else if(phase==='EFECTIVO'&&!personaId){result.rule='REQUIERE_VINCULO_PERSONA';quality='SIN_VINCULO_PERSONA';observation='La persona de la matriz no tiene un identificador de persona que permita cruzarla con la asistencia.';}
  else if(phase==='EFECTIVO'&&!attendanceRow){result.rule='ASISTENCIA_NO_ENCONTRADA';quality='SIN_REGISTRO_ASISTENCIA';observation='No se encontró un registro de asistencia asociado a esta persona y reunión.';}
  else if(!hasAuthorization){result.rule='AUTORIZACION_NO_DISPONIBLE';quality='SIN_AUTORIZACION_VERIFICABLE';observation='No existe una autorización verificable en la selección ni en la matriz aplicable.';}
  else if(!hasValue||!Number.isFinite(matrixValue)){result.rule='VALOR_MATRIZ_NO_DISPONIBLE';quality='SIN_VALOR_MATRIZ';observation='No existe un valor económico verificable en la matriz o en la condición guardada.';}
  else{
   result=computeEconomicAmount(base.tipo_reunion,meetingTypeCode,person,authorized,matrixValue,attended,phase);
   quality=phase==='PROYECCION'?'PROYECCION_CON_MATRIZ':'VINCULO_EFECTIVO_VERIFICADO';
   if(phase==='PROYECCION'&&!personaId)observation='Importe proyectado desde la matriz. La identidad todavía no está vinculada a la tabla de personas.';
   else if(phase==='EFECTIVO')observation='Identidad, asistencia, autorización y valor económico vinculados.';
  }
  const sourceId=base.reunion_id||base.evento_id||'sin-reunion';
  rows.push({source_id:`${sourceId}:${personaId||matrixPersonId||participant.id||person}:${phase}`,fecha_reunion:base.fecha_reunion||null,periodo_mes:String(base.fecha_reunion||'').slice(0,7),tipo_reunion:base.tipo_reunion||'',estado_reunion:phase==='PROYECCION'?'PLANIFICADA':phase==='EFECTIVO'?'REALIZADA':'EN_CURSO',organizacion:base.organizacion||'FEDERACION',persona:person,cargo:participant.cargo||matrixPerson?.cargo||'',valor_matriz:hasValue&&Number.isFinite(matrixValue)?matrixValue:null,autorizado:authorized,definido_en_matriz:participant.definido_en_matriz===true||cell.definido_en_matriz===true,asistencia_efectiva:attended,monto_proyectado:phase==='PROYECCION'?result.amount:null,monto_efectivo:phase==='EFECTIVO'?result.amount:null,tratamiento_economico:result.rule,calidad_vinculo:quality,observacion_datos:observation,matriz_version:fallback.matrizVersion??null,matriz_id:fallback.matrizId??null,evento_id:base.evento_id||null,reunion_id:base.reunion_id||null,persona_id:personaId});
 };
 const addUnlinkedAttendance=(meeting,agendaLinked=false)=>{
  const records=[...(attendanceByMeeting.get(meeting.id)?.values()||[])].flat();
  const phase=meeting.estado==='CERRADA'?'EFECTIVO':'EN_CURSO';
  records.forEach(a=>makeRow({reunion_id:meeting.id,fecha_reunion:meeting.agenda_fecha||null,tipo_reunion:meeting.tipo_reunion,organizacion:meeting.nivel_organizacion||'FEDERACION'},{persona_id:a.persona_id,nombre:a.socio_nombre,asistio:a.asistio},phase,meeting.tipo_reunion,{},{}));
  // These rows are attendance evidence only; the generic row builder deliberately
  // leaves financial values uncalculable when there is no Agenda/matrix identity link.
  records.forEach((a,index)=>{const row=rows[rows.length-records.length+index];if(row){row.asistencia_efectiva=a.asistio===true;row.calidad_vinculo=agendaLinked?'VINCULADA_SIN_SNAPSHOT_ECONOMICO':'REUNION_SIN_VINCULO_AGENDA_MATRIZ';row.tratamiento_economico=agendaLinked?'REQUIERE_SNAPSHOT_ECONOMICO':'REQUIERE_VINCULO_AGENDA_MATRIZ';row.monto_efectivo=null;row.monto_proyectado=null;row.valor_matriz=null;row.autorizado=null;row.observacion_datos=agendaLinked?'La reunión está vinculada a Agenda, pero no tiene participantes/condiciones económicas suficientes. Se muestra la asistencia, pero no se calcula un importe.':'La reunión no está vinculada a un evento de Agenda ni tiene snapshot de condiciones económicas. Se muestra la asistencia, pero no se calcula un importe.';}});
 };
 for(const ev of events){
  const mesa=ev.mesa_reunion_id?mesaById.get(ev.mesa_reunion_id):null;
  if(mesa){
   seenMeetings.add(mesa.id);
   const phase=mesa.estado==='CERRADA'?'EFECTIVO':ev.estado==='PROGRAMADA'?'PROYECCION':'EN_CURSO';
   const mesaSnapshot=mesa.agenda_condiciones_snapshot||{},eventSnapshot=ev.condiciones_snapshot||{};
   const participants=[mesaSnapshot.participantes,eventSnapshot.participantes,ev.participantes].find(x=>Array.isArray(x)&&x.length)||[];
   if(!participants.length){if(attendanceByMeeting.has(mesa.id))addUnlinkedAttendance(mesa,true);continue;}
   const typeId=mesa.agenda_tipo_reunion_id||ev.reunion_tipo_id;
   const matrixMeeting=matrixMeetings.get(String(typeId))||{};
   participants.forEach(p=>{
    const matrixPerson=matrixPeople.get(String(p.persona_matriz_id??p.id??''))||{};
    const cell=matrixMeeting.celdas?.[p.persona_matriz_id??p.id]||{};
    makeRow({evento_id:ev.id,reunion_id:mesa.id,fecha_reunion:mesa.agenda_fecha||ev.fecha,tipo_reunion:mesaSnapshot.tipo_reunion_nombre||eventSnapshot.tipo_reunion_nombre||ev.reunion_tipo_nombre||ev.titulo,organizacion:mesa.nivel_organizacion||'FEDERACION'},p,phase,mesa.tipo_reunion||ev.reunion_tipo_id,cell,{matrizVersion:mesaSnapshot.matriz_version||eventSnapshot.matriz_version||matrix?.version||null,matrizId:mesaSnapshot.matriz_id||eventSnapshot.matriz_id||matrix?.id||null});
   });
   continue;
  }
  if(ev.estado==='CANCELADA')continue;
  const snapshot=ev.condiciones_snapshot||{},participants=[snapshot.participantes,ev.participantes].find(x=>Array.isArray(x)&&x.length)||[];
  const phase=ev.estado==='REALIZADA'?'EFECTIVO':ev.estado==='PROGRAMADA'?'PROYECCION':'EN_CURSO';
  const matrixMeeting=matrixMeetings.get(String(ev.reunion_tipo_id))||{};
  participants.forEach(p=>{
   const matrixPerson=matrixPeople.get(String(p.persona_matriz_id??p.id??''))||{};
   const cell=matrixMeeting.celdas?.[p.persona_matriz_id??p.id]||{};
   makeRow({evento_id:ev.id,fecha_reunion:ev.fecha,tipo_reunion:ev.reunion_tipo_nombre||ev.titulo,organizacion:'FEDERACION'},p,phase,ev.reunion_tipo_id,cell,{matrizVersion:snapshot.matriz_version||matrix?.version||null,matrizId:snapshot.matriz_id||matrix?.id||null});
  });
 }
 for(const mesa of meetings){
  if(seenMeetings.has(mesa.id))continue;
  const snapshot=mesa.agenda_condiciones_snapshot||{},participants=Array.isArray(snapshot.participantes)?snapshot.participantes:[];
  const phase=mesa.estado==='CERRADA'?'EFECTIVO':'EN_CURSO';
  if(participants.length){
   const matrixMeeting=matrixMeetings.get(String(mesa.agenda_tipo_reunion_id||''))||{};
   participants.forEach(p=>{const cell=matrixMeeting.celdas?.[p.persona_matriz_id??p.id]||{};makeRow({reunion_id:mesa.id,fecha_reunion:mesa.agenda_fecha,tipo_reunion:snapshot.tipo_reunion_nombre||mesa.tipo_reunion,organizacion:mesa.nivel_organizacion||'FEDERACION'},p,phase,mesa.tipo_reunion,cell,{matrizVersion:snapshot.matriz_version||null,matrizId:snapshot.matriz_id||null});});
  }else if(attendanceByMeeting.has(mesa.id))addUnlinkedAttendance(mesa);
 }
 return rows;
}
function meetingBelongsToContext(row,context){
 const level=String(row?.nivel_organizacion||'').toUpperCase();
 if(context?.tipo==='FEDERACION')return level==='FEDERACION'?String(row?.federacion_id||'')===String(context.entidadId):(!level&&!!row?.federacion_id&&!row?.sindicato_id&&String(row.federacion_id)===String(context.entidadId));
 if(context?.tipo==='SINDICATO')return level==='SINDICATO'?String(row?.sindicato_id||'')===String(context.entidadId):(!level&&!!row?.sindicato_id&&!row?.federacion_id&&String(row.sindicato_id)===String(context.entidadId));
 return false;
}
async function fetchContextMesaMeetings(c,context){
 if(!['FEDERACION','SINDICATO'].includes(context?.tipo)||!context?.entidadId)throw Error('El contexto activo no corresponde a una organización institucional válida.');
 const orgField=context.tipo==='FEDERACION'?'federacion_id':'sindicato_id';
 const rows=await fetchAllRows(()=>c.from('neomec_mesa_reuniones').select('id,sindicato_id,federacion_id,nivel_organizacion,titulo,tipo_reunion,modalidad_participacion,estado,codigo,agenda_fecha,agenda_tipo_reunion_id,agenda_condiciones_snapshot').eq(orgField,context.entidadId).order('agenda_fecha',{ascending:true}));
 return rows.filter(row=>meetingBelongsToContext(row,context));
}
async function fetchSourceRows(key,context){
 const c=client();if(!c)throw Error('No se encontró la conexión autenticada con Supabase.');
 if(!context?.entidadId||!['FEDERACION','SINDICATO'].includes(context.tipo))throw Error('Selecciona un contexto institucional de Federación o Sindicato.');
 const src=source(key,context);if(!src)throw Error(`La fuente «${key}» no está habilitada para el nivel ${context.tipo}.`);
 const isFederation=context.tipo==='FEDERACION',orgId=context.entidadId,orgField=isFederation?'federacion_id':'sindicato_id';
 if(key==='economia_reuniones'){if(!isFederation)throw Error('Los cálculos económicos de reuniones todavía están definidos para Tesorería Federación.');return computeEconomicRows(context);}
 if(key==='agenda_reuniones'){
  const [data,matrixResult]=await Promise.all([fetchAllRows(()=>c.from('neomec_agenda_eventos').select('id,tipo_registro,titulo,fecha,hora_inicio,hora_fin,reunion_tipo_id,reunion_tipo_nombre,estado,mesa_reunion_id,mesa_codigo,monto,participantes,condiciones_snapshot').eq(orgField,orgId).eq('tipo_registro','REUNION').order('fecha',{ascending:true})),c.from('neomec_agenda_matrices').select('id,version').eq(orgField,orgId).maybeSingle()]);if(matrixResult.error)throw matrixResult.error;
  return data.map(x=>({...x,source_id:x.id,matriz_version:x.condiciones_snapshot?.matriz_version||matrixResult.data?.version||null,matriz_id:x.condiciones_snapshot?.matriz_id||matrixResult.data?.id||null}));
 }
 if(key==='agenda_participantes'){
  const [data,matrixResult]=await Promise.all([fetchAllRows(()=>c.from('neomec_agenda_eventos').select('id,titulo,fecha,reunion_tipo_id,reunion_tipo_nombre,estado,mesa_reunion_id,participantes,condiciones_snapshot').eq(orgField,orgId).eq('tipo_registro','REUNION').order('fecha',{ascending:true})),c.from('neomec_agenda_matrices').select('id,estructura,version').eq(orgField,orgId).maybeSingle()]);if(matrixResult.error)throw matrixResult.error;const matrix=matrixResult.data,people=Array.isArray(matrix?.estructura?.personas)?matrix.estructura.personas:[],meetingById=new Map((Array.isArray(matrix?.estructura?.reuniones)?matrix.estructura.reuniones:[]).map(m=>[String(m.id),m]));
  return data.flatMap(ev=>{const snap=ev.condiciones_snapshot||{},selected=Array.isArray(snap.participantes)?snap.participantes:(Array.isArray(ev.participantes)?ev.participantes:[]),meeting=meetingById.get(String(ev.reunion_tipo_id));return selected.map(p=>{const person=people.find(x=>String(x.id)===String(p.id)),cell=meeting?.celdas?.[p.id]||{},hasSnapshot=p.valor!==undefined||p.autorizado!==undefined,rawValue=hasSnapshot?p.valor:cell.valor,rawAuthorization=hasSnapshot?p.autorizado:cell.autorizado;return {source_id:`${ev.id}:${p.id}`,fecha:ev.fecha,titulo:ev.titulo,tipo_reunion:ev.reunion_tipo_nombre||ev.titulo,estado:ev.estado,persona_matriz_id:p.id,persona_id:p.persona_id||person?.persona_id||null,persona:p.nombre||person?.nombre||'',cargo:p.cargo||person?.cargo||'',vinculo_persona:(p.persona_id||person?.persona_id)?'Vinculada':'Sin identificador de persona',valor_matriz:rawValue===undefined||rawValue===null||rawValue===''?null:Number(rawValue),autorizado:typeof rawAuthorization==='boolean'?rawAuthorization:null,definido_en_matriz:p.definido_en_matriz===true||(!hasSnapshot&&Object.prototype.hasOwnProperty.call(cell,'autorizado')),matriz_version:snap.matriz_version||matrix?.version||null,matriz_id:snap.matriz_id||matrix?.id||null,tipo_reunion_id:ev.reunion_tipo_id,evento_id:ev.id,mesa_reunion_id:ev.mesa_reunion_id||null};});});
 }
 if(key==='agenda_matriz'){
  const {data,error}=await c.from('neomec_agenda_matrices').select('id,estructura,version,nombre').eq(orgField,orgId).maybeSingle();if(error)throw error;if(!data)return [];
  const people=Array.isArray(data.estructura?.personas)?data.estructura.personas:[],meetings=Array.isArray(data.estructura?.reuniones)?data.estructura.reuniones:[],rows=[];
  meetings.forEach(m=>people.forEach(p=>{const cell=m.celdas?.[p.id]||{};rows.push({source_id:`${m.id}:${p.id}`,tipo_reunion:m.nombre||'',persona:p.nombre||'',cargo:p.cargo||'',vinculo_persona:p.persona_id?'Vinculada':'Sin identificador de persona',valor:cell.valor===undefined||cell.valor===null||cell.valor===''?null:Number(cell.valor),autorizado:typeof cell.autorizado==='boolean'?cell.autorizado:null,definido_en_matriz:Object.prototype.hasOwnProperty.call(cell,'autorizado'),persona_id:p.persona_id||null,persona_matriz_id:p.id,tipo_reunion_id:m.id,matriz_version:data.version,matriz_id:data.id});}));return rows;
 }
 const meetings=await fetchContextMesaMeetings(c,context),ids=meetings.map(x=>x.id);if(!ids.length)return [];
 const byId=new Map(meetings.map(x=>[String(x.id),x]));
 let agendaByMesa=new Map();
 const events=await fetchAllRows(()=>c.from('neomec_agenda_eventos').select('id,fecha,reunion_tipo_nombre,mesa_reunion_id').eq(orgField,orgId).eq('tipo_registro','REUNION'));agendaByMesa=new Map(events.filter(e=>e.mesa_reunion_id).map(e=>[String(e.mesa_reunion_id),e]));
 const enriched=meetings.map(m=>{const ev=agendaByMesa.get(String(m.id));return {...m,agenda_fecha:m.agenda_fecha||ev?.fecha||null,reunion_vinculada_agenda:!!ev,agenda_tipo_reunion_nombre:m.agenda_condiciones_snapshot?.tipo_reunion_nombre||ev?.reunion_tipo_nombre||m.tipo_reunion};});
 const enrichedById=new Map(enriched.map(x=>[String(x.id),x]));
 if(key==='mesa_reuniones')return enriched.map(x=>({...x,source_id:x.id,snapshot_economico_disponible:Array.isArray(x.agenda_condiciones_snapshot?.participantes)&&x.agenda_condiciones_snapshot.participantes.length>0&&x.agenda_condiciones_snapshot.participantes.every(p=>typeof p.autorizado==='boolean'&&p.valor!==undefined&&p.valor!==null&&p.valor!=='')}));
 if(key==='mesa_condiciones_matriz')return enriched.flatMap(m=>(Array.isArray(m.agenda_condiciones_snapshot?.participantes)?m.agenda_condiciones_snapshot.participantes:[]).map(p=>({source_id:`${m.id}:${p.id}`,fecha_reunion:m.agenda_fecha||null,tipo_reunion:m.agenda_tipo_reunion_nombre||m.tipo_reunion,persona_matriz_id:p.id||null,persona_id:p.persona_id||null,persona:p.nombre||'',cargo:p.cargo||'',valor:p.valor===undefined||p.valor===null||p.valor===''?null:Number(p.valor),autorizado:typeof p.autorizado==='boolean'?p.autorizado:null,definido_en_matriz:p.definido_en_matriz===true,reunion_id:m.id,matriz_version:m.agenda_condiciones_snapshot?.matriz_version||null,matriz_id:m.agenda_condiciones_snapshot?.matriz_id||null})));
 if(key==='mesa_participantes'){
  const data=await fetchAllRows(()=>c.from('neomec_mesa_participantes').select('id,reunion_id,persona_id,nombre,estado,ingreso_en,salida_en').in('reunion_id',ids).order('ingreso_en',{ascending:true}));
  return data.filter(x=>byId.has(String(x.reunion_id))).map(x=>{const m=enrichedById.get(String(x.reunion_id))||{};return {...x,source_id:x.id,fecha_reunion:m.agenda_fecha||null,tipo_reunion:m.agenda_tipo_reunion_nombre||m.tipo_reunion,estado_reunion:m.estado,reunion_vinculada_agenda:m.reunion_vinculada_agenda===true};});
 }
 if(key==='mesa_asistencia'){
  const data=await fetchAllRows(()=>c.from('neomec_mesa_asistencia_detalle').select('id,reunion_id,persona_id,socio_nombre,asistio,sindicato_id,federacion_id').in('reunion_id',ids));
  return data.filter(x=>byId.has(String(x.reunion_id))).map(x=>{const m=enrichedById.get(String(x.reunion_id))||{};return {...x,source_id:x.id,fecha_reunion:m.agenda_fecha||null,tipo_reunion:m.agenda_tipo_reunion_nombre||m.tipo_reunion,estado_reunion:m.estado,reunion_vinculada_agenda:m.reunion_vinculada_agenda===true};});
 }
 throw Error('Fuente no reconocida: '+key);
}
function setContext(context){state.context=context||null;}
function applyDefinitionFilters(rows,filters){if(!Array.isArray(filters)||!filters.length)return rows;return rows.filter(row=>filters.every(f=>{const actual=row?.[f.field];if(f.op==='eq')return actual===f.value;if(f.op==='neq')return actual!==f.value;return true;}));}
async function obtenerRegistros(def,context){
 const ctx=context||state.context;
 if(!ctx?.entidadId||!['FEDERACION','SINDICATO'].includes(ctx.tipo))throw Error('No se identificó un contexto institucional de Federación o Sindicato.');
 if(!def?.definicion?.source_key)throw Error('El dato no tiene una fuente válida.');
 const key=def.definicion.source_key;if(!source(key,ctx))throw Error(`La fuente «${key}» no corresponde al nivel ${ctx.tipo}.`);
 const rawRows=await fetchSourceRows(key,ctx);const rows=applyDefinitionFilters(rawRows,def.definicion.filters);
 const fields=Array.isArray(def.definicion.fields)?def.definicion.fields:[];
 const labelField=def.definicion.label_field||source(key,ctx)?.labelField||fields[0];
 return rows.map((r,i)=>({id:String(r.source_id||r.id||i),name:String(r[labelField]??r[fields[0]]??`Registro ${i+1}`),valueType:(source(key,ctx)?.fields.find(f=>f[0]===labelField)||[])[2]||'text',record:r}));
}
window.NEOMECTesoreriaSecretaria={setContext,obtenerRegistros,get fuentes(){return sourcesFor(state.context);},get catalogo(){return catalogFor(state.context);}};
})();
