import {createClient} from "npm:@supabase/supabase-js@2.49.4";
const origin="https://kpm-health-care-portal.pages.dev";
const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store","Content-Type":"application/json","Vary":"Origin"};
const reply=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers});
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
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
  const raw=await req.text();if(raw.length>2048)return reply(413,{error:"Request too large"});
  let body;try{body=JSON.parse(raw)}catch{return reply(400,{error:"Invalid request"})}
  if(!body||!["status","approve","revoke","self"].includes(body.action))return reply(400,{error:"Invalid action"});
  const actor=u.user.id;
  const admin=createClient(url,secret,opts);
  const {data:role,error:re}=await admin.from("platform_admins").select("user_id").eq("user_id",actor).maybeSingle();
  if(re)return reply(403,{error:"Permission check failed"});
  async function approval(hospital:string,user:string){
    const {data,error}=await admin.from("audit_events").select("operation").eq("hospital_id",hospital).eq("record_id",user).eq("entity","hospital_admin_onboarding").order("id",{ascending:false}).limit(1);
    if(error)throw error;return data[0]?.operation==="APPROVE";
  }
  if(body.action==="self"){
    // Only the authenticated caller’s own administrator membership may be read.
    const {data:own,error}=await admin.from("memberships").select("hospital_id,active").eq("user_id",actor).eq("role","hospital_admin").limit(100);
    if(error||!own?.length)return reply(403,{error:"No verified hospital administrator membership"});
    const hospitals=[];
    for(const m of own){
      const {data:h,error:he}=await admin.from("hospitals").select("id,name,code,active").eq("id",m.hospital_id).maybeSingle();
      if(he)throw he;
      if(h)hospitals.push({name:h.name,code:h.code,hospital_active:h.active,membership_active:m.active,approved:await approval(h.id,actor)});
    }
    return reply(200,{hospitals});
  }
  if(!role)return reply(403,{error:"Verified Super Admin access required"});
  const id=typeof body.hospital_id==="string"?body.hospital_id:"";
  if(!uuid.test(id))return reply(400,{error:"Select a hospital"});
  const {data:h,error:he}=await admin.from("hospitals").select("id,active").eq("id",id).maybeSingle();
  if(he||!h)return reply(403,{error:"Hospital not authorized"});
  const {data:members,error:me}=await admin.from("memberships").select("user_id,active").eq("hospital_id",id).eq("role","hospital_admin").limit(100);
  if(me)throw me;
  if(body.action!=="status"&&(h.active||!uuid.test(String(body.user_id))||!members.some(m=>m.user_id===body.user_id&&!m.active)))return reply(409,{error:"Only staged administrators at inactive hospitals may be reviewed"});
  const list=[];
  for(const m of members){
    const {data:a,error:ae}=await admin.auth.admin.getUserById(m.user_id);
    if(ae)throw Error("Verification unavailable");
    if(a.user?.app_metadata?.kpm_employee===true){if(body.action!=="status"&&body.user_id===m.user_id)return reply(403,{error:"Employee administrators are managed by their hospital"});continue;}
    const {data:f,error:fe}=await admin.auth.admin.mfa.listFactors({userId:m.user_id});
    const verified=!!a.user?.email_confirmed_at;
    const mfa=!fe&&!!f?.factors?.some(x=>x.status==="verified"&&x.factor_type==="totp");
    let approved=await approval(id,m.user_id);
    if(body.action!=="status"&&body.user_id===m.user_id){
      if(body.action==="approve"&&!verified)return reply(409,{error:"The administrator must confirm their invitation"});
      const desired=body.action==="approve";
      if(desired!==approved){
        const {error:ae}=await admin.from("audit_events").insert({hospital_id:id,actor_id:actor,entity:"hospital_admin_onboarding",operation:desired?"APPROVE":"REVOKE",record_id:m.user_id});
        if(ae)throw ae;
        approved=desired;
      }
    }
    list.push({user_id:m.user_id,email:a.user?.email||"Unknown",verified,mfa,membership_active:m.active,approved});
  }
  return reply(200,{hospital_active:h.active,administrators:list});
 }catch{return reply(500,{error:"Unable to check onboarding. Try again or contact the operator."})}
});
