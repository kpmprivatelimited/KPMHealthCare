// Browser acceptance of the real production entry point, isolated synthetic API responses only.
// No real credentials or patient records. Block every external network request.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync,statSync,existsSync,mkdirSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import {chromium} from 'playwright';
import {fileURLToPath} from 'node:url';
import {hospitalDesignKeys} from '../auth/hospital-design-workspace.js';
const dist=resolve(fileURLToPath(new URL('../dist',import.meta.url))),types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml'};
const server=createServer((req,res)=>{try{let p=resolve(dist,'.'+new URL(req.url,'http://localhost').pathname);if(!p.startsWith(dist+'/'))throw Error();if(!existsSync(p)&&existsSync(p+'.html'))p+='.html';if(statSync(p).isDirectory())p=resolve(p,'index.html');res.setHeader('Content-Type',types[extname(p)]||'application/octet-stream');res.end(readFileSync(p));}catch{res.statusCode=404;res.end('Not found');}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
const artifacts=resolve(process.env.ARTIFACT_DIR||'artifacts/staff-reference');mkdirSync(artifacts,{recursive:true});
const mock=`
export function createClient(){
 const h='fixture-hospital', u={id:'fixture-staff',email:'fictional@example.invalid',app_metadata:{}}, token='mock.'+btoa(JSON.stringify({session_id:'fixture-session'}))+'.mock';
 const result=data=>({data,error:null});
 const auth={getSession:async()=>result({session:{access_token:token,user:u}}),getUser:async()=>result({user:u}),mfa:{getAuthenticatorAssuranceLevel:async()=>result({currentLevel:'aal2',nextLevel:'aal2'}),listFactors:async()=>result({totp:[]})},onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signOut:async()=>result({})};
 const rpc=async(name,args)=>{
  window.__calls.push(name); if(name==='kpm_plan_access')return result({plan_key:'enterprise',modules:['patients','appointments','consultation','reports','followups','billing','patient-app','lab','prescriptions','pharmacy','notifications'],term_status:'active',license_version:1,expires_on:'2099-01-01',included_users:null,licensed_users:4});
  if(name==='kpm_hospital_design_template'){if(window.__mode==='slow-assignment')await new Promise(r=>setTimeout(r,3000)); if(window.__mode==='failed-assignment')return {error:{message:'Network unavailable'}}; return result({template_key:window.__template,design_version:window.__template?1:null});}
  if(name==='kpm_doctor_signature')return result({has_signature:false});
  if(name==='kpm_hospital_workspace_profile')return result({workspace_key:'physiotherapy'});
  if(name==='kpm_patient_portal_hospital')return result({connections:[{user_id:'fixture-new-patient',name:'Fictional request',email:'new@example.invalid',phone:'0000000001'}],bookings:[{id:'fixture-booking',name:'Fictional Patient',patient_id:'fixture-patient',preferred_at:'2099-01-01T04:30:00Z',eligible_doctors:[]}],can_link:true,patients:[{id:'fixture-patient',name:'Fictional Patient',mrn:'FIX-01'}]});
  if(name==='kpm_patient_portal')return result(args?.op==='directory'?[{id:h,name:'Fictional Physiotherapy',registered_name:'Fictional Physiotherapy',linked:true}]:{linked:true,booking_enabled:false,bookings:[]});
  if(name==='kpm_consultation_worklist')return result([{id:'fixture-appointment',patient_id:'fixture-patient',full_name:'Fictional Patient',mrn:'FIX-01',doctor_id:'fixture-doctor',doctor_name:'Fictional Physiotherapist',scheduled_at:'2099-01-01T04:30:00Z',status:'scheduled',can_record:false,recorded:false}]);
  if(name==='kpm_consultation_handoff')return result({note:''});
  if(name==='kpm_clinical_ready')return result(window.__mode!=='blocked');
  if(name==='kpm_hospital_theme')return result({theme_key:'teal',editable:true});
  if(name==='kpm_hospital_profile')return result({display_name:'Fictional Physiotherapy'});
  return result([]);
 };
 const from=name=>{const predicates=[];const proxy=new Proxy({}, {get:(_,prop)=>prop==='eq'?((key,value)=>{predicates.push([key,value]);return proxy;}):prop==='then'?((resolve,reject)=>{window.__reads.push([name,predicates]);if(name==='appointments'&&window.__mode==='failed-data')return Promise.reject(Error('Synthetic visit query failure')).then(resolve,reject); if(name==='appointments'&&window.__mode==='slow-data')return new Promise(r=>setTimeout(()=>r(result([])),8000)).then(resolve,reject);return Promise.resolve(result(name==='staff_profiles'?[{user_id:'fixture-admin',hospital_id:h,role:'hospital_admin',display_name:'Aarav Example'},{user_id:'fixture-staff',hospital_id:h,role:'doctor',display_name:'Dr. Neha Example',consultation_hours:'Mon, Wed · 09:00–12:00'},{user_id:'fixture-reception',hospital_id:h,role:'receptionist',display_name:'Ishita Example'},{user_id:'fixture-doctor',hospital_id:h,role:'doctor',display_name:'Dr. Other Example'}]:name==='doctor_professional_profiles'?[{user_id:'fixture-staff',designation_key:'physiotherapist',professional_designation:'Consultant Physiotherapist',professional_qualification:'BPT',verified_at:'2026-12-28'},{user_id:'fixture-doctor',designation_key:'physiotherapist',professional_designation:'Physiotherapist',professional_qualification:'BPT',verified_at:'2026-12-28'}]:name==='patient_accounts'?[{patient_id:'fixture-patient'}]:name==='patients'?[{id:'fixture-patient',hospital_id:h,full_name:'Fictional Patient',mrn:'FIX-01',phone:'0000000000',email:'patient@example.invalid',date_of_birth:'1990-01-01'}]:name==='appointments'?[{id:'fixture-appointment',hospital_id:h,patient_id:'fixture-patient',doctor_id:'fixture-doctor',scheduled_at:'2099-01-01T04:30:00Z',status:'scheduled'},...(predicates.some(([key])=>key==='patient_id')?[{id:'fixture-wrong-hospital',hospital_id:'other-hospital',patient_id:'fixture-patient',doctor_id:'fixture-doctor',scheduled_at:'2098-01-01T04:30:00Z',status:'foreign-hospital'},{id:'fixture-wrong-patient',hospital_id:h,patient_id:'other-patient',doctor_id:'fixture-doctor',scheduled_at:'2097-01-01T04:30:00Z',status:'foreign-patient'}]:[])]:[])).then(resolve,reject);}):()=>proxy});return proxy;};
 return {auth,rpc,from};
}`;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 for(const mode of ['physiotherapy','legacy']){
  const page=await browser.newPage({viewport:{width:1487,height:1058}});const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(({mode})=>{window.__mode=mode;window.__template=mode.endsWith('legacy')?null:mode==='patient-assigned'?'physiotherapy':mode;window.__calls=[];window.__reads=[];window.__staffRequests=[];localStorage.setItem('kpm-idle-v2:fixture-session',String(Date.now()));},{mode});
  await page.route('**/*',async route=>{const url=route.request().url();if(url.startsWith('http://127.0.0.1:'))return route.continue();if(route.request().method()==='OPTIONS'&&url.includes('.supabase.co/functions/v1/'))return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'authorization,apikey,content-type'}});if(url.startsWith('https://esm.sh/')&&url.includes('supabase-js'))return route.fulfill({status:200,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'},body:mock});if(url.includes('/functions/v1/patient-onboarding'))return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'authorization,apikey,content-type'},body:JSON.stringify({links:[]})});if(url.includes('/functions/v1/hospital-staff-onboarding')){const payload=route.request().postDataJSON();await page.evaluate(x=>window.__staffRequests.push(x.action),payload);const common={account_type:'employee',verified:true,approved:true,membership_active:true,mfa:true};return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'authorization,apikey,content-type'},body:JSON.stringify({hospital_active:true,staff:[{...common,user_id:'fixture-admin',role:'hospital_admin',username:'aarav.example',identity_name:'Aarav Example'},{...common,user_id:'fixture-staff',role:'doctor',username:'neha.example',identity_name:'Dr. Neha Example'},{...common,user_id:'fixture-staff',role:'hospital_admin',username:'neha.example',identity_name:'Dr. Neha Example'},{...common,user_id:'fixture-reception',role:'receptionist',username:'ishita.example',identity_name:'Ishita Example'},{...common,user_id:'fixture-doctor',role:'doctor',username:'other.example',identity_name:'Dr. Other Example'}]})});}if(url.includes('/functions/v1/account-overview'))return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'authorization,apikey,content-type'},body:JSON.stringify({mode:'staff',items:[{id:'fixture-hospital',code:'FIXTURE',name:'Fictional Physiotherapy',role:'hospital_admin',approved:true,membership_active:true,hospital_active:true,can_manage:true},{id:'fixture-hospital',code:'FIXTURE',name:'Fictional Physiotherapy',role:'doctor',approved:true,membership_active:true,hospital_active:true,can_manage:true}]})});return route.abort();});
  await page.goto('http://127.0.0.1:'+server.address().port+(mode.startsWith('patient-')?'/auth/patient':'/auth/administrator'));
  await page.waitForFunction(()=>!document.body.classList.contains('kpm-loading')&&!document.querySelector('#hospital-admin').hidden,{},{timeout:15000});
  if(mode==='physiotherapy')await page.locator('#hospital-design-host .kpm-design-workspace').waitFor({state:'visible',timeout:15000});
  await page.locator('#nav-staff').click();
  const staff=page.locator('#staff-onboarding'),directory=staff.locator('.staff-directory');await directory.locator('tbody tr[data-staff-user-id]').nth(3).waitFor({state:'visible',timeout:15000});
  assert.equal(await directory.locator('tbody tr[data-staff-user-id]').count(),4,'Combined Doctor+Admin remains one unique row');
  assert.equal(await directory.locator('tbody tr[data-staff-user-id] button.staff-view-action').count(),4);
  if(mode==='physiotherapy'){
   const detail=staff.locator('.design-staff-details');assert.equal(await page.locator('#page-heading').innerText(),'Settings');assert.equal(await staff.locator('.design-staff-tabs button').count(),4);
   await staff.getByText('Licensed accounts: 4',{exact:true}).waitFor();
   assert.equal(await directory.locator('thead th').allTextContents().then(x=>x.join('|')),'Staff name|Role|Login|Status|Action');
   await directory.getByRole('button',{name:/View Dr. Other Example/}).click();
   await detail.getByText('Professional designation',{exact:true}).waitFor();
   assert.equal(await detail.getByRole('button',{name:'Upload signature',exact:true}).count(),0,'Cannot view or upload another clinician’s signature');
   assert.equal(await detail.getByRole('button',{name:'Edit timing',exact:true}).count(),1);
   assert.equal(await detail.getByRole('button',{name:'Reset password',exact:true}).count(),1);
   const search=staff.getByRole('searchbox',{name:'Search staff by name, role, or login'});await search.fill('Neha');
   assert.equal(await directory.locator('tbody tr[data-staff-user-id]:visible').count(),1);await search.fill('');
   await directory.getByRole('button',{name:/View Dr. Neha Example/}).click();await detail.getByRole('button',{name:'Upload signature',exact:true}).waitFor();
   assert.equal(await detail.getByRole('button',{name:'Reset password',exact:true}).count(),0,'Own recovery control not exposed');
   assert.equal(await staff.locator('dialog.staff-detail-dialog').count(),0);assert.equal(await directory.locator('tr.design-staff-selected').count(),1);
   assert.equal(await staff.getByRole('button',{name:'+ Add employee'}).isVisible(),true);assert.equal(await staff.locator('#staff-invite-form').isVisible(),false);
   await page.screenshot({path:resolve(artifacts,'staff-reference-desktop.png'),fullPage:true});
   await detail.getByRole('button',{name:'Upload signature',exact:true}).click();await detail.locator('#doctor-signature-file').waitFor({state:'visible'});assert.equal(await detail.getByRole('button',{name:'Save my signature'}).isEnabled(),false);
   assert.equal(await page.evaluate(()=>window.__calls.filter(x=>x==='kpm_doctor_signature').length),1,'Only current actor signature is queried');
   await staff.getByRole('button',{name:'+ Add employee'}).click();assert.equal(await staff.locator('#staff-invite-form').isVisible(),true);assert.equal(await staff.locator('#staff-role').count(),1);
   await page.setViewportSize({width:390,height:844});assert.equal(await staff.locator('.design-staff-grid').evaluate(n=>getComputedStyle(n).gridTemplateColumns.trim().split(/\s+/).length),1);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth));await page.screenshot({path:resolve(artifacts,'staff-reference-mobile.png'),fullPage:true});
  }else{assert.equal(await staff.locator('.design-staff-workbench').count(),0);await directory.getByRole('button',{name:/View Dr. Other Example/}).click();const modal=page.locator('dialog.staff-detail-dialog');await modal.waitFor({state:'visible'});assert.equal(await modal.getByRole('button',{name:'Reset password',exact:true}).count(),1);assert.equal(await modal.getByRole('button',{name:'Upload signature',exact:true}).count(),0);await modal.getByRole('button',{name:'Close staff profile'}).click();}
  assert.equal(await page.evaluate(()=>window.__staffRequests.every(x=>x==='list')),true,'Visual acceptance sends no staff writes');
  assert.deepEqual(errors,[]);console.log('PASS',mode,await page.evaluate(()=>window.__calls.filter(x=>x.includes('design')||x.includes('ready'))));await page.close();
 }
}finally{if(browser)await browser.close();server.close();}
