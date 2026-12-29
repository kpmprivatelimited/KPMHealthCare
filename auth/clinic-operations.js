import {mountGatewayHospitalSettings,mountGatewayPayment} from './optional-payment-gateway.js?v=optional-gateway1';
import {upiQrDataUrl} from './upi-qr.js?v=dynamic-upi1';
import {labChoices} from './lab-catalog.js?v=clinic-ops1';
import {invoiceBranchChoices} from './hospital-invoice-addresses.js?v=1';
import {resolveHospitalTheme,fetchHospitalTheme} from './hospital-theme.js?v=physio-theme2';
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
 const p=panel(root,'Hospital UPI payment QR','Enter the verified hospital merchant UPI ID. KPM creates the exact-amount QR locally on the payment screen only. No QR upload or payment gateway is required.');
 const r=await rpc(c,'kpm_hospital_upi',{h,op:'get',payload:{}});if(!isCurrent()||!r.editable)return;
 const s=live(p,r.enabled&&r.dynamic_enabled?'Verified hospital UPI ID configured.':r.enabled?'Existing static QR configured; verify and save the UPI ID to enable exact-amount QR.':'Hospital UPI ID not configured.');
 const f=form(p,'Configure verified receiving account'),vpa=input(f,'Hospital merchant UPI ID','text',{required:true,value:r.upi_id||'',maxLength:128,placeholder:'hospital@bank'}),payee=input(f,'Bank-verified payee name','text',{required:true,value:r.payee_name||r.workspace_name||'',maxLength:100}),verified=input(f,'I independently verified the hospital receiving account, payee and its support for amount-specific UPI QR payments','checkbox',{required:true});
 f.append(el('p','Workspace: '+(r.workspace_name||'Selected hospital')+'. The payment app displays its bank-verified recipient name; neither KPM nor a QR can override it. Do not use an unrelated personal account.','muted'));
 submit(f,'Save verified UPI ID',async()=>{if(!verified.checked||!/^[A-Za-z0-9._-]{2,100}@[A-Za-z0-9.-]{2,64}$/.test(vpa.value.trim()))throw Error('Enter valid UPI ID and verify the receiving account.');
  if(!await confirm('Set the UPI receiving address for '+payee.value.trim()+' ('+vpa.value.trim()+')? Check the actual merchant bank account and beneficiary name first. This affects hospital UPI collections.')||!isCurrent())return;
  await rpc(c,'kpm_hospital_upi',{h,op:'save_dynamic',payload:{upi_id:vpa.value,payee_name:payee.value,verified:true}});if(isCurrent()){notifyClinic('Verified UPI ID saved. Test a scan in your own UPI app before accepting live payments.');reload();}},s,isCurrent);
 if(r.enabled)p.append(button('Disable UPI QR',async()=>{try{if(await confirm('Disable hospital UPI QR collection?')&&isCurrent()){await rpc(c,'kpm_hospital_upi',{h,op:'disable',payload:{}});notifyClinic('Change saved successfully.');reload();}}catch(e){s.textContent=e.message;notifyClinic(e.message,true);}}));
 await mountGatewayHospitalSettings(root,c,h,{isCurrent,confirm,reload});
}
// QR uses a fresh, server-calculated outstanding amount, not an arbitrary client-entered amount.
export function bindPaymentQR(root,h,c,controls,isCurrent){
 const box=el('div',undefined,'clinic-payment-qr');box.hidden=true;const {method,amount,ref,invoice,verified,state,blocked}=controls;root.append(box);let seq=0;
 function required(){if(ref)ref.required=method.value==='upi'&&(!state||state.value==='received');}
 async function refresh(){const token=++seq;box.replaceChildren();required();box.hidden=blocked?.()||method.value!=='upi'||!invoice?.value||(verified&&!verified.checked)||state?.value==='hold';if(box.hidden)return;
  box.append(el('strong','Pay by any UPI app'),el('p','Checking the current amount due…'));
  try{const q=await rpc(c,'kpm_hospital_upi',{h,op:'quote',payload:{invoice_id:invoice.value}});if(token!==seq||!isCurrent()||q.invoice_id!==invoice.value)return;
   const minor=Number(q.amount_minor);if(!Number.isSafeInteger(minor)||minor<=0)throw Error('Invalid outstanding amount');
   amount.value=(minor/100).toFixed(2);box.replaceChildren();const img=el('img');img.src=upiQrDataUrl(q);img.alt='Amount-specific hospital UPI payment QR';img.width=320;img.height=320;
   box.append(el('strong',q.workspace_name||q.payee_name),el('strong','Scan & pay '+fmt(minor)+' with any UPI app'),img,el('p','Bank-verified payee: '+q.payee_name+' · '+q.upi_id),el('p','Review the recipient and amount in the app. This is a payment request only; staff must verify the actual receipt. If another payment occurred, refresh before scanning.'),button('Refresh exact amount',refresh));
  }catch(e){if(token===seq&&isCurrent()){box.replaceChildren();box.append(el('p','Unable to generate verified QR: '+e.message));}}
 }
 method.addEventListener('change',refresh);invoice?.addEventListener('change',refresh);verified?.addEventListener('change',refresh);let previous=state?.value;state?.addEventListener('change',()=>{required();if(state.value==='hold'||previous==='hold')void refresh();previous=state.value;});void refresh();return refresh;
}

// A local raster PDF preserves Unicode hospital/patient text without external fonts,
// services, libraries or persisted documents. Each A4 page embeds only its JPEG.
export function assembleInvoicePdf(images,{title,subject}={}){
 if(!images.length)throw Error('Invoice PDF has no pages');
 const enc=new TextEncoder(),chunks=[],offsets=[0];let size=0;
 function append(value){const bytes=typeof value==='string'?enc.encode(value):value;chunks.push(bytes);size+=bytes.length;}
 function object(id,body){offsets[id]=size;append(id+' 0 obj\n'+body+'\nendobj\n');}
 function stream(id,dict,bytes){offsets[id]=size;append(id+' 0 obj\n<< '+dict+' /Length '+bytes.length+' >>\nstream\n');append(bytes);append('\nendstream\nendobj\n');}
 append('%PDF-1.4\n%âãÏÓ\n');object(1,'<< /Type /Catalog /Pages 2 0 R >>');
 object(2,'<< /Type /Pages /Count '+images.length+' /Kids ['+images.map((_,i)=>(i*3+3)+' 0 R').join(' ')+'] >>');
 images.forEach((image,i)=>{
  const page=i*3+3,draw=enc.encode('q 595.28 0 0 841.89 0 0 cm /Im0 Do Q\n');
  object(page,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 '+(page+2)+' 0 R >> >> /Contents '+(page+1)+' 0 R >>');
  stream(page+1,'',draw);
  stream(page+2,'/Type /XObject /Subtype /Image /Width '+image.width+' /Height '+image.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode',image.bytes);
 });
 // The optional PDF Info dictionary preserves full registry identifiers
 // without cluttering the printed report. Hex-encoded UTF-16BE prevents
 // any clinician-entered string from altering PDF object syntax.
 const infoId=images.length*3+3;
 const pdfHex=value=>{const v=String(value??'');let hex='FEFF';for(let i=0;i<v.length;i++)hex+=v.charCodeAt(i).toString(16).padStart(4,'0');return '<'+hex+'>';};
 const metadata=[['Title',title],['Subject',subject]].filter(([,v])=>typeof v==='string'&&v.length>0);
 if(metadata.length)object(infoId,'<< '+metadata.map(([k,v])=>'/'+k+' '+pdfHex(v)).join(' ')+' >>');
 const xref=size,n=images.length*3+3+(metadata.length?1:0);append('xref\n0 '+n+'\n0000000000 65535 f \n');
 for(let i=1;i<n;i++)append(String(offsets[i]).padStart(10,'0')+' 00000 n \n');
 append('trailer\n<< /Size '+n+' /Root 1 0 R'+(metadata.length?' /Info '+infoId+' 0 R':'')+' >>\nstartxref\n'+xref+'\n%%EOF\n');
 return new Blob(chunks,{type:'application/pdf'});
}
export function localInvoicePdf(data,{withPages=false,allowUnpaid=false,receipt=false,theme}={}){
 const number=value=>{const n=Number(value);if(value==null||!Number.isSafeInteger(n)||n<0)throw Error('Invoice amount exceeds supported exact range');return n;};
 const currency=String(data.currency||'INR');if(!/^[A-Z]{3}$/.test(currency))throw Error('Invalid invoice currency');
 const cash=n=>currency+' '+(number(n)/100).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
 const total=number(data.total_minor),received=number(data.paid_minor),balance=number(data.balance_minor);
 if((!received&&!allowUnpaid)||balance!==Math.max(total-received,0)||!Array.isArray(data.items)||!Array.isArray(data.payments)||(!received&&data.payments.length!==0)||data.items.some(x=>number(x.quantity)*number(x.unit_minor)!==number(x.line_minor))||data.items.reduce((sum,x)=>sum+number(x.line_minor),0)!==total||data.payments.reduce((sum,x)=>sum+number(x.amount_minor),0)!==received)throw Error('Invoice totals could not be verified');
 const snapshot=data.staff_breakdown;
 if(receipt&&!received)throw Error('No confirmed receipt is available.');
 if(snapshot){
  if(!Array.isArray(snapshot.items)||!snapshot.items.length||snapshot.items.some(x=>!x.description||number(x.quantity)*number(x.unit_minor)!==number(x.line_minor))||
      snapshot.items.reduce((sum,x)=>sum+number(x.line_minor),0)!==number(snapshot.subtotal_minor)||
      number(snapshot.subtotal_minor)-number(snapshot.discount_minor)!==total)throw Error('Itemized invoice does not reconcile.');
 }
 const palette=resolveHospitalTheme(theme);
 const documentTitle=receipt?'Payment receipt':data.service_category==='pharmacy'?'Pharmacy invoice':'Hospital invoice';
 const W=1240,H=1754,M=78,R=W-M,CONTENT=R-M,LIMIT=H-156,images=[];let canvas,ctx,y,page=0;
 const demo=String(data.invoice_no||'').startsWith('DEMO-');
 const clean=value=>String(value??'Not recorded').replace(/[\u0000-\u001f\u007f]/g,' ');
 const doctorNames=Array.isArray(data.doctor_names)?data.doctor_names.filter(x=>typeof x==='string'&&x.trim()).join(', '):'';
 function wrap(value,maxWidth){
  const lines=[];let line='';
  for(const word of clean(value).split(/\s+/)){
   const candidate=line?line+' '+word:word;
   if(ctx.measureText(candidate).width<=maxWidth){line=candidate;continue;}
   if(line){lines.push(line);line='';}
   for(const ch of Array.from(word)){if(line&&ctx.measureText(line+ch).width>maxWidth){lines.push(line);line='';}line+=ch;}
  }
  if(line||!lines.length)lines.push(line);return lines;
 }
 function paint(value,x,at,{size=29,bold=false,color=palette.ink,align='left',maxWidth=Infinity}={}){
  ctx.font=(bold?'bold ':'')+size+'px sans-serif';const v=clean(value);
  while(size>17&&ctx.measureText(v).width>maxWidth){size--;ctx.font=(bold?'bold ':'')+size+'px sans-serif';}
  ctx.fillStyle=color;ctx.textAlign=align;ctx.fillText(v,x,at);ctx.textAlign='left';
 }
 function rule(at,color=palette.line){ctx.strokeStyle=color;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(M,at);ctx.lineTo(R,at);ctx.stroke();}
 function finishPage(){
  if(!canvas)return;
  rule(H-106,palette.line);paint(demo?'SAMPLE ONLY · NOT FOR BILLING OR PAYMENT':'Private hospital record · Share only with the verified authorized recipient.',M,H-67,{size:23,color:demo?'#9c381e':palette.muted,bold:demo,maxWidth:CONTENT-150});
  paint('Page '+page,R,H-67,{size:23,color:palette.muted,align:'right'});
  const jpeg=canvas.toDataURL('image/jpeg',0.88);
  if(!jpeg.startsWith('data:image/jpeg;base64,'))throw Error('Local PDF image encoder unavailable');
  images.push({width:W,height:H,bytes:Uint8Array.from(atob(jpeg.split(',')[1]),c=>c.charCodeAt(0))});
  canvas.width=canvas.height=1;
 }
 function newPage(){
  finishPage();if(images.length>=100)throw Error('Invoice is too long for a local PDF');
  canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;ctx=canvas.getContext('2d');if(!ctx)throw Error('Local PDF drawing is not supported by this browser');
  page++;ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);
  // White A4 stationery, teal medical cross, navy title and restrained SAMPLE badge.
  ctx.fillStyle=palette.accent;ctx.fillRect(0,0,W,12);ctx.fillStyle=palette.secondaryColor||palette.controlBorder;ctx.fillRect(935,0,W-935,12);const logoX=M,logoY=61;ctx.fillStyle=palette.accent;ctx.fillRect(logoX+23,logoY,24,70);ctx.fillRect(logoX,logoY+23,70,24);
  const titleX=M+94,nameWidth=R-titleX-(demo?175:0);ctx.font='bold 50px sans-serif';
  const allHospitalLines=wrap(data.hospital,nameWidth),hospitalLines=allHospitalLines.slice(0,3);
  hospitalLines.forEach((part,j)=>paint(part,titleX,91+j*54,{size:50,bold:true,color:palette.navy,maxWidth:nameWidth}));
  const captionY=91+(hospitalLines.length-1)*54+39;
  paint('HOSPITAL BILLING',titleX,captionY,{size:22,color:palette.muted,maxWidth:nameWidth});
  if(demo){ctx.fillStyle=palette.pale;ctx.fillRect(R-145,58,145,53);ctx.strokeStyle=palette.accent;ctx.lineWidth=2;ctx.strokeRect(R-145,58,145,53);paint('SAMPLE',R-72,93,{size:26,bold:true,color:palette.accent,align:'center'});}
  const mastheadRule=Math.max(155,captionY+24);rule(mastheadRule,palette.accent);y=mastheadRule+65;
  paint(page===1?documentTitle:documentTitle+' · Continued',M,y,{size:49,bold:true,color:palette.navy});y+=52;
  if(demo){paint('DEMO SAMPLE — NOT FOR BILLING OR PAYMENT',M,y,{size:27,bold:true,color:'#9c381e'});y+=37;}
  if(page>1){paint('Invoice: '+data.invoice_no,M,y,{size:25,color:palette.muted,maxWidth:CONTENT});y+=42;}
 }
 function line(value,{size=29,bold=false,color=palette.ink,gap=9}={}){
  ctx.font=(bold?'bold ':'')+size+'px sans-serif';
  for(const part of wrap(value,CONTENT)){if(y+size+gap>LIMIT)newPage();paint(part,M,y,{size,bold,color});y+=size+gap;}
 }
 function section(label){if(y>LIMIT-120)newPage();y+=16;paint(label,M,y,{size:31,bold:true,color:palette.accent});y+=42;}
 function field(label,value){line(label+': '+clean(value),{size:28});}
 function tableGrid(top,height){ctx.strokeStyle=palette.line;ctx.lineWidth=1.5;ctx.strokeRect(M,top,CONTENT,height);for(const x of [M+518,M+632,M+849]){ctx.beginPath();ctx.moveTo(x,top);ctx.lineTo(x,top+height);ctx.stroke();}}
 function tableHeader(){
  if(y>LIMIT-135)newPage();ctx.fillStyle=palette.pale;ctx.fillRect(M,y-28,CONTENT,54);tableGrid(y-28,54);
  paint('Service / item',M+16,y+8,{size:27,bold:true,color:palette.navy});paint('Qty',M+615,y+8,{size:27,bold:true,color:palette.navy,align:'right'});paint('Rate',M+832,y+8,{size:27,bold:true,color:palette.navy,align:'right'});paint('Amount',R-16,y+8,{size:27,bold:true,color:palette.navy,align:'right'});y+=58;
 }
 function tableRow(item,index){
  ctx.font='27px sans-serif';const parts=wrap(item.description,500);let offset=0;
  while(offset<parts.length){
   if(y+55>LIMIT){newPage();tableHeader();}
   const take=Math.max(1,Math.min(parts.length-offset,Math.floor((LIMIT-y-20)/37)));
   const height=take*37+24;ctx.fillStyle='#fff';ctx.fillRect(M,y-28,CONTENT,height);tableGrid(y-28,height);
   for(let j=0;j<take;j++)paint(parts[offset+j],M+16,y+j*37,{size:27,maxWidth:500});
   if(offset===0){paint(number(item.quantity),M+615,y,{size:26,align:'right',maxWidth:92});paint(cash(item.unit_minor),M+832,y,{size:26,align:'right',maxWidth:208});paint(cash(item.line_minor),R-16,y,{size:26,bold:true,align:'right',maxWidth:218});}
   y+=height;offset+=take;if(offset<parts.length){newPage();tableHeader();}
  }
 }
 function totalRow(label,value,{large=false}={}){
  if(y>LIMIT-75)newPage();
  if(large){ctx.fillStyle=palette.pale;ctx.fillRect(M,y-31,CONTENT,57);}
  paint(label,M+16,y,{size:large?32:28,bold:large,color:palette.navy,maxWidth:570});
  paint(value,R-16,y,{size:large?32:28,bold:large,color:palette.navy,align:'right',maxWidth:440});
  y+=large?62:45;
 }
 newPage();
 if(data.registered_hospital&&data.registered_hospital!==data.hospital)field('Registered hospital',data.registered_hospital);
 if(data.invoice_branch_name)field('Invoice branch',data.invoice_branch_name);if(data.invoice_address)field('Invoice address',data.invoice_address);else field('Invoice address','Not recorded at issuance');
 field('Invoice no.',data.invoice_no);field('Issued',dt(data.issued_at));
 ctx.fillStyle=palette.pale;ctx.fillRect(M,y-28,CONTENT,47);line('Patient: '+data.patient_name+'   ·   MRN: '+data.mrn,{size:26,bold:true,gap:18});
 field('Doctor',doctorNames||'Not recorded on invoice');field('Service category',serviceLabels[data.service_category]||'General');
 if(!receipt){section('Itemized charges');tableHeader();(snapshot?.items||data.items).forEach(tableRow);}
 if(!receipt&&Array.isArray(data.availability)&&data.availability.length){
  section('UNAVAILABLE / PARTIALLY SUPPLIED ITEMS');
  data.availability.forEach(x=>{line(x.medicine,{bold:true,size:27});line('Prescribed: '+(x.prescribed==null?'Not recorded':number(x.prescribed))+' · Supplied: '+((x.supplied??x.dispensed)==null?'Not recorded':number(x.supplied??x.dispensed)),{size:26});if(x.reason)line('Reason: '+x.reason,{size:25});});
  line('Unavailable quantities are not included in the invoice total.',{size:24,color:palette.muted});
 }
 section(receipt?'Payment allocation':'Billing summary');
 if(snapshot&&!receipt){totalRow('Subtotal',cash(snapshot.subtotal_minor));totalRow('Discount',cash(snapshot.discount_minor));}totalRow('Invoice total',cash(total),{large:true});totalRow('Paid (confirmed)',cash(received));totalRow('Balance due',cash(balance),{large:true});
 if(received>total)line('Confirmed receipts exceed invoice total; review the recorded payment history.',{size:24,color:palette.muted});
 line(!received?'ISSUED INVOICE — NOT A PAYMENT RECEIPT':balance?'PARTIALLY PAID':'PAID IN FULL',{size:30,bold:true,color:palette.accent});
 section('Confirmed payments');if(!received)line('No confirmed payments recorded.',{size:27,color:palette.muted});data.payments.forEach(x=>line(dt(x.recorded_at)+' · '+clean(x.method||'Not recorded').toUpperCase()+' · '+cash(x.amount_minor),{size:27}));
 if(y>LIMIT-150)newPage();y+=24;rule(y);y+=34;line('Authorized signature (if required)',{size:25,color:palette.muted});line('Copy generated: '+dt(new Date()),{size:23,color:palette.muted});
 finishPage();const blob=assembleInvoicePdf(images);return withPages?{blob,images}:blob;
}
function whatsappInvoiceNumber(value){
 const raw=String(value??'').trim().replace(/[\s()-]/g,'');
 return /^[6-9]\d{9}$/.test(raw)?'91'+raw:/^\+[1-9]\d{7,14}$/.test(raw)?raw.slice(1):null;
}
function downloadInvoiceBlob(blob,filename='hospital-invoice.pdf'){
 const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

// Shared billing counter: server-side searchable selector, identity and audited collection.
export async function billingCounter(root,h,c,{isCurrent,confirm,reload,scope='all',accounts=false,selectedInvoiceId='',physioFlow=false,selectedPatientId='',prepareUpi=false,onClose=null}){
 const designed=root.classList.contains('assigned-module');
 // Scope this workflow convenience only to the assigned physiotherapy Billing route.
 const focused=designed&&physioFlow&&scope==='all',patientScope=focused?String(selectedPatientId||''):'';
 let prepareInvoice=focused&&prepareUpi?selectedInvoiceId:'';
 const p=panel(root,scope==='pharmacy'?'Pharmacy Billing & Payments':'Billing & Payments counter','Search by patient name, phone, medical record/patient ID or invoice number, then select the matching invoice. Confirm the patient identity before collection or preparing a copy.');
 const search=form(p,'Find patient or invoice'),term=input(search,'Patient name, phone, MRN / ID or invoice number','text',{maxLength:120});
 const list=el('div'),status=live(p),picker=input(p,'Select matching patient / invoice','select',{required:!designed});options(picker,[],'Search and choose an invoice');p.append(list);let selected=null,rows=[],searchSeq=0,debounce=null;
 const pay=form(p,'Collect or update payment status');pay.hidden=true;const summary=el('div');pay.append(summary);
 const itemBox=el('section');itemBox.append(el('h3','Itemized charges'));pay.append(itemBox);
 const invoice=el('input');invoice.type='hidden';pay.append(invoice);
 const verified=input(pay,'I checked the patient’s phone or medical record number against the selected record','checkbox',{required:true});
 const method=input(pay,'Payment method','select',{required:!designed});options(method,[['cash','Cash'],['upi','UPI / QR']]);
 // The assigned design uses real keyboard-accessible radio cards. Preserve the
 // existing method.value + change contract shared by manual/automatic UPI.
 const radios=[];
 if(designed){
  const old=method.parentElement,group=el('fieldset',undefined,'design-payment-methods'),legend=el('legend','Payment method');
  group.append(legend);old.before(group);group.append(method);old.remove();method.hidden=true;
  const choices=el('div',undefined,'design-payment-options');
  for(const [value,name] of [['cash','Cash'],['upi','UPI']]){
   const label=el('label'),radio=el('input');radio.type='radio';radio.name='assigned-billing-payment-method';radio.value=value;radio.required=true;
   label.append(radio,el('strong',name));choices.append(label);radios.push(radio);
   radio.addEventListener('change',()=>{if(radio.checked){method.value=radio.value;method.dispatchEvent(new Event('change',{bubbles:true}));}});
  }group.append(choices);
 }
 function syncMethod(){for(const radio of radios)radio.checked=radio.value===method.value;}

 const state=input(pay,'Payment status','select',{required:true});options(state,[['pending','Pending'],['hold','Hold'],['received','Received']]);state.value='pending';
 const amount=input(pay,'Actual amount received (₹)','number',{min:'0.01',step:'0.01',required:true}),ref=input(pay,'Verified bank UPI transaction reference','text',{maxLength:100});
 let gatewayLocked=false,manualSave=null;
 const refreshQR=bindPaymentQR(pay,h,c,{method,amount,ref,invoice,verified,state,blocked:()=>gatewayLocked},isCurrent);
 const gateway=mountGatewayPayment(pay,c,h,{invoice,method,verified,state,isCurrent,confirm,onLock:locked=>{gatewayLocked=locked;for(const field of [method,state,amount,ref])field.parentElement.hidden=locked;for(const radio of radios)radio.disabled=locked;if(designed&&!locked)ref.parentElement.hidden=ref.disabled;if(manualSave)manualSave.disabled=locked;void refreshQR();},onPaid:id=>openInvoice(id)});
 const copyBox=el('section',undefined,'clinic-ops-form invoice-copy-box');copyBox.hidden=true;p.append(copyBox);
 let filter='unpaid',tabs=null,paymentColumn=null,selectionNote=null,documentActions=null,readOnlyNote=null,copyHint=null,finishNote=null;
 const invoiceDate=row=>{const value=new Date(row.created_at||'');return Number.isNaN(value.getTime())?'Not recorded':new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'}).format(value);};
 const paidInFull=row=>Number(row.balance_minor)<=0;
 const stateLabel=row=>paidInFull(row)?'Paid':row.collection_state==='hold'?'Hold':Number(row.paid_minor)>0?'Part paid':'Pending';
 function stateBadge(row){const badge=el('span',stateLabel(row),'design-bill-status');badge.dataset.state=paidInFull(row)?'paid':row.collection_state==='hold'?'hold':'pending';return badge;}
 function inFilter(row){return filter==='all'||(filter==='paid')===paidInFull(row);}
 if(designed){
  p.classList.add('design-billing-counter');p.firstElementChild.classList.add('design-billing-repeat-heading');
  search.classList.add('design-billing-search');search.firstElementChild.remove();term.placeholder='Search patient or invoice';term.parentElement.classList.add('design-billing-search-field');
  // Retain the select as non-required state for the unchanged collection code;
  // its functional replacement is the visible keyboard-operable invoice table.
  picker.parentElement.hidden=true;
  const work=el('div',undefined,'design-billing-workbench'),queue=el('section',undefined,'design-invoice-queue');
  paymentColumn=el('aside',undefined,'design-payment-column');paymentColumn.append(el('h2','Payment details'));
  selectionNote=el('p','Select a patient invoice to view its billing and payment details.','muted');paymentColumn.append(selectionNote);
  tabs=el('div',undefined,'design-billing-tabs');tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Invoice status filter');
  for(const value of ['unpaid','paid','all']){
   const tab=button(value[0].toUpperCase()+value.slice(1),()=>{if(!isCurrent())return;filter=value;if(selected&&!inFilter(selected))clearChoice();renderQueue();});
   tab.dataset.filter=value;tab.setAttribute('aria-pressed',String(filter===value));tabs.append(tab);
  }
  queue.append(search,tabs,list,status,picker.parentElement);
  paymentColumn.append(summary,itemBox,pay,copyBox);summary.hidden=true;itemBox.hidden=true;
  summary.classList.add('design-invoice-summary');itemBox.classList.add('design-invoice-items');pay.classList.add('design-payment-form');verified.parentElement.classList.add('design-billing-identity');verified.parentElement.prepend(verified);
  readOnlyNote=el('p','Viewing invoice summary only. An authorized collection role is required to access charges or record payments.','notice');readOnlyNote.hidden=true;paymentColumn.append(readOnlyNote);
  documentActions=el('div',undefined,'design-invoice-actions');paymentColumn.append(documentActions);
  if(focused){finishNote=el('section',undefined,'notice design-payment-complete');finishNote.hidden=true;paymentColumn.append(finishNote);}
  work.append(queue,paymentColumn);p.append(work);
  if(patientScope&&typeof onClose==='function')queue.prepend(button('Clear patient handoff / all patients',()=>{if(isCurrent())onClose();}));
 }const copySummary=el('div');copyBox.append(el('h3','Invoice copy after payment'),copySummary,el('p','The PDF is created locally from verified hospital invoice and payment records. It includes no payment QR.'));
 const copyVerified=input(copyBox,'I verified the identity and authorization of the recipient for this invoice','checkbox');
 const copyStatus=live(copyBox),shareArea=el('div');shareArea.hidden=true;let prepared=null,copySeq=0,consentedNumber=null,printCleanup=null;
 const preview=el('section',undefined,'invoice-preview');preview.hidden=true;
 const previewPages=el('div',undefined,'invoice-preview-pages');
 preview.append(el('h4','Invoice PDF preview'),el('p','Exact pages of the local PDF. Check the patient and amounts before printing or sharing.'),previewPages);
 function validCopy(){return !!(prepared&&prepared.row===selected&&copyVerified.checked&&isCurrent());}
 function closePreview(){preview.hidden=true;previewPages.replaceChildren();previewButton.textContent='Preview invoice PDF';previewButton.setAttribute('aria-expanded','false');}
 function printablePages(){return prepared.pages.map((page,i)=>{const image=el('img');image.src=page;image.alt='Invoice PDF page '+(i+1);return image;});}
 function disposeCopy(){if(printCleanup)printCleanup();closePreview();for(const url of prepared?.pages||[])URL.revokeObjectURL(url);}

 function clearPrepared(){copySeq++;disposeCopy();prepared=null;if(designed){previewButton.disabled=true;printButton.disabled=true;if(copyHint)copyHint.textContent='Verify recipient identity and prepare the paid invoice to enable preview and print.';}consentedNumber=null;shareArea.hidden=true;phone.value='';consent.checked=false;copyStatus.textContent='';syncShare();}
 const prepareButton=button('Prepare invoice PDF',async()=>{
  const row=selected;if(!row||!isCurrent()||!copyVerified.checked||!row.can_collect||Number(row.paid_minor)<=0)return;
  clearPrepared();const token=copySeq;prepareButton.disabled=true;copyStatus.textContent='Verifying confirmed invoice items and payment history…';
  try{const [detail,theme]=await Promise.all([rpc(c,'kpm_paid_invoice_copy',{h,i:row.id,scope}),fetchHospitalTheme(c,h)]);if(token!==copySeq||!isCurrent()||row!==selected||!copyVerified.checked)return;
   if(detail.invoice_id!==row.id)throw Error('Invoice mismatch');
   if(accounts&&scope==='all'&&detail.service_category!=='pharmacy'){
    const current=check(await c.from('invoices').select('id,staff_breakdown').eq('hospital_id',h).eq('id',row.id).eq('status','issued').limit(1));
    if(token!==copySeq||!isCurrent()||row!==selected||!copyVerified.checked)return;
    if(current[0]?.id!==row.id)throw Error('Invoice unavailable. Refresh the counter.');
    detail.staff_breakdown=current[0].staff_breakdown;
   }
   const {blob,images}=localInvoicePdf(detail,{withPages:true,theme});const pages=[];try{for(const image of images)pages.push(URL.createObjectURL(new Blob([image.bytes],{type:'image/jpeg'})));}catch(e){pages.forEach(url=>URL.revokeObjectURL(url));throw e;}prepared={row,blob,pages,detail,theme};shareArea.hidden=false;if(designed){previewButton.disabled=false;printButton.disabled=false;copyHint.textContent='Verified invoice PDF ready.';}copyStatus.textContent='Invoice PDF ready. Preview, print or download it, or verify consent and recipient before sharing.';
  }catch(e){if(token===copySeq&&isCurrent())copyStatus.textContent='Unable to prepare invoice PDF: '+e.message;}
  finally{if(token===copySeq&&isCurrent())prepareButton.disabled=!copyVerified.checked;}
 },true);prepareButton.disabled=true;copyBox.append(prepareButton,shareArea);
 const previewButton=button('Preview invoice PDF',()=>{if(!validCopy())return;if(!preview.hidden){closePreview();return;}previewPages.replaceChildren(...printablePages());preview.hidden=false;previewButton.textContent='Close invoice preview';previewButton.setAttribute('aria-expanded','true');});previewButton.setAttribute('aria-expanded','false');
 const printButton=button('Print invoice PDF',async()=>{
  if(!validCopy()||printCleanup)return;
  const copy=prepared,printDoc=el('section',undefined,'invoice-print-document');printDoc.setAttribute('aria-hidden','true');
  const pages=printablePages();printDoc.append(...pages);
  let observer,timer;
  const cleanup=()=>{clearTimeout(timer);observer?.disconnect();window.removeEventListener('afterprint',cleanup);window.removeEventListener('beforeprint',check);printDoc.remove();if(printCleanup===cleanup)printCleanup=null;printButton.disabled=designed&&!validCopy();};
  const check=()=>{if(!validCopy()||prepared!==copy||!root.isConnected)cleanup();};
  printCleanup=cleanup;printButton.disabled=true;
  try{
   document.body.append(printDoc);
   window.addEventListener('afterprint',cleanup);window.addEventListener('beforeprint',check);
   if(typeof MutationObserver==='function'){observer=new MutationObserver(check);observer.observe(document.body,{childList:true,subtree:true});}
   await Promise.all(pages.map(image=>image.decode?image.decode():new Promise((resolve,reject)=>{if(image.complete&&image.naturalWidth)resolve();else{image.onload=resolve;image.onerror=reject;}})));
   if(printCleanup!==cleanup||!validCopy()||prepared!==copy||!root.isConnected){cleanup();return;}
   // Use the same rendered A4 pages as the PDF; CSS prints only these pages.
   // Keep them mounted until the asynchronous native print dialog closes.
   timer=setTimeout(cleanup,30*60*1000);window.print();
  }catch(e){cleanup();if(validCopy()&&prepared===copy)copyStatus.textContent='Unable to open invoice print dialog. Download the PDF and print it from your PDF viewer.';}
 });
 const download=button('Download invoice PDF',()=>{if(validCopy())downloadInvoiceBlob(prepared.blob);},true);const receipt=button('Download payment receipt',()=>{
  if(!validCopy())return;
  try{downloadInvoiceBlob(localInvoicePdf(prepared.detail,{receipt:true,theme:prepared.theme}),'payment-receipt.pdf');}
  catch(e){copyStatus.textContent='Receipt unavailable: '+e.message;}
 });
 if(designed){
  // Receipt copies remain gated by recorded receipt, verified identity and
  // the same PDF preparation action. The visible buttons explain this state.
  previewButton.disabled=true;printButton.disabled=true;
  copyHint=el('small','','design-billing-copy-hint');documentActions.append(previewButton,printButton,copyHint);documentActions.hidden=true;
  documentActions.setAttribute('aria-label','Invoice PDF actions');
  shareArea.append(download,receipt,preview);
 }else shareArea.append(previewButton,printButton,download,receipt,preview);
 shareArea.append(el('p','WhatsApp sharing is optional. Never send a medical invoice to an unverified number. On desktop, download the PDF first and attach it manually.'));
 const phone=input(shareArea,'Independently verified recipient WhatsApp number','tel',{maxLength:25,placeholder:'+91 98765 43210'}),consent=input(shareArea,'I independently verified the WhatsApp number and the patient’s consent to share this invoice','checkbox');
 const shareStatus=live(shareArea),wa=el('a','Open WhatsApp chat — attach downloaded PDF manually','secondary');wa.target='_blank';wa.rel='noopener noreferrer';
 const share=button('Share invoice file via WhatsApp',()=>{
  if(!validShare())return;
  let file;try{file=new File([prepared.blob],'hospital-invoice.pdf',{type:'application/pdf'});}catch{return;}
  if(!navigator.canShare?.({files:[file]})){shareStatus.textContent='File sharing is not available here. Download the PDF and attach it manually in the verified WhatsApp chat.';return;}
  // A direct, visible click invokes the device share sheet. Staff chooses the
  // WhatsApp app and verified recipient, reviews the attachment, then sends.
  try{const result=navigator.share({files:[file],title:'Hospital invoice copy'});Promise.resolve(result).then(()=>{if(isCurrent())shareStatus.textContent='Share sheet closed. KPM does not verify delivery.';},e=>{if(isCurrent())shareStatus.textContent=e?.name==='AbortError'?'Sharing canceled.':'Share unavailable; download and attach the PDF manually.';});}
  catch{shareStatus.textContent='Share unavailable; download and attach the PDF manually.';}
 },true);shareArea.append(share,wa,el('small','No invoice details are embedded in the chat link. KPM does not send the document automatically or store the recipient number.'));
 function validShare(){return !!(prepared&&prepared.row===selected&&copyVerified.checked&&consent.checked&&consentedNumber&&whatsappInvoiceNumber(phone.value)===consentedNumber&&isCurrent());}
 function syncShare(){
  const number=whatsappInvoiceNumber(phone.value),ok=validShare();let supported=false;
  if(ok){try{supported=!!(navigator.share&&navigator.canShare?.({files:[new File([prepared.blob],'hospital-invoice.pdf',{type:'application/pdf'})]}));}catch{}}
  share.disabled=!ok||!supported;share.hidden=!supported;
  if(ok){wa.href='https://wa.me/'+number;wa.removeAttribute('aria-disabled');wa.tabIndex=0;shareStatus.textContent=supported?'Choose WhatsApp in your share sheet and verify the recipient chat before sending.':'Download the PDF, open the verified chat below, and attach the file manually.';}
  else{wa.removeAttribute('href');wa.setAttribute('aria-disabled','true');wa.tabIndex=-1;shareStatus.textContent='Verify recipient number and consent to enable sharing.';}
 }
 wa.onclick=e=>{if(!validShare()||wa.getAttribute('href')!=='https://wa.me/'+consentedNumber)e.preventDefault();};
 phone.addEventListener('input',()=>{consentedNumber=null;consent.checked=false;syncShare();});consent.addEventListener('change',()=>{consentedNumber=consent.checked?whatsappInvoiceNumber(phone.value):null;syncShare();});
 copyVerified.addEventListener('change',()=>{if(!copyVerified.checked)clearPrepared();prepareButton.disabled=!copyVerified.checked;});
 if(typeof MutationObserver==='function'){const lifetime=new MutationObserver(()=>{if(!isCurrent()||!root.isConnected){lifetime.disconnect();clearPrepared();}});lifetime.observe(document.body,{childList:true,subtree:true});}
 function toggle(){amount.readOnly=state.value!=='received';ref.required=state.value==='received'&&method.value==='upi';ref.disabled=method.value!=='upi'||state.value!=='received';syncMethod();if(designed){ref.parentElement.hidden=gatewayLocked||ref.disabled;if(manualSave)manualSave.textContent=state.value==='received'?'Confirm receipt (manual)':'Save payment status (no receipt)';}}
 method.addEventListener('change',toggle);state.addEventListener('change',toggle);
 function clearChoice(){if(finishNote){finishNote.hidden=true;finishNote.replaceChildren();}gateway.reset();selected=null;invoice.value='';picker.value='';pay.hidden=true;verified.checked=false;copyVerified.checked=false;copyBox.hidden=true;prepareButton.disabled=true;clearPrepared();if(designed){summary.hidden=true;summary.replaceChildren();itemBox.hidden=true;itemBox.replaceChildren();selectionNote.hidden=false;readOnlyNote.hidden=true;documentActions.hidden=true;}void refreshQR();}
 function choose(row,scroll=true){
  clearChoice();if(!row)return;selected=row;picker.value=row.id;const collectible=row.can_collect&&Number(row.balance_minor)>0;invoice.value=collectible?row.id:'';pay.hidden=!collectible;copyBox.hidden=!(row.can_collect&&Number(row.paid_minor)>0);
  copySummary.replaceChildren(el('strong',row.full_name+' · MRN '+row.mrn),el('p','Recorded phone: '+(row.phone||'Not recorded')+' · Invoice '+row.invoice_no));
  if(designed){
   selectionNote.hidden=true;summary.hidden=false;itemBox.hidden=!row.can_collect;readOnlyNote.hidden=!!row.can_collect;documentActions.hidden=!row.can_collect;
   const facts=el('dl',undefined,'design-billing-facts');
   for(const [label,value] of [['Patient',row.full_name],['Invoice No.',row.invoice_no],['Invoice Date',invoiceDate(row)],['Status',stateBadge(row)],['MRN / ID',row.mrn||row.patient_id],['Phone',row.phone||'Not recorded']]){
    const dt=el('dt',label),dd=el('dd');if(value instanceof Node)dd.append(value);else dd.textContent=value??'—';facts.append(dt,dd);
   }
   summary.replaceChildren(el('h3','Invoice summary'),facts);
   // Keep explicit verified totals; an unpaid invoice cannot produce a paid copy.
   copyHint.textContent=!copyBox.hidden?'Verify recipient identity and prepare the paid invoice to enable preview and print.':'Invoice preview and print become available after a verified receipt.';
  }else summary.replaceChildren(el('h3',row.full_name+' · '+row.mrn),el('p','Phone: '+(row.phone||'Not recorded')+' · Patient ID: '+row.patient_id),el('p',(serviceLabels[row.service_category]||'General')+' · '+row.invoice_no),el('strong','Total '+fmt(row.total_minor)+' · Received '+fmt(row.paid_minor)+' · Outstanding '+fmt(row.balance_minor)));
  const totals=()=>{const box=el('div',undefined,'design-billing-totals'),total=el('div',undefined,'design-billing-total');total.append(el('strong','Total'),el('strong',fmt(row.total_minor)));const received=el('div'),balance=el('div');received.append(el('span','Received'),el('strong',fmt(row.paid_minor)));balance.append(el('span','Outstanding'),el('strong',fmt(row.balance_minor)));box.append(total,received,balance);return box;};
  itemBox.replaceChildren(el('h3','Itemized charges'),el('p','Loading verified invoice lines…'));
  verified.disabled=collectible;
  if(collectible||(designed&&row.can_collect))void (async()=>{try{const detail=await rpc(c,'kpm_billing_invoice_items',{h,i:row.id,scope});if(!isCurrent()||selected!==row||detail.invoice_id!==row.id)return;
   if(designed){itemBox.replaceChildren();table(itemBox,['#','Service','Qty','Total'],detail.items.map((x,i)=>[i+1,x.description,x.quantity,fmt(x.line_minor)]));itemBox.append(totals());}
   else{itemBox.replaceChildren(el('h3','Itemized charges'));table(itemBox,['Item','Supplied quantity','Unit price','Line amount'],detail.items.map(x=>[x.description,x.quantity,fmt(x.unit_minor),fmt(x.line_minor)]));}
   if(detail.availability?.length){itemBox.append(el('h4','Unavailable / partially supplied (not additional charges)'));table(itemBox,['Medicine','Prescribed','Supplied','Reason'],detail.availability.map(x=>[x.medicine,x.prescribed??'—',x.dispensed,x.reason]));}verified.disabled=false;
  }catch(e){if(isCurrent()&&selected===row)itemBox.replaceChildren(el('p','Unable to load itemized charges: '+e.message,'notice'));}})();
  if(collectible){verified.checked=false;
   const newUpi=prepareInvoice===row.id&&!row.method_name&&row.collection_state!=='hold';
   if(prepareInvoice===row.id)prepareInvoice='';
   method.value=row.method_name||(newUpi?'upi':'');state.value=row.collection_state==='hold'?'hold':designed?'received':'pending';amount.value=(Number(row.balance_minor)/100).toFixed(2);ref.value='';toggle();void refreshQR();void gateway.refresh();
   if(newUpi&&finishNote){finishNote.hidden=false;finishNote.append(el('strong','Invoice issued — payment still pending'),el('p','Verify the patient identity to reveal the exact hospital UPI QR. Choose Cash if appropriate. Confirm actual funds received before closing.'));}
  }
  if(finishNote&&row.can_collect&&Number(row.balance_minor)===0&&Number(row.paid_minor)>0&&row.collection_state==='received'){
   finishNote.hidden=false;finishNote.append(el('strong','Payment complete — verified receipt recorded'),el('p','The linked patient account can view this issued invoice and confirmed payment. No unverified account is linked automatically.'));
   if(typeof onClose==='function')finishNote.append(button('Close billing visit',()=>{if(isCurrent())onClose();},true));
  }
  if(designed){if(!inFilter(row))filter=paidInFull(row)?'paid':'unpaid';renderQueue();}
  else status.textContent='Selected '+row.invoice_no+' · '+row.full_name+' · '+(row.collection_state==='received'?'Received':row.collection_state==='hold'?'Hold':'Pending');
  if(scroll){const target=designed?paymentColumn:collectible?pay:copyBox.hidden?p:copyBox;target.scrollIntoView?.({block:'nearest'});}
 }
 // Render only authorized server-returned rows. Filtering is presentation
 // only, never a new query that might bypass the server's 100-result scope.
 function renderQueue(){
  if(!designed)return;
  for(const tab of tabs.children){const active=tab.dataset.filter===filter;tab.setAttribute('aria-pressed',String(active));tab.classList.toggle('active',active);}
  const visible=rows.filter(inFilter);list.replaceChildren();
  if(!visible.length){list.append(el('p','No '+(filter==='all'?'matching':filter)+' invoices in these search results.','design-billing-empty'));}
  else{
   table(list,['Patient','Invoice No.','Invoice Date','Amount','Status'],visible.map(row=>{
    const select=button(row.full_name,()=>choose(row));select.classList.add('design-invoice-select');select.setAttribute('aria-label','Select bill '+row.invoice_no+' for '+row.full_name);select.setAttribute('aria-pressed',String(selected===row));
    return [select,row.invoice_no,invoiceDate(row),fmt(row.total_minor),stateBadge(row)];
   }));
   const tableRows=[...list.querySelectorAll('tbody tr')];tableRows.forEach((node,i)=>{node.classList.toggle('selected',selected===visible[i]);node.addEventListener('click',e=>{if(!e.target.closest('button'))choose(visible[i]);});});
  }
  status.textContent=visible.length+' shown · '+rows.length+' authorized matching invoices (up to 100). Search by invoice or patient to find other matches.';
 }
 picker.addEventListener('change',()=>choose(rows.find(r=>r.id===picker.value)));
 async function load(preselect=''){
  clearTimeout(debounce);const token=++searchSeq;clearChoice();rows=[];options(picker,[],'Loading matching invoices…');list.replaceChildren();status.textContent='Loading hospital invoices…';
  try{
   const found=await rpc(c,'kpm_billing_counter',{h,op:'list',payload:{search:term.value.trim(),scope}});if(!isCurrent()||token!==searchSeq)return;
   rows=patientScope?found.filter(r=>r.patient_id===patientScope):found;options(picker,rows.map(r=>[r.id,r.full_name+' · MRN '+r.mrn+' · '+r.invoice_no+' · '+fmt(r.balance_minor)+' due']),'Choose a matching patient / invoice');
   if(designed)renderQueue();else{
    const details=el('details');details.append(el('summary','View matching invoice list ('+rows.length+')'));list.append(details);
    table(details,['Patient','Phone','MRN / ID','Service','Invoice','Total','Received','Outstanding','Status','Action'],rows.map(r=>[r.full_name,r.phone||'—',r.mrn||r.patient_id,serviceLabels[r.service_category]||'General',r.invoice_no,fmt(r.total_minor),fmt(r.paid_minor),fmt(r.balance_minor),r.collection_state==='received'?'Received':(Number(r.paid_minor)>0?'Partially received · ':'')+(r.collection_state==='hold'?'Hold':'Pending'),button('Select bill',()=>choose(r))]));
    status.textContent=rows.length+' matching invoices (up to 100). Choose the patient and invoice from the selector.';
   }
   if(preselect){const row=rows.find(r=>r.id===preselect);if(row)choose(row);else status.textContent='The issued invoice was not found in your authorized billing results. Ask the billing counter to search its invoice number.';}
  }catch(e){if(isCurrent()&&token===searchSeq){options(picker,[],'Unable to load invoices');status.textContent='Unable to load hospital invoices: '+e.message;}}
 }
 async function openInvoice(id){
  if(!isCurrent())return;const known=rows.find(r=>r.id===id&&(!patientScope||r.patient_id===patientScope));
  if(known){term.value=known.invoice_no;return load(id);}
  if(!focused){term.value='PHARM-'+id;return load(id);}
  // Newly issued service/manual invoices do not have the pharmacy prefix.
  // Resolve the actual invoice number through a fresh tenant-scoped SELECT,
  // then the existing authorized counter API selects the exact invoice ID.
  const generation=++searchSeq;
  try{
   const matches=check(await c.from('invoices').select('hospital_id,id,patient_id,invoice_no,status').eq('hospital_id',h).eq('id',id).limit(2));
   if(!isCurrent()||generation!==searchSeq)return;
   const row=Array.isArray(matches)&&matches.length===1?matches[0]:null;
   if(!row||row.id!==id||row.hospital_id!==h||row.status!=='issued'||(patientScope&&row.patient_id!==patientScope)||!row.invoice_no)throw Error('Issued invoice unavailable in this authorized patient workspace');
   term.value=row.invoice_no;return load(id);
  }catch(e){if(isCurrent()&&generation===searchSeq){clearChoice();status.textContent='Invoice selection unavailable: '+e.message+'. Search the recorded invoice before attempting another charge.';}}
 }
 submit(search,designed?'Search / refresh':'Search / refresh invoices',()=>load(),status,isCurrent);
 term.addEventListener('input',()=>{clearTimeout(debounce);searchSeq++;clearChoice();rows=[];options(picker,[],'Searching…');list.replaceChildren();status.textContent='Searching hospital invoices…';debounce=setTimeout(()=>{if(isCurrent())void load();},320);});
 manualSave=submit(pay,'Save payment status',async()=>{if(gateway.isLocked())throw Error('Verify or close the automatic QR before another payment.');const row=selected;if(!row||verified.disabled||!verified.checked||row.id!==invoice.value)throw Error('Select the invoice and verify the patient identity first.');
  const pickedState=state.value,pickedMethod=method.value,pickedRef=ref.value.trim();if(!['cash','upi'].includes(pickedMethod))throw Error('Choose a payment method.');
  if(pickedState==='received'){const received=paise(amount.value);if(received<1||received>Number(row.balance_minor))throw Error('Enter the amount actually received, within the outstanding balance.');if(pickedMethod==='upi'&&!/^[A-Za-z0-9-]{6,100}$/.test(pickedRef))throw Error('Enter the verified UPI transaction reference.');if(!await confirm('Confirm actual '+pickedMethod.toUpperCase()+' funds received: '+fmt(received)+' for this invoice? Verify the bank transaction or physical cash first.')||!isCurrent()||selected!==row||!verified.checked)return;
   await rpc(c,accounts&&scope==='all'?'kpm_confirm_payment':'kpm_pharmacy_payment',{h,i:row.id,amount:received,method_name:pickedMethod,bank_reference:pickedRef||null});
  }else{if(!await confirm('Mark this bill '+pickedState.toUpperCase()+'? No money will be recorded.')||!isCurrent()||selected!==row||!verified.checked)return;
   await rpc(c,'kpm_billing_counter',{h,op:'state',payload:{invoice_id:row.id,state:pickedState,method:pickedMethod}});}
  if(isCurrent()){notifyClinic(pickedState==='received'?'Verified receipt recorded.':'Collection status saved; no payment recorded.');if(selected===row)await openInvoice(row.id);else await load();}},status,isCurrent);
 toggle();if(selectedInvoiceId)await openInvoice(selectedInvoiceId);else{if(patientScope)term.value=patientScope;await load();}
 return {openInvoice};
}

function parseCSV(value){
 const lines=[];let field='',line=[],quoted=false;
 for(let i=0;i<value.length;i++){const ch=value[i];if(ch==='"'){if(quoted&&value[i+1]==='"'){field+='"';i++;}else quoted=!quoted;}else if(ch===','&&!quoted){line.push(field);field='';}else if((ch==='\n'||ch==='\r')&&!quoted){if(ch==='\r'&&value[i+1]==='\n')i++;line.push(field);field='';if(line.some(v=>v.trim()))lines.push(line);line=[];}else field+=ch;}
 if(quoted)throw Error('Unclosed CSV quote');line.push(field);if(line.some(v=>v.trim()))lines.push(line);return lines;
}
function paise(v){if(!/^\d+(\.\d{1,2})?$/.test(String(v).trim()))throw Error('Enter INR amounts with at most two decimals');return Math.round(Number(v)*100);}
const inventoryCategories=[
 ['Medicine — tablet','tablet'],['Medicine — capsule','capsule'],['Medicine — liquid','liquid'],['Injection','injection'],['IV fluid / glucose','iv'],['Medical kit','kit'],['Dressing / consumable','dressing'],['Surgical supply','surgery'],['Equipment / disposable','equipment'],['Other','other']
];
// Original line drawings on a 24px grid. Only trusted, predefined SVG path data
// is rendered, never category names or server-supplied SVG markup.
const pharmacyIconPaths={
 tablet:['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z','m6 18 12-12'],
 capsule:['M6 18a5 5 0 0 1 0-7l5-5a5 5 0 0 1 7 7l-5 5a5 5 0 0 1-7 0Z','m8.5 8.5 7 7'],
 liquid:['M9 3h6v3H9zM9 6v3L6 12v7a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-7l-3-3V6','M6 14h12','M12 10v1'],
 injection:['m4 20 4-4m-1-3 4 4m-3-3 8-8 4 4-8 8m-2-7 2 2m1-5 2 2m1-5 1-1m-2-2 4 4m-1-1 3-3'],
 iv:['M12 2v3M9 5h6M7 7h10v12H7zM9 19v2h6v-2M9 14h6','M12 9c-2 2-2 4 0 4s2-2 0-4Z'],
 kit:['M3 8h18v12H3zM8 8V5h8v3','M10 11h4v2h2v3h-2v2h-4v-2H8v-3h2z'],
 dressing:['M4 20a3 3 0 0 1 0-4l12-12a3 3 0 1 1 4 4L8 20a3 3 0 0 1-4 0Z','m8 12 4 4m0-8 4 4','m10 12 .01 0m2-2 .01 0m0 4 .01 0m2-2 .01 0'],
 surgery:['m3 19 3 2 9-9-3-3-9 10Z','m12 9 5-6 4 1-2 5-4 3'],
 equipment:['M3 5h18v12H3zM9 21h6m-3-4v4','M5 11h4l2-3 2 6 2-3h4'],
 stethoscope:['M5 3v6a5 5 0 0 0 10 0V3M4 3h2m8 0h2','M10 14v2a4 4 0 0 0 8 0v-1','M18 11a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z'],
 other:['M4 7h16v13H4zM3 4h18v3H3z','M9 13h6m-3-3v6']
};
const iconChoices=[['tablet','Tablet'],['capsule','Capsule'],['liquid','Liquid medicine'],['injection','Injection / syringe'],['iv','IV fluid / glucose'],['kit','Medical kit'],['dressing','Dressing / bandage'],['surgery','Surgical supplies'],['equipment','Medical equipment'],['stethoscope','Stethoscope'],['other','Medical supply / other']];
function normalizedCategory(value){return String(value??'').trim().toLowerCase();}
export function suggestPharmacyIcon(value){
 const label=normalizedCategory(value);
 if(/\bstethoscop|auscultation/.test(label))return 'stethoscope';
 if(/\biv\b|intravenous|glucose|saline|infusion|dextrose/.test(label))return 'iv';
 if(/\bcapsule|\bcaplet|softgel/.test(label))return 'capsule';
 if(/\btablet|\bpill|\bchewable/.test(label))return 'tablet';
 if(/injection|injectable|syringe|needle|ampoule|ampule/.test(label))return 'injection';
 if(/liquid|syrup|suspension|elixir|drops|solution/.test(label))return 'liquid';
 if(/\bkit\b|\bkits\b|first aid|first-aid/.test(label))return 'kit';
 if(/dressings?|bandage|gauze|wound|plaster|consumable/.test(label))return 'dressing';
 if(/surgery|surgical|scalpel|suture|forceps/.test(label))return 'surgery';
 if(/equipment|disposable|device|monitor|instrument/.test(label))return 'equipment';
 return 'other';
}
function pharmacyIcon(key){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('width','24');svg.setAttribute('height','24');
 svg.setAttribute('class','pharmacy-category-icon');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.65');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');
 const safeKey=Object.hasOwn(pharmacyIconPaths,key)?key:'other';svg.setAttribute('data-icon',safeKey);
 for(const d of pharmacyIconPaths[safeKey]){const p=document.createElementNS(ns,'path');p.setAttribute('d',d);svg.append(p);}
 return svg;
}
// Generic stock-category artwork, never a representation of an actual drug, dose or product.
// Tablet: Pill 1.jpg, Pixabay/Pexels, CC0. IV: IV Bags (32518603596).jpg, NIAID, CC BY 2.0. Both resized/cropped.
const categoryPhotos={tablet:'data:image/jpeg;base64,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',iv:'data:image/jpeg;base64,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'};
const illustratedStock={
 tablet:'<rect x="15" y="8" width="32" height="48" rx="5" fill="#dbe5eb" stroke="#879da8"/><g fill="#fff" stroke="#819aa5"><circle cx="24" cy="18" r="6"/><circle cx="38" cy="18" r="6"/><circle cx="24" cy="32" r="6"/><circle cx="38" cy="32" r="6"/><circle cx="24" cy="46" r="6"/><circle cx="38" cy="46" r="6"/></g><g stroke="#b5c6cc"><path d="m20 22 8-8m6 8 8-8m-22 22 8-8m6 8 8-8m-22 22 8-8m6 8 8-8"/></g>',
 capsule:'<g transform="rotate(-35 32 32)"><rect x="11" y="21" width="42" height="22" rx="11" fill="#fff" stroke="#428b85" stroke-width="2"/><path d="M32 22h10a10 10 0 0 1 0 20H32z" fill="#168b80"/><path d="M32 22v20" stroke="#428b85" stroke-width="1.5"/><path d="M17 28h10" stroke="#d3e8e3" stroke-width="3" stroke-linecap="round"/></g>',
 liquid:'<rect x="24" y="6" width="16" height="9" rx="2" fill="#536d79"/><path d="M24 15v5l-7 7v22q0 6 6 6h18q6 0 6-6V27l-7-7v-5" fill="#d9a158" stroke="#9c794a"/><rect x="18" y="31" width="28" height="17" rx="2" fill="#fafdfc"/><path d="M26 39h12m-6-6v12" stroke="#178b7d" stroke-width="2.5"/>',
 injection:'<g transform="rotate(35 32 32)"><rect x="28" y="5" width="8" height="10" rx="1.5" fill="#a9bbc1"/><path d="M22 6h20M20 17h24" stroke="#536d79" stroke-width="2.5" stroke-linecap="round"/><rect x="24" y="17" width="16" height="29" rx="2.5" fill="#dff3f5" stroke="#608c9d" stroke-width="1.6"/><rect x="27" y="30" width="10" height="13" rx="1" fill="#88cbd2"/><path d="M24 23h7m-7 5h5m-5 5h7m-7 5h5" stroke="#608c9d" stroke-width="1.3"/><rect x="29" y="46" width="6" height="5" rx="1" fill="#79b8c6"/><path d="M32 51v9" stroke="#6d7e8c" stroke-width="1.5" stroke-linecap="round"/></g>',
 iv:'<path d="M44 7v49m-8 0h16M27 7h17M24 7v5" stroke="#738b99" stroke-width="2.5" fill="none" stroke-linecap="round"/><rect x="13" y="13" width="23" height="29" rx="5" fill="#e0f2f5" stroke="#7aa8b5" stroke-width="1.7"/><path d="M15 27h19v12H15z" fill="#9bd3db"/><rect x="18" y="21" width="13" height="7" rx="1.5" fill="#fff"/><path d="M24.5 42v12q0 5 5 5h7" stroke="#688e9f" stroke-width="1.7" fill="none" stroke-linecap="round"/>',
 kit:'<rect x="12" y="23" width="40" height="28" rx="6" fill="#f9fdfc" stroke="#729b96" stroke-width="2"/><path d="M24 23v-8h16v8" stroke="#729b96" stroke-width="3" fill="none"/><rect x="28" y="28" width="8" height="18" rx="1" fill="#20897d"/><rect x="23" y="33" width="18" height="8" rx="1" fill="#20897d"/>',
 dressing:'<rect x="12" y="22" width="37" height="29" rx="5" fill="#e5dfd1" stroke="#b5a991" transform="rotate(-7 32 32)"/><rect x="16" y="18" width="34" height="28" rx="4" fill="#fffaf0" stroke="#c0b39e" transform="rotate(-7 32 32)"/><rect x="22" y="23" width="22" height="18" rx="2" fill="#f5e9d6" transform="rotate(-7 32 32)"/><path d="M24 25l17 12m-18-6 12 8m-6-14 14 10m-7-11 7 5" stroke="#d0c2ab" stroke-width="1"/><ellipse cx="44" cy="49" rx="10" ry="6" fill="#ece6d7" stroke="#ad9f8b"/><ellipse cx="44" cy="49" rx="4" ry="2.5" fill="#c5b49b"/>',
 surgery:'<g fill="none" stroke="#6c8996" stroke-width="2.4" stroke-linecap="round"><circle cx="20" cy="47" r="6"/><circle cx="38" cy="47" r="6"/><path d="M24 42 44 11M34 42 20 11M20 11l5 17m19-17L30 28"/></g><path d="M42 44 53 17l3-2-2 10-10 24z" fill="#b7c8cf" stroke="#6c8996" stroke-width="1.4"/>',
 equipment:'<rect x="10" y="13" width="44" height="32" rx="4" fill="#e2eeee" stroke="#71949b" stroke-width="2"/><rect x="14" y="17" width="36" height="24" rx="2" fill="#1d5661"/><path d="M17 30h10l3-9 6 16 4-7h7" stroke="#78e2c3" stroke-width="2.2" fill="none"/><path d="M32 45v9m-9 0h18" stroke="#71949b" stroke-width="2.5" stroke-linecap="round"/>',
 stethoscope:'<path d="M18 11v12a10 10 0 1 0 20 0V11m-10 22v7q0 12 11 12 9 0 9-8" fill="none" stroke="#337c83" stroke-width="3.4" stroke-linecap="round"/><path d="M16 10h4m16 0h4" stroke="#7a949f" stroke-width="4" stroke-linecap="round"/><circle cx="48" cy="38" r="6" fill="#dfe8eb" stroke="#70929c" stroke-width="2"/>',
 other:'<rect x="14" y="17" width="36" height="36" rx="5" fill="#edf4f1" stroke="#7ba39b" stroke-width="2"/><rect x="10" y="12" width="44" height="8" rx="2" fill="#c2dfd7" stroke="#7ba39b"/><path d="M24 34h16m-8-8v16" stroke="#2a8d80" stroke-width="4" stroke-linecap="round"/>'
};
function stockArtwork(key,photo=true){
 const safe=Object.hasOwn(illustratedStock,key)?key:'other';
 const img=el('img',undefined,'pharmacy-stock-artwork');img.width=48;img.height=48;img.alt='';img.loading='lazy';img.decoding='async';img.dataset.art=safe;
 const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="10" fill="#eff7f6"/>'+illustratedStock[safe]+'</svg>';
 img.src=photo&&categoryPhotos[safe]?categoryPhotos[safe]:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
 img.title='Illustrative '+(iconChoices.find(x=>x[0]===safe)?.[1]||'medical supply')+' category image — not the exact product or strength.';
 return img;
}
function stockItemLabel(text,key){const span=el('span',undefined,'pharmacy-icon-label pharmacy-item-label');span.append(stockArtwork(key,true),el('span',String(text??'Other')));return span;}
function iconLabel(text,key){const span=el('span',undefined,'pharmacy-icon-label');span.append(['injection','iv','dressing','surgery'].includes(key)?stockArtwork(key,false):pharmacyIcon(key),el('span',String(text??'Other')));return span;}
function categoryList(saved,batches){
 const rows=new Map(inventoryCategories.map(([name,icon])=>[normalizedCategory(name),{name,icon}]));
 for(const r of saved||[])if(r?.name&&Object.hasOwn(pharmacyIconPaths,r.icon))rows.set(normalizedCategory(r.name),{name:r.name,icon:r.icon});
 for(const b of batches||[])if(b.item_category&&!rows.has(normalizedCategory(b.item_category)))rows.set(normalizedCategory(b.item_category),{name:b.item_category,icon:suggestPharmacyIcon(b.item_category)});
 return [...rows.values()];
}
export async function pharmacyWorkspace(root,h,c,{isCurrent,confirm,reload,prescriptions=[],patients=[],admin=false,navigate=null,selectedInvoiceId=''}){
 const data=await rpc(c,'kpm_pharmacy_inventory',{h,op:'summary',payload:{}});if(!isCurrent())return;
 if(admin&&Array.isArray(data.eligible_prescriptions))prescriptions=data.eligible_prescriptions;
 const p=panel(root,'Pharmacy stock & billing',data.can_manage?'Receive stock, price batches, create pharmacy bills and record actual dispensing.':'Read-only monitoring of stock, patient-linked dispensing, invoices and payments.');
 const s=live(p);
 let saved=[],categoriesReady=false;
 try{saved=await rpc(c,'kpm_pharmacy_categories',{h,op:'list',payload:{}});categoriesReady=true;}
 catch(e){if(isCurrent())s.textContent='Saved categories are unavailable; standard and existing stock categories remain selectable.';}
 if(!isCurrent())return;
 let categories=categoryList(saved,data.batches);
 const iconFor=name=>categories.find(x=>normalizedCategory(x.name)===normalizedCategory(name))?.icon||suggestPharmacyIcon(name);
 const categoryPanel=el('div',undefined,'pharmacy-category-panel');categoryPanel.append(el('h3','Stock categories'));
 const categoryGrid=el('div',undefined,'pharmacy-category-grid');categoryPanel.append(categoryGrid,el('p','Stock item thumbnails illustrate categories only. Tablet photo: Pixabay/Pexels (CC0); IV bags photo: NIAID (CC BY 2.0).','muted pharmacy-art-credit'));p.append(categoryPanel);
 function renderCategoryGrid(){categoryGrid.replaceChildren(...categories.map(x=>iconLabel(x.name,x.icon)));}
 renderCategoryGrid();
 if(data.can_manage){
  let category,categoryPreview,medicine;const updateProductPreview=()=>categoryPreview.replaceChildren(stockItemLabel(medicine?.value.trim()||category.value||'Choose a category',category.value?iconFor(category.value):'other'),el('small','Category illustration only — not the exact medicine or strength.'));const fillCategoryOptions=value=>{options(category,categories.map(x=>[x.name,x.name]));if(value&&categories.some(x=>x.name===value))category.value=value;updateProductPreview();};
  if(categoriesReady){
   const add=form(p,'Add Category'),newName=input(add,'New category name','text',{required:true,maxLength:80}),iconSelect=input(add,'Category icon (optional)','select');
   options(iconSelect,iconChoices,'Automatic — match category name');const preview=el('div',undefined,'pharmacy-category-preview');preview.setAttribute('aria-live','polite');add.append(preview);
   const showSuggestion=()=>{const key=iconSelect.value||suggestPharmacyIcon(newName.value);preview.replaceChildren(iconLabel(newName.value.trim()||'Category preview',key),el('small',iconSelect.value?'Selected icon':'Suggested icon: '+iconChoices.find(x=>x[0]===key)?.[1]));};
   newName.addEventListener('input',showSuggestion);iconSelect.addEventListener('change',showSuggestion);showSuggestion();
   submit(add,'Save category',async()=>{
    const name=newName.value.trim(),icon=iconSelect.value||suggestPharmacyIcon(name);
    if(!name||name.length>80)throw Error('Enter a category name (1–80 characters).');
    if(!await confirm('Add “'+name+'” to this hospital’s pharmacy categories?')||!isCurrent())return;
    const result=await rpc(c,'kpm_pharmacy_categories',{h,op:'add',payload:{name,icon}});
    if(!isCurrent())return;
    saved=[...saved.filter(x=>x.id!==result.id),result];categories=categoryList(saved,data.batches);renderCategoryGrid();fillCategoryOptions(result.name);
    category.dispatchEvent(new Event('input',{bubbles:true}));newName.value='';iconSelect.value='';showSuggestion();
    notifyClinic(result.already_exists?'Existing category selected.':'Category added to this hospital.');
   },s,isCurrent);
  }
  const f=form(p,'Receive stock');let receiveKey=crypto.randomUUID();f.addEventListener('input',()=>{receiveKey=crypto.randomUUID();});
  medicine=input(f,'Medicine or supply name','text',{required:true,maxLength:150});category=input(f,'Category','select',{required:true});categoryPreview=el('div',undefined,'pharmacy-category-preview');f.append(categoryPreview);fillCategoryOptions('');category.addEventListener('change',updateProductPreview);medicine.addEventListener('input',updateProductPreview);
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
  const order=form(p,'Create medicine bill & confirm dispensing');const branches=await invoiceBranchChoices(c,h);if(!isCurrent())return;const invoiceBranch=input(order,'Invoice branch / address','select',{required:true});options(invoiceBranch,branches.options);invoiceBranch.value=branches.defaultValue;if(!prescriptions.some(x=>x.released))order.append(el('p','No released, undispensed prescriptions are available. A qualified doctor must create and release a prescription before adding medicines to a bill.','notice'));
  const patientPick=input(order,'Select patient','select',{required:true}),rx=input(order,'Released prescription medicine','select',{required:true}),stock=input(order,'Matching non-expired priced stock batch','select'),count=input(order,'Quantity actually dispensed (0 if unavailable)','number',{required:true,min:'0',step:'1'}),shortReason=input(order,'Reason if not fully supplied','text',{maxLength:500});
  const selectedBills=new Set();const cart=[];const cartBox=el('div');let key=crypto.randomUUID(),selectedPatient='';
  const patientIds=[...new Set(prescriptions.filter(x=>x.released).map(x=>x.patient_id))];options(patientPick,patientIds.map(id=>{const p=patients.find(x=>x.id===id);return [id,p?p.full_name+' · MRN '+p.mrn:'Patient '+id];}),'Choose a patient to see prescribed medicines');
  const availability=el('p','','muted');order.append(availability,el('p','Confirm actual supply only. Zero leaves the medicine open without a charge; a partial supply is billed once and remaining medication requires prescriber review.','muted'));
  function updateRx(){options(rx,prescriptions.filter(x=>x.released&&!selectedBills.has(x.id)&&selectedPatient&&x.patient_id===selectedPatient).map(x=>[x.id,x.medicine+(x.quantity_prescribed?' · '+x.quantity_prescribed+' prescribed':'')]),'Choose a prescribed medicine');}
  function updateBatch(){const x=prescriptions.find(x=>x.id===rx.value),matching=data.batches.filter(b=>x&&b.medicine.trim().toLowerCase()===x.medicine.trim().toLowerCase()&&b.quantity>0&&b.unit_sale_minor!=null&&b.expiry_date>=new Date().toISOString().slice(0,10));options(stock,matching.map(b=>[b.id,b.batch_no+' · '+b.quantity+' '+b.unit_label+' · '+fmt(b.unit_sale_minor)]),'Select stock batch');count.value=x?(matching.length?x.quantity_prescribed??'':'0'):'';shortReason.value=x&&!matching.length?'No available priced, unexpired matching stock':'';availability.textContent=x?(matching.length?'Available batches: '+matching.length+'. Enter only the quantity supplied.':'No eligible stock batch. Mark quantity 0 and add a reason.'):'Select the patient and medicine.';}
  patientPick.onchange=()=>{if(cart.length){patientPick.value=selectedPatient;return;}selectedPatient=patientPick.value;updateRx();updateBatch();};
  rx.onchange=updateBatch;updateRx();updateBatch();
  let issued=null,submitting=false,attempted=false,counterReady=null;
  const handoff=el('section',undefined,'clinic-ops-form pharmacy-billing-handoff');handoff.hidden=true;const recover=button('Refresh pharmacy stock to verify before starting another sale',()=>{if(isCurrent())reload();});recover.hidden=true;
  function showHandoff(id){
   const no='PHARM-'+id;handoff.replaceChildren(el('h3','Sent to Billing & Payments'),el('strong',no),el('p','Dispensing and stock debit recorded once. This invoice is ready for the authorized billing counter.'));
   handoff.append(button('Move to Billing & Payments',async()=>{if(!isCurrent())return;if(navigate?.('billing',{invoiceId:id})===true)return;try{const counter=await counterReady;if(isCurrent())await counter.openInvoice(id);}catch(e){if(isCurrent())notifyClinic('Invoice created. Search '+no+' in the billing counter.',true);}},true),button('Refresh pharmacy stock / start next sale',()=>{if(isCurrent())reload();}));
   handoff.hidden=false;handoff.scrollIntoView?.({block:'nearest'});
  }
  const invoiceButton=button('Confirm dispensing & send to Billing',async()=>{if(!cart.length||issued||submitting)return;submitting=true;invoiceButton.disabled=true;
   // Lock the cart while confirmation and the idempotent RPC run; on uncertain
   // response retain its exact contents and request key for a safe retry.
   const controls=[...order.querySelectorAll('input,select,button'),...cartBox.querySelectorAll('button')];for(const x of controls)x.disabled=true;
   try{if(!await confirm('Confirm actual dispensing of '+cart.length+' prescription item(s) for this patient? The stock quantities and invoice will be recorded together and sent to Billing.')||!isCurrent())return;
    attempted=true;const result=await rpc(c,'kpm_pharmacy_bill_branch',{h,request_key:key,lines:cart.map(x=>({prescription_id:x.rx.id,batch_id:x.batch?.id??null,quantity:x.quantity,reason:x.reason})),...branches.branch(invoiceBranch.value)});if(!isCurrent())return;
    if(result===null&&cart.every(x=>x.quantity===0)){issued='unavailable';s.textContent='Availability recorded. No medicines supplied, no stock deducted, and no invoice or payment due. Unavailable items remain open for a later authorized supply.';notifyClinic(s.textContent);cart.splice(0);renderCart();handoff.replaceChildren(el('h3','No payment due'),el('p',s.textContent),button('Refresh pharmacy',()=>{if(isCurrent())reload();}));handoff.hidden=false;recover.hidden=true;return;}if(typeof result!=='string'||! /^[0-9a-f-]{36}$/i.test(result))throw Error('Invoice reference unavailable');issued=result;recover.hidden=true;s.textContent='Pharmacy bill issued and stock deducted once. Invoice PHARM-'+result;notifyClinic('Invoice sent to Billing & Payments.');cart.splice(0);renderCart();showHandoff(result);
   }catch(e){s.textContent='Pharmacy sale could not be confirmed: '+e.message+'. Retry this same cart to recover the existing invoice if the operation already succeeded.';recover.hidden=false;notifyClinic(s.textContent,true);}finally{submitting=false;if(isCurrent()&&!issued){if(!attempted)for(const x of controls)x.disabled=false;invoiceButton.disabled=cart.length===0;}}},true);invoiceButton.disabled=true;
  function renderCart(){cartBox.replaceChildren();table(cartBox,['Medicine','Batch','Prescribed','Supplied','Unit price','Total','Availability / reason','Action'],cart.map(x=>[stockItemLabel(x.rx.medicine,iconFor(x.batch?.item_category)),x.batch?.batch_no||'—',x.rx.quantity_prescribed??'—',x.quantity,fmt(x.batch?.unit_sale_minor??0),fmt(x.quantity*(x.batch?.unit_sale_minor??0)),x.reason||'Fully supplied',button('Remove',()=>{if(submitting||issued||attempted)return;cart.splice(cart.indexOf(x),1);selectedBills.delete(x.rx.id);key=crypto.randomUUID();updateRx();updateBatch();renderCart();})]));cartBox.append(el('p','Bill total: '+fmt(cart.reduce((n,x)=>n+x.quantity*(x.batch?.unit_sale_minor??0),0))));invoiceButton.disabled=!!issued||submitting||cart.length===0;patientPick.disabled=!!issued||submitting||attempted||cart.length>0;cartBox.append(invoiceButton);}
  submit(order,'Add medicine / availability to bill',async()=>{if(submitting||issued||attempted)return;const x=prescriptions.find(z=>z.id===rx.value),b=data.batches.find(z=>z.id===stock.value),q=Number(count.value),short=q===0||(x?.quantity_prescribed!=null&&q<x.quantity_prescribed),reason=short?shortReason.value.trim():'';
   if(!x||x.patient_id!==selectedPatient||count.value===''||!Number.isInteger(q)||q<0||q>1000000||(x.quantity_prescribed!=null&&q>x.quantity_prescribed)||(q>0&&(!b||b.medicine.trim().toLowerCase()!==x.medicine.trim().toLowerCase()||b.quantity<q+cart.filter(y=>y.batch?.id===b.id).reduce((n,y)=>n+y.quantity,0))))throw Error('Choose matching stock and actual quantity within prescribed and available amounts.');
   if(short&&reason.length<5)throw Error('Enter a reason if none or only part is supplied. A partially supplied prescription cannot be billed again; ask the doctor about any remaining quantity.');
   if(cart.some(y=>y.rx.id===x.id))throw Error('Prescription already added');cart.push({rx:x,batch:q>0?b:null,quantity:q,reason});selectedBills.add(x.id);key=crypto.randomUUID();updateRx();updateBatch();renderCart();},s,isCurrent);p.append(cartBox,recover,handoff);renderCart();
  counterReady=billingCounter(p,h,c,{isCurrent,confirm,reload,scope:'pharmacy',selectedInvoiceId});await counterReady;
 }
 const inv=panel(root,'Stock inventory','Current batches with quantities, costs, prices, expiry and low-stock indicators.');
 table(inv,['Category','Item','Batch','Expiry','On hand','Unit cost','Unit sale','Stock signal'],data.batches.map(b=>[iconLabel(b.item_category||'Other',iconFor(b.item_category)),stockItemLabel(b.medicine,iconFor(b.item_category)),b.batch_no,b.expiry_date,b.quantity+' '+b.unit_label,b.unit_cost_minor==null?'Not set':fmt(b.unit_cost_minor),b.unit_sale_minor==null?'Not set':fmt(b.unit_sale_minor),b.expiry_date<new Date().toISOString().slice(0,10)?'Expired':b.quantity<=b.reorder_level?'Low stock':'In stock']));
 const hist=panel(root,'Stock movement history','Latest 500 movements, including recorded receipts, baseline balances, confirmed sales, quantity corrections and price changes. Opening balances are snapshots, not reconstructed receipts.');
 table(hist,['Date','Action','Item / batch','Before','Change','After','Unit cost','Unit sale','Patient','Invoice','Staff','Details'],data.movements.map(m=>[dt(m.at),m.event,stockItemLabel(m.medicine+' / '+m.batch,iconFor(data.batches.find(b=>b.medicine===m.medicine&&b.batch_no===m.batch)?.item_category)),m.before,m.delta,m.after,m.cost==null?'—':fmt(m.cost),m.price==null?'—':fmt(m.price),m.patient||'—',m.invoice||'—',m.actor,m.details||'—']));
 if(data.availability_history?.length){const shortages=panel(root,'Unavailable and partially supplied medicines','An unavailable quantity creates no charge or stock deduction. A partly supplied prescription needs prescriber review before any further supply.');table(shortages,['Date','Patient','Medicine','Prescribed','Supplied','Reason','Invoice'],data.availability_history.map(x=>[dt(x.recorded_at),x.patient,x.medicine,x.prescribed??'—',x.dispensed,x.reason,x.invoice_no||'No invoice']));}
 const bills=panel(root,'Pharmacy invoices & payment history','Amounts received are manually verified; outstanding is total less confirmed payments.');
 table(bills,['Invoice','Patient','Date','Billed','Received','Outstanding'],data.bills.map(b=>[b.number,b.patient,dt(b.date),fmt(b.total),fmt(b.paid),fmt(Number(b.total)-Number(b.paid))]));
 const receipts=panel(root,'Verified pharmacy receipts','Cash and UPI payments recorded against pharmacy bills.');table(receipts,['Invoice','Patient','Method','Amount received','Reference','Date'],(data.payment_history||[]).map(x=>[x.invoice,x.patient,x.method.toUpperCase(),fmt(x.amount),x.reference||'—',dt(x.at)]));
 if(data.legacy_dispensing?.length){const old=panel(root,'Earlier dispensing','Dispensing recorded before the linked billing workflow. No unstated historic invoice amounts are invented.');table(old,['Item','Batch','Quantity','Patient','Date'],data.legacy_dispensing.map(x=>[stockItemLabel(x.medicine,iconFor(data.batches.find(b=>b.medicine===x.medicine&&b.batch_no===x.batch)?.item_category)),x.batch,x.qty,x.patient,dt(x.at)]));}
}
export async function revenueDashboard(root,h,c,isCurrent){
 const d=await rpc(c,'kpm_hospital_dashboard_metrics',{h});if(!isCurrent())return;
 root.replaceChildren();const metric=el('div',undefined,'metrics clinic-revenue-metrics');
 for(const [label,value] of [['Cash today',fmt(d.cash_today)],['UPI today',fmt(d.upi_today)],['All confirmed receipts',fmt(d.total_received)],['Outstanding invoices',fmt(d.outstanding)],['In-stock batches',d.stock_batches],['Low-stock batches',d.low_stock],['Expired batches',d.expired_batches],['Known stock cost',fmt(d.stock_cost_known)],['Known stock sale value',fmt(d.stock_sale_known)],['Pharmacy billed',fmt(d.pharmacy_billed)]].filter(([label])=>!['In-stock batches','Low-stock batches','Expired batches','Known stock cost','Known stock sale value'].includes(label)||d.stock_batches!==undefined)){const card=el('article');card.append(el('span',label),el('strong',String(value)));metric.append(card);}root.append(metric);
 if(d.unpriced_batches)root.append(el('p',d.unpriced_batches+' stock batches have missing prices; stock valuations are partial.','muted'));
 const sec=el('section',undefined,'panel');sec.append(el('h3','Service-wise billing and confirmed payments'),el('p','All-time totals, with today’s Cash and UPI separately. Historical unclassified invoices remain General.'));const grid=el('div',undefined,'clinic-service-grid');for(const x of d.service_totals){const card=el('article',undefined,'clinic-service-card'),dl=el('dl');card.append(el('h3',serviceLabels[x.category]||x.category));for(const [label,value] of [['Cash today',x.cash_today],['UPI today',x.upi_today],['Total billed',x.billed],['Outstanding',x.outstanding]]){dl.append(el('dt',label),el('dd',fmt(value)));}card.append(dl);grid.append(card);}sec.append(grid);
 table(sec,['Service','Total billed','Cash today','UPI today','Cash received','UPI received','Other payments','Outstanding'],d.service_totals.map(x=>[serviceLabels[x.category]||x.category,fmt(x.billed),fmt(x.cash_today),fmt(x.upi_today),fmt(x.cash),fmt(x.upi),fmt(x.other),fmt(x.outstanding)]));root.append(sec);
}

// Explicitly selected, documented physiotherapy care. No package credit or automatic charges.
export async function physioBilling(root,h,c,{isCurrent,confirm,reload,canIssue,onIssued=null}){
 const p=panel(root,'Physiotherapy session & course billing','Choose a saved completed session or one agreed treatment-course package. Enter the actual approved fee and verify the care has not already been billed manually. Clinical visit counts are not a prepaid-credit ledger.');
 const status=live(p,'Loading saved treatment courses…');let courses;
 try{courses=await rpc(c,'kpm_physio_billing',{h,op:'list',payload:{}});}catch(e){if(isCurrent())status.textContent='Physiotherapy billing unavailable: '+e.message;return;}
 if(!isCurrent())return;
 if(!Array.isArray(courses)||!courses.length){status.textContent='No saved physiotherapy courses available. Create the actual care course in Treatment courses first.';return;}
 status.textContent=courses.length+' recent saved courses (up to 100).';
 const f=form(p,'Select treatment course'),course=input(f,'Patient / treatment course','select',{required:true});options(course,courses.map(x=>[x.id,x.patient+' · MRN '+x.mrn+' · Started '+x.started_on+' · '+x.completed_count+'/'+x.planned_visits+' sessions']));
 const details=el('div');f.append(details);
 let chosen=null,mode=null,amount=null,branch=null,attest=null,issue=null,branches=null,busy=false;
 function render(){
  chosen=courses.find(x=>x.id===course.value);mode=amount=branch=attest=issue=null;details.replaceChildren();if(!chosen)return;
  details.append(el('p',chosen.patient+' · MRN '+chosen.mrn+' · '+chosen.completed_count+' documented sessions of '+chosen.planned_visits+' planned · '+(chosen.status==='active'?'Active':'Closed')));
  if(chosen.package_invoice){details.append(el('p','Course package invoice already issued: '+chosen.package_invoice.invoice_no+'. Find this invoice in Billing & Payments. Individual invoices are blocked for this course.','notice'));}
  table(details,['Completed session date','Billing reference'],chosen.sessions.map(x=>[x.session_date,x.invoice_no||(chosen.package_invoice?'Course package selected (not a redemption record)':'Not linked to an invoice')]));
  if(chosen.prior_report_invoice){details.append(el('p','Previous report invoice: '+chosen.prior_report_invoice.invoice_no+'. Review this invoice with Billing; additional course charges are blocked.','notice'));return;}
  if(!canIssue||chosen.package_invoice)return;
  const choices=[];
  if(chosen.status==='active'&&!chosen.sessions.some(x=>x.invoice_id))choices.push(['package','Course package · '+chosen.planned_visits+' planned sessions (one agreed total fee)']);
  for(const x of chosen.sessions)if(!x.invoice_id)choices.push(['session|'+x.id,'Completed session · '+x.session_date]);
  if(!choices.length){details.append(el('p','No eligible unbilled session or package. Review the existing invoice references above.','muted'));return;}
  mode=input(details,'Bill this service','select',{required:true});options(mode,choices);
  amount=input(details,'Actual approved total fee (₹)','number',{required:true,min:'0.01',max:'1000000',step:'0.01'});
  branch=input(details,'Invoice branch / address','select',{required:true});options(branch,branches.options);branch.value=branches.defaultValue;
  attest=input(details,'I verified the agreed fee and checked that this care has not been charged elsewhere','checkbox',{required:true});
  issue=el('button','Issue physiotherapy invoice','primary');issue.type='submit';details.append(issue,el('p','This creates an unpaid itemized invoice only. Cash/UPI collection, receipt verification and invoice PDF are handled in Billing & Payments. A package invoice does not prove that visits were completed, redeemed or prepaid.','muted'));
 }
 if(canIssue){try{branches=await invoiceBranchChoices(c,h);}catch(e){if(isCurrent())status.textContent='Unable to load invoice addresses: '+e.message;return;}if(!isCurrent())return;}
 course.addEventListener('change',render);
 f.onsubmit=async e=>{
  e.preventDefault();if(!canIssue||!chosen||!mode||!issue||issue.disabled||busy||!isCurrent()||!f.reportValidity()||!attest.checked||!mode.value)return;
  const row=chosen,selected=mode.value,selectedBranch=branch.value,[kind,session_id]=selected.split('|'),fee=paise(amount.value),b=branches.branch(selectedBranch);
  if(!Number.isSafeInteger(fee)||fee<1||fee>100000000){status.textContent='Enter an approved fee between ₹0.01 and ₹10,00,000.';return;}
  if(!await confirm('Issue the actual '+(kind==='package'?'course package':'completed session')+' invoice for '+row.patient+' at '+fmt(fee)+'? No payment will be recorded. Verify it has not already been billed elsewhere.')||!isCurrent()||chosen!==row||mode.value!==selected||branch.value!==selectedBranch||paise(amount.value)!==fee||!attest.checked)return;
  busy=true;issue.disabled=true;course.disabled=true;
  try{const result=await rpc(c,'kpm_physio_billing',{h,op:'issue',payload:{kind,course_id:row.id,session_id:session_id||null,amount_minor:fee,confirmed:true},...b});
   if(isCurrent()){status.textContent=(result.already_issued?'Existing invoice confirmed: ':'Issued invoice: ')+result.invoice_no+'. Find it in Billing & Payments. No payment recorded.';notifyClinic(status.textContent);if(onIssued&&result.invoice_id)await onIssued(result.invoice_id,row);else await reload();}}
  catch(err){if(isCurrent())status.textContent='Invoice issuance unconfirmed: '+err.message+'. Refresh and check the saved invoice reference before retrying.';}
  finally{busy=false;if(isCurrent()){issue.disabled=false;course.disabled=false;}}
 };
}
export async function billingServiceCharges(root,h,c,{isCurrent,confirm,reload,canIssue,physio=false}){
 if(physio)await physioBilling(root,h,c,{isCurrent,confirm,reload,canIssue});if(!isCurrent())return;
 const p=panel(root,'Automatically detected service charges','New consultations, verified laboratory orders and released standalone reports appear here for billing. Historical records are not automatically re-billed. Linked visit or lab reports do not create duplicate charges. Enter the actual approved service fee; no price is invented.');
 const rows=await rpc(c,'kpm_clinical_charges',{h,op:'list',payload:{}});if(!isCurrent())return;
 table(p,['Service','Patient / MRN','Description','Date'],rows.map(x=>[serviceLabels[x.source_type],x.patient+' / '+x.mrn,x.label,dt(x.service_at)]));
 if(!canIssue||!rows.length)return;
 const branches=await invoiceBranchChoices(c,h);if(!isCurrent())return;const f=form(p,'Issue categorized service invoice'),sel=input(f,'Service ready for billing','select',{required:true});options(sel,rows.map(x=>[x.source_type+'|'+x.source_id,serviceLabels[x.source_type]+' · '+x.patient+' · '+x.label]));
 const amount=input(f,'Approved charge (₹)','number',{required:true,min:'0.01',step:'0.01'}),s=live(p);
 const invoiceBranch=input(f,'Invoice branch / address','select',{required:true});options(invoiceBranch,branches.options);invoiceBranch.value=branches.defaultValue;
 submit(f,'Issue service invoice',async()=>{const [source_type,source_id]=sel.value.split('|');if(!await confirm('Issue this service invoice for the approved charge of ₹'+amount.value+'? This service can be billed only once.')||!isCurrent())return;await rpc(c,'kpm_clinical_charges_branch',{h,payload:{source_type,source_id,amount_minor:paise(amount.value)},...branches.branch(invoiceBranch.value)});if(isCurrent()){notifyClinic('Change saved successfully.');reload();}},s,isCurrent);
}

// Dedicated, assigned-physiotherapy-only service handoff.
export async function physioBillingHandoffCharges(root,h,c,{isCurrent,confirm,reload,canIssue,physio=false,focusPatient=null,encounterId='',onIssued=null}){
 if(physio)await physioBilling(root,h,c,{isCurrent,confirm,reload,canIssue,onIssued});if(!isCurrent())return;
 const handoff=!!encounterId,p=panel(root,handoff?'Consultation ready for billing':'Automatically detected service charges',handoff?'Review the selected recorded consultation. Enter its actual agreed charge; no report fee or treatment price is invented.':'New consultations, verified laboratory orders and released standalone reports appear here for billing. Historical records are not automatically re-billed. Linked visit or lab reports do not create duplicate charges. Enter the actual approved service fee; no price is invented.');
 if(handoff)p.classList.add('design-billing-handoff');
 const candidates=await rpc(c,'kpm_clinical_charges',{h,op:'list',payload:{}});if(!isCurrent())return;
 // The source RPC intentionally exposes only MRN and name (not patient ID).
 // Match both the authorized MRN and the exact encounter ID. Never silently
 // switch to another unbilled visit if this one is no longer eligible.
 const rows=handoff?(focusPatient&&focusPatient.mrn?candidates.filter(x=>x.source_type==='consultation'&&x.source_id===encounterId&&x.mrn===focusPatient.mrn):[]):candidates;
 if(handoff&&!rows.length)p.append(el('p','No unbilled charge is available for this selected consultation. It may already have an invoice. Review the selected patient’s existing bills before making any new charge.','notice'));
 if(handoff&&rows.length&&!canIssue)p.append(el('p','Only authorized Billing staff may issue this service invoice.','notice'));
 table(p,['Service','Patient / MRN','Description','Date'],rows.map(x=>[serviceLabels[x.source_type],x.patient+' / '+x.mrn,x.label,dt(x.service_at)]));
 if(!canIssue||!rows.length)return;
 const branches=await invoiceBranchChoices(c,h);if(!isCurrent())return;const f=form(p,'Issue categorized service invoice'),sel=input(f,'Service ready for billing','select',{required:true});options(sel,rows.map(x=>[x.source_type+'|'+x.source_id,serviceLabels[x.source_type]+' · '+x.patient+' · '+x.label]));
 if(handoff)sel.value=rows[0].source_type+'|'+rows[0].source_id;
 const amount=input(f,'Approved charge (₹)','number',{required:true,min:'0.01',max:'1000000',step:'0.01'}),s=live(p);
 if(handoff)f.append(el('p','The consultation record does not store a clinician-entered price. Use the agreed clinic fee or a documented fee supplied by the doctor; existing issued charges are in the counter below.','muted'));
 const invoiceBranch=input(f,'Invoice branch / address','select',{required:true});options(invoiceBranch,branches.options);invoiceBranch.value=branches.defaultValue;
 submit(f,'Issue service invoice',async()=>{
  const service=sel.value,row=rows.find(x=>x.source_type+'|'+x.source_id===service),branch=invoiceBranch.value,value=paise(amount.value);
  if(!row||value<1||value>100000000)throw Error('Choose one eligible service and enter an approved fee');
  if(!await confirm('Issue this service invoice for '+row.patient+' · MRN '+row.mrn+' at '+fmt(value)+'? This service can be billed only once. No payment recorded.')||!isCurrent()||sel.value!==service||invoiceBranch.value!==branch||paise(amount.value)!==value)return;
  const result=await rpc(c,'kpm_clinical_charges_branch',{h,payload:{source_type:row.source_type,source_id:row.source_id,amount_minor:value},...branches.branch(branch)});
  if(!result?.invoice_id)throw Error('Invoice issuance unconfirmed. Check the existing invoice before retrying.');
  if(isCurrent()){notifyClinic('Invoice issued. No payment recorded.');if(onIssued)await onIssued(result.invoice_id,row);else reload();}
 },s,isCurrent);
}
