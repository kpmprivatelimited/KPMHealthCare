// Exact existing public Supabase project/client configuration; no new secret.
import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.49.4';
const publicKey='sb_publishable_fyXsOSIl3es7pfmqFlx_6A_BqTFF6e2';
const client=createClient('https://whkiqnytlecomiucyyeg.supabase.co',publicKey,{auth:{persistSession:true,autoRefreshToken:true,storageKey:'kpm-production-auth-v2',detectSessionInUrl:false}});
const central='https://kpm-central-super-admin-pilot.kpmprivatelimited.workers.dev/verify-owner/callback';
const fragment=location.hash;history.replaceState(null,'',location.pathname);
const p=new URLSearchParams(fragment.slice(1)),button=document.getElementById('verify'),status=document.getElementById('status'),hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
let request,signature,busy=false,valid=false;
try{if([...p.keys()].length!==2||p.getAll('request').length!==1||p.getAll('signature').length!==1||fragment.length>4096)throw Error();request=JSON.parse(p.get('request'));signature=p.get('signature');if(request.product!=='healthcare'||request.redirect!==central||!hex(request.state)||!hex(request.nonce)||!hex(signature))throw Error();valid=true;}catch{status.textContent='Invalid or expired verification. Restart the handoff.';}
async function refresh(){if(!valid||busy)return;button.disabled=true;try{const [u,a]=await Promise.all([client.auth.getUser(),client.auth.mfa.getAuthenticatorAssuranceLevel()]);if(u.error||a.error||!u.data?.user||a.data?.currentLevel!=='aal2')throw Error();button.disabled=false;status.textContent='Confirm only if this is your KPM company Health Care Super Admin account.';}catch{status.textContent='Sign in through the existing Health Care portal and complete native authenticator verification.';}}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});refresh();
button.addEventListener('click',async()=>{if(button.disabled||busy)return;busy=true;button.disabled=true;try{
 // Supabase's existing authenticated client sends its own native JWT to its
 // own project Edge Function. The token is never read or copied into central.
 const x=await client.functions.invoke('kpm-central-owner-transport/authorize',{body:{request,signature,consent:true}});
 if(x.error||!hex(x.data?.code)||x.data.state!==request.state||x.data.redirect!==central)throw Error();
 location.replace(central+'#'+new URLSearchParams({code:x.data.code,state:x.data.state}));
}catch{status.textContent='Verification unavailable. Confirm existing company Super Admin and fresh authenticator verification, then restart.';}});
