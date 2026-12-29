import {createClient} from "npm:@supabase/supabase-js@2.49.4";
import {uuid,configuredMerchants,webhookAuthentic,validQr,safeQrUrl,classifyProvider,createProvider,fetchQrImage} from "./provider.mjs";
const origin="https://kpm-health-care-portal.pages.dev";
const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store","Content-Type":"application/json","Vary":"Origin"};
const reply=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers});
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
async function rpc(c:any,name:string,args:any){const {data,error}=await c.rpc(name,args);if(error)throw Error("Authorization or ledger request unavailable");return data;}
const short=(a:any)=>({status:a?.review_required?'review':a?.state||'none',amount_minor:a?.amount_minor,close_by:a?.close_by,...(a?.awaiting_renewal||a?.review_reason==='subscription_expired'?{message:'Verified receipt held for reconciliation after subscription renewal. Do not collect again.'}:{})});
async function stateOf(admin:any,h:string,i:string,a:any,cfg:any,expected?:string,cancel=false):Promise<Record<string,any>>{
 const service=(op:string,payload:any={})=>rpc(admin,"kpm_gateway_service",{h,i,op,payload:{...payload,account:cfg.account_id,attempt:a.id}});
 const provider=createProvider(cfg);
 if(!a.provider_qr_id){
  const recovered=await provider.recover(a);
  if(!recovered)return {...short(a),status:'opening',message:'Creation could not be confirmed. Do not accept another payment; review the merchant dashboard.'};
  a=await service('attach',{qr_id:recovered.id});
 }
 if(['paid','resolved'].includes(a.state)){if(expected&&expected!==a.provider_payment_id)throw Error('Conflicting receipt');return short(a);}
 let q=await provider.qr(a.provider_qr_id);
 if(!validQr(q,a))return short(await service('review',{qr_id:a.provider_qr_id}));
 if(cancel&&q.status==='active'){
  // Explicit staff request only; fetch again, never trust a close response alone.
  try{await provider.close(a.provider_qr_id);}catch{/* race with scan; fresh GET classifies */}
  q=await provider.qr(a.provider_qr_id);
 }
 const list=await provider.payments(a.provider_qr_id);
 const captured=Array.isArray(list?.items)?list.items.filter((p:any)=>p?.captured===true||['captured','refunded'].includes(p?.status)):[];
 const p=captured.length===1?await provider.payment(captured[0].id):null;
 const result=classifyProvider(q,list,p,a,expected);
 if(result.state==='captured'){
  // An authenticated fresh merchant fetch supplies receipt proof; an exact
  // signed event also binds the account ID to this hospital. Polling alone
  // must not confirm receipt if merchant keys were accidentally mis-bound.
  if(expected)return short(await service('reconcile',{qr_id:a.provider_qr_id,...result}));
  return {...short(a),message:'Provider reports a capture; awaiting the authenticated merchant webhook. Do not collect again.'};
 }
 if(result.state==='review')return short(await service('review',{qr_id:a.provider_qr_id}));
 if(result.state==='closed')return short(await service('close',{qr_id:a.provider_qr_id,provider_closed_without_payment:true}));
 // Only expose an official provider QR for an active matching reservation.
 // Never expose a provider URL for a closed, mismatched or in-flight capture.
 const qr_url=q.status==='active'&&captured.length===0?safeQrUrl(q.image_url):null;
 return {...short(a),status:a.state==='active'?'active':a.state,qr_url};
}
Deno.serve(async(req:Request)=>{
 if(req.method==='OPTIONS'&&req.headers.get('origin')===origin)return new Response(null,{status:204,headers});
 if(req.method!=='POST')return reply(405,{error:"Method unavailable"});
 const url=Deno.env.get('SUPABASE_URL'),anon=Deno.env.get('SUPABASE_ANON_KEY'),secret=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
 if(!url||!anon||!secret)return reply(503,{error:'Gateway unavailable; existing manual mode remains'});
 try{
  const declared=Number(req.headers.get('content-length')||0);if(declared>65536)return reply(413,{error:'Request too large'});
  const raw=new Uint8Array(await req.arrayBuffer());if(raw.length>65536)return reply(413,{error:'Request too large'});
  let body:any;try{body=JSON.parse(new TextDecoder().decode(raw));}catch{return reply(400,{error:'Invalid request'});}
  const merchants=configuredMerchants(Deno.env.get('KPM_RAZORPAY_MERCHANTS'));
  const admin=createClient(url,secret,opts);
  const signature=req.headers.get('x-razorpay-signature');
  if(signature){
   // account_id is used only to select a server-side secret; raw-body HMAC
   // MUST pass before accessing any DB state or trusting provider identifiers.
   const cfg=[...merchants.values()].find(v=>v.account_id===body?.account_id);
   if(!cfg||!await webhookAuthentic(raw,signature,cfg.webhook_secret))return reply(401,{error:'Invalid merchant signature'});
   if(!['qr_code.credited','qr_code.closed'].includes(body.event))return reply(200,{ok:true});
   const qid=body.payload?.qr_code?.entity?.id;
   if(typeof qid!=='string'||!/^qr_[A-Za-z0-9]{8,64}$/.test(qid))return reply(400,{error:'Invalid QR event'});
   const expected=body.event==='qr_code.credited'?body.payload?.payment?.entity?.id:undefined;
   if(body.event==='qr_code.credited'&&(typeof expected!=='string'||!/^pay_[A-Za-z0-9]{8,64}$/.test(expected)))return reply(400,{error:'Invalid payment event'});
   let a=await rpc(admin,'kpm_gateway_service',{h:cfg.hospital,i:null,op:'lookup',payload:{qr_id:qid,account:cfg.account_id}});
   const opaque=body.payload?.qr_code?.entity?.notes?.kpm_attempt;
   if(!a&&uuid.test(opaque||'')){
    a=await rpc(admin,'kpm_gateway_service',{h:cfg.hospital,i:null,op:'lookup_opaque',payload:{attempt:opaque,account:cfg.account_id}});
    if(a){const fresh=await createProvider(cfg).qr(qid);if(!validQr(fresh,a))return reply(503,{error:'Provider QR mapping conflict'});a=await rpc(admin,'kpm_gateway_service',{h:cfg.hospital,i:a.invoice_id,op:'attach',payload:{attempt:a.id,qr_id:qid,account:cfg.account_id}});}
   }
   // Retrying a merchant QR event before its mapping is written is safe.
   // Ignore unrelated merchant QR codes without our opaque KPM note.
   if(!a)return uuid.test(body.payload?.qr_code?.entity?.notes?.kpm_attempt||'')?reply(503,{error:'Mapping not available; retry'}):reply(200,{ok:true});
   const result=await stateOf(admin,cfg.hospital,a.invoice_id,a,cfg,expected);
   if(expected&&!['paid','resolved'].includes(result.status))return reply(503,{error:'Receipt not reconciled; retry or merchant review required'});
   return reply(200,{ok:true});
  }
  if(req.headers.get('origin')!==origin)return reply(403,{error:'Origin not allowed'});
  const bearer=req.headers.get('authorization')||'';
  if(!/^Bearer [^ ]+$/.test(bearer))return reply(401,{error:'Sign in required'});
  const scoped=createClient(url,anon,{...opts,global:{headers:{Authorization:bearer}}});
  const {data:user,error:authError}=await scoped.auth.getUser(bearer.slice(7));
  if(authError||!user.user?.id||!user.user.email_confirmed_at||user.user.is_anonymous)return reply(401,{error:'Verified staff session required'});
  const h=String(body?.hospital_id||'').toLowerCase(),i=String(body?.invoice_id||'').toLowerCase(),action=body?.action;
  if(!uuid.test(h)||!uuid.test(i)||!['status','create','cancel'].includes(action))return reply(400,{error:'Invalid invoice action'});
  const access=await rpc(scoped,'kpm_gateway_invoice_access',{h,i});
  const cfg=merchants.get(h);
  const ready=!!cfg&&cfg.account_id===access.account;
  if(!ready)return reply(200,{status:access.state||'none',available:false,approved:access.enabled,message:access.attempt&&['opening','active','review'].includes(access.state)?'Merchant credentials unavailable. Existing QR must be reconciled before accepting payment.':'Automatic verification not provisioned. Manual verification remains available.'});
  const service=(op:string,payload:any={})=>rpc(admin,'kpm_gateway_service',{h,i,op,payload:{...payload,account:cfg.account_id}});
  if(action==='create'){
   if(!access.enabled||body?.confirmed!==true)return reply(403,{error:'Hospital opt-in and explicit collection confirmation required'});
   const a=await service('reserve',{actor:user.user.id});
   if(a.new){
    const q=await createProvider(cfg).create(a);
    if(!validQr(q,a)||q.status!=='active')throw Error('Provider QR response mismatch');
    const saved=await service('attach',{attempt:a.id,qr_id:q.id});
    const qr_url=safeQrUrl(q.image_url);return reply(200,{...short(saved),available:true,qr_url,qr_image:await fetchQrImage(qr_url)});
   }
   const result=await stateOf(admin,h,i,a,cfg);return reply(200,{...result,available:true,qr_image:await fetchQrImage(result.qr_url)});
  }
  if(!access.attempt||!['opening','active','review'].includes(access.state))return reply(200,{status:access.state||'none',available:access.enabled&&ready});
  if(action==='cancel'&&body?.confirmed!==true)return reply(403,{error:'Confirm cancellation first'});
  const a=await service('get',{attempt:access.attempt});
  const result=await stateOf(admin,h,i,a,cfg,undefined,action==='cancel');
  return reply(200,{...result,available:access.enabled&&ready,qr_image:body?.image===true?await fetchQrImage(result.qr_url):null});
 }catch{
  // Provider request ambiguity and retries fail closed. Never log webhook
  // payloads, authorization headers, patient details, or merchant keys.
  return reply(503,{error:'Automatic verification unavailable. Refresh status. If a QR was requested, do not accept another payment until reconciled.'});
 }
});
