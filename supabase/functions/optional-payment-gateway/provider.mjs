// Razorpay API contract. No dependencies, no external calls on import.
// The adapter is dependency-injected so tests never issue real requests.
export const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const qrId=/^qr_[A-Za-z0-9]{8,64}$/,payId=/^pay_[A-Za-z0-9]{8,64}$/,accountId=/^acc_[A-Za-z0-9]{8,40}$/;
const exactInt=(x,y)=>Number.isSafeInteger(Number(y))&&typeof x==='number'&&Number.isSafeInteger(x)&&x===Number(y);
export function configuredMerchants(raw){
 const obj=JSON.parse(raw||'{}');if(!obj||typeof obj!=='object'||Array.isArray(obj))throw Error('Merchant setup unavailable');
 const ids=new Set(),keys=new Set(),out=new Map();
 for(const [hospital,v] of Object.entries(obj)){
  if(!uuid.test(hospital)||!v||!accountId.test(v.account_id||'')||!/^rzp_live_[A-Za-z0-9]+$/.test(v.key_id||'')||typeof v.key_secret!=='string'||v.key_secret.length<12||typeof v.webhook_secret!=='string'||v.webhook_secret.length<20||ids.has(v.account_id)||keys.has(v.key_id))throw Error('Merchant configuration invalid');
  ids.add(v.account_id);keys.add(v.key_id);out.set(hospital.toLowerCase(),Object.freeze({...v,hospital:hospital.toLowerCase()}));
 }
 return out;
}
export async function webhookAuthentic(raw,signature,secret){
 if(typeof signature!=='string'||!/^[a-f0-9]{64}$/i.test(signature)||typeof secret!=='string')return false;
 const sig=Uint8Array.from(signature.match(/.{2}/g),v=>parseInt(v,16));
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 return await crypto.subtle.verify('HMAC',key,sig,raw);
}
export function qrCreateBody(attempt){
 const amount=Number(attempt.amount_minor),close=Math.floor(Date.parse(attempt.close_by)/1000);
 if(!uuid.test(attempt.id)||!Number.isSafeInteger(amount)||amount<100||amount>100000000||!Number.isSafeInteger(close)||attempt.currency!=='INR')throw Error('Invalid reserved invoice');
 // Do not send patient identity, diagnosis, invoice number, phone, or email.
 return {type:'upi_qr',name:'Hospital payment',usage:'single_use',fixed_amount:true,payment_amount:amount,description:'Hospital payment',close_by:close,notes:{kpm_attempt:attempt.id}};
}
export function validQr(q,a){
 return !!q&&qrId.test(q.id||'')&&(!a.provider_qr_id||a.provider_qr_id===q.id)&&q.type==='upi_qr'&&q.usage==='single_use'&&q.fixed_amount===true&&exactInt(q.payment_amount,a.amount_minor)&&q.notes?.kpm_attempt===a.id&&Number.isInteger(q.created_at)&&q.created_at>=Math.floor(Date.parse(a.created_at)/1000)-60&&q.created_at<=Math.floor(Date.parse(a.close_by)/1000)&&q.close_by===Math.floor(Date.parse(a.close_by)/1000);
}
export function safeQrUrl(value){
 try{const x=new URL(value);if(x.protocol==='https:'&&x.hostname==='rzp.io'&&!x.port&&!x.username&&!x.password&&/^\/i\/[A-Za-z0-9_-]{3,128}$/.test(x.pathname)&&!x.search&&!x.hash)return x.href;}catch{}
 return null;
}
export function classifyProvider(q,list,payment,attempt,expected){
 if(!validQr(q,attempt)||list?.entity!=='collection'||!Array.isArray(list.items)||list.count!==list.items.length||list.items.length>100)return {state:'review'};
 const collected=list.items.filter(x=>x?.captured===true||['captured','refunded'].includes(x?.status));
 // A single-use code must credit exactly one capture. Do not turn an
 // authorized/pending transaction, partial amount, or refunded capture paid.
 if(collected.length===0){
  if(expected)return {state:'waiting'};
  if(q.status==='closed'&&q.close_reason==='on_demand'&&q.payments_count_received===0&&q.payments_amount_received===0&&list.items.every(x=>x?.status==='failed'&&x.captured!==true))return {state:'closed'};
  return {state:'waiting'};
 }
 if(collected.length!==1||q.payments_count_received!==1||!exactInt(q.payments_amount_received,attempt.amount_minor)||!payment||!payId.test(payment.id||'')||payment.id!==collected[0].id||(expected&&payment.id!==expected))return {state:'review'};
 for(const p of [collected[0],payment]){
  if(p.entity!=='payment'||p.method!=='upi'||p.currency!=='INR'||p.status!=='captured'||p.captured!==true||!exactInt(p.amount,attempt.amount_minor)||p.amount_refunded!==0||p.refund_status!=null)return {state:'review'};
 }
 const rrn=payment.acquirer_data?.rrn;
 if(typeof rrn!=='string'||!/^[0-9]{6,30}$/.test(rrn))return {state:'waiting'};
 return {state:'captured',payment_id:payment.id,rrn,currency:'INR',amount_minor:Number(attempt.amount_minor),status:'captured',method:'upi',refunded:false};
}
export function createProvider(config,transport=fetch){
 const auth='Basic '+btoa(config.key_id+':'+config.key_secret);
 async function api(method,path,body){
  const r=await transport('https://api.razorpay.com/v1/'+path,{method,headers:{Authorization:auth,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error('Merchant provider request failed'); // no raw provider PII/secrets in errors
  return await r.json();
 }
 const qrPath=id=>{if(!qrId.test(id))throw Error('Invalid QR identifier');return 'payments/qr_codes/'+id;};
 return {
  create:a=>api('POST','payments/qr_codes',qrCreateBody(a)),
  qr:id=>api('GET',qrPath(id)),
  close:id=>api('POST',qrPath(id)+'/close'),
  payments:id=>api('GET',qrPath(id)+'/payments?count=100'),
  payment:id=>{if(!payId.test(id))throw Error('Invalid payment identifier');return api('GET','payments/'+id);},
  // Recover a provider create that succeeded before the local mapping was
  // committed; never create a second code for an ambiguous attempt.
  async recover(a){
   const from=Math.floor(Date.parse(a.created_at)/1000)-60,to=Math.floor(Date.parse(a.close_by)/1000)+60;
   const matches=[];
   for(let skip=0;skip<500;skip+=100){
    const page=await api('GET','payments/qr_codes?count=100&skip='+skip+'&from='+from+'&to='+to);
    if(page?.entity!=='collection'||!Array.isArray(page.items)||page.count!==page.items.length)throw Error('QR lookup incomplete');
    for(const q of page.items)if(q.notes?.kpm_attempt===a.id){if(!validQr(q,a))throw Error('Recovered QR mismatch');matches.push(q);}
    if(page.items.length<100){if(matches.length>1)throw Error('More than one matching QR; reconcile with merchant');return matches[0]||null;}
   }
   throw Error('QR lookup incomplete; reconcile with merchant');
  }
 };
}

// Render only an official provider image. Never forward auth cookies or keys
// to image hosts, allow arbitrary destinations, or emit active SVG/HTML.
export async function fetchQrImage(value,transport=fetch){
 let url=safeQrUrl(value);if(!url)return null;
 try{
  for(let n=0;n<4;n++){
   const r=await transport(url,{redirect:'manual',signal:AbortSignal.timeout(5000),headers:{Accept:'image/png, image/jpeg'}});
   if([301,302,303,307,308].includes(r.status)){
    const dest=new URL(r.headers.get('location'),url);
    if(dest.protocol!=='https:'||dest.username||dest.password||dest.port||!(dest.hostname==='rzp.io'||dest.hostname==='razorpay.com'||dest.hostname.endsWith('.razorpay.com')))return null;
    url=dest.href;continue;
   }
   const type=r.headers.get('content-type')?.split(';')[0];
   if(!r.ok||!['image/png','image/jpeg'].includes(type)||Number(r.headers.get('content-length')||0)>512000||!r.body)return null;
   const reader=r.body.getReader(),chunks=[];let total=0;
   for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>512000){await reader.cancel();return null;}chunks.push(value);}
   const bytes=new Uint8Array(total);let off=0;for(const c of chunks){bytes.set(c,off);off+=c.length;}
   if(type==='image/png'&&!(bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71))return null;
   if(type==='image/jpeg'&&!(bytes[0]===255&&bytes[1]===216&&bytes[2]===255))return null;
   let raw='';for(let i=0;i<bytes.length;i+=16384)raw+=String.fromCharCode(...bytes.subarray(i,i+16384));
   return 'data:'+type+';base64,'+btoa(raw);
  }
 }catch{}
 return null;
}
