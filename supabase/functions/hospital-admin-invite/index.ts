import { createClient } from "npm:@supabase/supabase-js@2.49.4";
const origin="https://kpm-health-care-portal.pages.dev";
const setup=origin+"/auth/production-setup.html";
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
    // Auth validates token; the server checks the caller’s exact platform role.
    const scoped=createClient(url,anon,{...opts,global:{headers:{Authorization:bearer}}});
    const {data:u,error:ue}=await scoped.auth.getUser(bearer.slice(7));
    if(ue||!u.user?.id||!u.user.email_confirmed_at||u.user.is_anonymous||u.user.app_metadata?.kpm_password_pending===true)return reply(401,{error:"Session not verified"});
    const admin=createClient(url,secret,opts);
    const {data:role,error:re}=await admin.from("platform_admins").select("user_id").eq("user_id",u.user.id).maybeSingle();
    if(re||!role)return reply(403,{error:"Verified Super Admin access required"});
    const raw=await req.text();if(raw.length>2048)return reply(413,{error:"Request too large"});
    let body;try{body=JSON.parse(raw)}catch{return reply(400,{error:"Invalid request"})}
    const email=typeof body.email==="string"?body.email.trim().toLowerCase():"";
    const id=typeof body.hospital_id==="string"?body.hospital_id:"";
    if(email.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||email.split("@").length!==2||email.endsWith(".kpm.invalid")||email.endsWith("@kpm.invalid")||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))return reply(400,{error:"Select a hospital and enter a valid email"});
    const {data: hospital,error:he}=await admin.from("hospitals").select("id,active").eq("id",id).maybeSingle();
    if(he||!hospital||hospital.active)return reply(403,{error:"Only inactive onboarding hospitals can receive invitations"});
    // Never generate a privileged login link for an existing account.
    let fullyScanned=false;
    for(let page=1;page<=10;page++){
      const {data:users,error}=await admin.auth.admin.listUsers({page,perPage:1000});
      if(error)return reply(503,{error:"Account check unavailable"});
      if(users.users.some(x=>x.email?.toLowerCase()===email))return reply(409,{error:"Account already exists. Contact the trusted operator for recovery or reassignment."});
      if(users.users.length<1000){fullyScanned=true;break;}
    }
    if(!fullyScanned)return reply(503,{error:"Account check requires an operator"});
    const {data:existing,error:ee}=await admin.from("memberships").select("user_id").eq("hospital_id",id).eq("role","hospital_admin").limit(1);
    if(ee)return reply(503,{error:"Membership check unavailable"});
    if(existing.length)return reply(409,{error:"This hospital already has a staged administrator. Contact the operator to review the invitation."});
    const {data:invite,error:ie}=await admin.auth.admin.generateLink({type:"invite",email,options:{redirectTo:setup}});
    if(ie||!invite?.user?.id||!invite.properties?.hashed_token)return reply(409,{error:"Invitation could not be generated. Check account status."});
    if(invite.user.email?.toLowerCase()!==email||invite.user.email_confirmed_at)return reply(409,{error:"Account is not eligible for a new invitation"});
    const {error:me}=await admin.from("memberships").insert({hospital_id:id,user_id:invite.user.id,role:"hospital_admin",active:false});
    if(me)return reply(503,{error:"Invitation staged incompletely. Contact the operator before retrying."});
    const {error:ae}=await admin.from("audit_events").insert({hospital_id:id,actor_id:u.user.id,entity:"hospital_admin_invitation",operation:"INSERT",record_id:invite.user.id});
    if(ae)return reply(503,{error:"Invitation audit could not be recorded. Contact the operator."});
    // Fragment is never sent to the static host; it is consumed by verifyOtp after a deliberate click.
    const link=setup+"#"+new URLSearchParams({type:"invite",token_hash:invite.properties.hashed_token});
    return reply(200,{link});
  }catch{return reply(500,{error:"Invitation unavailable. Contact the operator."})}
});
