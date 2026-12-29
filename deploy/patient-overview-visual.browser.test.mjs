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
const artifacts=resolve(process.env.ARTIFACT_DIR||'artifacts/patient-reference');mkdirSync(artifacts,{recursive:true});
const mock=`
export function createClient(){
 const h='fixture-hospital', u={id:'fixture-staff',email:'fictional@example.invalid',app_metadata:{}}, token='mock.'+btoa(JSON.stringify({session_id:'fixture-session'}))+'.mock';
 const result=data=>({data,error:null});
 const auth={getSession:async()=>result({session:{access_token:token,user:u}}),getUser:async()=>result({user:u}),mfa:{getAuthenticatorAssuranceLevel:async()=>result({currentLevel:'aal2',nextLevel:'aal2'}),listFactors:async()=>result({totp:[]})},onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signOut:async()=>result({})};
 const rpc=async(name,args)=>{
  window.__calls.push(name); if(name==='kpm_plan_access')return result({plan_key:'enterprise',modules:['patients','appointments','consultation','reports','followups','billing','patient-app','lab','prescriptions','pharmacy','notifications'],term_status:'active',license_version:1,expires_on:'2099-01-01'});
  if(name==='kpm_hospital_design_template'){if(window.__mode==='slow-assignment')await new Promise(r=>setTimeout(r,3000)); if(window.__mode==='failed-assignment')return {error:{message:'Network unavailable'}}; return result({template_key:window.__template,design_version:window.__template?1:null});}
  if(name==='kpm_hospital_workspace_profile')return result({workspace_key:'physiotherapy'});
  if(name==='kpm_patient_portal_hospital')return result({connections:[{user_id:'fixture-new-patient',name:'Fictional request',email:'new@example.invalid',phone:'0000000001'}],bookings:[{id:'fixture-booking',name:'Fictional Patient',patient_id:'fixture-patient',preferred_at:'2099-01-01T04:30:00Z',eligible_doctors:[]}],can_link:true,patients:[{id:'fixture-patient',name:'Fictional Patient',mrn:'FIX-01'}]});
  if(name==='kpm_appointment_availability'&&args?.op==='doctors')return result([{id:'fixture-doctor',name:'Fictional Physiotherapist'}]);if(name==='kpm_appointment_availability')return result([]);if(name==='kpm_patient_portal')return result(args?.op==='directory'?[{id:h,name:'Fictional Physiotherapy',registered_name:'Fictional Physiotherapy',linked:true}]:{linked:true,booking_enabled:true,bookings:[]});
  if(name==='kpm_consultation_worklist')return result([{id:'fixture-appointment',patient_id:'fixture-patient',full_name:'Fictional Patient',mrn:'FIX-01',doctor_id:'fixture-doctor',doctor_name:'Fictional Physiotherapist',scheduled_at:'2099-01-01T04:30:00Z',status:'scheduled',can_record:false,recorded:false}]);
  if(name==='kpm_consultation_handoff')return result({note:''});
  if(name==='kpm_clinical_ready')return result(window.__mode!=='blocked');
  if(name==='kpm_hospital_theme')return result({theme_key:'teal',editable:true});
  if(name==='kpm_hospital_profile')return result({display_name:'Fictional Physiotherapy'});
  return result([]);
 };
 const from=name=>{const predicates=[];const proxy=new Proxy({}, {get:(_,prop)=>prop==='eq'?((key,value)=>{predicates.push([key,value]);return proxy;}):prop==='then'?((resolve,reject)=>{window.__reads.push([name,predicates]);if(name==='appointments'&&window.__mode==='failed-data')return Promise.reject(Error('Synthetic visit query failure')).then(resolve,reject); if(name==='appointments'&&window.__mode==='slow-data')return new Promise(r=>setTimeout(()=>r(result([])),8000)).then(resolve,reject);return Promise.resolve(result(name==='staff_profiles'?[{user_id:'fixture-doctor',hospital_id:h,role:'doctor',display_name:'Fictional Physiotherapist',specialty:'Physiotherapy'}]:name==='patient_accounts'?[{patient_id:'fixture-patient'}]:name==='patients'?[{id:'fixture-patient',hospital_id:h,full_name:'Fictional Patient',mrn:'FIX-01',phone:'0000000000',email:'patient@example.invalid',date_of_birth:'1990-01-01'}]:name==='reports'?[{id:'fixture-report',hospital_id:h,patient_id:'fixture-patient',released:true,title:'Released visit summary',report_date:'2026-12-29',object_path:'fixture/report.pdf'},{id:'fixture-cancel',hospital_id:h,patient_id:'fixture-patient',released:true,cancelled_at:'2026-12-29',title:'Cancelled test report'}]:name==='invoices'?[{id:'fixture-invoice',hospital_id:h,patient_id:'fixture-patient',status:'issued',currency:'INR',invoice_no:'FIX-001'}]:name==='invoice_items'?[{hospital_id:h,invoice_id:'fixture-invoice',description:'Physiotherapy visit',quantity:1,unit_amount_minor:80000}]:name==='payments'?[{hospital_id:h,invoice_id:'fixture-invoice',status:'confirmed',method:'cash',amount_minor:20000},{hospital_id:h,invoice_id:'fixture-invoice',status:'pending',method:'upi',amount_minor:10000}]:name==='appointments'?[{id:'fixture-appointment',hospital_id:h,patient_id:'fixture-patient',doctor_id:'fixture-doctor',scheduled_at:'2099-01-01T04:30:00Z',status:'scheduled'},...(!window.__mode.startsWith('patient-')&&predicates.some(([key])=>key==='patient_id')?[{id:'fixture-wrong-hospital',hospital_id:'other-hospital',patient_id:'fixture-patient',doctor_id:'fixture-doctor',scheduled_at:'2098-01-01T04:30:00Z',status:'foreign-hospital'},{id:'fixture-wrong-patient',hospital_id:h,patient_id:'other-patient',doctor_id:'fixture-doctor',scheduled_at:'2097-01-01T04:30:00Z',status:'foreign-patient'}]:[])]:[])).then(resolve,reject);}):()=>proxy});return proxy;};
 return {auth,rpc,from};
}`;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 for(const mode of process.env.TEST_CASE?[process.env.TEST_CASE]:['patient-assigned','patient-legacy']){
  const page=await browser.newPage({viewport:{width:1487,height:1058}});const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(({mode})=>{window.__mode=mode;window.__template=mode.endsWith('legacy')?null:mode==='patient-assigned'?'physiotherapy':mode;window.__calls=[];window.__reads=[];localStorage.setItem('kpm-idle-v2:fixture-session',String(Date.now()));},{mode});
  await page.route('**/*',async route=>{const url=route.request().url();if(url.startsWith('http://127.0.0.1:'))return route.continue();if(url.startsWith('https://esm.sh/')&&url.includes('supabase-js'))return route.fulfill({status:200,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'},body:mock});if(url.includes('/functions/v1/patient-onboarding'))return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({links:[]})});if(url.includes('/functions/v1/account-overview'))return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({mode:'staff',items:[{id:'fixture-hospital',code:'FIXTURE',name:'Fictional Physiotherapy',role:mode.startsWith('patient-')?'patient':'hospital_admin',approved:true,membership_active:true,hospital_active:true,can_manage:!mode.startsWith('patient-')}]})});return route.abort();});
  await page.goto('http://127.0.0.1:'+server.address().port+(mode.startsWith('patient-')?'/auth/patient':'/auth/administrator'));
  await page.waitForFunction(()=>!document.body.classList.contains('kpm-loading')&&!document.querySelector('#hospital-admin').hidden,{},{timeout:15000});
  const home=page.locator('#clinical-workspace .care-home');await home.waitFor({state:'visible',timeout:20000});
  assert.equal(await page.locator('#clinical-workspace').getAttribute('data-assigned-design'),mode==='patient-assigned'?'physiotherapy':null);
  if(mode==='patient-legacy'){assert.equal(await page.locator('#production-shell').getAttribute('data-patient-portal'),null);continue;}
  assert.equal(await page.locator('#production-shell').getAttribute('data-patient-portal'),'overview');
  assert.match(await home.innerText(),/Welcome, Fictional Patient/);
  assert.match(await home.locator('.patient-overview-appointment').innerText(),/Fictional Physiotherapist/);
  assert.match(await home.locator('.patient-balance-value').innerText(),/₹600\.00/);
  assert.match(await home.locator('.patient-overview-reports').innerText(),/Released visit summary/);
  assert.doesNotMatch(await home.innerText(),/Cancelled test report/);
  assert.equal(await home.getByRole('button',{name:'View PDF'}).count(),1);
  assert.deepEqual(await page.locator('#clinical-nav button').allTextContents(),['Overview','Appointments','My reports','Bills','Account','Follow-ups','Notifications','Change hospital']);
  const cards=home.locator('.patient-overview-card');
  const [left,right]=await Promise.all([cards.nth(0).boundingBox(),cards.nth(1).boundingBox()]);assert(right.x>left.x,'desktop cards must be side by side');
  await page.screenshot({path:resolve(artifacts,'patient-reference-desktop.png'),fullPage:true});
  await home.getByRole('button',{name:'View details'}).click();assert.equal(await page.locator('#production-shell').getAttribute('data-patient-portal'),'appointments');
  await page.locator('#clinical-nav [data-patient-view="overview"]').click();
  await home.getByRole('button',{name:'Reschedule request'}).click();assert.match(await page.locator('.patient-reschedule-notice').innerText(),/does not cancel or reschedule/);
  assert.equal(await page.locator('#production-shell').getAttribute('data-patient-portal'),'appointments');
  await page.locator('#clinical-nav [data-patient-view="overview"]').click();await home.getByRole('button',{name:'View bill'}).click();
  assert.equal(await page.locator('#production-shell').getAttribute('data-patient-portal'),'bills');
  assert.equal(await page.locator('#clinical-workspace h3').filter({hasText:'Bills'}).first().isVisible(),true);
  await page.locator('#clinical-nav [data-patient-view="reports"]').click();assert.equal(await page.locator('#production-shell').getAttribute('data-patient-portal'),'reports');
  assert.equal(await page.locator('#clinical-workspace h3').filter({hasText:'Bills'}).first().isVisible(),false);
  await page.locator('#clinical-nav [data-patient-view="overview"]').click();await page.setViewportSize({width:390,height:844});
  assert(await home.evaluate(n=>n.scrollWidth<=n.clientWidth+1),'mobile content must not overflow');await page.screenshot({path:resolve(artifacts,'patient-reference-mobile.png'),fullPage:true});
  assert.deepEqual(errors,[]);await page.close();console.log('PASS',mode);
 }
}finally{if(browser)await browser.close();server.close();}
