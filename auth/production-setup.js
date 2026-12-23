import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.49.4';
const $=id=>document.getElementById(id);
const status=s=>{$('status').textContent=s;};
const type=new URLSearchParams(location.hash.slice(1)).get('type');
const invite=type==='invite'||type==='recovery';
const client=createClient('https://whkiqnytlecomiucyyeg.supabase.co',"sb_publishable_fyXsOSIl3es7pfmqFlx_6A_BqTFF6e2",{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:true}});
let factorId=null;
function show(id){for(const x of ['login','password-setup','enroll','qr','verify','done'])$(x).hidden=x!==id;}
function clearSecret(){$('qr-image').removeAttribute('src');$('setup-key').textContent='';$('qr').hidden=true;$('factor').value='';}
async function advance(){
  clearSecret();
  const {data,error}=await client.auth.mfa.getAuthenticatorAssuranceLevel();
  if(error)throw error;
  $('signout').hidden=false;
  if(data.currentLevel==='aal2'){show('done');status('Secure session established.');return;}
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
$('signout').addEventListener('click',e=>run(e.currentTarget,async()=>{clearSecret();const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;factorId=null;$('signout').hidden=true;show('login');status('Signed out.');}));
(async()=>{try{const {data,error}=await client.auth.getSession();if(error)throw error; if(location.hash||location.search)history.replaceState(null,'',location.pathname);if(data.session){$('signout').hidden=false;if(invite){show('password-setup');status('Set your account password.');}else await advance();}else{show('login');status('Sign in with your invited production account.');}}catch{clearSecret();show('login');status('Unable to validate the setup link. Use your invited account or contact your administrator.');}})();
