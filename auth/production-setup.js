import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.49.4';
const $=id=>document.getElementById(id);
const status=s=>{$('status').textContent=s;};
const type=new URLSearchParams(location.hash.slice(1)).get('type');
const invite=type==='invite'||type==='recovery';
const client=createClient('https://whkiqnytlecomiucyyeg.supabase.co',"sb_publishable_fyXsOSIl3es7pfmqFlx_6A_BqTFF6e2",{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:true}});
let factorId=null, accessVersion=0, expiryTimer=null;
function show(id){
  for(const x of ['login','password-setup','enroll','qr','verify','done','admin'])$(x).hidden=x!==id;
  $('production-card').classList.toggle('production-admin',id==='admin');
  $('page-heading').textContent=id==='admin'?'Super Admin Dashboard':'Secure your hospital account';
  $('setup-description').hidden=id==='admin';
}
function clearAccess(){
  accessVersion++;
  clearTimeout(expiryTimer);
  $('admin-email').textContent='';
  $('hospital-list').replaceChildren();
  for(const id of ['hospital-count','active-count','inactive-count'])$(id).textContent='—';
  $('admin').hidden=true;
}
function resetLocal(message){
  clearAccess();clearSecret();factorId=null;$('signout').hidden=true;show('login');status(message);
}
async function loadAccess(){
  clearAccess();const version=accessVersion;show('done');
  $('access-message').textContent='Checking your production permissions…';status('Checking secure access…');
  try{
    const {data:s,error:se}=await client.auth.getSession();if(se||!s.session)throw Error();
    const {data:a,error:ae}=await client.auth.mfa.getAuthenticatorAssuranceLevel();if(ae||a.currentLevel!=='aal2')throw Error();
    const {data:u,error:ue}=await client.auth.getUser();if(ue||!u.user)throw Error();
    const expires=Number(s.session.expires_at)*1000;
    if(!Number.isFinite(expires)||expires<=Date.now())throw Error();
    if(version!==accessVersion)return;
    expiryTimer=setTimeout(()=>resetLocal('Session expired. Sign in again.'),Math.min(expires-Date.now(),2147483647));
    const {data:role,error:re}=await client.from('platform_admins').select('user_id').eq('user_id',u.user.id).maybeSingle();if(re)throw re;
    if(version!==accessVersion)return;
    if(!role){$('access-message').textContent='Two-step verification is active. No Super Admin access is assigned to this account. Hospital operations remain unavailable.';status('Secure session established.');return;}
    const {data:rows,error:he}=await client.from('hospitals').select('name,code,active').order('name').limit(1000);if(he)throw he;
    if(version!==accessVersion)return;
    const frag=document.createDocumentFragment();
    for(const h of rows){
      const tr=document.createElement('tr');
      for(const value of [h.name,h.code,h.active?'Active':'Inactive / onboarding pending']){
        const td=document.createElement('td');td.textContent=value;tr.append(td);
      }
      frag.append(tr);
    }
    if(!rows.length){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=3;td.textContent='No authorized hospitals found.';tr.append(td);frag.append(tr);}
    $('hospital-list').replaceChildren(frag);
    $('admin-email').textContent=u.user.email||'Authorized administrator';
    $('hospital-count').textContent=rows.length;
    $('active-count').textContent=rows.filter(h=>h.active).length;
    $('inactive-count').textContent=rows.filter(h=>!h.active).length;
    show('admin');status('Secure session established. Production access verified.');
  }catch{
    if(version!==accessVersion)return;
    clearAccess();show('done');$('access-message').textContent='Production permissions could not be verified. No hospital data is displayed. Sign out and sign in again if retry fails.';status('Unable to verify production access.');
  }
}
client.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT')resetLocal('Signed out.');});
$('retry-access').addEventListener('click',e=>run(e.currentTarget,loadAccess));
$('refresh-hospitals').addEventListener('click',e=>run(e.currentTarget,loadAccess));
function clearSecret(){$('qr-image').removeAttribute('src');$('setup-key').textContent='';$('qr').hidden=true;$('factor').value='';}
async function advance(){
  clearSecret();
  const {data,error}=await client.auth.mfa.getAuthenticatorAssuranceLevel();
  if(error)throw error;
  $('signout').hidden=false;
  if(data.currentLevel==='aal2'){await loadAccess();return;}
  const {data:f,error:e}=await client.auth.mfa.listFactors();if(e)throw e;
  const active=f.totp.find(x=>x.status==='verified');
  if(active){factorId=active.id;show('verify');status('Enter the code from your enrolled authenticator.');}
  else{factorId=null;show('enroll');status('Authenticator enrollment required.');}
}
async function run(button,action){button.disabled=true;try{await action();}catch{status('Unable to complete this step. Check the details and try again.');}finally{button.disabled=false;}}
$('login').addEventListener('submit',e=>{e.preventDefault();run(e.submitter,async()=>{const email=$('email').value.trim(),password=$('password').value; $('password').value='';const {error}=await client.auth.signInWithPassword({email,password});if(error)throw error;await advance();});});
$('password-setup').addEventListener('submit',e=>{e.preventDefault();run(e.submitter,async()=>{const password=$('new-password').value;$('new-password').value='';const {error}=await client.auth.updateUser({password});if(error)throw error;await advance();});});
$('start-enrollment').addEventListener('click',e=>run(e.currentTarget,async()=>{const {data,error}=await client.auth.mfa.enroll({factorType:'totp',friendlyName:'KPM Health Care'});if(error)throw error;factorId=data.id;show('verify');if(data.totp.qr_code.startsWith('data:image/svg+xml'))$('qr-image').src=data.totp.qr_code;$('setup-key').textContent=data.totp.secret;$('qr').hidden=false;status('Scan the QR code and verify the six-digit code.');}));
$('verify').addEventListener('submit',e=>{e.preventDefault();run(e.submitter,async()=>{if(!factorId)throw Error();const code=$('factor').value;$('factor').value='';const {error}=await client.auth.mfa.challengeAndVerify({factorId,code});if(error)throw error;await advance();});});
$('signout').addEventListener('click',e=>run(e.currentTarget,async()=>{resetLocal('Signing out…');show('none');const {error}=await client.auth.signOut({scope:'local'});if(error){status('Sign-out could not be confirmed. Close this tab.');return;}resetLocal('Signed out.');}));
(async()=>{try{const {data,error}=await client.auth.getSession();if(error)throw error; if(location.hash||location.search)history.replaceState(null,'',location.pathname);if(data.session){$('signout').hidden=false;if(invite){show('password-setup');status('Set your account password.');}else await advance();}else{show('login');status('Sign in with your invited production account.');}}catch{clearSecret();show('login');status('Unable to validate the setup link. Use your invited account or contact your administrator.');}})();
