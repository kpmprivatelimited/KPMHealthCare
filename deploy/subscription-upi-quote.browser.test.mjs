// Actual production entry point, synthetic API responses only. No external calls.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync,existsSync,statSync,mkdirSync } from 'node:fs';
import { resolve,extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const dist=resolve(fileURLToPath(new URL('../dist',import.meta.url))),types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml'};
const server=createServer((req,res)=>{try{let p=resolve(dist,'.'+new URL(req.url,'http://localhost').pathname);if(!p.startsWith(dist+'/'))throw Error();if(!existsSync(p)&&existsSync(p+'.html'))p+='.html';if(statSync(p).isDirectory())p=resolve(p,'index.html');res.setHeader('Content-Type',types[extname(p)]||'application/octet-stream');res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self' https://esm.sh; style-src 'self'; connect-src 'self' https://whkiqnytlecomiucyyeg.supabase.co https://esm.sh; img-src 'self' data: blob:; font-src 'self'; worker-src 'self'; object-src 'none';");res.end(readFileSync(p));}catch{res.statusCode=404;res.end('Not found');}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const artifact=resolve(process.env.ARTIFACT_DIR||'artifacts/subscription-upi');mkdirSync(artifact,{recursive:true});
const mock=`
export function createClient(){
 const h='fixture-hospital', u={id:'fixture-user',email:'fictional@example.invalid',app_metadata:{}}, token='mock.'+btoa(JSON.stringify({session_id:'fixture-session'}))+'.mock';
 const result=data=>({data,error:null});
 const auth={getSession:async()=>result({session:{access_token:token,user:u}}),getUser:async()=>result({user:u}),mfa:{getAuthenticatorAssuranceLevel:async()=>result({currentLevel:'aal2',nextLevel:'aal2'}),listFactors:async()=>result({totp:[]})},onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signOut:async()=>result({})};
 const mods=['patients','appointments','consultation','reports','billing','notifications'],plans=[['basic',200000,3],['premium',400000,5],['enterprise',800000,null],['custom',600000,5]].map(([k,amount,count])=>({plan_key:k,monthly_minor:amount,included_users:count,extra_user_minor:50000,modules:mods,revision:1}));
 const assignment={hospital_id:h,plan_key:'basic',modules:mods,term_status:'active',license_version:1,revision:1,monthly_minor:200000,billing_period:'quarterly',starts_on:'2026-12-29',expires_on:'2099-01-01',renewal_on:'2099-01-02',term_amount_minor:600000,additional_users:0,extra_user_minor:50000,included_users:3,licensed_users:1,payment_confirmed:true,can_request_upgrade:true,suggested_upgrade:plans[1]};
 const draft={id:'00000000-0000-4000-8000-000000000012',hospital_id:h,hospital:'Synthetic Hospital',from_plan:'basic',target_plan:'premium',requested_period:'quarterly',requested_at:'2026-12-29T08:00:00Z',status:'pending',qr_managed:true,quote:{currency:'INR',reference:'00000000000040008000000000000012',amount_minor:1200000,upi_id:null,payee_name:null,ready:false,terms:{plan_key:'premium',months:3,base_monthly_minor:400000,extra_user_minor:50000,additional_users:0,included_users:5,modules:mods}}};
 const pending=()=>{if(!window.__request)return null;return {...draft,quote:{...draft.quote,...(window.__configured?{upi_id:window.__configured.upi_id,payee_name:window.__configured.payee_name,ready:true}:{})}}};
 const rpc=async(name,args={})=>{
  window.__calls.push([name,args]);
  if(name==='kpm_plan_access')return result({...assignment,pending_upgrade:pending()});
  if(name==='kpm_plan_management')return result({plans,assignments:[assignment]});
  if(name==='kpm_plan_upgrade'){if(args.op==='list')return result({pending_count:pending()?1:0,requests:pending()?[pending()]:[]});if(args.op==='request'||args.op==='renew'){window.__request=true;return result(pending());}if(args.op==='status')return result(pending());if(args.op==='approve_qr'){if(args.payload.verified_amount_minor!==1200000||args.payload.utr!=='000000000001'||args.payload.payment_confirmed!==true)return {error:{message:'Invalid bank receipt'}};window.__request=false;return result({status:'fulfilled'});}}
  if(name==='kpm_seat_request')return result(args.op==='list'?{pending_count:0,requests:[]}:null);
  if(name==='kpm_subscription_upi_settings'){if(args.op==='save'){window.__configured={configured:true,upi_id:args.payload.upi_id,payee_name:args.payload.payee_name};return result(window.__configured);}return result(window.__configured||{configured:false});}
  if(name==='kpm_gateway_settings'){if(args.op==='approve'){window.__gatewayApproved=true;return result({ok:true});}return result({admin:false,super:true,manual_configured:true,requested:true,approved:!!window.__gatewayApproved});}
  if(name==='kpm_subscription_billing')return result({current:null});
  if(name==='kpm_hospital_design_template')return result({template_key:null,design_version:null});
  if(name==='kpm_hospital_workspace_profile')return result({workspace_key:'standard'});
  if(name==='kpm_clinical_ready')return result(true);
  if(name==='kpm_hospital_theme')return result({theme_key:'teal',editable:true});
  if(name==='kpm_hospital_profile')return result({display_name:'Synthetic Hospital'});
  return result([]);
 };
 const from=name=>{const proxy=new Proxy({}, {get:(_,prop)=>prop==='then'?((resolve,reject)=>Promise.resolve(result([])).then(resolve,reject)):()=>proxy});return proxy;};
 return {auth,rpc,from};
}`;
let browser;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 for(const mode of ['hospital-configured','hospital-unconfigured','super']){
  const isSuper=mode==='super',page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(({mode})=>{window.__calls=[];window.__request=mode==='super';window.__configured=mode==='hospital-configured'?{configured:true,upi_id:'synthetic-kpm@invalid',payee_name:'Synthetic KPM'}:null;localStorage.setItem('kpm-idle-v2:fixture-session',String(Date.now()));},{mode});
  await page.route('**/*',async route=>{const url=route.request().url();if(url.startsWith('http://127.0.0.1:'))return route.continue();if(url.startsWith('https://esm.sh/')&&url.includes('supabase-js'))return route.fulfill({status:200,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'},body:mock});if(url.includes('/functions/v1/account-overview'))return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(isSuper?{mode:'super',hospitals:[{id:'fixture-hospital',code:'FIXTURE',name:'Synthetic Hospital',active:true}]}:{mode:'staff',items:[{id:'fixture-hospital',code:'FIXTURE',name:'Synthetic Hospital',role:'hospital_admin',approved:true,membership_active:true,hospital_active:true,can_manage:true}]})});return route.abort();});
  await page.goto('http://127.0.0.1:'+server.address().port+'/auth/administrator');
  await page.locator(isSuper?'#admin':'#hospital-admin').waitFor({state:'visible',timeout:15000});
  if(isSuper){
   await page.locator('#nav-plans').click();
   const root=page.locator('#plan-content');await root.getByText('KPM subscription UPI receiving account',{exact:true}).waitFor();
   await root.getByLabel('KPM merchant UPI ID',{exact:true}).fill('synthetic-kpm@invalid');await root.getByLabel('Bank-verified KPM payee name',{exact:true}).fill('Synthetic KPM');
   await root.getByLabel('I independently verified this KPM merchant receiving account and its support for amount-specific UPI requests.').check();
   await root.getByRole('button',{name:'Save verified KPM UPI ID'}).click();await page.getByRole('dialog').getByRole('button',{name:'Save',exact:true}).click();
   await root.getByAltText('Exact amount QR for KPM subscription').waitFor();assert.match(await root.innerText(),/1 pending client requests/);assert.match(await root.innerText(),/₹12,000.00/);
   const receipt=root.getByLabel('Actual credited amount (₹)');await receipt.fill('11999');await root.getByLabel('Bank UPI transaction reference (12 digits)').fill('000000000001');await root.getByLabel('I verified this exact credit and reference in the KPM receiving bank account.').check();await root.getByRole('button',{name:'Confirm payment & approve plan'}).click();await root.getByText('Actual received amount must equal the quoted amount.').waitFor();assert.equal(await page.evaluate(()=>window.__calls.filter(([name,a])=>name==='kpm_plan_upgrade'&&a.op==='approve_qr').length),0);
   await receipt.fill('12000.00');await root.getByRole('button',{name:'Confirm payment & approve plan'}).click();await page.getByRole('dialog').getByText('Approve this exact frozen Premium subscription quote for ₹12,000.00?',{exact:false}).waitFor();
   await page.screenshot({path:resolve(artifact,'super-approval.png'),fullPage:true});await page.getByRole('dialog').getByRole('button',{name:'Approve plan'}).click();
   await root.getByText('No pending upgrade or renewal requests.').waitFor();
   await root.getByRole('heading',{name:'Hospital automatic payment verification'}).waitFor();await root.getByLabel('Hospital-owned Razorpay merchant account ID (not a key)').fill('acc_FIXTURE1234');await root.getByLabel('I verified this account belongs to this hospital and the hospital accepts all applicable provider fees.').check();await root.getByRole('button',{name:'Approve this hospital’s merchant'}).click();await page.getByRole('dialog').getByRole('button',{name:'Confirm',exact:true}).click();await root.getByText('Approved; merchant credentials must also be securely provisioned by the operator.').waitFor();assert.equal(await page.evaluate(()=>window.__calls.some(([n,a])=>n==='kpm_gateway_settings'&&a.op==='approve'&&a.h==='fixture-hospital'&&a.payload.account_id==='acc_FIXTURE1234')),true);
   const calls=await page.evaluate(()=>window.__calls);const approve=calls.find(([name,a])=>name==='kpm_plan_upgrade'&&a.op==='approve_qr');assert.equal(approve[1].payload.verified_amount_minor,1200000);assert.equal(approve[1].payload.utr,'000000000001');assert.equal(approve[1].h,'fixture-hospital');
  }else{
   await page.locator('#nav-security').click();const root=page.locator('#hospital-subscription-content');
   await root.getByRole('button',{name:'Request upgrade to Premium'}).click();await page.getByRole('dialog').getByRole('button',{name:'OK',exact:true}).click();
   await root.getByRole('heading',{name:'KPM subscription payment'}).waitFor();assert.match(await root.innerText(),/Assigned plan\s+Basic/);assert.match(await root.innerText(),/₹12,000.00/);
   if(mode==='hospital-configured'){const im=root.getByAltText('Exact amount QR for KPM subscription');await im.waitFor();assert.match(await im.getAttribute('src'),/^data:image\/svg\+xml/);assert(await im.evaluate(n=>n.complete&&n.naturalWidth>0));await page.screenshot({path:resolve(artifact,'client-payment.png'),fullPage:true});}
   else{assert.equal(await root.getByAltText('Exact amount QR for KPM subscription').count(),0);await root.getByText('Awaiting KPM verified receiving account setup.',{exact:false}).waitFor();}
   assert.equal(await page.evaluate(()=>window.__calls.filter(([n])=>n==='kpm_subscription_upi_settings').length),0);
   assert.equal(await root.getByRole('button',{name:'Confirm payment & approve plan'}).count(),0);
   assert.equal(await page.evaluate(()=>window.__calls.filter(([n,a])=>n==='kpm_plan_upgrade'&&a.op==='request').length),1);
  }
  assert.deepEqual(errors,[]);await page.close();console.log('PASS',mode);
 }
}finally{if(browser)await browser.close();server.close();}
