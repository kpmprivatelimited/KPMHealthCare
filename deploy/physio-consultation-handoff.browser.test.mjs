// Actual production Doctor / Doctor+Admin entry, all requests fictional and
// isolated. Tests true PDF raster changes, signed-record handoff and scope.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync,statSync,existsSync,mkdirSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
const dist=resolve(fileURLToPath(new URL('../dist',import.meta.url))),types={'.html':'text/html','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.svg':'image/svg+xml'};
const server=createServer((req,res)=>{try{let p=resolve(dist,'.'+new URL(req.url,'http://localhost').pathname);if(!p.startsWith(dist+'/'))throw Error();if(!existsSync(p)&&existsSync(p+'.html'))p+='.html';if(statSync(p).isDirectory())p=resolve(p,'index.html');res.setHeader('Content-Type',types[extname(p)]||'application/octet-stream');res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self' https://esm.sh; style-src 'self'; connect-src 'self' https://whkiqnytlecomiucyyeg.supabase.co https://esm.sh; img-src 'self' data: blob:; font-src 'self'; worker-src 'self'; object-src 'none'");res.end(readFileSync(p));}catch{res.statusCode=404;res.end('Not found');}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port,artifacts=resolve(process.env.ARTIFACT_DIR||'artifacts/physio-consultation-handoff');mkdirSync(artifacts,{recursive:true});
const h='fixture-hospital',doctor='fixture-doctor';
const mock=`
export function createClient(){
const h='fixture-hospital',uid=window.__mode==='admin'?'fixture-admin':'fixture-doctor', u={id:uid,email:'fictional@example.invalid',app_metadata:{}}, token='mock.'+btoa(JSON.stringify({session_id:'fixture-session'}))+'.mock';
const result=data=>({data,error:null}), fail=message=>({data:null,error:{message}});
const auth={getSession:async()=>result({session:{access_token:token,user:u}}),getUser:async()=>result({user:u}),mfa:{getAuthenticatorAssuranceLevel:async()=>result({currentLevel:'aal2',nextLevel:'aal2'}),listFactors:async()=>result({totp:[]})},onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signOut:async()=>result({})};
const pts=[{id:'fictional-p1',hospital_id:h,full_name:'Fictional A',mrn:'FIX-A',date_of_birth:'1994-03-01'},{id:'fictional-p2',hospital_id:h,full_name:'Fictional B',mrn:'FIX-B',date_of_birth:'1990-01-01'}];
const apts=pts.map((p,i)=>({id:'visit-'+i,hospital_id:h,patient_id:p.id,full_name:p.full_name,mrn:p.mrn,doctor_id:'fixture-doctor',doctor_name:'Fictional Physiotherapist',scheduled_at:'2026-12-29T04:30:00Z',status:'scheduled',can_record:uid==='fixture-doctor',recorded:false}));
const professional={user_id:'fixture-doctor',hospital_id:h,professional_designation:'Physiotherapist',professional_qualification:'BPT',verified_at:'2026-10-01'};
const stored=window.__state;
const rpc=async(name,args={})=>{window.__calls.push([name,args]);const p=args.payload||{};
 if(name==='kpm_plan_access')return result({plan_key:'enterprise',modules:['patients','appointments','consultation','reports','followups','billing','patient-app','lab','prescriptions','pharmacy','notifications'],term_status:'active',license_version:1,expires_on:'2099-01-01'});
 if(name==='kpm_hospital_design_template')return result({template_key:window.__template,design_version:1});
 if(name==='kpm_hospital_workspace_profile')return result({workspace_key:window.__template==='physiotherapy'?'physiotherapy':'standard'});
 if(name==='kpm_clinical_ready')return result(true);
 if(name==='kpm_hospital_theme')return result({theme_key:'teal',editable:true});
 if(name==='kpm_hospital_profile')return result({display_name:'Fictional Physio Care'});
 if(name==='kpm_appointment_doctors')return result([{user_id:'fixture-doctor',display_name:'Fictional Physiotherapist'}]);
 if(name==='kpm_consultation_worklist')return result(apts.map(a=>({...a,recorded:stored.encounters.some(r=>r.appointment_id===a.id)})));
 if(name==='kpm_consultation_handoff')return result({note:''});
 if(name==='kpm_sign_clinical_action'){if(args.op!=='consultation'||uid!=='fixture-doctor'||!p.consent||!apts.some(a=>a.id===p.appointment_id&&a.patient_id===p.patient_id)||!p.clinical_note)return fail('mock denied');if(stored.encounters.some(e=>e.appointment_id===p.appointment_id))return fail('duplicate');const record={...p,id:'signed-'+p.appointment_id,hospital_id:h,clinician_id:uid};stored.encounters.push(record);stored.writes.push(name);return result({encounter_id:record.id,prescription_ids:[]});}
 if(name==='kpm_complete_consultation_visit'){const a=apts.find(a=>a.id===args.a&&a.doctor_id===uid&&a.status==='scheduled'),e=stored.encounters.find(e=>e.appointment_id===args.a&&e.clinician_id===uid);if(!a||!e)return fail('mock denied');if(window.__mode==='complete-failure')return fail('Synthetic completion request unavailable');a.status='completed';stored.writes.push(name);return result(true);}
 if(name==='kpm_consultation_followup'){const e=stored.encounters.find(x=>x.id===args.e&&x.clinician_id===uid);if(!e)return fail('unauthorized');if(args.op==='get')return result(stored.linked||{linked:false});if(args.op==='create'&&p.confirmed===true){if(stored.linked)return result({...stored.linked,already_linked:true});stored.linked={linked:true,followup_id:'fixture-followup',due_at:p.due_at,instructions:p.instructions,completed:false,cancelled:false};stored.writes.push(name);return result(stored.linked);}return fail('mock denied');}
 if(name==='kpm_patient_portal')return result([]);
 if(name==='kpm_patient_portal_hospital')return result({connections:[],bookings:[],patients:[]});
 if(name==='kpm_pharmacy_inventory')return result([]);
 if(name==='kpm_hospital_upi')return result({editable:false});
 if(name==='kpm_billing_counter'&&args.op==='list')return result([]);
 if(name==='kpm_invoice_addresses'&&args.op==='options')return result({addresses:[{id:'fixture-branch',name:'Main branch',address:'Synthetic address',is_main:true,revision:1}]});
 if(name==='kpm_physio_billing')return result([]);
 if(name==='kpm_clinical_charges'&&args.op==='list')return result([...stored.encounters.map(e=>({source_type:'consultation',source_id:e.id,patient:pts.find(z=>z.id===e.patient_id).full_name,mrn:pts.find(z=>z.id===e.patient_id).mrn,label:'Consultation',service_at:e.occurred_at})),{source_type:'consultation',source_id:'other-visit',patient:'Fictional B',mrn:'FIX-B',label:'Consultation',service_at:'2026-12-29T04:30:00Z'}]);
 return result([]);
};
const from=name=>{const equal=[],inValues=[];const proxy=new Proxy({}, {get:(_,prop)=>prop==='eq'?((key,value)=>{equal.push([key,value]);return proxy;}):prop==='in'?((key,value)=>{inValues.push([key,value]);return proxy;}):prop==='then'?((resolve,reject)=>{
 const list=name==='patients'?pts:name==='appointments'?apts:name==='staff_profiles'?[{...professional,role:'doctor',display_name:'Fictional Physiotherapist',specialty:'Physiotherapy'}]:name==='doctor_professional_profiles'?[professional]:name==='encounters'?stored.encounters:name==='consultation_signers'?stored.encounters.map(e=>({hospital_id:h,encounter_id:e.id,clinician_id:e.clinician_id,display_name:'Fictional Physiotherapist',specialty:'Physiotherapy',source:'signed_record',professional_designation:'Physiotherapist',professional_qualification:'BPT'})):name==='followups'&&stored.linked?[{id:stored.linked.followup_id,hospital_id:h,patient_id:stored.encounters[0].patient_id,...stored.linked}]:[];
 window.__reads.push([name,equal]);return Promise.resolve(result(list.filter(x=>equal.every(([k,v])=>x[k]===v)&&inValues.every(([k,v])=>v.includes(x[k]))))).then(resolve,reject);
 }):()=>proxy});return proxy;};
const storage={from:()=>({download:async()=>fail('No stored report in fictional test'),upload:async()=>fail('No direct report writes expected')})};
return {auth,rpc,from,storage};}
`;
let browser;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 for(const mode of ['doctor','combined','complete-failure','admin','nonphysio']){
  const page=await browser.newPage({viewport:{width:1440,height:960},acceptDownloads:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.addInitScript(({mode})=>{if(window.top!==window)return;window.__mode=mode;window.__template=mode==='nonphysio'?'general_hospital':'physiotherapy';window.__calls=[];window.__reads=[];window.__state={encounters:[],writes:[],linked:null};localStorage.setItem('kpm-idle-v2:fixture-session',String(Date.now()));},{mode});
  const roles=mode==='admin'?['hospital_admin']:mode==='combined'?['doctor','hospital_admin',...(process.env.FINAL_INTEGRATION==='1'?['accountant']:[])]:['doctor'];
  const items=roles.map(role=>({id:h,code:'FIXTURE',name:'Fictional Physio Care',role,approved:true,membership_active:true,hospital_active:true,can_manage:role==='hospital_admin'}));
  await page.route('**/*',async route=>{const url=route.request().url();if(url.startsWith(origin+'/'))return route.continue();if(url.startsWith('https://esm.sh/')&&url.includes('supabase-js'))return route.fulfill({status:200,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'},body:mock});if(url.includes('/functions/v1/account-overview'))return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({mode:'staff',items})});if(url.includes('/functions/v1/patient-onboarding'))return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({links:[]})});return route.abort();});
  await page.goto(origin+(mode==='combined'||mode==='admin'?'/auth/administrator':'/auth/staff'));
  const nav=page.locator('#clinical-nav'),route=key=>page.locator('#clinical-workspace .assigned-module[data-design-route="'+key+'"]');await nav.locator('button[data-tab=consultation]').waitFor({state:'visible',timeout:15000});await nav.locator('button[data-tab=consultation]').click();const consult=route('consultation');
  await consult.locator('#consultation-patient-filter').waitFor();
  if(mode==='admin'||mode==='nonphysio'){
   await consult.locator('#consultation-patient-filter').selectOption('visit-0');
   if(mode==='admin'){await consult.getByRole('button',{name:'Save intake for doctor'}).waitFor();assert.equal(await consult.locator('.design-consult-live-pdf').count(),0);assert.equal(await consult.getByRole('button',{name:'Sign & complete consultation'}).count(),0);}else{await consult.getByRole('button',{name:'Submit consultation',exact:true}).waitFor();assert.equal(await consult.locator('.design-consult-live-pdf').count(),0);}
   assert.deepEqual(await page.evaluate(()=>window.__state.writes),[]);assert.deepEqual(errors,[]);await page.close();continue;
  }
  await consult.getByRole('button',{name:'View consultation for Fictional A'}).waitFor();assert(await consult.getByRole('button',{name:'View consultation for Fictional B'}).isVisible());
  await consult.getByRole('button',{name:'View consultation for Fictional A'}).click();
  const draft=consult.locator('.design-consult-live-pdf canvas'),rendered=consult.locator('.design-consult-live-pdf canvas[data-rendered=true]');
  await rendered.waitFor({state:'visible',timeout:20000});
  const before=await draft.evaluate(c=>({v:c.dataset.previewVersion,data:c.toDataURL()}));
  await consult.getByLabel('Chief complaint / presenting concern').fill('Fictional presenting concern, not a real person.');
  await consult.getByLabel('Examination findings').fill('Fictional examination observations.');
  await consult.getByLabel('Clinical assessment / diagnosis').fill('Fictional assessment only.');
  await consult.getByLabel('Care plan / follow-up instructions').fill('Fictional care plan.');
  await consult.getByLabel('Consultation comments / clinical note').fill('Fictional consultation notes for preview acceptance.');
  await page.waitForFunction(v=>{const c=document.querySelector('.design-consult-live-pdf canvas');return c?.dataset.rendered==='true'&&Number(c.dataset.previewVersion)>Number(v);},before.v,{timeout:20000});
  assert.notEqual(await draft.evaluate(c=>c.toDataURL()),before.data,'Edited draft pixels must actually change');assert.deepEqual(await page.evaluate(()=>window.__state.writes),[],'Typing never signs or writes');
  const geom=await consult.locator('.design-consult-workbench').evaluate(n=>{const l=n.querySelector('.design-editor-column').getBoundingClientRect(),r=n.querySelector('.design-history-column').getBoundingClientRect();return {left:l.x,right:r.x};});assert(geom.right>geom.left);
  await page.screenshot({path:resolve(artifacts,mode+'-typing-desktop.png'),fullPage:true});
  await page.setViewportSize({width:390,height:844});assert(await rendered.isVisible());await page.screenshot({path:resolve(artifacts,mode+'-typing-mobile.png'),fullPage:true});await page.setViewportSize({width:1440,height:960});
  await consult.getByRole('button',{name:'Sign & complete consultation'}).click();await page.getByRole('dialog').getByRole('button',{name:'Confirm',exact:true}).click();
  const reports=route('reports');await reports.locator('.design-report-detail h3').filter({hasText:'Consultation notes'}).waitFor({timeout:20000});
  const reportCanvas=reports.locator('.design-report-preview canvas[data-rendered=true]');await reportCanvas.waitFor({state:'visible',timeout:20000});
  assert.match(await reports.locator('.design-report-detail').innerText(),/Fictional A.*Recorded/s);assert(await reports.getByRole('button',{name:'Release consultation to patient'}).isVisible());
  assert(await reports.getByText('Amend recorded consultation',{exact:true}).isVisible());if(mode==='complete-failure'){await reports.getByText(/appointment completion was not confirmed/).waitFor();await reports.getByRole('button',{name:'Complete recorded visit'}).waitFor();assert.deepEqual(await page.evaluate(()=>window.__state.writes),['kpm_sign_clinical_action']);await page.screenshot({path:resolve(artifacts,mode+'-signed-partial.png'),fullPage:true});assert.deepEqual(errors,[]);await page.close();continue;}assert.deepEqual(await page.evaluate(()=>window.__state.writes),['kpm_sign_clinical_action','kpm_complete_consultation_visit']);
  await page.screenshot({path:resolve(artifacts,mode+'-selected-report.png'),fullPage:true});
  const dl=page.waitForEvent('download');await reports.getByRole('button',{name:'Download PDF',exact:true}).click();await (await dl).saveAs(resolve(artifacts,mode+'-consultation-report.pdf'));
  const actual=readFileSync(resolve(artifacts,mode+'-consultation-report.pdf'));assert.equal(actual.subarray(0,5).toString(),'%PDF-');assert.match(actual.toString('latin1'),/\/Type \/Pages \/Count 1\b/);assert(actual.length<5242880);
  const bill=reports.getByRole('button',{name:'Next: Billing',exact:true});assert.equal(await bill.count(),mode==='combined'?1:0,'Role and plan gate billing');if(mode==='doctor')assert(await reports.getByText('Billing is handled by authorized clinic billing staff.',{exact:true}).isVisible());
  async function verifyFocusedBilling(button,phase){await button.click();const billing=route('billing'),focused=billing.locator('.design-billing-handoff');await focused.waitFor({timeout:20000});assert.match(await focused.innerText(),/Consultation ready for billing/);assert.match(await focused.innerText(),/Fictional A \/ FIX-A/);assert.doesNotMatch(await focused.innerText(),/Fictional B|FIX-B/);const service=focused.getByLabel('Service ready for billing');await service.waitFor();assert.equal(await service.inputValue(),'consultation|signed-visit-0');await page.screenshot({path:resolve(artifacts,'combined-'+phase+'-billing.png'),fullPage:true});}
  if(mode==='combined'&&process.env.FINAL_INTEGRATION==='1'){await verifyFocusedBilling(bill,'direct-report');assert.deepEqual(await page.evaluate(()=>window.__state.writes),['kpm_sign_clinical_action','kpm_complete_consultation_visit']);await nav.locator('button[data-tab=reports]').click();await reports.getByRole('button',{name:'Next: Follow-up'}).waitFor();}
  await reports.getByRole('button',{name:'Next: Follow-up'}).click();const follow=route('followups');await follow.getByRole('heading',{name:'Linked consultation follow-up'}).waitFor();
  assert.match(await follow.locator('.design-followup-compose').innerText(),/Fictional A/);await follow.getByLabel('Due date and time (local)').fill('2099-01-02T10:00');await follow.getByLabel('Instructions',{exact:true}).fill('Fictional follow-up instructions.');
  await follow.getByRole('button',{name:'Save follow-up',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'Confirm',exact:true}).click();await follow.getByText(/Linked task:.*Fictional follow-up instructions/).waitFor();assert.deepEqual(await page.evaluate(()=>window.__state.writes),['kpm_sign_clinical_action','kpm_complete_consultation_visit','kpm_consultation_followup']);
  assert.equal(await follow.getByRole('button',{name:'Next: Billing',exact:true}).isVisible(),mode==='combined');if(mode==='doctor')assert(await follow.getByText(/Ready for authorized clinic billing staff/).isVisible());await page.screenshot({path:resolve(artifacts,mode+'-linked-followup.png'),fullPage:true});
  if(mode==='combined'&&process.env.FINAL_INTEGRATION==='1'){await verifyFocusedBilling(follow.getByRole('button',{name:'Next: Billing',exact:true}),'linked-followup');assert.deepEqual(await page.evaluate(()=>window.__state.writes),['kpm_sign_clinical_action','kpm_complete_consultation_visit','kpm_consultation_followup']);}
  // Return and reopen same context; existing linked follow-up cannot be created a second time.
  await nav.locator('button[data-tab=reports]').click();await reports.getByRole('button',{name:'Next: Follow-up'}).waitFor();await reports.getByRole('button',{name:'Next: Follow-up'}).click();await follow.getByText(/Linked task:.*Fictional follow-up instructions/).waitFor();assert.equal(await follow.getByRole('button',{name:'Save follow-up',exact:true}).count(),0);assert.deepEqual(await page.evaluate(()=>window.__state.writes),['kpm_sign_clinical_action','kpm_complete_consultation_visit','kpm_consultation_followup']);
  assert.deepEqual(errors,[]);await page.close();console.log('PASS',mode,'actual PDF draft updated; saved one encounter; automatic private Reports handoff; explicit release untouched; linked follow-up idempotent; billing permission intact');
 }
}finally{if(browser)await browser.close();server.close();}
