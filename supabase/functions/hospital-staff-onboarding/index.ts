import {createClient} from "npm:@supabase/supabase-js@2.49.4";
const origin="https://kpm-health-care-portal.pages.dev",setup=origin+"/auth/production-setup.html";
const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store","Content-Type":"application/json","Vary":"Origin"};
const reply=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers});
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const roles=["doctor","nurse","receptionist","accountant","pharmacist","lab_technician"];
const customModules=["patients","appointments","consultation","lab","reports","prescriptions","pharmacy","followups","billing","notifications"];
const qualifiedModules=["consultation","lab","reports","prescriptions","pharmacy","followups"];
function customSelection(b:any){
 const modules=Array.isArray(b.modules)?[...new Set<string>(b.modules)]:[];
 const qualification=typeof b.qualification_reference==="string"?b.qualification_reference.trim():"";
 if(!modules.length||modules.length>10||modules.some(x=>typeof x!=="string"||!customModules.includes(x)))return null;
 if(modules.some(x=>qualifiedModules.includes(x))&&(b.qualification_verified!==true||qualification.length<5||qualification.length>240||/[\x00-\x1f\x7f]/.test(qualification)))return null;
 return {modules,qualification,verified:b.qualification_verified===true};
}
const usernamePattern=/^[a-z0-9][a-z0-9._-]{2,47}$/;
const validPassword=(v:unknown)=>typeof v==="string"&&v.length>=8&&v.length<=72&&new TextEncoder().encode(v).length<=72;
const internalEmail=(username:string)=>username+"@staff.kpm.invalid";
const isEmployee=(u:any)=>u?.app_metadata?.kpm_employee===true;
const initialPending=(u:any)=>u?.app_metadata?.kpm_password_pending===true;
async function allRows(query:any){const rows:any[]=[];for(let from=0;;from+=200){const {data,error}=await query.range(from,from+199);if(error)throw error;if(!Array.isArray(data))throw Error('Directory unavailable');rows.push(...data);if(data.length<200)return rows;}}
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
  const actor=u.user.id,raw=await req.text();if(raw.length>2048)return reply(413,{error:"Request too large"});
  let b;try{b=JSON.parse(raw)}catch{return reply(400,{error:"Invalid request"})}
  if(!b||!["self","list","invite","create_employee","change_employee_password","approve","revoke"].includes(b.action))return reply(400,{error:"Invalid action"});
  // Verify only the authenticated caller’s own memberships before any privileged action.
  const admin=createClient(url,secret,opts);
  const {data:own,error:oe}=await admin.from("memberships").select("hospital_id,role,active").eq("user_id",actor).in("role",["hospital_admin",...roles]).limit(100);
  if(oe||!own?.length)return reply(403,{error:"Verified staff membership required"});
  async function approved(h:string,uid:string,entity:string){
    const {data,error}=await admin.from("audit_events").select("operation").eq("hospital_id",h).eq("record_id",uid).eq("entity",entity).order("id",{ascending:false}).limit(1);
    if(error)throw error;return data[0]?.operation==="APPROVE";
  }
  if(b.action==="change_employee_password"){
    if(!isEmployee(u.user)||!initialPending(u.user)||!own.some(m=>roles.includes(m.role)&&!m.active)||!validPassword(b.password))return reply(403,{error:"Initial password change unavailable or password invalid"});
    const {error}=await admin.auth.admin.updateUserById(actor,{password:b.password,app_metadata:{kpm_password_pending:false}});
    if(error)return reply(400,{error:"Password change failed. Choose a strong new password."});
    return reply(200,{changed:true});
  }
  if(b.action==="self"){
    const {data:custom,error:ce}=await admin.from("custom_staff_roles").select("hospital_id,modules").eq("user_id",actor);if(ce)throw ce;const customBy=new Map(custom.map(x=>[x.hospital_id,x.modules]));
    if(isEmployee(u.user)&&initialPending(u.user))return reply(200,{password_change_required:true});
    const items=[];
    for(const m of own){
      const {data:h,error}=await admin.from("hospitals").select("id,name,code,active").eq("id",m.hospital_id).maybeSingle();
      if(error)throw error;if(!h)continue;
      const reviewed=await approved(h.id,actor,m.role==="hospital_admin"?"hospital_admin_onboarding":"staff_onboarding_"+m.role);
      items.push({id:h.id,name:h.name,code:h.code,role:m.role,approved:reviewed,hospital_active:h.active,membership_active:m.active,can_manage:m.role==="hospital_admin"&&reviewed&&h.active===m.active,custom_modules:customBy.get(h.id)||null});
    }
    return reply(200,{items});
  }
  if(isEmployee(u.user)&&initialPending(u.user))return reply(403,{error:"Complete your initial password setup"});
  const id=typeof b.hospital_id==="string"?b.hospital_id:"";
  if(!uuid.test(id)||!own.some(m=>m.hospital_id===id&&m.role==="hospital_admin")||!await approved(id,actor,"hospital_admin_onboarding"))return reply(403,{error:"Approved hospital administrator required"});
  const {data:h,error:he}=await admin.from("hospitals").select("id,active,code").eq("id",id).maybeSingle();
  if(he||!h||!own.some(m=>m.hospital_id===id&&m.role==="hospital_admin"&&m.active===h.active))return reply(403,{error:"Hospital administrator unavailable"});
  if(h.active){const {data:ready,error:re}=await scoped.rpc("kpm_clinical_ready",{h:id});if(re||ready!==true)return reply(403,{error:"A released hospital and a verified sign-in are required"});}
  // Reject creation before Auth is called. The database seat trigger remains
  // authoritative for races (another user may take the last seat meanwhile).
  if(["create_employee","invite"].includes(b.action)){
    const {data:plan,error:planError}=await scoped.rpc("kpm_plan_access",{h:id});
    if(planError||!plan||typeof plan!=="object")return reply(503,{error:"Unable to verify user licenses. Refresh and try again."});
    if(!plan.plan_key)return reply(409,{error:"No subscription plan assigned. Contact Super Admin in Account Security."});
    if(plan.term_status==="expired")return reply(409,{error:"Subscription expired. Renew in Account Security."});
    if(plan.term_status!=="active"||!Object.prototype.hasOwnProperty.call(plan,"included_users"))return reply(503,{error:"Unable to verify user licenses. Refresh and try again."});
    if(plan.included_users!==null){
      const used=Number(plan.licensed_users),limit=Number(plan.seat_limit);
      if(plan.licensed_users==null||plan.seat_limit==null||!Number.isSafeInteger(used)||!Number.isSafeInteger(limit)||used<0||limit<1)return reply(503,{error:"Unable to verify user licenses. Refresh and try again."});
      if(used>=limit)return reply(409,{error:"No user licenses available. Request additional users in Account Security."});
    }
  }
  const members=await allRows(admin.from("memberships").select("user_id,role,active").eq("hospital_id",id).in("role",roles).order("role").order("user_id"));
  const custom=await allRows(admin.from("custom_staff_roles").select("user_id,modules").eq("hospital_id",id).order("user_id"));
  const customBy=new Map(custom.map(x=>[x.user_id,x.modules]));
  const combined=await allRows(admin.from("doctor_admin_grants").select("user_id,enabled,roles,managed_roles").eq("hospital_id",id).order("user_id"));const combinedBy=new Map(combined.map(x=>[x.user_id,x]));
  const customRequested=b.role==="custom";
  const selection=customRequested&&["create_employee","invite"].includes(b.action)?customSelection(b):null;
  if(customRequested&&["create_employee","invite"].includes(b.action)&&(!selection||!h.active))return reply(400,{error:"Select modules and verify clinical qualifications. Custom Role requires an active hospital."});
  async function stage(uid:string,role:string){
    if(role==="custom"&&selection)return await admin.rpc("kpm_stage_custom_staff",{h:id,target:uid,actor,requested:selection.modules,qualification:selection.qualification,verified:selection.verified});
    return await admin.from("memberships").insert({hospital_id:id,user_id:uid,role,active:false});
  }
  async function identityRPC(op:string,payload:Record<string,unknown>={}){
    const {data,error}=await admin.rpc("kpm_staff_identity_reservation",{h:id,actor,op,payload});
    if(error||!data)throw Error("Staff identity check unavailable");
    return data;
  }
  const claimedDisplay=typeof b.staff_display_name==="string"?b.staff_display_name.trim():"";
  const identityRole=String(b.role||"");
  const clinicalIdentity=["doctor","nurse","pharmacist","lab_technician"].includes(identityRole)||(identityRole==="custom"&&!!selection?.modules.some(x=>qualifiedModules.includes(x)));
  async function reserveIdentity(login:string,reference:string){
    if(claimedDisplay.length<2||claimedDisplay.length>120||/[\x00-\x1f\x7f]/.test(claimedDisplay))return {error:reply(400,{error:"Enter the staff member’s actual full name."})};
    const credential=typeof b.identity_credential_reference==="string"?b.identity_credential_reference.trim():"";
    if(reference&&!/^[A-Za-z0-9][A-Za-z0-9._/-]{2,79}$/.test(reference))return {error:reply(400,{error:"Enter the actual valid employee ID or staff reference."})};
    if(credential&&(credential.length<5||credential.length>240||/[\x00-\x1f\x7f]/.test(credential)))return {error:reply(400,{error:"Enter a valid independently verified credential reference."})};
    const result=await identityRPC("reserve",{display_name:claimedDisplay,staff_reference:reference,login_label:login,role:identityRole,clinical_identity:clinicalIdentity,credential_reference:credential,distinct_person_verified:b.identity_distinct_verified===true,match_token:typeof b.identity_match_token==="string"?b.identity_match_token:""});
    if(!result.reserved)return {error:reply(409,{error:result.pending?"A matching account is being created or needs reconciliation. Check the existing staff account before retrying.":result.can_disambiguate?"A matching staff name exists in this hospital. Use that account if it is the same person; only verify a different person if independently confirmed.":"This employee ID or login already belongs to a staff account. Use View / Manage on the existing account.",duplicate_matches:result.matches,identity_match_token:result.match_token,can_disambiguate:result.can_disambiguate,clinical_identity:clinicalIdentity})};
    return {token:String(result.reservation_id)};
  }
  function definiteAuthRejection(error:any){return [400,409,422].includes(Number(error?.status))&&["email_exists","user_already_exists","weak_password","validation_failed","email_address_invalid","bad_json"].includes(String(error?.code||""));}
  async function releaseIdentity(token:string){try{return (await identityRPC("release",{reservation_id:token})).released===true;}catch{return false;}}
  async function finalizeIdentity(token:string,uid:string){try{return (await identityRPC("finalize",{reservation_id:token,user_id:uid})).linked===true;}catch{return false;}}
  if(b.action==="approve"&&h.active){
    if(!uuid.test(String(b.user_id)))return reply(400,{error:"Invalid employee"});
    const checked=await identityRPC("approval_name",{user_id:b.user_id,display_name:typeof b.display_name==="string"?b.display_name:null});
    if(checked.allowed!==true)return reply(409,{error:"The verified name must match the staff account’s recorded name. Confirm the real identity; contact KPM for an audited name correction."});
  }
  if(customRequested&&["approve","revoke"].includes(b.action)){
    const target=String(b.user_id);
    if(!h.active||!uuid.test(target)||!customBy.has(target))return reply(409,{error:"Custom role account unavailable."});
    const {error}=await scoped.rpc("kpm_review_custom_staff",{h:id,target,activate:b.action==="approve",display:typeof b.display_name==="string"?b.display_name:null});
    if(error)return reply(409,{error:"Custom staff review failed. Verify account setup and clinical qualification."});
    b.action="list";
    const updated=await allRows(admin.from("memberships").select("user_id,role,active").eq("hospital_id",id).in("role",roles).order("role").order("user_id"));members.splice(0,members.length,...updated);
  }
  if(b.action==="create_employee"){
    const role=String(b.role),username=typeof b.username==="string"?b.username.trim().toLowerCase():"";
    const loginType=b.login_type;
    if((!roles.includes(role)&&!(role==="custom"&&selection))||!usernamePattern.test(username)||(username.includes("..")||username.endsWith("."))||!["employee_id","employee_name"].includes(loginType)||!validPassword(b.password))return reply(400,{error:"Enter a unique username (3–48 letters, numbers, dots, underscores or hyphens), staff role and strong temporary password (8–72 bytes)."});
    const email=internalEmail(username);
    const reference=loginType==='employee_id'?username:typeof b.identity_staff_reference==='string'?b.identity_staff_reference.trim():'';
    const reservation=await reserveIdentity(username,reference);if(reservation.error)return reservation.error;const token=reservation.token!;
    // Reserved internal login only; not a real mailbox. The administrator verifies employee identity.
    const {data:i,error:ie}=await admin.auth.admin.createUser({email,password:b.password,email_confirm:true,app_metadata:{kpm_employee:true,kpm_username:username,kpm_login_type:loginType,kpm_hospital_id:id,kpm_password_pending:true}});
    if(ie||!i?.user?.id||i.user.email?.toLowerCase()!==email){if(!i?.user?.id&&definiteAuthRejection(ie))await releaseIdentity(token);return reply(409,{error:"Unable to create employee. Username may already exist or password may be invalid. If the outcome is uncertain, contact KPM before retrying."});}
    const uid=i.user.id;
    const {error:e}=await stage(uid,role);
    if(e){const {error:cleanup}=await admin.auth.admin.deleteUser(uid);if(!cleanup)await releaseIdentity(token);const seat=typeof e.message==="string"&&e.message.startsWith("Licensed user limit reached.");return reply(seat&&!cleanup?409:503,{error:cleanup?"Account staging incomplete; contact KPM before retrying.":seat?e.message:"Could not stage employee; retry."});}
    if(!await finalizeIdentity(token,uid))return reply(503,{error:"Employee staged inactive; identity reconciliation required. Contact KPM before retrying."});
    const {error:a}=await admin.from("audit_events").insert({hospital_id:id,actor_id:actor,entity:"staff_employee_"+role,operation:"INSERT",record_id:uid});
    if(a)return reply(503,{error:"Employee staged inactive, but audit incomplete. Contact KPM before retrying."});
    return reply(201,{username});
  }
  if(b.action==="invite"){
    const role=String(b.role),email=typeof b.email==="string"?b.email.trim().toLowerCase():"";
    if((!roles.includes(role)&&!(role==="custom"&&selection))||email.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||email.split("@").length!==2||email.endsWith(".kpm.invalid")||email.endsWith("@kpm.invalid"))return reply(400,{error:"Invalid email or staff role"});
    const reference=typeof b.identity_staff_reference==="string"?b.identity_staff_reference.trim():"";
    const reservation=await reserveIdentity(email,reference);if(reservation.error)return reservation.error;const token=reservation.token!;
    let scanned=false;
    for(let page=1;page<=10;page++){
      const {data,error}=await admin.auth.admin.listUsers({page,perPage:1000});
      if(error){await releaseIdentity(token);throw error;}if(data.users.some(x=>x.email?.toLowerCase()===email)){await releaseIdentity(token);return reply(409,{error:"Account already exists. Contact KPM for reassignment or recovery."});}
      if(data.users.length<1000){scanned=true;break;}
    }
    if(!scanned){await releaseIdentity(token);return reply(503,{error:"Account check requires a trusted operator"});}
    const {data:i,error:ie}=await admin.auth.admin.generateLink({type:"invite",email,options:{redirectTo:setup}});
    if(ie||!i?.user?.id||!i.properties?.hashed_token||i.user.email?.toLowerCase()!==email||i.user.email_confirmed_at){if(!i?.user?.id&&definiteAuthRejection(ie))await releaseIdentity(token);return reply(409,{error:"Unable to generate a new staff invitation. If the outcome is uncertain, contact KPM before retrying."});}
    const {error:e}=await stage(i.user.id,role);
    if(e){const {error:cleanup}=await admin.auth.admin.deleteUser(i.user.id);if(!cleanup)await releaseIdentity(token);const seat=typeof e.message==="string"&&e.message.startsWith("Licensed user limit reached.");return reply(seat&&!cleanup?409:503,{error:cleanup?"Invitation incomplete. Contact KPM before retrying.":seat?e.message:"Invitation could not be staged."});}
    if(!await finalizeIdentity(token,i.user.id))return reply(503,{error:"Invitation staged inactive; identity reconciliation required. Contact KPM before retrying."});
    const {error:a}=await admin.from("audit_events").insert({hospital_id:id,actor_id:actor,entity:"staff_invitation_"+role,operation:"INSERT",record_id:i.user.id});
    if(a)return reply(503,{error:"Invitation audit incomplete. Contact KPM."});
    return reply(200,{link:setup+"#"+new URLSearchParams({type:"invite",token_hash:i.properties.hashed_token})});
  }
  if(b.action!=="list"&&(customBy.has(b.user_id)||combinedBy.get(b.user_id)?.managed_roles.includes(b.role)||!roles.includes(b.role)||!uuid.test(String(b.user_id))||!members.some(m=>m.user_id===b.user_id&&m.role===b.role&&(h.active||!m.active))))return reply(409,{error:"Only staged staff can be reviewed"});
  const identityNames=await identityRPC("list_names");
  const list=[];
  for(const m of members){
    const {data:a,error:ae}=await admin.auth.admin.getUserById(m.user_id);
    const {data:f,error:fe}=await admin.auth.admin.mfa.listFactors({userId:m.user_id});
    if(ae)throw Error("Verification unavailable");
    const employee=isEmployee(a.user)&&a.user.app_metadata.kpm_hospital_id===id,verified=employee?!initialPending(a.user):!!a.user?.email_confirmed_at,mfa=!fe&&!!f?.factors?.some(x=>x.factor_type==="totp"&&x.status==="verified");
    const entity="staff_onboarding_"+m.role;
    let reviewed=await approved(id,m.user_id,entity);
    if(b.action!=="list"&&m.user_id===b.user_id&&m.role===b.role){
      if(b.action==="approve"&&!verified)return reply(409,{error:"Staff member must complete account setup"});
      const desired=b.action==="approve";
      if(h.active){const {error:reviewError}=await scoped.rpc("kpm_review_active_staff",{h:id,target:m.user_id,r:m.role,activate:desired,display:typeof b.display_name==="string"?b.display_name:null});if(reviewError)return reply(409,{error:"Staff review failed. Verify the account, permissions and display name."});reviewed=desired;m.active=desired;}
      else if(desired!==reviewed){
        const {error}=await admin.from("audit_events").insert({hospital_id:id,actor_id:actor,entity,operation:desired?"APPROVE":"REVOKE",record_id:m.user_id});
        if(error)throw error;reviewed=desired;
      }
    }
    list.push({user_id:m.user_id,identity_name:identityNames[m.user_id]||null,role:m.role,email:employee?null:a.user?.email||"Unknown",username:employee?a.user.app_metadata.kpm_username:null,account_type:employee?"employee":"email",verified,mfa,approved:reviewed,membership_active:m.active});
  }
  const grouped=[];
  const seen=new Set<string>();
  for(const row of list){
   const dual=combinedBy.get(row.user_id);
   if(dual&&dual.enabled&&dual.roles.includes(row.role)){
    const key="dual:"+row.user_id;if(seen.has(key))continue;seen.add(key);
    const all=list.filter(x=>x.user_id===row.user_id&&dual.roles.includes(x.role));
    grouped.push({...row,role:"doctor_admin",qualified_roles:dual.roles,verified:row.verified,approved:dual.enabled&&all.length>0&&all.every(x=>x.approved),membership_active:dual.enabled&&all.length>0&&all.every(x=>x.membership_active)});continue;
   }
   const selected=customBy.get(row.user_id);
   if(!selected){grouped.push(row);continue;}
   if(seen.has(row.user_id))continue;
   seen.add(row.user_id);
   const all=list.filter(x=>x.user_id===row.user_id);
   grouped.push({...row,role:"custom",modules:selected,qualified_roles:all.map(x=>x.role),verified:all.every(x=>x.verified),approved:all.every(x=>x.approved),membership_active:all.every(x=>x.membership_active)});
  }
  return reply(200,{staff:grouped,hospital_active:h.active});
 }catch{return reply(500,{error:"Staff onboarding unavailable. Contact KPM if retry fails."})}
});
