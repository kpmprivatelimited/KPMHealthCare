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
const artifacts=resolve(process.env.ARTIFACT_DIR||'artifacts/assigned-inner');mkdirSync(artifacts,{recursive:true});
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
  if(name==='kpm_patient_portal')return result(args?.op==='directory'?[{id:h,name:'Fictional Physiotherapy',registered_name:'Fictional Physiotherapy',linked:true}]:{linked:true,booking_enabled:false,bookings:[]});
  if(name==='kpm_consultation_worklist')return result([{id:'fixture-appointment',patient_id:'fixture-patient',full_name:'Fictional Patient',mrn:'FIX-01',doctor_id:'fixture-doctor',doctor_name:'Fictional Physiotherapist',scheduled_at:'2099-01-01T04:30:00Z',status:'scheduled',can_record:false,recorded:false}]);
  if(name==='kpm_consultation_handoff')return result({note:''});
  if(name==='kpm_clinical_ready')return result(window.__mode!=='blocked');
  if(name==='kpm_hospital_theme')return result({theme_key:'teal',editable:true});
  if(name==='kpm_hospital_profile')return result({display_name:'Fictional Physiotherapy'});
  return result([]);
 };
 const from=name=>{const predicates=[];const proxy=new Proxy({}, {get:(_,prop)=>prop==='eq'?((key,value)=>{predicates.push([key,value]);return proxy;}):prop==='then'?((resolve,reject)=>{window.__reads.push([name,predicates]);if(name==='appointments'&&window.__mode==='failed-data')return Promise.reject(Error('Synthetic visit query failure')).then(resolve,reject); if(name==='appointments'&&window.__mode==='slow-data')return new Promise(r=>setTimeout(()=>r(result([])),8000)).then(resolve,reject);return Promise.resolve(result(name==='staff_profiles'?[{user_id:'fixture-doctor',hospital_id:h,role:'doctor',display_name:'Fictional Physiotherapist',specialty:'Physiotherapy'}]:name==='patient_accounts'?[{patient_id:'fixture-patient'}]:name==='patients'?[{id:'fixture-patient',hospital_id:h,full_name:'Fictional Patient',mrn:'FIX-01',phone:'0000000000',email:'patient@example.invalid',date_of_birth:'1990-01-01'}]:name==='appointments'?[{id:'fixture-appointment',hospital_id:h,patient_id:'fixture-patient',doctor_id:'fixture-doctor',scheduled_at:'2099-01-01T04:30:00Z',status:'scheduled'},...(predicates.some(([key])=>key==='patient_id')?[{id:'fixture-wrong-hospital',hospital_id:'other-hospital',patient_id:'fixture-patient',doctor_id:'fixture-doctor',scheduled_at:'2098-01-01T04:30:00Z',status:'foreign-hospital'},{id:'fixture-wrong-patient',hospital_id:h,patient_id:'other-patient',doctor_id:'fixture-doctor',scheduled_at:'2097-01-01T04:30:00Z',status:'foreign-patient'}]:[])]:[])).then(resolve,reject);}):()=>proxy});return proxy;};
 return {auth,rpc,from};
}`;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 for(const mode of process.env.TEST_CASE?[process.env.TEST_CASE]:[...hospitalDesignKeys,'legacy','patient-assigned','patient-legacy']){
  const page=await browser.newPage({viewport:{width:1280,height:900}});const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(({mode})=>{window.__mode=mode;window.__template=mode.endsWith('legacy')?null:mode==='patient-assigned'?'physiotherapy':mode;window.__calls=[];window.__reads=[];localStorage.setItem('kpm-idle-v2:fixture-session',String(Date.now()));},{mode});
  await page.route('**/*',async route=>{const url=route.request().url();if(url.startsWith('http://127.0.0.1:'))return route.continue();if(route.request().method()==='OPTIONS'&&url.includes('.supabase.co/functions/v1/'))return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'authorization,apikey,content-type'}});if(url.startsWith('https://esm.sh/')&&url.includes('supabase-js'))return route.fulfill({status:200,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'},body:mock});if(url.includes('/functions/v1/patient-onboarding'))return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'authorization,apikey,content-type'},body:JSON.stringify({links:[]})});if(url.includes('/functions/v1/account-overview'))return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'authorization,apikey,content-type'},body:JSON.stringify({mode:'staff',items:[{id:'fixture-hospital',code:'FIXTURE',name:'Fictional Physiotherapy',role:mode.startsWith('patient-')?'patient':'hospital_admin',approved:true,membership_active:true,hospital_active:true,can_manage:!mode.startsWith('patient-')}]})});return route.abort();});
  await page.goto('http://127.0.0.1:'+server.address().port+(mode.startsWith('patient-')?'/auth/patient':'/auth/administrator'));
  await page.waitForFunction(()=>!document.body.classList.contains('kpm-loading')&&!document.querySelector('#hospital-admin').hidden,{},{timeout:15000});
  if(mode.startsWith('patient-')){
   const home=page.locator('#clinical-workspace .care-home');await home.waitFor({state:'visible',timeout:20000});
   assert.equal(await page.locator('#clinical-workspace').getAttribute('data-assigned-design'),mode==='patient-assigned'?'physiotherapy':null);
   assert.equal(await home.evaluate(n=>n.classList.contains('design-patient-home')),mode==='patient-assigned');
   await page.screenshot({path:resolve(artifacts,mode+'.png'),fullPage:true});assert.deepEqual(errors,[]);await page.close();console.log('PASS',mode);continue;
  }
  const host=page.locator('#hospital-design-host');
  if(mode==='legacy'||mode==='blocked'){await page.waitForTimeout(400);assert.equal(await host.locator('.kpm-design-workspace').count(),0);assert.equal(await page.locator('#production-shell').getAttribute('data-assigned-design'),null);}
  else{await host.locator('.kpm-design-workspace').waitFor({state:'visible',timeout:mode==='slow-data'?5500:12000});assert.equal(await host.locator('.kpm-design-workspace').getAttribute('data-template-key'),mode);assert.equal(await page.locator('#production-shell').getAttribute('data-assigned-design'),mode);await page.screenshot({path:resolve(artifacts,mode+'-dashboard.png'),fullPage:true});}
  const routeChecks={patients:'.design-record-workbench',appointments:'.design-appointment-workbench',consultation:'.design-consult-workbench',reports:'.design-report-list',followups:'.design-task-workbench',billing:'.design-billing-workbench','patient-app':'.design-patient-access-workbench'};
  for(const route of mode==='legacy'?['patients','patient-app']:Object.keys(routeChecks)){
   const nav=page.locator('#clinical-nav button[data-tab="'+route+'"]');
   assert.equal(await nav.count(),1,'Missing granted navigation: '+route);
   await nav.evaluate(node=>{const group=node.closest('details');if(group)group.open=true;});
   await nav.click();const body=page.locator('#clinical-workspace .assigned-module[data-design-route="'+route+'"]');
   if(mode==='legacy'){await page.locator('#clinical-workspace .panel').nth(1).waitFor({state:'visible',timeout:12000});assert.equal(await body.count(),0);continue;}
   await body.locator(routeChecks[route]).waitFor({state:'visible',timeout:20000});
   assert.equal(await page.locator('#clinical-workspace').getAttribute('data-assigned-design'),mode);
   if(route==='patients'){
    const directory=body.locator('.design-record-list');await directory.waitFor({state:'visible'});assert.equal(await body.locator('.design-patient-record').isVisible(),false);
    const button=body.getByRole('button',{name:'View details'}).first();assert.equal(await button.evaluate(n=>getComputedStyle(n).whiteSpace),'nowrap');
    if(mode==='physiotherapy')await page.screenshot({path:resolve(artifacts,'physiotherapy-directory.png'),fullPage:true});
    await button.click();await body.locator('.design-patient-identity').waitFor({state:'visible'});assert.match(await body.locator('.design-patient-identity').innerText(),/Fictional Patient/);assert.equal(await directory.isVisible(),false);
    await body.locator('.design-visit-history .design-next-visit').waitFor({state:'visible'});assert.match(await body.locator('.design-visit-history').innerText(),/Showing 1 authorized visit/);assert.doesNotMatch(await body.locator('.design-visit-history').innerText(),/foreign-hospital|foreign-patient|2098|2097/);
    const reads=await page.evaluate(()=>window.__reads);assert(reads.some(([table,criteria])=>table==='appointments'&&criteria.some(([k,v])=>k==='hospital_id'&&v==='fixture-hospital')&&criteria.some(([k,v])=>k==='patient_id'&&v==='fixture-patient')),'Patient-specific visit query must include both selected-hospital and patient filters');
   }
   if(route==='appointments'){assert.equal(await body.locator('.design-appointment-requests').getAttribute('open'),null);assert(await body.locator('.design-appointment-workbench').evaluate(n=>!!(n.compareDocumentPosition(document.querySelector('.design-appointment-requests'))&Node.DOCUMENT_POSITION_FOLLOWING)));}
   if(route==='consultation'){await body.locator('#consultation-patient-filter').selectOption('fixture-appointment');await body.getByRole('button',{name:'Save intake for doctor'}).waitFor({state:'visible'});assert.match(await body.locator('.design-selected-context').innerText(),/Fictional Patient/);}
   if(route==='billing'){assert(await body.locator('.design-billing-primary').evaluate(n=>n===n.parentElement.querySelector(':scope > .panel')));}

   if(route==='patient-app'){assert.equal(await body.getByRole('button',{name:'Create invitation'}).count(),1);assert.equal(await body.getByRole('button',{name:'Verify and link'}).count(),1);}
   if(mode==='physiotherapy'||route==='patients')await page.screenshot({path:resolve(artifacts,mode+'-'+route+'.png'),fullPage:true});
   if(route==='patients'){await body.getByRole('button',{name:'Back to patients'}).click();assert.equal(await body.locator('.design-record-list').isVisible(),true);assert.equal(await body.locator('.design-patient-record').isVisible(),false);}
   if(mode==='physiotherapy'&&route==='patient-app'){await page.setViewportSize({width:390,height:844});assert.equal(await body.locator('.design-patient-access-workbench').evaluate(n=>getComputedStyle(n).gridTemplateColumns.trim().split(/\s+/).length),1);await page.screenshot({path:resolve(artifacts,'patient-app-mobile.png'),fullPage:true});await page.setViewportSize({width:1280,height:900});}
  }
  if(mode==='physiotherapy'){
   for(const tab of ['staff','security']){await page.locator('#nav-'+tab).click();assert.equal(await page.locator('#production-shell').getAttribute('data-assigned-design'),mode);await page.screenshot({path:resolve(artifacts,tab+'.png'),fullPage:true});}
  }
  assert.deepEqual(errors,[]);console.log('PASS',mode,await page.evaluate(()=>window.__calls.filter(x=>x.includes('design')||x.includes('ready'))));await page.close();
 }
}finally{if(browser)await browser.close();server.close();}
