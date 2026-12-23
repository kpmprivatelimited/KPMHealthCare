import {createClient} from "npm:@supabase/supabase-js@2.49.4";
const origin="https://kpm-health-care-portal.pages.dev";
const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store","Content-Type":"application/json","Vary":"Origin"};
const reply=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers});
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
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
  if(ue||!u.user?.id||!u.user.email_confirmed_at||u.user.is_anonymous||u.user.app_metadata?.kpm_password_pending===true)return reply(401,{error:"Session not verified"});
  // Explicit platform role verification; clinical RLS is unchanged.
  const admin=createClient(url,secret,opts);
  const {data:role,error:re}=await admin.from("platform_admins").select("user_id").eq("user_id",u.user.id).maybeSingle();
  if(re||!role)return reply(403,{error:"Verified Super Admin access required"});
  const raw=await req.text();if(raw.length>2048)return reply(413,{error:"Request too large"});
  let b;try{b=JSON.parse(raw)}catch{return reply(400,{error:"Invalid request"})}
  const name=typeof b?.name==="string"?b.name.trim().replace(/\s+/g," "):"",code=typeof b?.code==="string"?b.code.trim().toUpperCase():"";
  if(name.length<2||name.length>120||/[\u0000-\u001f\u007f]/.test(name)||!(/^[A-Z0-9][A-Z0-9-]{1,29}$/).test(code)||code.startsWith("DEMO-"))return reply(400,{error:"Enter a hospital name and a unique production code (2–30 letters, numbers or hyphens)."});
  const {data:h,error:he}=await admin.from("hospitals").insert({name,code,active:false}).select("id,name,code,active").single();
  if(he?.code==="23505")return reply(409,{error:"Hospital code already exists"});
  if(he||!h||h.active)return reply(503,{error:"Hospital could not be staged"});
  const {error:ae}=await admin.from("audit_events").insert({hospital_id:h.id,actor_id:u.user.id,entity:"hospital_onboarding",operation:"INSERT",record_id:h.id});
  if(ae)return reply(503,{error:"Hospital was created inactive, but audit recording failed. Refresh the directory and contact the operator; do not create it again."});
  return reply(201,{hospital:h});
 }catch{return reply(500,{error:"Hospital onboarding unavailable. Refresh the directory before retrying."})}
});
