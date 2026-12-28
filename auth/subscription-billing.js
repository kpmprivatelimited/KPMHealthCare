import {assembleInvoicePdf} from './clinic-operations.js?v=physio-pro2';
import {resolveHospitalTheme,fetchHospitalTheme} from './hospital-theme.js?v=physio-theme2';

const money=n=>{if(n==null)throw Error('Subscription amount not recorded');const v=Number(n);if(!Number.isSafeInteger(v)||v<0)throw Error('Subscription amount could not be verified');return 'INR '+(v/100).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});};
const title=k=>({basic:'Basic',premium:'Premium',enterprise:'Enterprise',custom:'Custom'})[k]||'Not assigned';
const period=k=>({monthly:'Monthly',quarterly:'Quarterly','half-yearly':'Half-yearly',yearly:'Yearly'})[k]||'Not recorded';
const date=v=>/^\d{4}-\d\d-\d\d$/.test(String(v||''))?new Date(v+'T00:00:00Z').toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric',timeZone:'Asia/Kolkata'}):'Not recorded';
const stamp=v=>v&&Number.isFinite(new Date(v).getTime())?new Date(v).toLocaleString('en-IN',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'})+' IST':'Not recorded';
const count=n=>{const v=Number(n);if(n==null||!Number.isSafeInteger(v)||v<0)throw Error('Subscription seat count could not be verified');return v;};
const seats=(v,recorded=true)=>!recorded?'Not recorded at assignment':v==null?'Unlimited':String(count(v));
const clean=v=>String(v??'Not recorded').replace(/[\u0000-\u001f\u007f]/g,' ');

// Local A4 page render. Amounts shown as verified term invoice and current recurring
// statement separately; no fabricated receipt, tax detail, or add-on payment amount.
export function subscriptionBillingPdf(data,{withPages=false,theme}={}){
 const palette=resolveHospitalTheme(theme);
 const current=data?.current,invoice=data?.invoice,addons=Array.isArray(data?.addons)?data.addons:[];
 if(!current||!data.hospital)throw Error('No verified subscription assignment');
 const base=count(current.base_monthly_minor),extra=count(current.extra_user_minor),qty=count(current.additional_users),months=count(current.months);
 if(!months||base+extra*qty!==count(current.recurring_monthly_minor)||(base+extra*qty)*months!==count(current.recurring_term_minor))throw Error('Subscription totals could not be verified');
 if(invoice){if(!invoice.confirmed_at||!count(invoice.months)||(count(invoice.base_monthly_minor)+count(invoice.extra_user_minor)*count(invoice.additional_users))*count(invoice.months)!==count(invoice.term_amount_minor))throw Error('Invoice amount could not be verified');}
 const W=1240,H=1754,M=88,images=[],pages=[];let canvas,ctx,y,page=0;
 const wrap=(value,w)=>{const rows=[];let line='';for(const word of clean(value).split(/\s+/)){const next=line?line+' '+word:word;if(ctx.measureText(next).width<=w){line=next;continue;}if(line){rows.push(line);line='';}for(const ch of Array.from(word)){if(line&&ctx.measureText(line+ch).width>w){rows.push(line);line='';}line+=ch;}}if(line||!rows.length)rows.push(line);return rows;};
 function finish(){if(!canvas)return;ctx.strokeStyle=palette.line;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(M,H-108);ctx.lineTo(W-M,H-108);ctx.stroke();ctx.fillStyle=palette.muted;ctx.font='24px sans-serif';ctx.fillText('KPM Health Care  •  Subscription billing  •  Page '+page,M,H-65);const image=canvas.toDataURL('image/jpeg',0.9);if(!image.startsWith('data:image/jpeg;base64,'))throw Error('Local PDF image encoding unavailable');images.push({width:W,height:H,bytes:Uint8Array.from(atob(image.split(',')[1]),c=>c.charCodeAt(0))});pages.push(image);canvas.width=canvas.height=1;}
 function newPage(){finish();if(images.length>=100)throw Error('Subscription record too long');canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;ctx=canvas.getContext('2d');if(!ctx)throw Error('PDF drawing unavailable');page++;ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);ctx.fillStyle=palette.accent;ctx.fillRect(M+23,61,24,70);ctx.fillRect(M,84,70,24);ctx.fillStyle=palette.navy;ctx.font='bold 50px sans-serif';ctx.fillText('KPM Health Care',M+94,93);ctx.fillStyle=palette.muted;ctx.font='24px sans-serif';ctx.fillText('SUBSCRIPTION BILLING',M+94,132);ctx.strokeStyle=palette.accent;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(M,156);ctx.lineTo(W-M,156);ctx.stroke();y=220;}
 function line(value,{size=29,bold=false,color=palette.ink,gap=10}={}){const style=()=>{ctx.font=(bold?'bold ':'')+size+'px sans-serif';ctx.fillStyle=color;};style();for(const part of wrap(value,W-2*M)){if(y+size+gap>H-155){newPage();style();}ctx.fillText(part,M,y);y+=size+gap;}}
 function section(value){if(y>H-260)newPage();y+=18;ctx.fillStyle=palette.pale;ctx.fillRect(M,y-33,W-2*M,48);line(value,{size:29,bold:true,color:palette.navy,gap:22});}
 const field=(name,value)=>line(name+'  |  '+value,{size:28});
 newPage();
 line(invoice?'SUBSCRIPTION INVOICE':'SUBSCRIPTION STATEMENT',{size:51,bold:true,color:palette.navy,gap:20});line('Billed to: '+data.hospital,{size:38,bold:true});
 line('Document generated: '+stamp(new Date()),{size:24,color:palette.muted});
 if(invoice){
  section('PAYMENT-VERIFIED SUBSCRIPTION TERM');
  field('Plan and billing',title(invoice.plan_key)+' · '+period(invoice.period));
  field('Term',date(invoice.starts_on)+' – '+date(invoice.expires_on)+' (inclusive)');
  field('Assignment revision',count(invoice.revision));field('Payment verification',stamp(invoice.confirmed_at));
  field('Included staff users',seats(invoice.included_users,invoice.included_users_recorded));
  field('Base subscription',money(invoice.base_monthly_minor)+' / month × '+count(invoice.months)+' month(s)');
  if(count(invoice.additional_users)>0)field('Additional users at assignment',count(invoice.additional_users)+' × '+money(invoice.extra_user_minor)+' / month × '+count(invoice.months)+' month(s)');
  line('Term invoice amount: '+money(invoice.term_amount_minor),{size:37,bold:true,color:palette.navy,gap:15});
  line('Payment confirmed manually by KPM Super Admin for this term. This document is not a bank receipt or tax invoice.',{size:25,color:palette.muted});
 }else{section('PAYMENT VERIFICATION');line(current.confirmed_at?'A payment confirmation is recorded on '+stamp(current.confirmed_at)+', but the original verified invoice amount cannot be established from available records.':'No subscription payment confirmation recorded.',{size:28});line('This is a current subscription statement, not a paid receipt.',{size:25,color:palette.muted});}
 section('CURRENT RECURRING SUBSCRIPTION');
 field('Plan and term',title(current.plan_key)+' · '+period(current.period));field('Term',date(current.starts_on)+' – '+date(current.expires_on)+' (inclusive)');field('Included staff users',seats(current.included_users));field('Additional users',qty);field('Base monthly amount',money(base));if(current.included_users!=null)field('Additional user unit rate',money(extra)+' / month');
 field('Current recurring monthly amount',money(current.recurring_monthly_minor));line('Full-term recurring equivalent: '+money(current.recurring_term_minor),{bold:true});line('Recurring equivalent is a pricing statement; it is not proof of the amount paid for this term.',{size:25,color:palette.muted});
 if(addons.length){section('CONFIRMED MID-TERM LICENSE ADDITIONS');for(const a of addons){const n=count(a.quantity),unit=count(a.unit_minor);line(stamp(a.recorded_at)+'  •  '+n+' additional user(s)',{bold:true});line('Monthly recurring increase: '+money(n*unit)+' ('+money(unit)+' per user). Payment verification recorded; actual amount collected is not recorded.',{size:27});}if(count(data.addon_count)>addons.length)line('Showing latest '+addons.length+' of '+count(data.addon_count)+' confirmed add-on entries.',{size:25});}
 line('No GST, tax registration, payment method or receipt identifier is asserted by this document.',{size:24,color:palette.muted,gap:15});line('Private subscription record. Share only with authorized hospital representatives.',{size:24,color:palette.muted});
 finish();const blob=assembleInvoicePdf(images);return withPages?{blob,pages}:blob;
}

const el=(tag,value,cls)=>{const d=document.createElement(tag);if(value!==undefined)d.textContent=value;if(cls)d.className=cls;return d;};
const button=(label,action)=>{const b=el('button',label,'secondary');b.type='button';b.onclick=action;return b;};
const shareFallback='File sharing is unavailable here. Download the PDF and attach it manually to an authorized recipient.';
export async function shareSubscriptionPdf(blob,{filename,title,isCurrent,nav=globalThis.navigator,fileCtor=globalThis.File}){
 if(!isCurrent())return null;
 let file;
 try{if(typeof fileCtor!=='function'||typeof nav?.share!=='function'||typeof nav?.canShare!=='function')return shareFallback;file=new fileCtor([blob],filename,{type:'application/pdf'});if(!nav.canShare({files:[file]}))return shareFallback;}catch{return shareFallback;}
 if(!isCurrent())return null;
 // Invoke the device's native share sheet from the original button click.
 // The administrator selects the app and recipient; KPM does not send it.
 try{await nav.share({files:[file],title});return isCurrent()?'Share sheet closed. KPM does not verify delivery.':null;}catch(e){return isCurrent()?(e?.name==='AbortError'?'Sharing canceled.':shareFallback):null;}
}
export async function renderSubscriptionBilling(root,client,h,{isCurrent,expectedRevision}){
 const card=el('section',undefined,'plan-request-row'),status=el('p','Loading subscription billing…','notice');status.setAttribute('role','status');card.append(el('h3','Subscription Billing'),status);root.append(card);
 const valid=()=>isCurrent()&&card.isConnected;
 try{
  const [{data,error},theme]=await Promise.all([client.rpc('kpm_subscription_billing',{h}),fetchHospitalTheme(client,h)]);if(!valid())return;if(error)throw Error('Billing records are unavailable. Refresh and try again.');
  if(!data?.current){status.textContent='No subscription billing record has been issued.';return;}
  if(expectedRevision!=null&&String(data.current.revision)!==String(expectedRevision))throw Error('Subscription changed. Refresh to view the latest billing record.');
  status.textContent=data.invoice?'Payment-verified subscription invoice is available.':'Current subscription statement is available; original invoice payment details cannot be verified.';
  card.append(el('p','Separate from patient invoices. Current recurring price: '+money(data.current.recurring_monthly_minor)+' / month.','muted'));
  const preview=el('div',undefined,'invoice-preview');preview.hidden=true;const actions=el('div',undefined,'account-actions');let prepared=null,printing=false,sharing=false;
  const prepare=()=>{if(!valid())throw Error('Subscription view changed');return prepared||(prepared=subscriptionBillingPdf(data,{withPages:true,theme}));};
  const pageNodes=p=>p.pages.map((src,i)=>{const im=el('img');im.src=src;im.alt='Subscription invoice page '+(i+1);im.style.cssText='display:block;width:100%;max-width:840px;height:auto;margin:0 auto 1rem';return im;});
  const run=fn=>{try{if(valid())fn(prepare());}catch(e){if(valid())status.textContent=e.message;}};
  const view=button('View PDF',()=>run(p=>{preview.hidden=!preview.hidden;preview.replaceChildren(...(preview.hidden?[]:pageNodes(p)));view.textContent=preview.hidden?'View PDF':'Close PDF view';view.setAttribute('aria-expanded',String(!preview.hidden));}));view.setAttribute('aria-expanded','false');
  const download=button('Download PDF',()=>run(p=>{const u=URL.createObjectURL(p.blob),a=el('a');a.href=u;a.download=data.invoice?'KPM-subscription-invoice.pdf':'KPM-subscription-statement.pdf';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);}));
  const print=button('Print PDF',()=>run(async p=>{if(printing)return;printing=true;print.disabled=true;const doc=el('section',undefined,'invoice-print-document');doc.setAttribute('aria-hidden','true');const nodes=pageNodes(p);for(const im of nodes)im.removeAttribute('style');doc.append(...nodes);let observer,timer;
   const cleanup=()=>{clearTimeout(timer);observer?.disconnect();window.removeEventListener('afterprint',cleanup);window.removeEventListener('beforeprint',check);doc.remove();printing=false;print.disabled=false;};const check=()=>{if(!valid())cleanup();};
   try{document.body.append(doc);window.addEventListener('afterprint',cleanup);window.addEventListener('beforeprint',check);if(typeof MutationObserver==='function'){observer=new MutationObserver(check);observer.observe(document.body,{childList:true,subtree:true});}await Promise.all(nodes.map(im=>im.decode?im.decode():new Promise((resolve,reject)=>{if(im.complete&&im.naturalWidth)resolve();else{im.onload=resolve;im.onerror=reject;}})));if(!valid()||!doc.isConnected){cleanup();return;}timer=setTimeout(cleanup,30*60*1000);window.print();}catch(e){cleanup();if(valid())status.textContent='Unable to print here. Download the PDF and print it from your PDF viewer.';}
  }));
  const shareStatus=el('p','Share this private document only with authorized hospital representatives.','muted');shareStatus.setAttribute('role','status');
  const share=button('Share PDF',()=>run(async p=>{if(sharing||!valid())return;sharing=true;share.disabled=true;try{const result=await shareSubscriptionPdf(p.blob,{filename:data.invoice?'KPM-subscription-invoice.pdf':'KPM-subscription-statement.pdf',title:data.invoice?'KPM subscription invoice':'KPM subscription statement',isCurrent:valid});if(valid()&&result)shareStatus.textContent=result;}finally{sharing=false;if(valid())share.disabled=false;}}));
  actions.append(view,download,print,share);card.append(actions,shareStatus,preview);
 }catch(e){if(valid())status.textContent=e.message;}
}
