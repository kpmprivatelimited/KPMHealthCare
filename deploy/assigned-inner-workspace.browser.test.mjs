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
 const h='fixture-hospital', u={id:window.__mode==='doctor'?'fixture-doctor':'fixture-staff',email:'fictional@example.invalid',app_metadata:{}}, token='mock.'+btoa(JSON.stringify({session_id:'fixture-session'}))+'.mock';
 const result=data=>({data,error:null});
 const auth={getSession:async()=>result({session:window.__mode.startsWith('anonymous')?null:{access_token:token,user:u}}),getUser:async()=>result({user:u}),mfa:{getAuthenticatorAssuranceLevel:async()=>result({currentLevel:'aal2',nextLevel:'aal2'}),listFactors:async()=>result({totp:[]})},onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signOut:async()=>result({})};
 const rpc=async(name,args)=>{
  window.__calls.push(name); if(name==='kpm_plan_access')return result({plan_key:'enterprise',modules:['patients','appointments','consultation','reports','followups','billing','patient-app','lab','prescriptions','pharmacy','notifications'],term_status:'active',license_version:1,expires_on:'2099-01-01'});
  if(name==='kpm_hospital_design_template'){if(window.__mode==='slow-assignment')await new Promise(r=>setTimeout(r,3000)); if(window.__mode==='failed-assignment')return {error:{message:'Network unavailable'}}; return result({template_key:window.__template,design_version:window.__template?1:null});}
  if(name==='kpm_hospital_workspace_profile')return result({workspace_key:'physiotherapy'});
  if(name==='kpm_patient_portal_hospital')return result({connections:[{user_id:'fixture-new-patient',name:'Fictional request',email:'new@example.invalid',phone:'0000000001'}],bookings:[{id:'fixture-booking',name:'Fictional Patient',patient_id:'fixture-patient',preferred_at:'2099-01-01T04:30:00Z',eligible_doctors:[]}],can_link:true,patients:[{id:'fixture-patient',name:'Fictional Patient',mrn:'FIX-01'}]});
  if(name==='kpm_appointment_availability')return result(args?.op==='doctors'?[{id:'fixture-doctor',name:'Fictional Physiotherapist'}]:args?.op==='slots'?[{at:new Date(Date.now()+86400000).toISOString(),booked:false}]:[]);
  if(name==='kpm_patient_portal')return result(args?.op==='directory'?[{id:h,name:'Fictional Physiotherapy',registered_name:'Fictional Physiotherapy',linked:true}]:args?.op==='doctors'?[{id:'fixture-doctor',name:'Fictional Physiotherapist'}]:args?.op==='slots'?[{at:new Date(Date.now()+86400000).toISOString(),booked:false}]:{linked:true,booking_enabled:window.__mode==='patient-assigned',bookings:[]});
  if(name==='kpm_consultation_worklist')return result([{id:'fixture-appointment',patient_id:'fixture-patient',full_name:'Fictional Patient',mrn:'FIX-01',doctor_id:'fixture-doctor',doctor_name:'Fictional Physiotherapist',scheduled_at:'2099-01-01T04:30:00Z',status:'scheduled',can_record:window.__mode==='doctor',recorded:false}]);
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
 const failures=[];
 for(const width of [390,768]) for(const mode of ['physiotherapy','doctor','patient-assigned','patient-legacy','anonymous-administrator','anonymous-patient','anonymous-employee']){
  const page=await browser.newPage({viewport:{width,height:844},isMobile:true,hasTouch:true});const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(({mode})=>{window.__mode=mode;window.__template=mode.endsWith('legacy')?null:'physiotherapy';window.__calls=[];window.__reads=[];localStorage.setItem('kpm-idle-v2:fixture-session',String(Date.now()));},{mode});
  await page.route('**/*',async route=>{const url=route.request().url();if(url.startsWith('http://127.0.0.1:'))return route.continue();if(route.request().method()==='OPTIONS'&&url.includes('.supabase.co/functions/v1/'))return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'authorization,apikey,content-type'}});if(url.startsWith('https://esm.sh/')&&url.includes('supabase-js'))return route.fulfill({status:200,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'},body:mock});if(url.includes('/functions/v1/patient-onboarding'))return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'authorization,apikey,content-type'},body:JSON.stringify({links:[]})});if(url.includes('/functions/v1/account-overview'))return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'authorization,apikey,content-type'},body:JSON.stringify({mode:'staff',items:[{id:'fixture-hospital',code:'FIXTURE',name:'Fictional Physiotherapy',role:mode.startsWith('patient-')?'patient':'hospital_admin',approved:true,membership_active:true,hospital_active:true,can_manage:!mode.startsWith('patient-')},...(mode==='doctor'?[{id:'fixture-hospital',code:'FIXTURE',name:'Fictional Physiotherapy',role:'doctor',approved:true,membership_active:true,hospital_active:true,can_manage:false}]:[])]})});return route.abort();});

  const capture=async label=>{
   const overflow=await page.evaluate(()=>({width:innerWidth,doc:document.documentElement.scrollWidth,offenders:[...document.querySelectorAll('body *')].filter(n=>n.getBoundingClientRect().right>innerWidth+2&&n.getBoundingClientRect().width>0&&!n.closest('.table-wrap, .table-scroll, table')).slice(0,8).map(n=>[n.tagName,n.id,n.className?.toString().slice(0,80),Math.round(n.getBoundingClientRect().right)])}));
   await page.screenshot({path:resolve(artifacts,width+'-'+mode+'-'+label+'.png'),fullPage:true});
   console.log('CHECK',width,mode,label,JSON.stringify(overflow));
   if(overflow.doc>overflow.width+2)failures.push(width+' '+mode+' '+label+' horizontal overflow '+JSON.stringify(overflow));
  };
  const openNav=async selector=>{
   const mobile=page.locator('#mobile-nav');if(await mobile.isVisible()&&await mobile.getAttribute('aria-expanded')!=='true')await mobile.click();
   const nav=page.locator(selector);await nav.evaluate(n=>{const d=n.closest('details');if(d)d.open=true;});await nav.click();
   if(await mobile.isVisible())assert.equal(await mobile.getAttribute('aria-expanded'),'false');
  };
  try {
   await page.goto('http://127.0.0.1:'+server.address().port+'/auth/'+(mode.startsWith('anonymous-')?mode.slice(10):mode.startsWith('patient-')?'patient':'administrator'));
   if(mode.startsWith('anonymous-')){
    await page.locator('#login').waitFor({state:'visible',timeout:15000});
    await page.locator('#password').fill('fictional-test');
    const login=mode==='anonymous-employee'?'#login-username':'#email';await page.locator(login).fill(mode==='anonymous-employee'?'fixture-user':'fictional@example.invalid');
    await capture('login');
    if(mode==='anonymous-patient'){await page.locator('#patient-register-start').click();await page.locator('#patient-register-form').waitFor({state:'visible'});for(const [field,value] of [['email','fictional@example.invalid'],['password','fixture-password'],['confirm','fixture-password']])await page.locator('#patient-register-'+field).fill(value);await capture('registration');}
   } else {
    await page.waitForFunction(()=>!document.body.classList.contains('kpm-loading')&&!document.querySelector('#hospital-admin').hidden,{},{timeout:15000});
    if(mode.startsWith('patient-')){
     const patient=page.locator('#clinical-workspace');await patient.locator('.care-home').waitFor({state:'visible',timeout:20000});await capture('patient-home');
     if(mode==='patient-assigned'){
      const hub=page.locator('#patient-hub-panel');
      await hub.getByRole('button',{name:'Request appointment',exact:true}).waitFor({state:'visible',timeout:8000});
      await hub.getByLabel('Preferred doctor').selectOption('fixture-doctor');
      await hub.getByLabel('Available time (IST)').locator('option').nth(1).waitFor({state:'attached'});
      await hub.getByLabel('Available time (IST)').selectOption({index:1});await capture('patient-booking');
     }
     for(const tab of ['Visits','Records','Home']){await patient.locator('.care-tabs').getByRole('button',{name:tab,exact:true}).click();assert.equal(await patient.locator('.care-tabs').getByRole('button',{name:tab,exact:true}).getAttribute('aria-current'),'page');await capture('patient-'+tab.toLowerCase());}
    }else{
     await page.locator('#hospital-design-host .kpm-design-workspace').waitFor({state:'visible',timeout:20000});await capture('dashboard');
     for(const [route,css] of Object.entries({patients:'.design-record-workbench',appointments:'.design-appointment-workbench',consultation:'.design-consult-workbench',reports:'.design-report-list',followups:'.design-task-workbench',billing:'.design-billing-workbench','patient-app':'.design-patient-access-workbench'})){
      await openNav('#clinical-nav button[data-tab="'+route+'"]');
      const body=page.locator('#clinical-workspace .assigned-module[data-design-route="'+route+'"]');await body.locator(css).waitFor({state:'visible',timeout:20000});await capture(route);
      if(route==='patients'){
       await body.getByRole('button',{name:'View details'}).first().click();await body.locator('.design-patient-identity').waitFor({state:'visible'});await capture('patient-detail');await body.getByRole('button',{name:'Back to patients'}).click();
      }
      if(route==='appointments'){
       await body.getByRole('button',{name:'Book appointment',exact:true}).waitFor({state:'visible'});await capture('existing-booking');
       await body.getByText('Walk-in patient — register & book',{exact:true}).click();
       await body.getByRole('button',{name:'Book appointment & register patient'}).waitFor({state:'visible'});await capture('walk-in-registration');
      }
      if(route==='consultation'){await body.locator('#consultation-patient-filter').selectOption('fixture-appointment');await body.getByRole('button',{name:mode==='doctor'?'Submit consultation':'Save intake for doctor'}).waitFor({state:'visible',timeout:8000});await capture('consultation-editor');}
      if(route==='reports'&&mode==='doctor'){
       for(const label of ['Generate private report PDF','Preview draft PDF','Save private report'])await body.getByRole('button',{name:label,exact:true}).waitFor({state:'visible',timeout:8000});
       await capture('report-pdf-controls');
       await body.getByText('My clinical e-signature settings',{exact:true}).click();
       await body.locator('#doctor-signature-file').waitFor({state:'visible',timeout:8000});
       assert.equal(await body.getByRole('button',{name:'Save my signature'}).isDisabled(),true);
       await capture('own-signature-controls');
      }
      if(route==='reports'&&mode==='physiotherapy')assert.equal(await body.getByRole('button',{name:'Generate private report PDF'}).count(),0);
      if(route==='patient-app')await body.getByRole('button',{name:'Create invitation'}).waitFor({state:'visible'});
     }
     for(const tab of ['staff','security']){await openNav('#nav-'+tab);await capture(tab);}
    }
   }
   assert.deepEqual(errors,[]);console.log('PASS',width,mode);
  }catch(e){failures.push(width+' '+mode+' '+e.message);console.error('FAIL',width,mode,e.message);await page.screenshot({path:resolve(artifacts,width+'-'+mode+'-failure.png'),fullPage:true}).catch(()=>{});}
  await page.close();
 }
 assert.deepEqual(failures,[]);
}finally{if(browser)await browser.close();server.close();}
