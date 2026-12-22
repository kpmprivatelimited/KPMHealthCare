import { createSetupModule } from './setup.js?v=9';
import { createIntegrationModule } from './integrations.js?v=8';
import { createWorkflowModule } from './workflows.js?v=9';
import { createStaffModule } from './staff.js?v=6';
import { createPatientModule } from './patients.js?v=5';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';
const el = id => document.getElementById(id);
const status = message => { el('status').textContent = message; };
const dashboardStatus = message => { el('dashboard-status').textContent = message; };
let client, state = null, epoch = 0;
const patients=createPatientModule(()=>client);
const staff=createStaffModule(()=>client);
const workflows=createWorkflowModule(()=>client);
const integrations=createIntegrationModule(()=>client);
const setup=createSetupModule(()=>client);
const configured = /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(SUPABASE_URL) &&
 /^sb_publishable_[A-Za-z0-9_-]+$/.test(SUPABASE_PUBLISHABLE_KEY);
const roleName = role => role.replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase());
function route(page) {
 for (const p of ['overview','hospital','patients','staff','doctor','workflow','integration','setup','access']) {
   el(p+'-panel').hidden=p!==page;
   el(p+'-nav').classList.toggle('active',p===page);
   if(p===page) el(p+'-nav').setAttribute('aria-current','page'); else el(p+'-nav').removeAttribute('aria-current');
 }
 if(page==='patients')patients.load();
 if(page==='staff')staff.load();
 if(page==='doctor')staff.loadDoctor();
 if(page==='workflow')workflows.load();
 if(page==='integration')integrations.load();
 if(page==='setup')setup.load();
 el('page-title').textContent=({overview:'Overview',hospital:'Hospitals',patients:'Patient registration',staff:'Staff & doctors',doctor:'Assigned patients',workflow:'Care & billing',integration:'Integrations',setup:'Hospital setup',access:'My access'})[page];
}
function clearWorkspace(){
 epoch++; state=null; patients.reset(); staff.reset(); workflows.reset(); integrations.reset(); setup.reset(); el('roles').replaceChildren(); el('hospital-rows').replaceChildren();
 for(const id of ['total-hospitals','active-hospitals','role-count']) el(id).textContent='—';
 el('workspace').hidden=true; el('signin-screen').hidden=false; el('login').hidden=false;
 el('search').value=''; dashboardStatus('');
}
function renderRows(){
 const query=el('search').value.trim().toLowerCase();
 const records=(state?.hospitals??[]).filter(h=>(h.name+' '+h.code).toLowerCase().includes(query));
 const body=el('hospital-rows'); body.replaceChildren();
 for(const h of records){
   const row=document.createElement('tr');
   for(const value of [h.name,h.code]){
     const cell=document.createElement('td');cell.textContent=value;row.append(cell);
   }
   const cell=document.createElement('td'),badge=document.createElement('span');
   badge.className='state'+(h.active?'':' off');badge.textContent=h.active?'Active':'Inactive';cell.append(badge);row.append(cell);
   const roleCell=document.createElement('td');
   roleCell.textContent=state.memberships.filter(m=>m.hospital_id===h.id).map(m=>roleName(m.role)).join(', ')||(state.admin?'Platform oversight':'—');
   row.append(roleCell);body.append(row);
 }
 el('directory-empty').hidden=records.length!==0;
}
async function loadWorkspace(user, token){
 const [{data:memberships,error:mError},{data:admins,error:aError},{data:hospitals,error:hError}] = await Promise.all([
   client.from('memberships').select('hospital_id,role,hospitals!inner(name,active)').eq('user_id',user.id).eq('active',true).eq('hospitals.active',true),
   client.from('platform_admins').select('user_id').eq('user_id',user.id),
   client.from('hospitals').select('id,name,code,active').order('name').limit(1000)
 ]);
 if(token!==epoch)return false;
 if(mError||aError||hError)throw Error('access_lookup_failed');
 if(!memberships.length&&!admins.length)throw Error('no_active_access');
 state={memberships,admin:admins.length>0,hospitals};
 patients.configure(memberships,hospitals); staff.configure(memberships,hospitals); workflows.configure(memberships,hospitals,user.id); integrations.configure(memberships,hospitals); setup.configure(memberships,hospitals,state.admin);
 el('account-role').textContent=state.admin?'KPM Super Admin':'Hospital member';
 el('welcome-title').textContent=state.admin?'Platform overview':'Your hospital workspace';
 el('welcome-description').textContent=state.admin?'Monitor your hospital directory and access.':'View hospitals assigned to your account.';
 el('total-hospitals').textContent=String(hospitals.length);
 el('active-hospitals').textContent=String(hospitals.filter(h=>h.active).length);
 el('role-count').textContent=String(memberships.length);
 const roles=el('roles');roles.replaceChildren();
 for(const label of [...(state.admin?['KPM Super Admin']:[]),...memberships.map(m=>m.hospitals.name+' — '+roleName(m.role))]){
   const item=document.createElement('li');item.textContent=label;roles.append(item);
 }
 renderRows();dashboardStatus(hospitals.length===1000?'First 1,000 authorized hospital records shown.':'Directory updated from Supabase.');
 return true;
}
if(!configured)status('Development backend not connected.');
else try {
 const {createClient}=await import('https://esm.sh/@supabase/supabase-js@2.49.4');
 client=createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 status('Sign in with a provisioned test account.');el('login').hidden=false;
 client.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT')clearWorkspace();});
}catch{status('Authentication service unavailable. Try again later.');}
el('login').addEventListener('submit',async event=>{
 event.preventDefault();if(!client)return;
 el('submit').disabled=true;const password=el('password').value;el('password').value='';
 const token=++epoch;
 try{
   const {data,error}=await client.auth.signInWithPassword({email:el('email').value.trim(),password});
   if(error||!data.user)throw Error('login_failed');
   if(!await loadWorkspace(data.user,token))return;
   el('signin-screen').hidden=true;el('workspace').hidden=false;route('overview');
 }catch(error){await client.auth.signOut({scope:'local'}).catch(()=>{});clearWorkspace();status(error.message==='no_active_access'?'Signed in, but no active hospital role has been assigned. Contact your administrator.':error.message==='login_failed'?'Unable to sign in. Check your email and password.':'Unable to retrieve authorized hospital access. Please try again.');}
 finally{el('submit').disabled=false;}
});
async function refresh(){
 const token=++epoch;el('refresh').disabled=true;el('refresh-list').disabled=true;dashboardStatus('Refreshing…');
 try{const {data,error}=await client.auth.getUser();if(error||!data.user)throw Error('Session expired');await loadWorkspace(data.user,token);}
 catch{await client.auth.signOut({scope:'local'}).catch(()=>{});clearWorkspace();status('Access could not be verified. Please sign in again.');}
 finally{el('refresh').disabled=false;el('refresh-list').disabled=false;}
}
el('refresh').addEventListener('click',refresh);el('refresh-list').addEventListener('click',refresh);
for(const page of ['overview','hospital','patients','staff','doctor','workflow','integration','setup','access'])el(page+'-nav').addEventListener('click',()=>route(page));
el('open-directory').addEventListener('click',()=>route('hospital'));el('search').addEventListener('input',renderRows);
el('logout').addEventListener('click',async()=>{
 el('logout').disabled=true;epoch++;
 try{const {error}=await client.auth.signOut();if(error)throw error;clearWorkspace();status('Signed out.');}
 catch{clearWorkspace();status('Sign-out could not be confirmed. Reload this page to clear the local session.');el('login').hidden=true;}
 finally{el('logout').disabled=false;}
});

// Network-only service worker: never cache authenticated data or API responses.
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
