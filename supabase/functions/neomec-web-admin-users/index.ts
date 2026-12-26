import { createClient } from "npm:@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:cors});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return reply(405,{error:"Método no permitido"});
 const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!service)return reply(500,{error:"Falta configurar la clave administrativa del servidor"});
 const authorization=req.headers.get("Authorization");if(!authorization)return reply(401,{error:"Sesión requerida"});
 const caller=createClient(url,anon,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}});
 const {data:{user},error:userError}=await caller.auth.getUser();if(userError||!user)return reply(401,{error:"Sesión inválida"});
 const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:actor,error:actorError}=await admin.from("neomec_web_admins").select("role,active").eq("user_id",user.id).maybeSingle();
 if(actorError)return reply(500,{error:"No se pudo verificar el nivel de acceso"});
 if(!actor||!actor.active||!(["owner","admin"].includes(actor.role)))return reply(403,{error:"No tienes permisos para administrar usuarios"});
 let body:any;try{body=await req.json()}catch{return reply(400,{error:"Solicitud inválida"})}
 if(body.action==="list"){
  if(actor.role!=="owner"&&actor.role!=="admin")return reply(403,{error:"Acceso denegado"});
  const {data:roles,error:rolesError}=await admin.from("neomec_web_admins").select("user_id,role,active,created_at").order("created_at");
  if(rolesError)return reply(500,{error:"No se pudo consultar la lista de usuarios"});
  const {data:list,error:listError}=await admin.auth.admin.listUsers({page:1,perPage:1000});
  if(listError)return reply(500,{error:"No se pudo consultar el registro de usuarios"});
  const usersById=new Map(list.users.map((u:any)=>[u.id,u]));
  return reply(200,{users:(roles||[]).map((r:any)=>({id:r.user_id,email:usersById.get(r.user_id)?.email||"Cuenta sin correo",role:r.role,active:r.active,created_at:r.created_at}))});
 }
 if(body.action==="invite"){
  const email=String(body.email||"").trim().toLowerCase(),requestedRole=String(body.role||"editor");
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return reply(400,{error:"Correo electrónico inválido"});
  if(!["admin","editor"].includes(requestedRole))return reply(400,{error:"Nivel de acceso inválido"});
  if(requestedRole==="admin"&&actor.role!=="owner")return reply(403,{error:"Solo el administrador principal puede designar administradores adicionales"});
  const {data:list,error:listError}=await admin.auth.admin.listUsers({page:1,perPage:1000});if(listError)return reply(500,{error:"No se pudo consultar el registro de usuarios"});
  let target=list.users.find((u:any)=>u.email?.toLowerCase()===email);
  if(!target){const {data:inv,error:inviteError}=await admin.auth.admin.inviteUserByEmail(email);if(inviteError||!inv.user)return reply(400,{error:inviteError?.message||"No se pudo enviar la invitación"});target=inv.user;}
  if(target.id===user.id)return reply(400,{error:"No puedes cambiar tu propio nivel de acceso"});
  const {data:existing,error:existingError}=await admin.from("neomec_web_admins").select("role").eq("user_id",target.id).maybeSingle();
  if(existingError)return reply(500,{error:"No se pudo verificar el acceso existente"});
  if(existing?.role==="owner")return reply(403,{error:"La cuenta propietaria principal está protegida y no puede modificarse"});
  if(actor.role==="admin"&&existing?.role==="admin")return reply(403,{error:"Un administrador adicional no puede modificar a otro administrador"});
  const {error:upsertError}=await admin.from("neomec_web_admins").upsert({user_id:target.id,role:requestedRole,active:true,created_by:user.id},{onConflict:"user_id"});
  if(upsertError)return reply(500,{error:"No se pudo asignar el nivel de acceso"});
  return reply(200,{ok:true,message:requestedRole==="admin"?"Administrador adicional autorizado.":"Editor autorizado. Si es una cuenta nueva, debe aceptar la invitación por correo."});
 }
 if(body.action==="set_active"){
  const targetId=String(body.user_id||""),active=body.active===true;if(!/^[0-9a-f-]{36}$/i.test(targetId))return reply(400,{error:"Usuario inválido"});
  const {data:targetRole,error:targetRoleError}=await admin.from("neomec_web_admins").select("role").eq("user_id",targetId).maybeSingle();
  if(targetRoleError)return reply(500,{error:"No se pudo verificar el usuario"});
  if(!targetRole||targetRole.role==="owner")return reply(403,{error:"La cuenta propietaria principal no puede ser desactivada ni modificada"});
  if(actor.role==="admin"&&targetRole.role!=="editor")return reply(403,{error:"Un administrador adicional solo puede gestionar editores"});
  const {data:updated,error:updateError}=await admin.from("neomec_web_admins").update({active}).eq("user_id",targetId).select("user_id").maybeSingle();
  if(updateError)return reply(500,{error:"No se pudo actualizar el permiso"});
  if(!updated)return reply(404,{error:"Usuario autorizado no encontrado"});
  return reply(200,{ok:true,message:active?"Acceso reactivado":"Acceso retirado"});
 }
 return reply(400,{error:"Acción desconocida"});
});
