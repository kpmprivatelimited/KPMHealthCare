// Optional per-tenant automatic UPI. Existing direct/manual UPI is default.
const el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x;};
const btn=(name,fn)=>{const x=el('button',name,'secondary');x.type='button';x.onclick=fn;return x;};
const rpc=async(c,h,op,payload={})=>{const r=await c.rpc('kpm_gateway_settings',{h,op,payload});if(r.error)throw Error(r.error.message);return r.data;};
const label=(text,x)=>{const l=el('label',text);l.append(x);return l;};
const unresolved=x=>['opening','active','review'].includes(x);
const currency=n=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(Number(n)/100);
async function gatewayInvoke(c,h,i,action,confirmed=false,image=false){
 const r=await c.functions.invoke('optional-payment-gateway',{body:{hospital_id:h,invoice_id:i,action,confirmed,image}});
 if(r.error||!r.data||r.data.error)throw Error('Automatic verification unavailable. Refresh and reconcile any previously displayed QR.');
 return r.data;
}
function statusText(s){return s?.approved?'Approved; merchant credentials must also be securely provisioned by the operator.':s?.requested?'Requested; Super Admin approval pending.':'Manual verification (default).';}
export async function mountGatewayHospitalSettings(root,c,h,{isCurrent,confirm,reload}){
 let s;try{s=await rpc(c,h,'get');}catch{return;}if(!isCurrent()||!s?.admin)return;
 const box=el('section',undefined,'panel clinic-ops-panel'),note=el('p',statusText(s));note.setAttribute('role','status');
 if(Number(s.unresolved_count)>0)note.textContent+=' '+Number(s.unresolved_count)+' unresolved QR attempt(s), '+Number(s.review_count||0)+' needing operator review.'+(Number(s.awaiting_renewal_count)>0?' '+Number(s.awaiting_renewal_count)+' verified receipt(s) awaiting subscription renewal.':'');
 box.append(el('h2','Optional automatic UPI verification'),el('p','Use your hospital’s own Razorpay merchant account only. Your hospital accepts any provider fees; KPM does not pay those fees. Direct manual UPI remains available when no automatic QR is active.'),note);
 if(s.requested||s.approved){
  box.append(btn('Disable future automatic payments',async()=>{if(!isCurrent()||!await confirm('Disable new automatic requests? Existing active QR payments must still be reconciled.')||!isCurrent())return;try{await rpc(c,h,'disable');if(isCurrent())reload();}catch(e){if(isCurrent())note.textContent=e.message;}}));
 }else if(s.manual_configured){
  const accept=el('input');accept.type='checkbox';const b=btn('Request automatic verification',async()=>{if(!isCurrent()||!accept.checked||!await confirm('Request optional automatic UPI using your hospital-owned merchant account, with any provider fees payable by your hospital?')||!isCurrent()||!accept.checked)return;b.disabled=true;try{await rpc(c,h,'request',{accepted_hospital_fees:true});if(isCurrent())reload();}catch(e){if(isCurrent())note.textContent=e.message;}finally{b.disabled=!accept.checked;}});
  b.disabled=true;accept.onchange=()=>{b.disabled=!accept.checked;};box.append(label('I accept applicable merchant fees and will provide a verified hospital-owned merchant account.',accept),b);
 }else box.append(el('p','Configure and verify manual receiving UPI first.'));
 root.append(box);
}
// Mount for the selected hospital in the Super Admin Hospital management view.
// Non-secret merchant account ID only; do not ask for API keys/webhook secrets.
export async function mountGatewaySuperAdmin(root,c,h,{isCurrent,confirm,reload}){
 let s;try{s=await rpc(c,h,'get');}catch{return;}if(!isCurrent()||!s?.super)return;
 const box=el('section',undefined,'panel'),note=el('p',statusText(s));note.setAttribute('role','status');
 if(Number(s.unresolved_count)>0)note.textContent+=' '+Number(s.unresolved_count)+' unresolved QR attempt(s), '+Number(s.review_count||0)+' needing operator review.'+(Number(s.awaiting_renewal_count)>0?' '+Number(s.awaiting_renewal_count)+' verified receipt(s) awaiting subscription renewal.':'');
 box.append(el('h2','Hospital automatic payment verification'),el('p','Approve only after the client accepts its provider fees and merchant ownership is independently verified. No shared KPM gateway or charge.'),note);
 if(s.requested&&!s.approved){
  const account=el('input'),verified=el('input');account.type='text';account.maxLength=44;account.placeholder='acc_… (merchant account ID only)';verified.type='checkbox';
  const b=btn('Approve this hospital’s merchant',async()=>{if(!isCurrent()||!verified.checked||!/^acc_[A-Za-z0-9]{8,40}$/.test(account.value.trim()))return;if(!await confirm('Approve automatic payment verification for only the selected hospital? Merchant credentials must be provisioned separately via secure server settings.')||!isCurrent())return;try{await rpc(c,h,'approve',{account_id:account.value.trim(),verified_merchant:true});if(isCurrent())reload();}catch(e){if(isCurrent())note.textContent=e.message;}});
  const sync=()=>{b.disabled=!verified.checked||!/^acc_[A-Za-z0-9]{8,40}$/.test(account.value.trim());};verified.onchange=account.oninput=sync;sync();box.append(label('Hospital-owned Razorpay merchant account ID (not a key)',account),label('I verified this account belongs to this hospital and the hospital accepts all applicable provider fees.',verified),b);
 }
 if(s.approved||s.requested)box.append(btn('Disable future automatic payments',async()=>{if(!isCurrent()||!await confirm('Stop new automatic payment requests for this hospital only? Existing QR attempts must still be reconciled.')||!isCurrent())return;try{await rpc(c,h,'disable');if(isCurrent())reload();}catch(e){if(isCurrent())note.textContent=e.message;}}));
 root.append(box);
}

export function mountGatewayPayment(root,c,h,{invoice,method,verified,state,isCurrent,confirm,onLock,onPaid}){
 const box=el('section',undefined,'clinic-payment-qr');box.hidden=true;root.append(box);
 let seq=0,timer=null,locked=false,lastImage=null,busy=false,activeInvoice='';
 function lock(x){locked=x;onLock(x);}
 function reset(){seq++;clearTimeout(timer);busy=false;lastImage=null;activeInvoice='';box.hidden=true;box.replaceChildren();lock(false);}
 function live(token,i){return token===seq&&isCurrent()&&root.isConnected&&invoice.value===i;}
 function urlOk(v){try{const x=new URL(v);return x.protocol==='https:'&&x.hostname==='rzp.io'&&!x.port&&!x.username&&!x.password&&/^\/i\/[A-Za-z0-9_-]{3,128}$/.test(x.pathname)&&!x.search&&!x.hash;}catch{return false;}}
 function imageOk(v){return typeof v==='string'&&/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(v)&&v.length<700000;}
 async function interact(i,action,image=false){
  if(busy||!isCurrent()||invoice.value!==i)return;
  if(action==='create'&&(!verified.checked||verified.disabled||method.value!=='upi'||state.value==='hold'))return;
  if(action!=='status'&&!await confirm(action==='create'?'Create a single-use provider QR for this invoice’s exact outstanding balance? Do not accept a second payment while this QR remains active.':'Close this provider QR? The system will verify that no payment was captured before manual collection becomes available.'))return;
  if(!isCurrent()||invoice.value!==i||busy)return;
  const token=++seq;busy=true;clearTimeout(timer);lock(true);
  box.hidden=false;box.replaceChildren(el('p','Checking provider status…'));
  try{const res=await gatewayInvoke(c,h,i,action,action!=='status',image);if(live(token,i))render(res,token,i);}
  catch(e){if(live(token,i)){box.replaceChildren(el('p',e.message,'notice'),btn('Refresh provider status',()=>interact(i,'status',true)));lock(true);}}
  finally{if(token===seq)busy=false;}
 }
 function render(res,token,i){
  if(!live(token,i))return;
  if(res.status==='paid'){box.replaceChildren(el('strong','Gateway payment confirmed'),el('p','Captured by the verified merchant provider. Bank settlement is reconciled separately.'));lock(true);void onPaid(i);return;}
  if(res.status==='closed'||res.status==='none'||res.status==='resolved'){
   lock(false);lastImage=null;box.hidden=!res.available||method.value!=='upi'||!verified.checked||state.value==='hold';box.replaceChildren();
   if(!box.hidden)box.append(el('strong','Optional automatic UPI'),el('p','Generate a separate single-use merchant QR. Direct manual UPI remains available until you request the automatic QR.'),btn('Generate automatic UPI QR',()=>interact(i,'create',true)));
   return;
  }
  if(!unresolved(res.status)){box.hidden=true;lock(false);return;}
  lock(true);box.hidden=false;box.replaceChildren(el('strong','Automatic UPI · '+(res.amount_minor?currency(res.amount_minor):'Pending')),el('p',res.status==='review'?'Merchant payment needs reconciliation. Contact the authorized finance operator before accepting a second payment.':res.status==='opening'?'Waiting for verified merchant QR mapping. Do not accept a second payment.':'Scan only this single-use merchant QR. Payment is recorded only when captured and verified.'));
  if(res.message)box.append(el('p',res.message,'notice'));
  if(imageOk(res.qr_image))lastImage=res.qr_image;
  if(res.status==='active'&&urlOk(res.qr_url)){
   if(lastImage){const im=el('img');im.src=lastImage;im.alt='Verified provider UPI QR';im.width=320;im.height=320;box.append(im);}
   const link=el('a','Open merchant QR image','secondary');link.href=res.qr_url;link.target='_blank';link.rel='noopener noreferrer';box.append(link);
  }else lastImage=null;
  box.append(btn('Refresh provider status',()=>interact(i,'status',true)),btn('Close and check QR',()=>interact(i,'cancel',true)));
  // Automatic server check while this authorized invoice remains selected.
  // Signed webhook still reconciles when the billing page is closed.
  if(res.status==='active')timer=setTimeout(async()=>{if(busy||!live(token,i))return;try{const next=await gatewayInvoke(c,h,i,'status');if(live(token,i))render(next,token,i);}catch{if(live(token,i))box.append(el('p','Status refresh unavailable. Use Refresh before accepting payment.','notice'));}},15000);
 }
 async function refresh(){
  const i=invoice.value,token=++seq;clearTimeout(timer);busy=false;
  if(i!==activeInvoice){lastImage=null;activeInvoice=i;lock(false);box.hidden=true;box.replaceChildren();}
  if(!i||!isCurrent()){reset();return;}
  try{
   const r=await c.rpc('kpm_gateway_invoice_access',{h,i});if(r.error||!r.data||!live(token,i))return;
   const a=r.data;
   if(unresolved(a.state)){lock(true);box.hidden=false;box.replaceChildren(el('p','Checking existing automatic payment request…'));}
   if(!a.enabled&&!unresolved(a.state)){box.hidden=true;lock(false);return;}
   if(!unresolved(a.state)&&(method.value!=='upi'||!verified.checked||verified.disabled||state.value==='hold')){box.hidden=true;lock(false);return;}
   const result=await gatewayInvoke(c,h,i,'status',false,true);if(live(token,i))render(result,token,i);
  }catch(e){if(live(token,i)&&locked){box.hidden=false;box.replaceChildren(el('p','Unresolved automatic QR: refresh provider status before any payment.','notice'),btn('Refresh',()=>interact(i,'status',true)));}}
 }
 for(const x of [method,verified,state])x.addEventListener('change',()=>void refresh());
 return {refresh,reset,isLocked:()=>locked};
}
