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
const artifacts=resolve(process.env.ARTIFACT_DIR||'artifacts/template-dashboard-audit');mkdirSync(artifacts,{recursive:true});
const mock=`
export function createClient(){
 const h='fixture-hospital', u={id:'fixture-staff',email:'fictional@example.invalid',app_metadata:{}}, token='mock.'+btoa(JSON.stringify({session_id:'fixture-session'}))+'.mock';
 const result=data=>({data,error:null});
 const today=new Date(Date.now()+330*60000).toISOString().slice(0,10);
 const date=(hour)=>new Date(today+'T'+hour+':00+05:30').toISOString();
 const rows=[{id:'fixture-appointment',hospital_id:h,patient_id:'fixture-patient',doctor_id:'fixture-doctor',scheduled_at:date('10:00'),status:'scheduled'},{id:'fixture-completed',hospital_id:h,patient_id:'fixture-patient',doctor_id:'fixture-doctor',scheduled_at:date('11:00'),status:'completed'},{id:'fixture-cancelled',hospital_id:h,patient_id:'fixture-patient',doctor_id:'fixture-doctor',scheduled_at:date('12:00'),status:'cancelled'},{id:'fixture-future',hospital_id:h,patient_id:'fixture-patient',doctor_id:'fixture-doctor',scheduled_at:'2099-01-01T04:30:00Z',status:'scheduled'}];
 const auth={getSession:async()=>result({session:{access_token:token,user:u}}),getUser:async()=>result({user:u}),mfa:{getAuthenticatorAssuranceLevel:async()=>result({currentLevel:'aal2',nextLevel:'aal2'}),listFactors:async()=>result({totp:[]})},onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signOut:async()=>result({})};
 const rpc=async(name,args)=>{
  window.__calls.push(name); if(name==='kpm_plan_access')return result({plan_key:'enterprise',modules:window.__mode==='limited'?['patients','reports']:['patients','appointments','consultation','reports','followups','billing','patient-app','lab','prescriptions','pharmacy','notifications'],term_status:'active',license_version:1,expires_on:'2099-01-01'});
  if(name==='kpm_hospital_design_template'){if(window.__mode==='slow-assignment')await new Promise(r=>setTimeout(r,3000)); if(window.__mode==='failed-assignment')return {error:{message:'Network unavailable'}}; return result({template_key:window.__template,design_version:window.__template?1:null});}
  if(name==='kpm_hospital_workspace_profile')return result({workspace_key:window.__template==='physiotherapy'?'physiotherapy':'standard'});
  if(name==='kpm_patient_portal_hospital')return result({connections:[{user_id:'fixture-new-patient',name:'Fictional request',email:'new@example.invalid',phone:'0000000001'}],bookings:[{id:'fixture-booking',name:'Fictional Patient',patient_id:'fixture-patient',preferred_at:'2099-01-01T04:30:00Z',eligible_doctors:[]}],can_link:true,patients:[{id:'fixture-patient',name:'Fictional Patient',mrn:'FIX-01'}]});
  if(name==='kpm_patient_portal')return result(args?.op==='directory'?[{id:h,name:'Fictional Client Hospital',registered_name:'Fictional Client Hospital',linked:true}]:{linked:true,booking_enabled:false,bookings:[]});
  if(name==='kpm_consultation_worklist')return result([{id:'fixture-appointment',patient_id:'fixture-patient',full_name:'Fictional Patient',mrn:'FIX-01',doctor_id:'fixture-doctor',doctor_name:'Fictional Physiotherapist',scheduled_at:'2099-01-01T04:30:00Z',status:'scheduled',can_record:false,recorded:false}]);
  if(name==='kpm_consultation_handoff')return result({note:''});
  if(name==='kpm_clinical_ready')return result(window.__mode!=='blocked');
  if(name==='kpm_hospital_theme')return result({theme_key:'teal',editable:true});
  if(name==='kpm_hospital_profile')return result({display_name:'Fictional Client Hospital'});
  return result([]);
 };
 const from=name=>{const predicates=[];const proxy=new Proxy({}, {get:(_,prop)=>prop==='eq'?((key,value)=>{predicates.push([key,value]);return proxy;}):prop==='then'?((resolve,reject)=>{window.__reads.push([name,predicates]);if(name==='appointments'&&window.__mode==='failed-data')return Promise.reject(Error('Synthetic visit query failure')).then(resolve,reject); if(name==='appointments'&&window.__mode==='slow-data')return new Promise(r=>setTimeout(()=>r(result([])),8000)).then(resolve,reject);return Promise.resolve(result(name==='staff_profiles'?[{user_id:'fixture-doctor',hospital_id:h,role:'doctor',display_name:'Fictional Physiotherapist',specialty:'Physiotherapy'}]:name==='patient_accounts'?[{patient_id:'fixture-patient'}]:name==='patients'?[{id:'fixture-patient',hospital_id:h,full_name:'Fictional Patient',mrn:'FIX-01',phone:'0000000000',email:'patient@example.invalid',date_of_birth:'1990-01-01'}]:name==='appointments'?[...rows,...(predicates.some(([key])=>key==='patient_id')?[{id:'fixture-wrong-hospital',hospital_id:'other-hospital',patient_id:'fixture-patient',doctor_id:'fixture-doctor',scheduled_at:'2098-01-01T04:30:00Z',status:'foreign-hospital'},{id:'fixture-wrong-patient',hospital_id:h,patient_id:'other-patient',doctor_id:'fixture-doctor',scheduled_at:'2097-01-01T04:30:00Z',status:'foreign-patient'}]:[])]:[])).then(resolve,reject);}):()=>proxy});return proxy;};
 return {auth,rpc,from};
}`;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 for(const mode of process.env.TEST_CASE?[process.env.TEST_CASE]:[...hospitalDesignKeys,'legacy','limited']){
  const page=await browser.newPage({viewport:{width:1280,height:900}});const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(({mode})=>{window.__mode=mode;window.__template=mode.endsWith('legacy')?null:mode==='limited'?'physiotherapy':mode;window.__calls=[];window.__reads=[];localStorage.setItem('kpm-idle-v2:fixture-session',String(Date.now()));},{mode});
  await page.route('**/*',async route=>{const url=route.request().url();if(url.startsWith('http://127.0.0.1:'))return route.continue();if(url.startsWith('https://esm.sh/')&&url.includes('supabase-js'))return route.fulfill({status:200,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'},body:mock});if(url.includes('/functions/v1/patient-onboarding'))return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({links:[]})});if(url.includes('/functions/v1/account-overview'))return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({mode:'staff',items:[{id:'fixture-hospital',code:'FIXTURE',name:'Fictional Client Hospital',role:mode.startsWith('patient-')?'patient':'hospital_admin',approved:true,membership_active:true,hospital_active:true,can_manage:!mode.startsWith('patient-')}]})});return route.abort();});
  await page.goto('http://127.0.0.1:'+server.address().port+(mode.startsWith('patient-')?'/auth/patient':'/auth/administrator'));
  await page.waitForFunction(()=>!document.body.classList.contains('kpm-loading')&&!document.querySelector('#hospital-admin').hidden,{},{timeout:15000});

  const host=page.locator('#hospital-design-host'), dashboard=host.locator('.kpm-design-workspace');
  if(mode==='legacy'){
   await page.waitForTimeout(400);assert.equal(await dashboard.count(),0);
   assert.equal(await page.locator('#production-shell').getAttribute('data-assigned-design'),null);
  }else{
   await dashboard.waitFor({state:'visible',timeout:20000});
   assert.equal(await dashboard.getAttribute('data-template-key'),mode==='limited'?'physiotherapy':mode);
   assert.equal(await page.locator('#production-shell').getAttribute('data-assigned-design'),mode==='limited'?'physiotherapy':mode);
   if(mode==='physiotherapy')assert.match(await page.locator('.clinical-nav-caption').innerText(),/Physiotherapy workspace/i);
   if(mode!=='physiotherapy'&&mode!=='limited')assert.doesNotMatch(await page.locator('.clinical-nav-caption').innerText(),/Physiotherapy workspace/i);
   assert.equal(await dashboard.locator('.dw-head').evaluate(n=>getComputedStyle(n).borderTopWidth),'0px');
   if(mode==='limited'){
    assert.equal(await dashboard.locator('[data-design-module="appointments"]').count(),0);
    assert.match(await dashboard.innerText(),/Available modules/);
   }else {
    await page.waitForFunction(()=>document.querySelector('.dw-metric-info strong')?.textContent==='3');
    assert.equal(await dashboard.locator('.dw-metric-icon').count(),3);
    assert.equal(await dashboard.locator('.dw-metric-info strong').allTextContents().then(list=>list.join(',')),'3,1,1');
    assert.equal(await dashboard.locator('.dw-content').evaluate(n=>getComputedStyle(n).gridTemplateColumns.trim().split(/\s+/).length),2);
    assert.match(await dashboard.locator('.dw-next').innerText(),/Next appointment/);
   }
  }
  await page.screenshot({path:resolve(artifacts,mode+'-desktop.png'),fullPage:true});
  await page.setViewportSize({width:390,height:844});
  if(mode!=='legacy'){
    assert.equal(await dashboard.locator('.dw-content').evaluate(n=>getComputedStyle(n).gridTemplateColumns.trim().split(/\s+/).length),1);
    assert(await dashboard.evaluate(n=>n.scrollWidth<=n.clientWidth+1),'Assigned dashboard horizontally overflows viewport');
    assert(await dashboard.locator('.dw-primary').evaluate(n=>n.getBoundingClientRect().right<=window.innerWidth+1),'Primary action overflows');
    if(await dashboard.locator('.dw-table').count()){assert.equal(await dashboard.locator('.dw-table td').first().evaluate(n=>getComputedStyle(n).display),'grid');assert(await dashboard.locator('.dw-table td').first().getAttribute('data-label'));}
  }
  await page.screenshot({path:resolve(artifacts,mode+'-mobile.png'),fullPage:true});
  assert.deepEqual(errors,[]);await page.close();console.log('PASS',mode,'desktop/mobile');
 }
}finally{if(browser)await browser.close();server.close();}
