import {opaque,rand,sha,pkce,verifyMac,mac,seal,unseal,exact,validRequest,validRedeem,now,readJson,json,callback,inWindow} from './protocol.mjs';
const project='https://whkiqnytlecomiucyyeg.supabase.co';
const nativeOrigin='https://healthcare.kpmprivatelimited.workers.dev';
const deny=()=>json({error:'VERIFICATION_UNAVAILABLE'},403);
const enabled=(e,t)=>inWindow(e,'CENTRAL_HEALTH_HANDOFF',t)&&e?.CENTRAL_HEALTH_HANDOFF_ENABLED==='true'&&e.SUPABASE_URL===project&&typeof e.SUPABASE_ANON_KEY==='string'&&e.SUPABASE_ANON_KEY&&typeof e.SUPABASE_SERVICE_ROLE_KEY==='string'&&e.SUPABASE_SERVICE_ROLE_KEY&&opaque(e.CENTRAL_OWNER_REQUEST_KEY)&&opaque(e.CENTRAL_OWNER_REDEEM_KEY)&&opaque(e.CENTRAL_OWNER_ESCROW_AES_KEY);
function decodeClaims(token){try{return JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(token.split('.')[1].length/4)*4,'=')))}catch{return null}}
function nativeProofClient(env,fetcher){
 // Native project only. The user JWT is never sent to central, logs or other domains.
 const native=async(path,token,method='GET')=>{
  const r=await fetcher(project+path,{method,headers:{authorization:'Bearer '+token,apikey:env.SUPABASE_ANON_KEY,'content-type':'application/json'},...(method==='POST'?{body:'{}'}:{}),cache:'no-store',redirect:'error'});
  if(!r.ok)return null;return readJson(r,32768);
 };
 return async(token,t)=>{
  const user=await native('/auth/v1/user',token);if(!user?.id||user.is_anonymous!==false||!user.email_confirmed_at)return null;
  const p=await native('/rest/v1/rpc/kpm_central_self_root_proof',token,'POST'),c=decodeClaims(token);
  if(!p||!c||c.iss!==project+'/auth/v1'||c.sub!==user.id||c.aud!=='authenticated'||c.role!=='authenticated'||c.aal!=='aal2'||c.session_id!==p.sessionId||!Number.isSafeInteger(c.exp)||c.exp<=t||p.subject!==user.id||p.platformRoot!==true||p.active!==true||p.aal!=='aal2'||!Number.isSafeInteger(p.mfaAt)||p.mfaAt<=t-300||p.mfaAt>t)return null;
  return {subject:user.id,issuer:project+'/auth/v1',mfaAt:p.mfaAt,expiresAt:c.exp};
 };
}
function escrowClient(env,fetcher){
 // Service role scoped in code ONLY to new escrow functions; never used to
 // check native identity, read auth.users/sessions or clinical/customer tables.
 return async(fn,payload)=>{
  if(!['kpm_central_owner_code_issue','kpm_central_owner_code_take','kpm_central_owner_code_purge'].includes(fn))throw Error('Unavailable');
  const r=await fetcher(project+'/rest/v1/rpc/'+fn,{method:'POST',headers:{authorization:'Bearer '+env.SUPABASE_SERVICE_ROLE_KEY,apikey:env.SUPABASE_SERVICE_ROLE_KEY,'content-type':'application/json'},body:JSON.stringify(payload),cache:'no-store',redirect:'error'});
  if(!r.ok)throw Error('Unavailable');return readJson(r,65536);
 };
}
export function createHealthAuthority({fetcher=fetch,clock=now,schedulePurge}={}){
 return async(req,env)=>{
  try{
   if(!enabled(env,clock()))return json({error:'VERIFICATION_UNAVAILABLE'},503);
   const path=new URL(req.url).pathname;
   if(!['/kpm-central-owner-transport/authorize','/functions/v1/kpm-central-owner-transport/authorize','/kpm-central-owner-transport/redeem','/functions/v1/kpm-central-owner-transport/redeem'].includes(path))return json({error:'NOT_FOUND'},404);
   const authorizing=path.endsWith('/authorize'),cors={'access-control-allow-origin':nativeOrigin,'access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'authorization, apikey, content-type, x-client-info','vary':'Origin'};
   if(authorizing&&req.method==='OPTIONS'&&req.headers.get('origin')===nativeOrigin)return new Response(null,{status:204,headers:cors});
   if(req.method!=='POST')return deny();
   const t=clock(),b=await readJson(req),proofCheck=nativeProofClient(env,fetcher),escrow=escrowClient(env,fetcher);
   if(authorizing){
    if(req.headers.get('origin')!==nativeOrigin||!exact(b,['request','signature','consent'])||b.consent!==true||!validRequest(b.request,t,'healthcare')||!await verifyMac(env.CENTRAL_OWNER_REQUEST_KEY,'native-request-v1',b.request,b.signature))return deny();
    const jwt=/^Bearer ([A-Za-z0-9._-]{1,16384})$/.exec(req.headers.get('authorization')||'')?.[1];if(!jwt)return deny();
    const before=await proofCheck(jwt,t);if(!before)return deny();
    const p=b.request,code=rand(),codeHash=await sha(code),stateHash=await sha(p.state),nonceHash=await sha(p.nonce),expiry=Math.min(t+30,p.expires,before.expiresAt);
    // Only native project encrypted escrow, never refresh token. AAD binds code
    // and state; SQL enforces expiry and atomic consume. No raw bearer in receipt.
    const cipher=await seal(env.CENTRAL_OWNER_ESCROW_AES_KEY,{accessProof:jwt,subject:before.subject,expiresAt:expiry},codeHash+':'+stateHash);
    if(await escrow('kpm_central_owner_code_issue',{code_key:codeHash,state_key:stateHash,nonce_key:nonceHash,pkce_challenge:p.challenge,sealed_proof:cipher,code_expiry:expiry,state_expiry:p.expires})!==true)return deny();
    // Native runtime best-effort physical purge at expiry; DB prevents any use
    // after expiry and purges on every native operation. No claim of provider
    // hard physical deletion guarantee during outages.
    schedulePurge?.(expiry-t,()=>escrow('kpm_central_owner_code_purge',{}));
    return json({code,state:p.state,redirect:callback},200,cors);
   }
   if(req.headers.has('origin')||req.headers.has('authorization')||!exact(b,['payload','signature'])||!validRedeem(b.payload,t,'healthcare')||!await verifyMac(env.CENTRAL_OWNER_REDEEM_KEY,'native-redeem-v1',b.payload,b.signature))return deny();
   const p=b.payload,codeHash=await sha(p.code),stateHash=await sha(p.state);
   const saved=await escrow('kpm_central_owner_code_take',{code_key:codeHash,state_key:stateHash,nonce_key:await sha(p.nonce),pkce_challenge:await pkce(p.verifier)});
   if(!saved||!Number.isSafeInteger(saved.expiresAt)||saved.expiresAt<=clock())return deny();
   const decoded=await unseal(env.CENTRAL_OWNER_ESCROW_AES_KEY,saved.ciphertext,codeHash+':'+stateHash);
   if(!decoded||decoded.expiresAt!==saved.expiresAt||decoded.expiresAt<=clock()||typeof decoded.accessProof!=='string')return deny();
   const again=await proofCheck(decoded.accessProof,clock());
   if(!again||again.subject!==decoded.subject||saved.expiresAt<=clock())return deny();
   const proof={product:'healthcare',subject:again.subject,issuer:again.issuer,companyRoot:true,active:true,aal:'aal2',mfaAt:again.mfaAt,expiresAt:again.expiresAt,state:p.state,nonce:p.nonce,requestId:p.requestId};
   return json({payload:proof,signature:await mac(env.CENTRAL_OWNER_REDEEM_KEY,'native-proof-v1',proof)});
  }catch{return deny()}
 };
}
