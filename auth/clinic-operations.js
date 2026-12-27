import {labChoices} from './lab-catalog.js?v=clinic-ops1';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const button=(name,fn,primary=false)=>{const b=el('button',name,primary?'primary':'secondary');b.type='button';b.onclick=fn;return b;};
const fmt=n=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(Number(n||0)/100);
const dt=x=>x?new Date(x).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'—';
export const serviceLabels={pharmacy:'Pharmacy',laboratory:'Laboratory',consultation:'Consultation',medical_reports:'Medical reports',general:'General / historical',other:'Other services'};
export const serviceChoices=Object.entries(serviceLabels).filter(([k])=>k!=='pharmacy');
let clinicToastTimer;
export function notifyClinic(message,error=false){clearTimeout(clinicToastTimer);document.getElementById('clinic-feedback')?.remove();const box=el('div',undefined,'release-feedback');box.id='clinic-feedback';box.dataset.kind=error?'error':'success';box.setAttribute('role',error?'alert':'status');box.append(el('span',message));const close=el('button','×');close.type='button';close.setAttribute('aria-label','Dismiss notification');close.onclick=()=>box.remove();box.append(close);document.body.append(box);clinicToastTimer=setTimeout(()=>box.remove(),error?12000:8000);}
function check(result){if(result.error)throw Error(result.error.message||'Request failed');return result.data;}
function rpc(c,name,args){return c.rpc(name,args).then(check);}
function panel(root,title,desc){const p=el('section',undefined,'panel clinic-ops-panel');p.append(el('h2',title));if(desc)p.append(el('p',desc,'muted'));root.append(p);return p;}
function input(root,label,type,opt={}){const l=el('label',label),x=el(type==='select'?'select':type==='textarea'?'textarea':'input');if(!['select','textarea'].includes(type))x.type=type;Object.assign(x,opt);l.append(x);root.append(l);return x;}
function options(x,values,placeholder='Choose…'){x.replaceChildren();const blank=el('option',placeholder);blank.value='';x.append(blank);for(const [v,label] of values){const o=el('option',label);o.value=v;x.append(o);}}
function table(root,headers,rows){if(!rows.length){root.append(el('p','No records found.','muted'));return;}const wrap=el('div',undefined,'table-wrap'),t=el('table',undefined,'care-records'),head=el('thead'),hr=el('tr'),body=el('tbody');headers.forEach(x=>{const h=el('th',x);h.scope='col';hr.append(h);});head.append(hr);for(const row of rows){const r=el('tr');row.forEach((v,i)=>{const d=el('td');d.dataset.label=headers[i];if(v instanceof Node)d.append(v);else d.textContent=v??'—';r.append(d);});body.append(r);}t.append(head,body);wrap.append(t);root.append(wrap);}
function live(root,text=''){const s=el('p',text,'clinic-ops-status');s.setAttribute('role','status');s.setAttribute('aria-live','polite');root.append(s);return s;}
function form(root,title){const f=el('form',undefined,'clinic-ops-form');f.append(el('h3',title));root.append(f);return f;}
function submit(f,text,fn,notice,isCurrent){const b=el('button',text,'primary');b.type='submit';f.append(b);f.onsubmit=async event=>{event.preventDefault();if(!isCurrent()||!f.reportValidity())return;b.disabled=true;try{await fn();}catch(e){if(isCurrent()){notice.textContent='Unable to complete: '+e.message;notifyClinic(notice.textContent,true);}}finally{if(isCurrent())b.disabled=false;}};return b;}

export function hospitalVerificationWhatsApp(root,hospitalName,isCurrent){
 const details=el('details'),summary=el('summary','WhatsApp hospital verification reminder');details.append(summary);
 details.append(el('p','Contact the authorized hospital administrator for '+hospitalName+'. This does not verify or approve any document.'));
 const phone=input(details,'Verified administrator WhatsApp number','tel',{maxLength:25,placeholder:'+91 98765 43210'}),message='KPM Health Care: Please sign in to the secure Hospital Admin portal to review your hospital verification and approval status: https://kpm-health-care-portal.pages.dev/auth/administrator';
 const label=el('label'),consent=el('input'),link=el('a','Open WhatsApp to send','secondary');consent.type='checkbox';
 label.append(consent,document.createTextNode(' I independently verified the administrator’s phone number and permission to receive this reminder.'));
 link.target='_blank';link.rel='noopener noreferrer';link.setAttribute('aria-disabled','true');link.tabIndex=-1;
 function sync(){const raw=phone.value.trim().replace(/[\s()-]/g,''),number=/^[6-9]\d{9}$/.test(raw)?'91'+raw:/^\+[1-9]\d{7,14}$/.test(raw)?raw.slice(1):null;
  if(number&&consent.checked&&isCurrent()){link.href='https://wa.me/'+number+'?text='+encodeURIComponent(message);link.removeAttribute('aria-disabled');link.tabIndex=0;}else{link.removeAttribute('href');link.setAttribute('aria-disabled','true');link.tabIndex=-1;}}
 phone.oninput=()=>{consent.checked=false;sync();};consent.onchange=sync;
 link.onclick=e=>{if(!link.hasAttribute('href')||!consent.checked||!isCurrent()){e.preventDefault();return;}setTimeout(()=>{phone.value='';consent.checked=false;sync();details.open=false;},0);};
 details.append(el('p',message),label,link,el('small','No message is sent automatically. Enter the actual verified contact; no phone number is saved.'));root.append(details);return details;
}

export async function labCatalog(root,h,c,{admin,isCurrent,reload,confirm}){
 const rows=await rpc(c,'kpm_lab_catalog',{h,op:'list',payload:{}});if(!isCurrent())return [];
 if(admin){
  const p=panel(root,'Hospital laboratory catalog','Add local categories and test options. Clinicians and lab technicians can select from the catalog but cannot edit it. New options are for your hospital only.');
  const f=form(p,'Add laboratory test or category');
  const cat=input(f,'Category (existing or new)','text',{required:true,maxLength:80});
  const name=input(f,'Laboratory test name','text',{required:true,maxLength:150});const s=live(p);
  submit(f,'Add to hospital catalog',async()=>{if(!await confirm('Add this reusable laboratory test to your hospital catalog?')||!isCurrent())return;await rpc(c,'kpm_lab_catalog',{h,op:'add',payload:{category:cat.value,test_name:name.value}});if(isCurrent()){notifyClinic('Change saved successfully.');reload();}},s,isCurrent);
  table(p,['Category','Hospital test','Status','Action'],rows.map(r=>[r.category,r.test_name,r.active?'Active':'Disabled',button(r.active?'Disable':'Enable',async()=>{try{if(await confirm((r.active?'Disable ':'Enable ')+r.test_name+' in your hospital catalog?')&&isCurrent()){await rpc(c,'kpm_lab_catalog',{h,op:'set_active',payload:{id:r.id,active:!r.active}});notifyClinic('Change saved successfully.');reload();}}catch(e){s.textContent=e.message;notifyClinic(e.message,true);}})]));
 }
 return rows;
}
export function labPicker(formRoot,local,label='Laboratory test'){
 const groups=labChoices(local);groups.set('Other / custom category',groups.get('Other / custom category')||[]);
 const container=el('div',undefined,'clinic-ops-picker');container.append(el('p',label+' — confirm availability and the actual clinician order.','muted'));
 const category=input(container,'Laboratory category','select',{required:true});options(category,[...groups.keys()].map(k=>[k,k]));
 const test=input(container,'Select laboratory test','select',{required:true});
 const other=input(container,'Other test (one-time entry)','checkbox');
 const custom=input(container,'Enter other test name','text',{maxLength:150});const customWrap=custom.parentElement;
 const cateCustom=input(container,'Enter one-time category','text',{maxLength:80});const cateWrap=cateCustom.parentElement;
 function sync(){const customCategory=category.value==='Other / custom category';cateWrap.hidden=!customCategory;cateCustom.required=customCategory;cateCustom.disabled=!customCategory;
  customWrap.hidden=!other.checked;custom.required=other.checked;custom.disabled=!other.checked;
  test.disabled=other.checked;test.required=!other.checked;if(customCategory){other.checked=true;customWrap.hidden=false;custom.required=true;custom.disabled=false;test.disabled=true;test.required=false;}}
 function setOptions(){options(test,(groups.get(category.value)||[]).map(n=>[n,n]));other.checked=category.value==='Other / custom category';sync();}
 category.onchange=setOptions;other.onchange=()=>{if(category.value==='Other / custom category')other.checked=true;sync();};sync();formRoot.append(container);
 return {get(){const cat=category.value==='Other / custom category'?cateCustom.value.trim():category.value;const name=other.checked?custom.value.trim():test.value;if(!cat||!name)throw Error('Select a test category and test name, or use Other');return {category:cat,name};},
 set(cat,name){let found=groups.has(cat)?cat:[...groups].find(([k,v])=>v.includes(name))?.[0]||'Other / custom category';category.value=found;setOptions();if(found==='Other / custom category')cateCustom.value=cat||'Other';if((groups.get(found)||[]).includes(name)){test.value=name;other.checked=false;}else{other.checked=true;custom.value=name||'';}sync();}
 };
}
export async function upiSettings(root,h,c,{isCurrent,confirm,reload}){
 const p=panel(root,'Hospital UPI payment QR','Upload the hospital’s original bank-issued merchant QR. It is shown on the payment screen only, with the amount due. Never upload a personal QR or share payment PINs.');
 const r=await rpc(c,'kpm_hospital_upi',{h,op:'get',payload:{}});if(!isCurrent()||!r.editable)return;
 const s=live(p,r.enabled?'Verified hospital QR configured.':'UPI QR not configured.');
 const f=form(p,'Configure verified receiving account'),vpa=input(f,'Hospital UPI ID','text',{required:true,value:r.upi_id||'',maxLength:128}),payee=input(f,'Bank-verified payee name','text',{required:true,value:r.payee_name||'',maxLength:100}),file=input(f,'Bank-issued QR image (PNG or JPEG, max 1 MB)','file',{required:true,accept:'image/png,image/jpeg'}),verified=input(f,'I checked the QR and payee against the hospital’s authorized bank account','checkbox',{required:true});
 submit(f,'Save verified UPI QR',async()=>{const qr=file.files?.[0];if(!qr||!['image/png','image/jpeg'].includes(qr.type)||qr.size>1048576||!verified.checked)throw Error('Upload a valid bank-issued QR and verify the recipient account.');
  if(!await confirm('Set the hospital payment QR for '+payee.value.trim()+' ('+vpa.value.trim()+')? Verify the receiving account: changing it affects all UPI collections.')||!isCurrent())return;
  const path=h+'/'+crypto.randomUUID()+'.'+(qr.type==='image/png'?'png':'jpg');check(await c.storage.from('kpm-hospital-upi-qr').upload(path,qr,{contentType:qr.type,upsert:false,cacheControl:'0'}));
  if(!isCurrent())return;await rpc(c,'kpm_hospital_upi',{h,op:'save',payload:{upi_id:vpa.value,payee_name:payee.value,qr_path:path,verified:true}});if(isCurrent()){notifyClinic('Change saved successfully.');reload();}},s,isCurrent);
 if(r.enabled)p.append(button('Disable displayed UPI QR',async()=>{try{if(await confirm('Disable the current hospital UPI QR?')&&isCurrent()){await rpc(c,'kpm_hospital_upi',{h,op:'disable',payload:{}});notifyClinic('Change saved successfully.');reload();}}catch(e){s.textContent=e.message;notifyClinic(e.message,true);}}));
}
// Payment QR remains only in payment form; raw bank-issued image served privately, no external service.
export function bindPaymentQR(root,h,c,controls,isCurrent){
 const box=el('div',undefined,'clinic-payment-qr');box.hidden=true;const method=controls.method,amount=controls.amount,ref=controls.ref;
 root.append(box);let seq=0,url=null;
 function clear(){box.replaceChildren();if(url){URL.revokeObjectURL(url);url=null;}}
 async function refresh(){const token=++seq;clear();box.hidden=method.value!=='upi';if(ref)ref.required=method.value==='upi';if(box.hidden)return;
  box.append(el('strong','Pay by any UPI app'),el('p','Loading verified hospital payment QR…'));
  try{const q=await rpc(c,'kpm_hospital_upi',{h,op:'get',payload:{}});if(token!==seq||!isCurrent())return;clear();
   if(!q.enabled||!q.qr_path){box.append(el('p','No verified hospital QR is configured. Ask Hospital Admin to upload the bank-issued QR; do not pay an unverified address.'));return;}
   const blob=check(await c.storage.from('kpm-hospital-upi-qr').download(q.qr_path));if(token!==seq||!isCurrent())return;
   url=URL.createObjectURL(blob);const img=el('img');img.src=url;img.alt='Hospital bank-issued UPI payment QR';box.append(el('strong','Scan & pay with any UPI app'),img,el('p',q.payee_name+' · '+q.upi_id),el('p','Amount to pay: '+fmt(Math.round(Number(amount.value||0)*100))),el('p','Confirm payee and enter the exact amount in your payment app. The invoice remains unpaid until staff verifies the actual receipt.'));
  }catch(e){if(token===seq&&isCurrent()){clear();box.append(el('p','Unable to display verified QR: '+e.message));}}
 }
 method.addEventListener('change',refresh);amount.addEventListener('change',refresh);void refresh();
}

function parseCSV(value){
 const lines=[];let field='',line=[],quoted=false;
 for(let i=0;i<value.length;i++){const ch=value[i];if(ch==='"'){if(quoted&&value[i+1]==='"'){field+='"';i++;}else quoted=!quoted;}else if(ch===','&&!quoted){line.push(field);field='';}else if((ch==='\n'||ch==='\r')&&!quoted){if(ch==='\r'&&value[i+1]==='\n')i++;line.push(field);field='';if(line.some(v=>v.trim()))lines.push(line);line=[];}else field+=ch;}
 if(quoted)throw Error('Unclosed CSV quote');line.push(field);if(line.some(v=>v.trim()))lines.push(line);return lines;
}
function paise(v){if(!/^\d+(\.\d{1,2})?$/.test(String(v).trim()))throw Error('Enter INR amounts with at most two decimals');return Math.round(Number(v)*100);}
const inventoryCategories=['Medicine — tablet','Medicine — capsule','Medicine — liquid','Injection','IV fluid / glucose','Medical kit','Dressing / consumable','Surgical supply','Equipment / disposable','Other'];
export async function pharmacyWorkspace(root,h,c,{isCurrent,confirm,reload,prescriptions=[],patients=[],admin=false}){
 const data=await rpc(c,'kpm_pharmacy_inventory',{h,op:'summary',payload:{}});if(!isCurrent())return;
 if(admin&&Array.isArray(data.eligible_prescriptions))prescriptions=data.eligible_prescriptions;
 const p=panel(root,'Pharmacy stock & billing',data.can_manage?'Receive stock, price batches, create pharmacy bills and record actual dispensing.':'Read-only monitoring of stock, patient-linked dispensing, invoices and payments.');
 const s=live(p);
 if(data.can_manage){
  const f=form(p,'Receive stock');let receiveKey=crypto.randomUUID();f.addEventListener('input',()=>{receiveKey=crypto.randomUUID();});
  const medicine=input(f,'Medicine or supply name','text',{required:true,maxLength:150}),category=input(f,'Category','select',{required:true});options(category,inventoryCategories.map(x=>[x,x]));
  const unit=input(f,'Unit (tablet, vial, kit, bottle, etc.)','text',{required:true,maxLength:40}),batch=input(f,'Batch / lot number','text',{required:true,maxLength:100}),expiry=input(f,'Expiry date','date',{required:true});
  const quantity=input(f,'Quantity received','number',{required:true,min:'1',max:'1000000',step:'1'}),cost=input(f,'Unit purchase cost (₹)','number',{required:true,min:'0',step:'0.01'}),price=input(f,'Unit sale price (₹)','number',{required:true,min:'0',step:'0.01'}),reorder=input(f,'Low-stock threshold','number',{required:true,min:'0',step:'1',value:'0'});
  submit(f,'Record stock receipt',async()=>{const row={medicine:medicine.value,category:category.value,unit:unit.value,batch_no:batch.value,expiry_date:expiry.value,quantity:Number(quantity.value),cost_minor:paise(cost.value),sale_minor:paise(price.value),reorder_level:Number(reorder.value)};if(!await confirm('Record '+row.quantity+' units received into this hospital stock ledger?')||!isCurrent())return;await rpc(c,'kpm_pharmacy_inventory',{h,op:'receive',payload:{request_id:receiveKey,rows:[row]}});if(isCurrent()){notifyClinic('Change saved successfully.');reload();}},s,isCurrent);
  let csvKey=crypto.randomUUID();const csv=form(p,'Upload stock receipts (CSV)'),file=input(csv,'CSV file with stock rows','file',{required:true,accept:'.csv,text/csv'}),header='medicine,category,unit,batch_no,expiry_date,quantity,cost_inr,sale_inr,reorder_level';
  file.onchange=()=>{csvKey=crypto.randomUUID();};csv.append(el('p','CSV header: '+header,'muted'));
  csv.append(button('Download empty CSV template',()=>{const url=URL.createObjectURL(new Blob([header+'\n'],{type:'text/csv'})),a=el('a');a.href=url;a.download='pharmacy-stock-template.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}));
  submit(csv,'Review and upload stock',async()=>{if(file.files?.[0]?.size>1000000)throw Error('CSV must be under 1 MB');const rows=parseCSV(await file.files[0].text());if(rows[0]?.map(x=>x.trim()).join(',')!==header||rows.length<2||rows.length>101)throw Error('Use the template with 1–100 data rows');
   const list=rows.slice(1).map((x,i)=>{if(x.length!==9)throw Error('Invalid column count at CSV row '+(i+2));return {medicine:x[0].trim(),category:x[1].trim(),unit:x[2].trim(),batch_no:x[3].trim(),expiry_date:x[4].trim(),quantity:Number(x[5]),cost_minor:paise(x[6]),sale_minor:paise(x[7]),reorder_level:Number(x[8])};});
   if(!await confirm('Upload '+list.length+' stock receipt rows? Every valid receipt will increment stock and be logged; the entire upload fails if any row is invalid.')||!isCurrent())return;await rpc(c,'kpm_pharmacy_inventory',{h,op:'receive',payload:{request_id:csvKey,rows:list}});if(isCurrent()){notifyClinic('Change saved successfully.');reload();}},s,isCurrent);
  const priceForm=form(p,'Update batch price and low-stock threshold'),select=input(priceForm,'Batch','select',{required:true});options(select,data.batches.map(b=>[b.id,b.medicine+' · '+b.batch_no]));
  const cst=input(priceForm,'Purchase cost / unit (₹)','number',{required:true,min:'0',step:'0.01'}),sal=input(priceForm,'Sale price / unit (₹)','number',{required:true,min:'0',step:'0.01'}),re=input(priceForm,'Reorder level','number',{required:true,min:'0',step:'1'});
  select.onchange=()=>{const b=data.batches.find(x=>x.id===select.value);cst.value=b?.unit_cost_minor==null?'':b.unit_cost_minor/100;sal.value=b?.unit_sale_minor==null?'':b.unit_sale_minor/100;re.value=b?.reorder_level??0;};
  submit(priceForm,'Save batch pricing',async()=>{if(!await confirm('Update this batch’s prices? Existing invoices will not change.')||!isCurrent())return;await rpc(c,'kpm_pharmacy_inventory',{h,op:'set_price',payload:{id:select.value,cost_minor:paise(cst.value),sale_minor:paise(sal.value),reorder_level:Number(re.value)}});if(isCurrent()){notifyClinic('Change saved successfully.');reload();}},s,isCurrent);
  const adjustment=form(p,'Edit stock quantity / reconcile physical count'),adjustBatch=input(adjustment,'Batch','select',{required:true});options(adjustBatch,data.batches.map(b=>[b.id,b.medicine+' · '+b.batch_no]));
  const newCount=input(adjustment,'Corrected total on hand','number',{required:true,min:'0',max:'1000000',step:'1'}),reason=input(adjustment,'Reason for stock correction','text',{required:true,minLength:5,maxLength:500});
  let adjustKey=crypto.randomUUID();adjustment.addEventListener('input',()=>{adjustKey=crypto.randomUUID();});
  adjustBatch.onchange=()=>{const b=data.batches.find(x=>x.id===adjustBatch.value);newCount.value=b?.quantity??'';adjustKey=crypto.randomUUID();};
  submit(adjustment,'Save audited stock correction',async()=>{const b=data.batches.find(x=>x.id===adjustBatch.value);const q=Number(newCount.value);if(!b||!Number.isInteger(q)||q<0||q===b.quantity||reason.value.trim().length<5)throw Error('Choose a batch, enter the corrected count and a reason.');if(!await confirm('Change '+b.medicine+' stock from '+b.quantity+' to '+q+' '+b.unit_label+'? The original movement history will remain intact.')||!isCurrent())return;await rpc(c,'kpm_pharmacy_inventory',{h,op:'adjust_quantity',payload:{id:b.id,request_id:adjustKey,expected_quantity:b.quantity,new_quantity:q,reason:reason.value.trim()}});if(isCurrent()){notifyClinic('Stock correction recorded.');reload();}},s,isCurrent);
  const order=form(p,'Create medicine bill & confirm dispensing'),rx=input(order,'Released prescription','select',{required:true}),stock=input(order,'Matching non-expired priced stock batch','select',{required:true}),count=input(order,'Quantity dispensed','number',{required:true,min:'1',step:'1'});
  const selectedBills=new Set();const cart=[];const cartBox=el('div');let key=crypto.randomUUID(),selectedPatient='';
  function updateRx(){options(rx,prescriptions.filter(x=>x.released&&!selectedBills.has(x.id)&&(!selectedPatient||x.patient_id===selectedPatient)).map(x=>[x.id,x.medicine+' · '+(patients.find(p=>p.id===x.patient_id)?.full_name||'Assigned patient')+(x.quantity_prescribed?' · '+x.quantity_prescribed+' prescribed':'')]));}
  function updateBatch(){const x=prescriptions.find(x=>x.id===rx.value);options(stock,data.batches.filter(b=>x&&b.medicine.trim().toLowerCase()===x.medicine.trim().toLowerCase()&&b.quantity>0&&b.unit_sale_minor!=null&&b.expiry_date>=new Date().toISOString().slice(0,10)).map(b=>[b.id,b.batch_no+' · '+b.quantity+' '+b.unit_label+' · '+fmt(b.unit_sale_minor)]));count.value=x?.quantity_prescribed??'';}
  rx.onchange=updateBatch;updateRx();updateBatch();
  const invoiceButton=button('Confirm dispensing & issue pharmacy bill',async()=>{if(!cart.length)return;invoiceButton.disabled=true;
   try{if(!await confirm('Confirm actual dispensing of '+cart.length+' prescription item(s) for this patient? The stock quantities and invoice will be recorded together.')||!isCurrent())return;
    const result=await rpc(c,'kpm_pharmacy_bill',{h,request_key:key,lines:cart.map(x=>({prescription_id:x.rx.id,batch_id:x.batch.id,quantity:x.quantity}))});s.textContent='Pharmacy bill issued and stock deducted once. Invoice '+result;if(isCurrent()){notifyClinic('Change saved successfully.');reload();}
   }catch(e){s.textContent='Pharmacy sale not completed: '+e.message;notifyClinic(s.textContent,true);}finally{if(isCurrent())invoiceButton.disabled=false;}},true);invoiceButton.disabled=true;
  function renderCart(){cartBox.replaceChildren();table(cartBox,['Medicine','Batch','Quantity','Unit price','Total','Action'],cart.map(x=>[x.rx.medicine,x.batch.batch_no,x.quantity,fmt(x.batch.unit_sale_minor),fmt(x.quantity*x.batch.unit_sale_minor),button('Remove',()=>{cart.splice(cart.indexOf(x),1);selectedBills.delete(x.rx.id);if(!cart.length)selectedPatient='';key=crypto.randomUUID();updateRx();updateBatch();renderCart();})]));cartBox.append(el('p','Bill total: '+fmt(cart.reduce((n,x)=>n+x.quantity*x.batch.unit_sale_minor,0))));invoiceButton.disabled=cart.length===0;cartBox.append(invoiceButton);}
  submit(order,'Add medicine to bill',async()=>{const x=prescriptions.find(z=>z.id===rx.value),b=data.batches.find(z=>z.id===stock.value),q=Number(count.value);if(!x||!b||!Number.isInteger(q)||q<1||(x.quantity_prescribed&&q!==x.quantity_prescribed)||b.quantity<q+cart.filter(y=>y.batch.id===b.id).reduce((n,y)=>n+y.quantity,0))throw Error('Choose matching stock and exact prescribed quantity.');if(cart.some(y=>y.rx.id===x.id))throw Error('Prescription already added');selectedPatient=x.patient_id;cart.push({rx:x,batch:b,quantity:q});selectedBills.add(x.id);key=crypto.randomUUID();updateRx();updateBatch();renderCart();},s,isCurrent);p.append(cartBox);renderCart();
  const pay=form(p,'Verify pharmacy payment'),invoice=input(pay,'Outstanding pharmacy invoice','select',{required:true});options(invoice,data.bills.filter(i=>Number(i.total)>Number(i.paid)).map(i=>[i.id,i.number+' · '+fmt(i.total-i.paid)]));
  const amount=input(pay,'Amount actually received (₹)','number',{required:true,min:'0.01',step:'0.01'}),method=input(pay,'Method','select',{required:true});options(method,[['cash','Cash'],['upi','UPI']]);const ref=input(pay,'Verified UPI transaction reference','text',{maxLength:100});
  invoice.onchange=()=>{const i=data.bills.find(x=>x.id===invoice.value);amount.value=i?(Number(i.total)-Number(i.paid))/100:'';amount.dispatchEvent(new Event('change'));};
  bindPaymentQR(pay,h,c,{method,amount,ref},isCurrent);
  submit(pay,'Mark verified payment received',async()=>{if(!await confirm('Confirm the actual '+method.value.toUpperCase()+' amount received, ₹'+amount.value+'? This records payment but does not change stock again.')||!isCurrent())return;await rpc(c,'kpm_pharmacy_payment',{h,i:invoice.value,amount:paise(amount.value),method_name:method.value,bank_reference:ref.value||null});if(isCurrent()){notifyClinic('Change saved successfully.');reload();}},s,isCurrent);
 }
 const inv=panel(root,'Stock inventory','Current batches with quantities, costs, prices, expiry and low-stock indicators.');
 table(inv,['Category','Item','Batch','Expiry','On hand','Unit cost','Unit sale','Stock signal'],data.batches.map(b=>[b.item_category,b.medicine,b.batch_no,b.expiry_date,b.quantity+' '+b.unit_label,b.unit_cost_minor==null?'Not set':fmt(b.unit_cost_minor),b.unit_sale_minor==null?'Not set':fmt(b.unit_sale_minor),b.expiry_date<new Date().toISOString().slice(0,10)?'Expired':b.quantity<=b.reorder_level?'Low stock':'In stock']));
 const hist=panel(root,'Stock movement history','Latest 500 movements, including recorded receipts, baseline balances, confirmed sales, quantity corrections and price changes. Opening balances are snapshots, not reconstructed receipts.');
 table(hist,['Date','Action','Item / batch','Before','Change','After','Unit cost','Unit sale','Patient','Invoice','Staff','Details'],data.movements.map(m=>[dt(m.at),m.event,m.medicine+' / '+m.batch,m.before,m.delta,m.after,m.cost==null?'—':fmt(m.cost),m.price==null?'—':fmt(m.price),m.patient||'—',m.invoice||'—',m.actor,m.details||'—']));
 const bills=panel(root,'Pharmacy invoices & payment history','Amounts received are manually verified; outstanding is total less confirmed payments.');
 table(bills,['Invoice','Patient','Date','Billed','Received','Outstanding'],data.bills.map(b=>[b.number,b.patient,dt(b.date),fmt(b.total),fmt(b.paid),fmt(Number(b.total)-Number(b.paid))]));
 const receipts=panel(root,'Verified pharmacy receipts','Cash and UPI payments recorded against pharmacy bills.');table(receipts,['Invoice','Patient','Method','Amount received','Reference','Date'],(data.payment_history||[]).map(x=>[x.invoice,x.patient,x.method.toUpperCase(),fmt(x.amount),x.reference||'—',dt(x.at)]));
 if(data.legacy_dispensing?.length){const old=panel(root,'Earlier dispensing','Dispensing recorded before the linked billing workflow. No unstated historic invoice amounts are invented.');table(old,['Item','Batch','Quantity','Patient','Date'],data.legacy_dispensing.map(x=>[x.medicine,x.batch,x.qty,x.patient,dt(x.at)]));}
}
export async function revenueDashboard(root,h,c,isCurrent){
 const d=await rpc(c,'kpm_hospital_dashboard_metrics',{h});if(!isCurrent())return;
 root.replaceChildren();const metric=el('div',undefined,'metrics clinic-revenue-metrics');
 for(const [label,value] of [['Cash today',fmt(d.cash_today)],['UPI today',fmt(d.upi_today)],['All confirmed receipts',fmt(d.total_received)],['Outstanding invoices',fmt(d.outstanding)],['In-stock batches',d.stock_batches],['Low-stock batches',d.low_stock],['Expired batches',d.expired_batches],['Known stock cost',fmt(d.stock_cost_known)],['Known stock sale value',fmt(d.stock_sale_known)],['Pharmacy billed',fmt(d.pharmacy_billed)]]){const card=el('article');card.append(el('span',label),el('strong',String(value)));metric.append(card);}root.append(metric);
 if(d.unpriced_batches)root.append(el('p',d.unpriced_batches+' stock batches have missing prices; stock valuations are partial.','muted'));
 const sec=el('section',undefined,'panel');sec.append(el('h3','Service-wise billing and confirmed payments'),el('p','All-time totals, with today’s Cash and UPI separately. Historical unclassified invoices remain General.'));const grid=el('div',undefined,'clinic-service-grid');for(const x of d.service_totals){const card=el('article',undefined,'clinic-service-card'),dl=el('dl');card.append(el('h3',serviceLabels[x.category]||x.category));for(const [label,value] of [['Cash today',x.cash_today],['UPI today',x.upi_today],['Total billed',x.billed],['Outstanding',x.outstanding]]){dl.append(el('dt',label),el('dd',fmt(value)));}card.append(dl);grid.append(card);}sec.append(grid);
 table(sec,['Service','Total billed','Cash today','UPI today','Cash received','UPI received','Other payments','Outstanding'],d.service_totals.map(x=>[serviceLabels[x.category]||x.category,fmt(x.billed),fmt(x.cash_today),fmt(x.upi_today),fmt(x.cash),fmt(x.upi),fmt(x.other),fmt(x.outstanding)]));root.append(sec);
}

export async function billingServiceCharges(root,h,c,{isCurrent,confirm,reload,canIssue}){
 const p=panel(root,'Automatically detected service charges','New consultations, verified laboratory orders and released standalone reports appear here for billing. Historical records are not automatically re-billed. Linked visit or lab reports do not create duplicate charges. Enter the actual approved service fee; no price is invented.');
 const rows=await rpc(c,'kpm_clinical_charges',{h,op:'list',payload:{}});if(!isCurrent())return;
 table(p,['Service','Patient / MRN','Description','Date'],rows.map(x=>[serviceLabels[x.source_type],x.patient+' / '+x.mrn,x.label,dt(x.service_at)]));
 if(!canIssue||!rows.length)return;
 const f=form(p,'Issue categorized service invoice'),sel=input(f,'Service ready for billing','select',{required:true});options(sel,rows.map(x=>[x.source_type+'|'+x.source_id,serviceLabels[x.source_type]+' · '+x.patient+' · '+x.label]));
 const amount=input(f,'Approved charge (₹)','number',{required:true,min:'0.01',step:'0.01'}),s=live(p);
 submit(f,'Issue service invoice',async()=>{const [source_type,source_id]=sel.value.split('|');if(!await confirm('Issue this service invoice for the approved charge of ₹'+amount.value+'? This service can be billed only once.')||!isCurrent())return;await rpc(c,'kpm_clinical_charges',{h,op:'issue',payload:{source_type,source_id,amount_minor:paise(amount.value)}});if(isCurrent()){notifyClinic('Change saved successfully.');reload();}},s,isCurrent);
}
