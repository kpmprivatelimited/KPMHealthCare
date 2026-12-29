// Browser acceptance of the real production entry point, isolated synthetic API responses only.
// No real credentials or patient records. Block every external network request.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync,statSync,existsSync,mkdirSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import {chromium} from 'playwright';
import {fileURLToPath} from 'node:url';
import {hospitalDesignKeys} from '../auth/hospital-design-workspace.js';
const dist=resolve(fileURLToPath(new URL('../dist',import.meta.url))),types={'.html':'text/html','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.svg':'image/svg+xml'};
const server=createServer((req,res)=>{try{let p=resolve(dist,'.'+new URL(req.url,'http://localhost').pathname);if(!p.startsWith(dist+'/'))throw Error();if(!existsSync(p)&&existsSync(p+'.html'))p+='.html';if(statSync(p).isDirectory())p=resolve(p,'index.html');res.setHeader('Content-Type',types[extname(p)]||'application/octet-stream');res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self' https://esm.sh; style-src 'self'; connect-src 'self' https://whkiqnytlecomiucyyeg.supabase.co https://esm.sh; img-src 'self' data: blob:; font-src 'self'; worker-src 'self'; frame-src blob:; object-src 'none'");res.end(readFileSync(p));}catch{res.statusCode=404;res.end('Not found');}});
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
  if(name==='kpm_hospital_workspace_profile')return result({workspace_key:window.__template==='physiotherapy'?'physiotherapy':'standard'});
  if(name==='kpm_patient_portal_hospital')return result({connections:[{user_id:'fixture-new-patient',name:'Fictional request',email:'new@example.invalid',phone:'0000000001'}],bookings:[{id:'fixture-booking',name:'Fictional Patient',patient_id:'fixture-patient',preferred_at:'2099-01-01T04:30:00Z',eligible_doctors:[]}],can_link:true,patients:[{id:'fixture-patient',name:'Fictional Patient',mrn:'FIX-01'}]});
  if(name==='kpm_patient_portal')return result(args?.op==='directory'?[{id:h,name:'Fictional Physiotherapy',registered_name:'Fictional Physiotherapy',linked:true}]:{linked:true,booking_enabled:false,bookings:[]});
  if(name==='kpm_consultation_worklist')return result([{id:'fixture-appointment',patient_id:'fixture-patient',full_name:'Fictional Patient',mrn:'FIX-01',doctor_id:'fixture-doctor',doctor_name:'Fictional Physiotherapist',scheduled_at:'2099-01-01T04:30:00Z',status:'scheduled',can_record:false,recorded:false}]);
  if(name==='kpm_consultation_handoff')return result({note:''});
  if(name==='kpm_clinical_ready'){if(window.__navGateDelay)await new Promise(r=>setTimeout(r,window.__navGateDelay));if(window.__navGateFailure)return {data:null,error:{message:'Synthetic unavailable gate'}};return result(window.__mode!=='blocked');}
  if(name==='kpm_hospital_theme')return result({theme_key:'teal',editable:true});
  if(name==='kpm_hospital_profile')return result({display_name:'Fictional Physiotherapy'});
  return result([]);
 };
 const from=name=>{const predicates=[];const proxy=new Proxy({}, {get:(_,prop)=>prop==='eq'?((key,value)=>{predicates.push([key,value]);return proxy;}):prop==='then'?((resolve,reject)=>{window.__reads.push([name,predicates]);if(name==='appointments'&&window.__mode==='failed-data')return Promise.reject(Error('Synthetic visit query failure')).then(resolve,reject); if(name==='appointments'&&window.__mode==='slow-data')return new Promise(r=>setTimeout(()=>r(result([])),8000)).then(resolve,reject);return Promise.resolve(result(name==='staff_profiles'?[{user_id:'fixture-doctor',hospital_id:h,role:'doctor',display_name:'Fictional Physiotherapist',specialty:'Physiotherapy'}]:name==='patient_accounts'?[{patient_id:'fixture-patient'}]:name==='patients'?[{id:'fixture-patient',hospital_id:h,full_name:'Fictional Patient',mrn:'FIX-01',phone:'0000000000',email:'patient@example.invalid',date_of_birth:'1990-01-01'}]:name==='reports'?[{id:'fixture-report',hospital_id:h,patient_id:'fixture-patient',title:'Fictional released report',report_date:'2026-12-29',created_at:'2026-12-29T08:00:00Z',released:true,report_category:'general',object_path:h+'/fixture-patient/fixture-report.pdf',uploaded_by:'fixture-doctor'}]:name==='invoices'?[{id:'fixture-invoice',hospital_id:h,patient_id:'fixture-patient',invoice_no:'FIX-INVOICE',created_at:'2026-12-29T08:00:00Z',status:'issued',service_category:'general'}]:name==='followups'?[{id:'fixture-followup',hospital_id:h,patient_id:'fixture-patient',due_at:'2099-01-02T04:30:00Z',instructions:'Fictional follow-up',completed:false}]:name==='appointments'?[{id:'fixture-appointment',hospital_id:h,patient_id:'fixture-patient',doctor_id:'fixture-doctor',scheduled_at:'2099-01-01T04:30:00Z',status:'scheduled'},...(predicates.some(([key])=>key==='patient_id')?[{id:'fixture-wrong-hospital',hospital_id:'other-hospital',patient_id:'fixture-patient',doctor_id:'fixture-doctor',scheduled_at:'2098-01-01T04:30:00Z',status:'foreign-hospital'},{id:'fixture-wrong-patient',hospital_id:h,patient_id:'other-patient',doctor_id:'fixture-doctor',scheduled_at:'2097-01-01T04:30:00Z',status:'foreign-patient'}]:[])]:[])).then(resolve,reject);}):()=>proxy});return proxy;};
 const storage={from:()=>({download:async path=>{window.__reads.push(['pdf',path]);return result(new Blob([Uint8Array.from(atob('JVBERi0xLjMKJZOMi54gUmVwb3J0TGFiIEdlbmVyYXRlZCBQREYgZG9jdW1lbnQgKG9wZW5zb3VyY2UpCjEgMCBvYmoKPDwKL0YxIDIgMCBSIC9GMiAzIDAgUgo+PgplbmRvYmoKMiAwIG9iago8PAovQmFzZUZvbnQgL0hlbHZldGljYSAvRW5jb2RpbmcgL1dpbkFuc2lFbmNvZGluZyAvTmFtZSAvRjEgL1N1YnR5cGUgL1R5cGUxIC9UeXBlIC9Gb250Cj4+CmVuZG9iagozIDAgb2JqCjw8Ci9CYXNlRm9udCAvSGVsdmV0aWNhLUJvbGQgL0VuY29kaW5nIC9XaW5BbnNpRW5jb2RpbmcgL05hbWUgL0YyIC9TdWJ0eXBlIC9UeXBlMSAvVHlwZSAvRm9udAo+PgplbmRvYmoKNCAwIG9iago8PAovQ29udGVudHMgOCAwIFIgL01lZGlhQm94IFsgMCAwIDU5NS4yOCA4NDEuODkgXSAvUGFyZW50IDcgMCBSIC9SZXNvdXJjZXMgPDwKL0ZvbnQgMSAwIFIgL1Byb2NTZXQgWyAvUERGIC9UZXh0IC9JbWFnZUIgL0ltYWdlQyAvSW1hZ2VJIF0KPj4gL1JvdGF0ZSAwIC9UcmFucyA8PAoKPj4gCiAgL1R5cGUgL1BhZ2UKPj4KZW5kb2JqCjUgMCBvYmoKPDwKL1BhZ2VNb2RlIC9Vc2VOb25lIC9QYWdlcyA3IDAgUiAvVHlwZSAvQ2F0YWxvZwo+PgplbmRvYmoKNiAwIG9iago8PAovQXV0aG9yIChhbm9ueW1vdXMpIC9DcmVhdGlvbkRhdGUgKEQ6MjAyNjEyMzAwMDM0MDYrMDUnMDAnKSAvQ3JlYXRvciAoYW5vbnltb3VzKSAvS2V5d29yZHMgKCkgL01vZERhdGUgKEQ6MjAyNjEyMzAwMDM0MDYrMDUnMDAnKSAvUHJvZHVjZXIgKFJlcG9ydExhYiBQREYgTGlicmFyeSAtIFwob3BlbnNvdXJjZVwpKSAKICAvU3ViamVjdCAodW5zcGVjaWZpZWQpIC9UaXRsZSAodW50aXRsZWQpIC9UcmFwcGVkIC9GYWxzZQo+PgplbmRvYmoKNyAwIG9iago8PAovQ291bnQgMSAvS2lkcyBbIDQgMCBSIF0gL1R5cGUgL1BhZ2VzCj4+CmVuZG9iago4IDAgb2JqCjw8Ci9GaWx0ZXIgWyAvQVNDSUk4NURlY29kZSAvRmxhdGVEZWNvZGUgXSAvTGVuZ3RoIDE4Nwo+PgpzdHJlYW0KR2FyVzE1bWtJXyY0UT1WYEYjV1FELjc9bihAOTI3RitGcyUzZyhnOTlnTl05I1UzUXFea1sybnBCN0w8LC1SU2cvKWV0YSNSTUNsPDJpLSxnby87ITY9cWs5L0poY0pQJWBQVjFoIyJATnBMJWkxJj5KRGZcOFJRI3MudWAuQTpkVjAmLUUrby1MRllEXGtuVz1YMDxlTFBVTGdFPUUrQjMxaUFWVElpN1YuQ0xqQGRtPEwpSmtlOnB+PmVuZHN0cmVhbQplbmRvYmoKeHJlZgowIDkKMDAwMDAwMDAwMCA2NTUzNSBmIAowMDAwMDAwMDYxIDAwMDAwIG4gCjAwMDAwMDAxMDIgMDAwMDAgbiAKMDAwMDAwMDIwOSAwMDAwMCBuIAowMDAwMDAwMzIxIDAwMDAwIG4gCjAwMDAwMDA1MjAgMDAwMDAgbiAKMDAwMDAwMDU4OCAwMDAwMCBuIAowMDAwMDAwODQ5IDAwMDAwIG4gCjAwMDAwMDA5MDggMDAwMDAgbiAKdHJhaWxlcgo8PAovSUQgCls8YzYwNWQ1YzAyZWFjMDliMzZhMDkyNTU4ODI5NWNkYzk+PGM2MDVkNWMwMmVhYzA5YjM2YTA5MjU1ODgyOTVjZGM5Pl0KJSBSZXBvcnRMYWIgZ2VuZXJhdGVkIFBERiBkb2N1bWVudCAtLSBkaWdlc3QgKG9wZW5zb3VyY2UpCgovSW5mbyA2IDAgUgovUm9vdCA1IDAgUgovU2l6ZSA5Cj4+CnN0YXJ0eHJlZgoxMTg1CiUlRU9GCg=='),x=>x.charCodeAt(0))],{type:'application/pdf'}));}})};
 return {auth,rpc,from,storage};
}`;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 for(const mode of process.env.TEST_CASE?[process.env.TEST_CASE]:[...hospitalDesignKeys,'legacy','patient-assigned','patient-legacy']){
  const page=await browser.newPage({viewport:{width:1280,height:900}});const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(({mode})=>{if(window.top!==window)return;window.__mode=mode;window.__template=mode.endsWith('legacy')?null:mode==='patient-assigned'?'physiotherapy':mode;window.__calls=[];window.__reads=[];window.__navFrames=[];const sample=()=>{if(!document.body?.classList.contains('kpm-loading')){const sidebar=document.querySelector('#production-sidebar');if(sidebar&&!sidebar.hidden){for(const icon of sidebar.querySelectorAll('.nav>svg')){const box=icon.getBoundingClientRect(),button=icon.parentElement,style=getComputedStyle(button);if(box.width>0&&box.height>0)window.__navFrames.push({width:box.width,height:box.height,font:parseFloat(style.fontSize),row:button.getBoundingClientRect().height});}if(window.__navFrames.length>12000)window.__navFrames.splice(0,window.__navFrames.length-12000);}}requestAnimationFrame(sample);};requestAnimationFrame(sample);localStorage.setItem('kpm-idle-v2:fixture-session',String(Date.now()));},{mode});
  await page.route('**/*',async route=>{const url=route.request().url();if(url.startsWith('http://127.0.0.1:'))return route.continue();if(url.startsWith('https://esm.sh/')&&url.includes('supabase-js'))return route.fulfill({status:200,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'},body:mock});if(url.includes('/functions/v1/patient-onboarding'))return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({links:[]})});if(url.includes('/functions/v1/account-overview'))return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({mode:'staff',items:[{id:'fixture-hospital',code:'FIXTURE',name:'Fictional Physiotherapy',role:mode.startsWith('patient-')?'patient':'hospital_admin',approved:true,membership_active:true,hospital_active:true,can_manage:!mode.startsWith('patient-')}]})});return route.abort();});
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
  if(mode==='legacy'){assert.equal(await page.locator('#production-shell').getAttribute('data-assigned-navigation'),null);assert.match(await page.locator('#nav-overview').innerText(),/Dashboard/);}
  if(mode==='physiotherapy'){
   const shell=page.locator('#production-shell');
   const checkFrames=async name=>{const frames=await page.evaluate(()=>window.__navFrames);assert(frames.length>0,name+' sampled visible SVG frames');assert(frames.every(x=>x.width<=22&&x.height<=22&&x.font<=15&&x.row<=66),name+' oversized navigation frame: '+JSON.stringify(frames.find(x=>x.width>22||x.height>22||x.font>15||x.row>66)));};
   await checkFrames('initial rendering');assert.equal(await shell.getAttribute('data-assigned-navigation'),'true');
   await page.evaluate(()=>{window.__navGateDelay=1200;window.__navFrames=[];});
   await page.locator('#clinical-nav button[data-tab=patients]').click();
   await page.waitForFunction(()=>!document.querySelector('#production-shell').hasAttribute('data-assigned-design')&&!document.querySelector('#clinical-workspace').hasAttribute('data-assigned-design'));
   await page.waitForTimeout(180);assert.equal(await shell.getAttribute('data-assigned-navigation'),'true');
   await checkFrames('slow desktop transition');await page.screenshot({path:resolve(artifacts,'nav-slow-desktop.png')});
   await page.locator('#clinical-workspace[data-assigned-design=physiotherapy] .design-record-workbench').waitFor({state:'visible'});
   await page.evaluate(()=>{window.__navGateFailure=true;window.__navFrames=[];});
   await page.locator('#clinical-nav button[data-tab=appointments]').click();await page.waitForTimeout(1400);
   assert.equal(await page.locator('#clinical-workspace .assigned-module').count(),0);assert.equal(await shell.getAttribute('data-assigned-navigation'),'true');
   await checkFrames('failed desktop route gate');await page.screenshot({path:resolve(artifacts,'nav-failed-desktop.png')});
   await page.evaluate(()=>{window.__navGateFailure=false;window.__navFrames=[];});
   await page.setViewportSize({width:390,height:844});
   await page.locator('#mobile-nav').click();
   await page.locator('#clinical-nav button[data-tab=patients]').click();
   await page.locator('#mobile-nav').click();await page.waitForTimeout(180);
   assert.equal(await shell.getAttribute('data-assigned-navigation'),'true');await checkFrames('slow mobile transition');await page.screenshot({path:resolve(artifacts,'nav-slow-mobile.png')});
   await page.locator('#clinical-workspace[data-assigned-design=physiotherapy] .design-record-workbench').waitFor({state:'visible'});
   await page.evaluate(()=>{window.__navGateDelay=0;window.__navFrames=[];});
   await page.setViewportSize({width:1280,height:900});await page.locator('#nav-security').click();await page.waitForTimeout(100);
   await checkFrames('settings transition');await page.locator('#nav-staff').click();await page.waitForTimeout(100);await checkFrames('staff transition');
   assert.equal(await shell.getAttribute('data-assigned-navigation'),'true');
  }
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
    await body.locator('.design-record-overview .design-next-visit').waitFor({state:'visible'});await body.getByText('Showing 1 authorized visit(s).',{exact:true}).waitFor();assert.match(await body.locator('.design-visit-history').innerText(),/Showing 1 authorized visit/);assert(await body.getByRole('button',{name:'New appointment'}).isVisible());assert.doesNotMatch(await body.locator('.design-visit-history').innerText(),/foreign-hospital|foreign-patient|2098|2097/);
    if(mode==='physiotherapy'){await body.getByRole('button',{name:'Reports',exact:true}).click();await body.getByText('Fictional released report',{exact:true}).waitFor();await body.getByRole('button',{name:'Billing',exact:true}).click();await body.getByText('FIX-INVOICE',{exact:true}).waitFor();await body.getByRole('button',{name:'Overview',exact:true}).click();await body.locator('.design-visit-history').waitFor({state:'visible'});}
    const reads=await page.evaluate(()=>window.__reads);assert(reads.some(([table,criteria])=>table==='appointments'&&criteria.some(([k,v])=>k==='hospital_id'&&v==='fixture-hospital')&&criteria.some(([k,v])=>k==='patient_id'&&v==='fixture-patient')),'Patient-specific visit query must include both selected-hospital and patient filters');
   }
   if(route==='appointments'){await body.getByRole('button',{name:'Week',exact:true}).click();assert.equal(await body.locator('.design-schedule-day').count(),7);await body.getByRole('button',{name:'Day',exact:true}).click();assert.equal(await body.locator('.design-schedule-day').count(),1);assert.equal(await body.locator('.design-appointment-requests').getAttribute('open'),null);assert(await body.locator('.design-appointment-workbench').evaluate(n=>!!(n.compareDocumentPosition(document.querySelector('.design-appointment-requests'))&Node.DOCUMENT_POSITION_FOLLOWING)));}
   if(route==='consultation'){await body.locator('#consultation-patient-filter').selectOption('fixture-appointment');await body.getByRole('button',{name:'Save intake for doctor'}).waitFor({state:'visible'});assert.match(await body.locator('.design-selected-context').innerText(),/Fictional Patient/);}
   if(mode==='physiotherapy'&&route==='reports'){await body.getByRole('button',{name:'Preview PDF',exact:true}).click();const canvas=body.locator('.design-report-preview canvas[data-rendered=true]');await canvas.waitFor({state:'visible',timeout:20000});assert(await canvas.evaluate(c=>{const bytes=c.getContext('2d').getImageData(0,0,c.width,c.height).data;for(let i=0;i<bytes.length;i+=4)if(bytes[i]<150&&bytes[i+1]<150&&bytes[i+2]<150&&bytes[i+3]>200)return true;return false;}),'Actual PDF must render dark content pixels');const reads=await page.evaluate(()=>window.__reads);assert(reads.some(([name,path])=>name==='pdf'&&path==='fixture-hospital/fixture-patient/fixture-report.pdf'));await page.screenshot({path:resolve(artifacts,'physiotherapy-reports-preview.png'),fullPage:true});}
   if(mode==='physiotherapy'&&route==='followups'){await body.getByRole('button',{name:'Upcoming (1)',exact:true}).click();await body.getByText('Fictional follow-up',{exact:true}).waitFor();assert(await body.getByRole('button',{name:'Book appointment',exact:true}).isVisible());}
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
