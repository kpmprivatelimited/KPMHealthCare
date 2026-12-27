import {createClient} from "npm:@supabase/supabase-js@2.49.4";
const origin="https://kpm-health-care-portal.pages.dev";
const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store","Content-Type":"application/json","Vary":"Origin"};
const reply=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers});
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validPassword=(p:unknown,min:number)=>typeof p==="string"&&p.length>=min&&new TextEncoder().encode(p).length<=72;
Deno.serve(async(req:Request)=>{
 if(req.headers.get("origin")!==origin)return reply(403,{error:"Origin not allowed"});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return reply(405,{error:"Method not allowed"});
 const bearer=req.headers.get("authorization")||"";
 if(!/^Bearer [^ ]+$/.test(bearer))return reply(401,{error:"Sign in required"});
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),secret=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!anon||!secret)return reply(503,{error:"Service unavailable"});
 try{
  const scoped=createClient(url,anon,{...opts,global:{headers:{Authorization:bearer}}});
  const {data:u,error:ue}=await scoped.auth.getUser(bearer.slice(7));
  if(ue||!u.user?.id||!u.user.email_confirmed_at||u.user.is_anonymous)return reply(401,{error:"Session not verified"});
  const actor=u.user.id,raw=await req.text();if(raw.length>2048)return reply(413,{error:"Request too large"});let b;try{b=JSON.parse(raw)}catch{return reply(400,{error:"Invalid request"})}
  if(!b||!["reset","complete"].includes(b.action))return reply(400,{error:"Invalid action"});
  const admin=createClient(url,secret,opts);
  if(b.action==="complete"){
   const meta=u.user.app_metadata||{};
   if(meta.kpm_employee!==true||meta.kpm_password_pending!==true||meta.kpm_password_recovery!==true||!uuid.test(String(meta.kpm_hospital_id))||!validPassword(b.password,8))return reply(403,{error:"Employee password recovery or password is invalid"});
   const {data:permitted,error:pe}=await scoped.rpc("kpm_employee_recovery_session_ready");
   if(pe||permitted!==true)return reply(403,{error:"Sign in using the temporary recovery password before setting a private password"});
   const {error}=await admin.auth.admin.updateUserById(actor,{password:b.password,app_metadata:{...meta,kpm_password_pending:false,kpm_password_recovery:false}});
   if(error)return reply(400,{error:"Password change failed. Choose a strong new password."});
   await admin.from("audit_events").insert({hospital_id:meta.kpm_hospital_id,actor_id:actor,entity:"employee_password_recovery",operation:"COMPLETE",record_id:actor});
   return reply(200,{changed:true});
  }
  const h=String(b.hospital_id||""),target=String(b.user_id||"");
  if(!uuid.test(h)||!uuid.test(target)||actor===target||b.identity_verified!==true||!validPassword(b.password,12))return reply(400,{error:"Verify employee identity, select a hospital employee and use a temporary password of at least 12 characters"});
  const {data:permitted,error:pe}=await scoped.rpc("kpm_employee_recovery_allowed",{h,target});
  if(pe||permitted!==true)return reply(403,{error:"Password reset is restricted to this hospital's verified employee accounts"});
  const {data:targetData,error:te}=await admin.auth.admin.getUserById(target);
  const employee=targetData?.user,meta=employee?.app_metadata||{};
  if(te||!employee||meta.kpm_employee!==true||meta.kpm_hospital_id!==h||employee.email!==String(meta.kpm_username)+"@staff.kpm.invalid")return reply(403,{error:"Verified employee unavailable"});
  const {error:ae}=await admin.from("audit_events").insert({hospital_id:h,actor_id:actor,entity:"employee_password_recovery",operation:"REQUEST",record_id:target});if(ae)return reply(503,{error:"Could not record reset approval. No password was changed."});
  const {error:resetError}=await admin.auth.admin.updateUserById(target,{password:b.password,app_metadata:{...meta,kpm_password_pending:true,kpm_password_recovery:true,kpm_password_reset_at:new Date().toISOString()}});
  if(resetError)return reply(400,{error:"Password reset unsuccessful. No confirmation was returned."});
  const {error:completeAudit}=await admin.from("audit_events").insert({hospital_id:h,actor_id:actor,entity:"employee_password_recovery",operation:"RESET",record_id:target});
  return reply(200,{changed:true,audit_warning:!!completeAudit});
 }catch{return reply(503,{error:"Employee recovery could not be confirmed. Try refreshing the staff directory."});}
});