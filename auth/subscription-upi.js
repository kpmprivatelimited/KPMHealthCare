import {upiQrDataUrl} from './upi-qr.js?v=dynamic-upi1';
const el=(tag,value,cls)=>{const d=document.createElement(tag);if(value!==undefined)d.textContent=value;if(cls)d.className=cls;return d;};
const button=(title,onClick,primary=false)=>{const b=el('button',title,primary?'primary':'secondary');b.type='button';b.onclick=onClick;return b;};
const money=n=>{if(n==null||!Number.isSafeInteger(Number(n))||Number(n)<0)throw Error('Invalid subscription amount');return '₹'+(Number(n)/100).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});};
const termNames={monthly:'Monthly',quarterly:'Quarterly','half-yearly':'Half-yearly',yearly:'Yearly'};
const planNames={basic:'Basic',premium:'Premium',enterprise:'Enterprise',custom:'Custom'};
export function exactMinor(value){
 const s=String(value??'').trim();if(!/^\d+(?:\.\d{1,2})?$/.test(s))throw Error('Enter the actual bank receipt amount in INR');
 const [base,pence='']=s.split('.');const n=Number(base)*100+Number(pence.padEnd(2,'0'));if(!Number.isSafeInteger(n)||n<0)throw Error('Invalid received amount');return n;
}
export function checkedSubscriptionQuote(request){
 const q=request?.quote,t=q?.terms,n=Number(q?.amount_minor);
 if(!request?.qr_managed||request.status!=='pending'||!q||!t||q.currency!=='INR'||q.amount_minor==null||!Number.isSafeInteger(n)||n<0||!['basic','premium','enterprise','custom'].includes(request.target_plan)||request.target_plan!==t.plan_key||!termNames[request.requested_period]||Number(t.months)!==({monthly:1,quarterly:3,'half-yearly':6,yearly:12})[request.requested_period]||!Array.isArray(t.modules)||!['base_monthly_minor','extra_user_minor','additional_users'].every(k=>t[k]!=null&&Number.isSafeInteger(Number(t[k]))&&Number(t[k])>=0)||(Number(t.base_monthly_minor)+Number(t.extra_user_minor)*Number(t.additional_users))*Number(t.months)!==n||String(q.reference)!==String(request.id??'').replaceAll('-','')||!/^[a-f0-9]{32}$/i.test(String(q.reference)))throw Error('Subscription quote unavailable or inconsistent. Refresh and contact KPM Super Admin before paying.');
 return {q,t,n};
}
export function renderSubscriptionQuote(parent,request,{forSuper=false}={}){
 const card=el('section',undefined,'plan-request-row');card.append(el('h3','KPM subscription payment'));parent.append(card);
 if(!request?.qr_managed){card.append(el('p','This older request has no QR quote. Review with KPM Super Admin.','notice'));return null;}
 try{
  const {q,t,n}=checkedSubscriptionQuote(request);card.append(el('strong',money(n)+' · '+(planNames[request.target_plan]||request.target_plan)+' · '+termNames[request.requested_period]),el('p','Request reference: '+q.reference,'muted'),el('p','New full subscription term starts after verified approval. This is not a patient bill.'),el('p','Base '+money(t.base_monthly_minor)+' per month × '+t.months+' month(s). '+t.additional_users+' additional paid user(s) at '+money(t.extra_user_minor)+' per user/month.'),el('p','Staff licenses: '+(t.included_users===null?'Unlimited':Number(t.included_users)+Number(t.additional_users))+' · Included modules: '+t.modules.join(', '),'muted'));
  if(request.stale){card.append(el('p','The subscription changed after this request. Do not pay; contact KPM Super Admin for reconciliation.','notice'));return null;}
  if(n===0){card.append(el('p','Zero-charge offer. No payment or QR is required. Super Admin must still approve.','notice'));return {q,t,n};}
  if(q.ready!==true||!q.upi_id||!q.payee_name){card.append(el('p','Awaiting KPM verified receiving account setup. Do not pay yet. Refresh this page after KPM configures the account.','notice'));return null;}
  const im=el('img');im.src=upiQrDataUrl(q);im.alt='Exact amount QR for KPM subscription';im.width=320;im.height=320;const qrBox=el('div',undefined,'clinic-payment-qr');qrBox.append(im,el('p','Verified receiving account: '+q.payee_name+' · '+q.upi_id));card.append(qrBox);
  card.append(el('p',forSuper?'The requesting hospital sees this same QR. Verify the actual bank credit, amount and UPI reference before approval.':'Scan and verify the bank-displayed recipient and exact amount. Make one exact payment only. If your bank app cannot accept the full amount, contact KPM first. Do not pay twice. Retain the bank UPI receipt and share the transaction reference securely with KPM Super Admin. Your plan does not change until KPM verifies receipt.','notice'));
  return {q,t,n};
 }catch(e){card.append(el('p',e.message,'notice'));return null;}
}
function field(root,label,{type='text',value='',maxLength=128,inputMode}={}){
 const l=el('label',label),i=el('input');i.type=type;if(type==='checkbox')l.className='plan-check';if(type!=='checkbox')i.value=value;i.maxLength=maxLength;if(inputMode)i.inputMode=inputMode;l.append(i);root.append(l);return i;
}
export async function renderSubscriptionUpiSettings(parent,client,{isCurrent,confirm,refresh,notify}){
 const card=el('section',undefined,'panel plan-request-row'),status=el('p','Loading KPM receiving account…','notice');status.setAttribute('role','status');card.append(el('h2','KPM subscription UPI receiving account'),el('p','One verified KPM merchant UPI ID for subscription upgrades and renewals only. This never changes any hospital patient-billing UPI account.'),status);parent.append(card);
 const valid=()=>isCurrent()&&card.isConnected;
 try{
  const {data,error}=await client.rpc('kpm_subscription_upi_settings',{op:'get',payload:{}});if(!valid())return;if(error)throw Error(error.message||'KPM UPI settings unavailable');
  status.textContent=data?.configured?'Verified KPM receiving account configured.':'No receiving account configured. Pending requests cannot collect payment until verified setup.';
  const id=field(card,'KPM merchant UPI ID',{value:data?.upi_id||''}),payee=field(card,'Bank-verified KPM payee name',{value:data?.payee_name||'',maxLength:100}),check=field(card,'I independently verified this KPM merchant receiving account and its support for amount-specific UPI requests.',{type:'checkbox'});
  const save=button('Save verified KPM UPI ID',async()=>{if(!valid()||!check.checked)return;save.disabled=true;try{if(!await confirm('Save this verified KPM receiving account? All new subscription requests use it. Existing issued requests must be resolved before changing the destination.',{title:'Verify KPM receiving account',button:'Save'})||!valid())return;const result=await client.rpc('kpm_subscription_upi_settings',{op:'save',payload:{upi_id:id.value.trim(),payee_name:payee.value.trim(),verified:true}});if(result.error)throw Error(result.error.message);if(valid()){notify('KPM subscription UPI account saved.');await refresh();}}catch(e){if(valid()){status.textContent=e.message;notify(e.message,true);}}finally{if(valid())save.disabled=!check.checked;}},true);
  save.disabled=true;check.onchange=()=>{save.disabled=!check.checked;};card.append(save);
 }catch(e){if(valid())status.textContent=e.message;}
}
export function renderSubscriptionQuoteApproval(parent,request,{isCurrent,confirm,approve,refresh,notify}){
 const info=renderSubscriptionQuote(parent,request,{forSuper:true});if(!info)return;
 const {n}=info;const form=el('section',undefined,'plan-request-row');form.append(el('h3',n?'Verify bank credit and approve':'Approve zero-charge request'));parent.append(form);
 const amount= n?field(form,'Actual credited amount (₹)',{inputMode:'decimal'}):null;
 const utr=n?field(form,'Bank UPI transaction reference (12 digits)',{maxLength:12,inputMode:'numeric'}):null;
 const verified=field(form,n?'I verified this exact credit and reference in the KPM receiving bank account.':'I explicitly approve this zero-charge subscription term.',{type:'checkbox'});
 const status=el('p','','notice');status.setAttribute('role','status');form.append(status);
 const b=button(n?'Confirm payment & approve plan':'Approve zero-charge plan',async()=>{
  if(!isCurrent()||!verified.checked)return;b.disabled=true;
  try{const a=n?exactMinor(amount.value):0,ref=n?utr.value.trim():'';
   if(a!==n)throw Error('Actual received amount must equal the quoted amount.');
   if(n&&!/^\d{12}$/.test(ref))throw Error('Enter the bank-verified 12-digit UPI transaction reference');
   if(!await confirm('Approve this exact frozen '+planNames[request.target_plan]+' subscription quote for '+money(n)+'? The new term starts today. '+(n?'Confirm the actual KPM bank receipt independently first.':'No payment is recorded.'),{title:'Confirm subscription request',button:'Approve plan'})||!isCurrent())return;
   await approve({id:request.id,payment_confirmed:true,verified_amount_minor:a,utr:ref||null});
   if(isCurrent()){notify('Subscription plan approved.');await refresh();}
  }catch(e){if(isCurrent()){status.textContent=e.message;notify(e.message,true);}}finally{if(isCurrent())b.disabled=!verified.checked;}
 },true);b.disabled=true;verified.onchange=()=>{b.disabled=!verified.checked;};form.append(b);
}
