import {createClient} from "npm:@supabase/supabase-js@2.49.4";
const origin="https://kpm-health-care-portal.pages.dev";
const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store","Content-Type":"application/json","Vary":"Origin"};
const reply=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers});
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const roles=["hospital_admin","doctor","nurse","receptionist","accountant","pharmacist","lab_technician","patient"];
Deno.serve(async(req:Request)=>{
 if(req.headers.get("origin")!==origin)return reply(403,{error:"Origin not allowed"});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return reply(405,{error:"Method not allowed"});
 const bearer=req.headers.get("authorization")||"";
 if(!/^Bearer [^ ]+$/.test(bearer))return reply(401,{error:"Sign in required"});
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),secret=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!anon||!secret)return reply(503,{error:"Service unavailable"});
 try{
  const scoped=createClient(url,anon,opts);
  const {data:u,error:ue}=await scoped.auth.getUser(bearer.slice(7));
  if(ue||!u.user?.id||!u.user.email_confirmed_at||u.user.is_anonymous)return reply(401,{error:"Verified account required"});
  const actor=u.user.id;
  if(u.user.app_metadata?.kpm_employee===true&&u.user.app_metadata?.kpm_password_pending===true)return reply(200,{mode:"setup"});
  // Only business directory/status and the caller's own onboarding assignments.
  // No request-supplied user or hospital IDs, and no writes or patient data.
  const admin=createClient(url,secret,opts);
  const {data:platform,error:pe}=await admin.from("platform_admins").select("user_id").eq("user_id",actor).maybeSingle();
  if(pe)throw pe;
  if(platform){
   const {data:rows,error:he}=await admin.from("hospitals").select("id,name,code,active").order("name").limit(1000);
   if(he)throw he;return reply(200,{mode:"super",hospitals:rows});
  }
  const {data:own,error:oe}=await admin.from("memberships").select("hospital_id,role,active").eq("user_id",actor).in("role",roles).limit(100);
  if(oe)throw oe;
  if(!own?.length)return reply(200,{mode:"unassigned"});
  const ids=[...new Set(own.map(m=>m.hospital_id))];
  const {data:hs,error:he}=await admin.from("hospitals").select("id,name,code,active").in("id",ids);
  if(he)throw he;
  const {data:custom,error:ce}=await admin.from("custom_staff_roles").select("hospital_id,modules").eq("user_id",actor);
  if(ce)throw ce;
  const customBy=new Map(custom.map(x=>[x.hospital_id,x.modules]));
  const items=[];
  for(const m of own){
   const h=hs.find(x=>x.id===m.hospital_id);if(!h)continue;
   if(m.role==="patient"){
    const {data:link,error:le}=await admin.from("patient_accounts").select("user_id").eq("hospital_id",h.id).eq("user_id",actor).limit(1);
    if(le)throw le;if(!link?.length||!m.active||!h.active)continue;
    items.push({id:h.id,name:h.name,code:h.code,role:"patient",approved:true,hospital_active:h.active,membership_active:m.active,can_manage:false});continue;
   }
   const entity=m.role==="hospital_admin"?"hospital_admin_onboarding":"staff_onboarding_"+m.role;
   const {data:a,error:ae}=await admin.from("audit_events").select("operation").eq("hospital_id",h.id).eq("record_id",actor).eq("entity",entity).order("id",{ascending:false}).limit(1);
   if(ae)throw ae;
   items.push({id:h.id,name:h.name,code:h.code,role:m.role,approved:a[0]?.operation==="APPROVE",hospital_active:h.active,membership_active:m.active,can_manage:m.role==="hospital_admin"&&a[0]?.operation==="APPROVE"&&h.active===m.active,custom_modules:customBy.get(h.id)||null});
  }
  return reply(200,{mode:"staff",items});
 }catch{return reply(500,{error:"Account overview unavailable"})}
});
