// Browser acceptance of the real production entry point, isolated synthetic API responses only.
// No real credentials or patient records. Block every external network request.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync,statSync,existsSync,mkdirSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import {chromium} from 'playwright';
import {fileURLToPath} from 'node:url';
const dist=resolve(fileURLToPath(new URL('../dist',import.meta.url))),types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml'};
const server=createServer((req,res)=>{try{let p=resolve(dist,'.'+new URL(req.url,'http://localhost').pathname);if(!p.startsWith(dist+'/'))throw Error();if(!existsSync(p)&&existsSync(p+'.html'))p+='.html';if(statSync(p).isDirectory())p=resolve(p,'index.html');res.setHeader('Content-Type',types[extname(p)]||'application/octet-stream');res.end(readFileSync(p));}catch{res.statusCode=404;res.end('Not found');}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
const artifacts=resolve(process.env.ARTIFACT_DIR||'artifacts/assigned-billing-visual');mkdirSync(artifacts,{recursive:true});
const mock=`
export function createClient(){
 const h='fixture-hospital', u={id:'fixture-staff',email:'fictional@example.invalid',app_metadata:{}}, token='mock.'+btoa(JSON.stringify({session_id:'fixture-session'}))+'.mock';
 const result=data=>({data,error:null});
 const auth={getSession:async()=>result({session:{access_token:token,user:u}}),getUser:async()=>result({user:u}),mfa:{getAuthenticatorAssuranceLevel:async()=>result({currentLevel:'aal2',nextLevel:'aal2'}),listFactors:async()=>result({totp:[]})},onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signOut:async()=>result({})};
 const rows=[
  {id:'invoice-a',invoice_no:'FIX-0101',created_at:'2026-12-29T04:30:00Z',patient_id:'fixture-patient',full_name:'Sample Patient A',mrn:'FIX-A',phone:'0000000000',service_category:'consultation',total_minor:60000,paid_minor:0,balance_minor:60000,collection_state:'pending',can_collect:true},
  {id:'invoice-b',invoice_no:'FIX-0100',created_at:'2026-12-29T04:30:00Z',patient_id:'fixture-patient-b',full_name:'Sample Patient B',mrn:'FIX-B',phone:'0000000001',service_category:'consultation',total_minor:80000,paid_minor:0,balance_minor:80000,collection_state:'hold',can_collect:true},
  {id:'invoice-c',invoice_no:'FIX-0099',created_at:'2026-12-29T04:30:00Z',patient_id:'fixture-patient-c',full_name:'Sample Patient C',mrn:'FIX-C',phone:'0000000002',service_category:'consultation',total_minor:120000,paid_minor:120000,balance_minor:0,collection_state:'received',can_collect:true}
 ];let gatewayState='none';const lines=r=>[{description:'Physiotherapy visit',quantity:1,unit_minor:r.total_minor,line_minor:r.total_minor}];
 const rpc=async(name,args)=>{
  window.__billingCalls.push([name,args]);
  if(name==='kpm_billing_counter'&&args.op==='list'){const term=(args.payload.search||'').toLowerCase();return result(rows.filter(r=>(r.full_name+' '+r.invoice_no+' '+r.mrn+' '+r.patient_id).toLowerCase().includes(term))); }
  if(name==='kpm_invoice_addresses'&&args.op==='options')return result({addresses:[{id:'fixture-branch',name:'Main branch',address:'Synthetic address',is_main:true,revision:1}]});
  if(name==='kpm_clinical_charges'&&args.op==='list')return result(rows.some(r=>r.id==='invoice-linked')?[]:[{source_type:'consultation',source_id:'fixture-encounter',patient:'Fictional Patient',mrn:'FIX-01',label:'Consultation',service_at:'2026-12-29T04:30:00Z'}]);
  if(name==='kpm_clinical_charges_branch'){
   if(args.payload.source_id!=='fixture-encounter'||args.payload.source_type!=='consultation'||rows.some(r=>r.id==='invoice-linked'))return {error:{message:'Service unavailable or already billed'}};
   rows.push({id:'invoice-linked',hospital_id:h,invoice_no:'KPM-fixture-linked',created_at:'2026-12-29T04:30:00Z',patient_id:'fixture-patient',full_name:'Fictional Patient',mrn:'FIX-01',phone:'0000000000',service_category:'consultation',total_minor:args.payload.amount_minor,paid_minor:0,balance_minor:args.payload.amount_minor,collection_state:'pending',can_collect:true,status:'issued'});return result({invoice_id:'invoice-linked'});
  }
  if(name==='kpm_issue_itemized_invoice'){
   if(args.p!=='fixture-patient'||!args.request_key||rows.some(r=>r.id==='invoice-manual'))return {error:{message:'Manual invoice unavailable'}};
   const total=args.lines.reduce((a,x)=>a+x.quantity*x.unit_minor,0)-args.discount_minor;
   rows.push({id:'invoice-manual',hospital_id:h,invoice_no:'KPM-fixture-manual',created_at:'2026-12-29T04:30:00Z',patient_id:args.p,full_name:'Fictional Patient',mrn:'FIX-01',phone:'0000000000',service_category:args.category,total_minor:total,paid_minor:0,balance_minor:total,collection_state:'pending',can_collect:true,status:'issued'});return result('invoice-manual');
  }
  if(name==='kpm_billing_invoice_items'){const r=rows.find(x=>x.id===args.i);return result({invoice_id:r.id,items:lines(r)});}
  if(name==='kpm_hospital_upi'){if(args.op==='get')return result({editable:false});const r=rows.find(x=>x.id===args.payload.invoice_id);return result({invoice_id:r.id,amount_minor:r.balance_minor,upi_id:'fictional@invalid',payee_name:'Synthetic Merchant',workspace_name:'Synthetic Physio Care',reference:'FictitiousReference123'});}
  if(name==='kpm_gateway_invoice_access')return result({enabled:args.i==='invoice-b',state:args.i==='invoice-b'?gatewayState:'none',attempt:gatewayState==='none'?null:'attempt-id'});
  if(name==='kpm_confirm_payment'){const r=rows.find(x=>x.id===args.i);r.paid_minor+=args.amount;r.balance_minor=r.total_minor-r.paid_minor;r.collection_state=r.balance_minor?'pending':'received';return result({ok:true});}
  if(name==='kpm_paid_invoice_copy'){const r=rows.find(x=>x.id===args.i);return result({...r,invoice_id:r.id,hospital:'Synthetic Physio Care',patient_name:r.full_name,issued_at:r.created_at,currency:'INR',items:lines(r),payments:[{amount_minor:r.paid_minor,recorded_at:r.created_at,method:'cash'}]});}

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
 const from=name=>{const predicates=[];const proxy=new Proxy({}, {get:(_,prop)=>prop==='eq'?((key,value)=>{predicates.push([key,value]);return proxy;}):prop==='then'?((resolve,reject)=>{window.__reads.push([name,predicates]);if(name==='appointments'&&window.__mode==='failed-data')return Promise.reject(Error('Synthetic visit query failure')).then(resolve,reject); if(name==='appointments'&&window.__mode==='slow-data')return new Promise(r=>setTimeout(()=>r(result([])),8000)).then(resolve,reject);return Promise.resolve(result(name==='invoices'&&predicates.some(([k])=>k==='id')?rows.filter(r=>r.id===predicates.find(([k])=>k==='id')[1]).map(r=>({...r,hospital_id:h,status:'issued',staff_breakdown:null})):name==='staff_profiles'?[{user_id:'fixture-doctor',hospital_id:h,role:'doctor',display_name:'Fictional Physiotherapist',specialty:'Physiotherapy'}]:name==='patient_accounts'?[{patient_id:'fixture-patient'}]:name==='patients'?[{id:'fixture-patient',hospital_id:h,full_name:'Fictional Patient',mrn:'FIX-01',phone:'0000000000',email:'patient@example.invalid',date_of_birth:'1990-01-01'}]:name==='appointments'?[{id:'fixture-appointment',hospital_id:h,patient_id:'fixture-patient',doctor_id:'fixture-doctor',scheduled_at:'2099-01-01T04:30:00Z',status:'scheduled'},...(predicates.some(([key])=>key==='patient_id')?[{id:'fixture-wrong-hospital',hospital_id:'other-hospital',patient_id:'fixture-patient',doctor_id:'fixture-doctor',scheduled_at:'2098-01-01T04:30:00Z',status:'foreign-hospital'},{id:'fixture-wrong-patient',hospital_id:h,patient_id:'other-patient',doctor_id:'fixture-doctor',scheduled_at:'2097-01-01T04:30:00Z',status:'foreign-patient'}]:[])]:[])).then(resolve,reject);}):()=>proxy});return proxy;};
 return {auth,rpc,from,functions:{invoke:async(name,{body})=>{window.__billingCalls.push([name,body]);if(body.action==='create')gatewayState='active';if(body.action==='cancel')gatewayState='closed';return result({status:gatewayState,available:true,amount_minor:80000,qr_url:gatewayState==='active'?'https://rzp.io/i/Fictional123':null});}}};
}`;

try{
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1487,height:1058}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{window.__mode='physiotherapy';window.__template='physiotherapy';window.__calls=[];window.__reads=[];window.__billingCalls=[];window.__prints=0;window.print=()=>{window.__prints++;window.dispatchEvent(new Event('afterprint'));};localStorage.setItem('kpm-idle-v2:fixture-session',String(Date.now()));});
 await page.route('**/*',async route=>{const url=route.request().url();if(url.startsWith('http://127.0.0.1:'))return route.continue();if(url.startsWith('https://esm.sh/')&&url.includes('supabase-js'))return route.fulfill({status:200,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'},body:mock});if(url.includes('/functions/v1/account-overview'))return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({mode:'staff',items:['hospital_admin','accountant'].map(role=>({id:'fixture-hospital',code:'FIXTURE',name:'Synthetic Physio Care',role,approved:true,membership_active:true,hospital_active:true,can_manage:true}))})});return route.abort();});
 await page.goto('http://127.0.0.1:'+server.address().port+'/auth/administrator');
 await page.waitForFunction(()=>!document.body.classList.contains('kpm-loading')&&!document.querySelector('#hospital-admin').hidden,{},{timeout:15000});
 const nav=page.locator('#clinical-nav button[data-tab="billing"]');await nav.evaluate(node=>{const group=node.closest('details');if(group)group.open=true;});await nav.click();
 const root=page.locator('#clinical-workspace .assigned-module[data-design-route="billing"]'),counter=root.locator('.design-billing-counter');
 await counter.locator('.design-invoice-select').first().waitFor({state:'visible',timeout:20000});
 assert.equal(await counter.locator('.design-invoice-select').count(),2);
 assert.equal(await counter.getByRole('button',{name:'Unpaid',exact:true}).getAttribute('aria-pressed'),'true');
 await counter.getByRole('button',{name:'All',exact:true}).click();assert.equal(await counter.locator('.design-invoice-select').count(),3);
 await counter.getByRole('button',{name:'Unpaid',exact:true}).click();
 await counter.getByRole('button',{name:'Select bill FIX-0101 for Sample Patient A'}).click();
 await counter.locator('.design-billing-total').waitFor();assert.match(await counter.locator('.design-billing-total').innerText(),/600/);
 assert.equal(await counter.getByRole('button',{name:'Preview invoice PDF'}).isEnabled(),false);
 assert.equal(await counter.getByRole('button',{name:'Print invoice PDF'}).isEnabled(),false);
 assert.equal(await counter.locator('.design-billing-workbench').evaluate(n=>getComputedStyle(n).gridTemplateColumns.trim().split(/\s+/).length),2);
 assert.equal(await counter.locator('.design-payment-form').evaluate(n=>[...n.querySelectorAll('[required]')].some(c=>!c.disabled&&c.closest('[hidden]'))),false);
 await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:resolve(artifacts,'billing-desktop.png')});
 const verified=counter.getByLabel('I checked the patient’s phone or medical record number against the selected record');await verified.check();
 await counter.getByRole('radio',{name:'Cash',exact:true}).check();
 await counter.getByRole('button',{name:'Confirm receipt (manual)'}).click();await page.getByRole('dialog').getByRole('button',{name:'Confirm',exact:true}).click();
 await counter.getByText('Paid',{exact:true}).first().waitFor();await page.waitForFunction(()=>window.__billingCalls.some(([n])=>n==='kpm_confirm_payment'));
 assert.deepEqual(await page.evaluate(()=>window.__billingCalls.find(([n])=>n==='kpm_confirm_payment')[1]),{h:'fixture-hospital',i:'invoice-a',amount:60000,method_name:'cash',bank_reference:null});
 await counter.getByRole('button',{name:'Prepare invoice PDF'}).waitFor();
 await counter.getByLabel('I verified the identity and authorization of the recipient for this invoice').check();
 await counter.getByRole('button',{name:'Prepare invoice PDF'}).click();await counter.getByText('Verified invoice PDF ready.').waitFor();
 await counter.getByRole('button',{name:'Preview invoice PDF'}).click();await counter.getByAltText('Invoice PDF page 1').waitFor();
 await counter.getByRole('button',{name:'Print invoice PDF'}).click();await page.waitForFunction(()=>window.__prints===1);
 await counter.getByRole('button',{name:'Close invoice preview'}).click();
 // Clear the exact invoice search populated after confirmation, and choose another bill.
 await counter.getByPlaceholder('Search patient or invoice').fill('');await counter.getByRole('button',{name:'All',exact:true}).click();
 await counter.getByRole('button',{name:'Select bill FIX-0100 for Sample Patient B'}).click();await verified.check();
 await counter.getByLabel('Payment status').selectOption('received');await counter.getByRole('radio',{name:'UPI',exact:true}).check();
 await counter.getByAltText('Amount-specific hospital UPI payment QR').waitFor();await counter.getByRole('button',{name:'Generate automatic UPI QR'}).click();await page.getByRole('dialog').getByRole('button',{name:'Confirm',exact:true}).click();
 await counter.getByRole('link',{name:'Open merchant QR image'}).waitFor();assert.equal(await counter.getByRole('button',{name:'Confirm receipt (manual)'}).isEnabled(),false);assert.equal(await counter.getByAltText('Amount-specific hospital UPI payment QR').isVisible(),false);
 await counter.getByRole('button',{name:'Close and check QR'}).click();await page.getByRole('dialog').getByRole('button',{name:'Confirm',exact:true}).click();await counter.getByRole('button',{name:'Generate automatic UPI QR'}).waitFor();assert.equal(await counter.getByRole('button',{name:'Confirm receipt (manual)'}).isEnabled(),true);
 // Actual portal: standalone/no-report manual invoice → selected invoice →
 // UPI is ready by default, identity required, no funds are inferred.
 const manual=root.locator('.design-billing-manual');await manual.locator('summary').click();
 const manualForm=manual.locator('form');await manualForm.getByLabel('Patient',{exact:true}).selectOption('fixture-patient');
 assert.equal(await manualForm.getByLabel('Service category').inputValue(),'consultation');
 await manualForm.getByLabel('Service / item').fill('Reference-only physiotherapy visit');
 await manualForm.getByLabel('Unit rate (₹)').fill('350.50');
 await manualForm.getByLabel('I verified the patient, actual approved charges, and that this manual service has not already been billed').check();
 await manualForm.getByRole('button',{name:'Issue itemized invoice'}).click();
 await page.getByRole('dialog').getByRole('button',{name:'Confirm',exact:true}).click();
 await counter.getByText('Invoice issued — payment still pending',{exact:true}).waitFor({timeout:20000});
 await counter.locator('.design-invoice-summary').getByText('KPM-fixture-manual',{exact:true}).waitFor();
 assert.equal(await counter.getByRole('radio',{name:'UPI',exact:true}).isChecked(),true);
 assert.equal(await counter.getByAltText('Amount-specific hospital UPI payment QR').isVisible(),false);
 assert.equal(await counter.getByRole('button',{name:'Select bill FIX-0100 for Sample Patient B'}).count(),0);
 const manualCall=await page.evaluate(()=>window.__billingCalls.find(([n])=>n==='kpm_issue_itemized_invoice')[1]);
 assert.equal(manualCall.p,'fixture-patient');assert.equal(manualCall.category,'consultation');assert.equal(manualCall.branch,'fixture-branch');assert.deepEqual(manualCall.lines,[{description:'Reference-only physiotherapy visit',quantity:1,unit_minor:35050}]);assert.equal(manualCall.discount_minor,0);
 assert.equal(await page.evaluate(()=>window.__billingCalls.filter(([n,a])=>n==='kpm_confirm_payment'&&a.i==='invoice-manual').length),0);
 await counter.getByLabel('I checked the patient’s phone or medical record number against the selected record').check();
 await counter.getByAltText('Amount-specific hospital UPI payment QR').waitFor();
 assert.match(await counter.locator('div.clinic-payment-qr').innerText(),/350\.50/);
 assert.equal(await counter.getByRole('button',{name:'Close billing visit'}).count(),0);
 await page.screenshot({path:resolve(artifacts,'physio-new-manual-qr.png'),fullPage:true});
 await counter.getByLabel('Verified bank UPI transaction reference').fill('SYNTHETIC-UTR-123');
 await counter.getByRole('button',{name:'Confirm receipt (manual)'}).click();await page.getByRole('dialog').getByRole('button',{name:'Confirm',exact:true}).click();
 await counter.getByText('Payment complete — verified receipt recorded',{exact:true}).waitFor();
 assert.deepEqual(await page.evaluate(()=>window.__billingCalls.find(([n,a])=>n==='kpm_confirm_payment'&&a.i==='invoice-manual')[1]),{h:'fixture-hospital',i:'invoice-manual',amount:35050,method_name:'upi',bank_reference:'SYNTHETIC-UTR-123'});
 await page.screenshot({path:resolve(artifacts,'physio-manual-confirmed.png'),fullPage:true});
 await counter.getByRole('button',{name:'Close billing visit'}).click();
 await root.locator('.design-billing-manual summary').waitFor({timeout:20000});

 // Existing recorded consultation: use source-linked RPC (no standalone duplicate).
 await root.locator('.design-billing-extra').filter({hasText:'Billing settings & other services'}).locator(':scope > summary').click();
 const charges=root.getByRole('heading',{name:'Automatically detected service charges',exact:true}).locator('..');
 await charges.getByLabel('Service ready for billing').selectOption('consultation|fixture-encounter');
 await charges.getByLabel('Approved charge (₹)').fill('520');
 await charges.getByRole('button',{name:'Issue service invoice'}).click();await page.getByRole('dialog').getByRole('button',{name:'Confirm',exact:true}).click();
 await counter.locator('.design-invoice-summary').getByText('KPM-fixture-linked',{exact:true}).waitFor({timeout:20000});
 assert.equal(await page.evaluate(()=>window.__billingCalls.filter(([n])=>n==='kpm_issue_itemized_invoice').length),1);
 assert.deepEqual(await page.evaluate(()=>window.__billingCalls.find(([n])=>n==='kpm_clinical_charges_branch')[1]),{h:'fixture-hospital',payload:{source_type:'consultation',source_id:'fixture-encounter',amount_minor:52000},branch:'fixture-branch',branch_revision:1});
 await counter.getByLabel('I checked the patient’s phone or medical record number against the selected record').check();
 await counter.getByAltText('Amount-specific hospital UPI payment QR').waitFor();assert.match(await counter.locator('div.clinic-payment-qr').innerText(),/520\.00/);
 assert.equal(await page.evaluate(()=>window.__billingCalls.filter(([n,a])=>n==='kpm_confirm_payment'&&a.i==='invoice-linked').length),0);

 await page.setViewportSize({width:390,height:844});assert.equal(await counter.locator('.design-billing-workbench').evaluate(n=>getComputedStyle(n).gridTemplateColumns.trim().split(/\s+/).length),1);
 await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:resolve(artifacts,'billing-mobile.png'),fullPage:true});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
 assert.deepEqual(errors,[]);console.log('PASS actual assigned billing route: standalone invoice and source-linked invoice, verified QR amount and explicit receipt + close; search, filter, selection, checked totals, manual payment, paid PDF preview and print, gateway lock & cancel, responsive mobile.');
 await page.close();
}finally{if(browser)await browser.close();server.close();}
