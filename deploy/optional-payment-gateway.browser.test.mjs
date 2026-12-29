// Exact billing module; all API responses synthetic, HTTP only local.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {chromium} from 'playwright';
const auth=resolve(fileURLToPath(new URL('../auth',import.meta.url)));
const server=createServer((req,res)=>{try{const pathname=new URL(req.url,'http://127.0.0.1').pathname;if(pathname==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset="utf-8"><main id="root"></main>');return;}const p=resolve(auth,'.'+pathname);if(!p.startsWith(auth+'/')||!p.endsWith('.js'))throw Error();res.setHeader('Content-Type','text/javascript');res.end(readFileSync(p));}catch{res.statusCode=404;res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
try{
 for(const mode of ['manual','capture','cancel','timeout']){
  const page=await browser.newPage({viewport:{width:390,height:844}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:')?r.continue():r.abort());
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.evaluate(async(mode)=>{
   const {billingCounter}=await import('/clinic-operations.js');
   const h='fixture-hospital',i='fixture-invoice',p='fixture-patient';let gatewayState='none',paid=false,createCount=0,requests=[];
   const result=data=>({data,error:null});
   const c={rpc:async(name,args)=>{
    requests.push(name);
    if(name==='kpm_billing_counter')return result([{id:i,patient_id:p,invoice_no:'SYNTH-INVOICE',service_category:'consultation',full_name:'Fictional Patient',mrn:'SYNTH-MRN',phone:'0000000000',total_minor:12345,paid_minor:paid?12345:0,balance_minor:paid?0:12345,collection_state:paid?'received':'pending',can_collect:true}]);
    if(name==='kpm_billing_invoice_items')return result({invoice_id:i,items:[{description:'Fictional service',quantity:1,unit_minor:12345,line_minor:12345}]});
    if(name==='kpm_hospital_upi')return result({invoice_id:i,amount_minor:12345,upi_id:'synthetic@invalid',payee_name:'Synthetic Merchant',workspace_name:'Synthetic Hospital',reference:'FictionalReference12345'});
    if(name==='kpm_gateway_invoice_access')return result({enabled:mode!=='manual',state:gatewayState,attempt:gatewayState==='none'?null:'attempt-id'});
    return result([]);
   },functions:{invoke:async(name,{body})=>{
    requests.push(body.action);
    if(body.action==='create'){createCount++;gatewayState='active';if(mode==='timeout')return {error:{message:'Synthetic network failure'}};}
    if(body.action==='cancel')gatewayState='closed';
    if(body.action==='status'&&window.__completeCapture){gatewayState='paid';paid=true;}
    return result({status:gatewayState,available:true,amount_minor:12345,qr_url:gatewayState==='active'?'https://rzp.io/i/Fictional123':null,qr_image:gatewayState==='active'?'data:image/png;base64,iVBORw0KGgo=':null});
   }}};
   window.__testState=()=>({createCount,requests,gatewayState,paid});
   await billingCounter(document.querySelector('#root'),h,c,{isCurrent:()=>true,confirm:async()=>true,reload:()=>{},accounts:true,selectedInvoiceId:i});
  },mode);
  const verified=page.getByLabel('I checked the patient’s phone or medical record number against the selected record');
  await verified.check();await page.getByLabel('Payment method').selectOption('upi');
  if(mode==='manual'){
   await page.getByAltText('Amount-specific hospital UPI payment QR').waitFor({state:'visible'});assert.equal(await page.getByRole('button',{name:'Generate automatic UPI QR'}).count(),0);
   assert.equal(await page.getByRole('button',{name:'Save payment status'}).isEnabled(),true);
  }else{
   await page.getByRole('button',{name:'Generate automatic UPI QR'}).click();
   if(mode==='timeout'){
    await page.getByText('Automatic verification unavailable. Refresh and reconcile any previously displayed QR.').waitFor({state:'visible'});
    assert.equal(await page.getByRole('button',{name:'Save payment status'}).isEnabled(),false);
    await page.getByRole('button',{name:'Refresh provider status'}).click();
   }
   await page.getByRole('link',{name:'Open merchant QR image'}).waitFor({state:'visible'});
   assert.equal(await page.getByRole('button',{name:'Save payment status'}).isEnabled(),false);
   assert.equal(await page.getByAltText('Amount-specific hospital UPI payment QR').isVisible(),false);
   assert.equal((await page.evaluate(()=>window.__testState())).createCount,1);
   if(mode==='cancel'){
    await page.getByRole('button',{name:'Close and check QR'}).click();
    await page.getByRole('button',{name:'Generate automatic UPI QR'}).waitFor({state:'visible'});
    assert.equal(await page.getByRole('button',{name:'Save payment status'}).isEnabled(),true);
   }else{
    await page.evaluate(()=>window.__completeCapture=true);
    await page.getByRole('button',{name:'Refresh provider status'}).click();
    await page.getByRole('button',{name:'Prepare invoice PDF'}).waitFor({state:'visible'});
    assert.equal((await page.evaluate(()=>window.__testState())).paid,true);
   }
  }
  assert.deepEqual(errors,[]);await page.close();console.log('PASS billing counter',mode);
 }
}finally{await browser.close();server.close();}
