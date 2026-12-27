import {createClient} from "npm:@supabase/supabase-js@2.49.4";
const origin="https://kpm-health-care-portal.pages.dev",setup=origin+"/auth/production-setup.html";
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
 const raw=await req.text();if(raw.length>2048)return reply(413,{error:"Request too large"});
 let b;try{b=JSON.parse(raw)}catch{return reply(400,{error:"Invalid request"})}
 if(!b||!["invite","list"].includes(b.action)||!uuid.test(b.hospital_id))return reply(400,{error:"Invalid request"});
 const h=b.hospital_id;
 const scoped=createClient(url,anon,{...opts,global:{headers:{Authorization:bearer}}});
 const {data:u,error:ue}=await scoped.auth.getUser(bearer.slice(7));
 if(ue||!u.user?.id||!u.user.email_confirmed_at||u.user.is_anonymous||u.user.app_metadata?.kpm_password_pending===true)return reply(401,{error:"Verified session required"});
 const {data:ready,error:re}=await scoped.rpc("kpm_clinical_ready",{h});
 if(re||ready!==true)return reply(403,{error:"A released hospital and a verified sign-in are required"});
 const admin=createClient(url,secret,opts);
 const {data:m,error:me}=await admin.from("memberships").select("user_id").eq("hospital_id",h).eq("user_id",u.user.id).eq("role","hospital_admin").eq("active",true).maybeSingle();
 if(me||!m)return reply(403,{error:"Hospital administrator required"});
 const {data:plan,error:planError}=await scoped.rpc("kpm_plan_access",{h});
 if(planError||!Array.isArray(plan?.modules)||!plan.modules.includes("patient-app"))return reply(403,{error:"Patient app is unavailable for this hospital plan"});
 if(b.action==="list"){
  const {data:links,error:le}=await admin.from("patient_accounts").select("patient_id,user_id").eq("hospital_id",h).limit(250);if(le)throw le;
  const ids=links.map(x=>x.user_id);
  const {data:members,error:se}=ids.length?await admin.from("memberships").select("user_id,active").eq("hospital_id",h).eq("role","patient").in("user_id",ids):{data:[],error:null};if(se)throw se;
  return reply(200,{links:links.map(x=>({patient_id:x.patient_id,active:members.some(y=>y.user_id===x.user_id&&y.active)}))});
 }
 const p=b.patient_id,email=typeof b.email==="string"?b.email.trim().toLowerCase():"";
 if(!uuid.test(p)||email.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||email.split("@").length!==2||email.endsWith(".invalid"))return reply(400,{error:"Valid patient record and email required"});
 const {data:patient,error:pe}=await scoped.from("patients").select("id").eq("hospital_id",h).eq("id",p).maybeSingle();if(pe||!patient)return reply(404,{error:"Patient unavailable"});
 const {data:link,error:le}=await admin.from("patient_accounts").select("patient_id").eq("hospital_id",h).eq("patient_id",p).maybeSingle();if(le||link)return reply(409,{error:"An account is already linked to this record"});
 let scanned=false;for(let page=1;page<=10;page++){const {data,error}=await admin.auth.admin.listUsers({page,perPage:1000});if(error)throw error;if(data.users.some(x=>x.email?.toLowerCase()===email))return reply(409,{error:"Email already registered; contact KPM for verified account recovery"});if(data.users.length<1000){scanned=true;break;}}
 if(!scanned)return reply(503,{error:"Account check requires trusted operator"});
 const {data:i,error:ie}=await admin.auth.admin.generateLink({type:"invite",email,options:{redirectTo:setup}});
 if(ie||!i?.user?.id||!i.properties?.hashed_token||i.user.email?.toLowerCase()!==email||i.user.email_confirmed_at)return reply(409,{error:"Unable to create new invitation"});
 const {error:e}=await admin.rpc("kpm_stage_patient_account",{h,p,target:i.user.id,actor:u.user.id});
 if(e)return reply(503,{error:"Invitation not linked. Contact KPM for cleanup; do not retry automatically."});
 return reply(200,{link:setup+"#"+new URLSearchParams({type:"invite",token_hash:i.properties.hashed_token})});
 }catch{return reply(500,{error:"Patient invitation unavailable"})}
});