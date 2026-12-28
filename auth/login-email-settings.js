// Self-service only: official Auth confirmation flow, never admin user or membership mutation.
// Hosted production Auth settings were independently checked read-only before release:
// Secure Email Change and Confirm email are ON. Use the exact configured Site URL;
// the redirect allowlist is empty. Recheck if Auth settings change; never weaken confirmation.
export const LOGIN_EMAIL_CHANGE_RELEASE_VERIFIED=true;
export const LOGIN_EMAIL_REDIRECT='https://kpm-health-care-portal.pages.dev/auth/production-setup';
const normalized=value=>String(value||'').trim().toLowerCase();
export function validLoginEmail(value){
 const email=normalized(value);
 return email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&!email.endsWith('@staff.kpm.invalid');
}
export function eligibleEmailUser(user){
 return !!(user?.id&&user.email_confirmed_at&&validLoginEmail(user.email)&&!user.is_anonymous
 &&user.app_metadata?.kpm_employee!==true&&user.app_metadata?.kpm_password_pending!==true&&user.app_metadata?.kpm_password_recovery!==true);
}
function failure(code){return {ok:false,code};}
function passwordFailure(error){
 if(error?.code==='invalid_credentials'||(!error?.code&&/^invalid login credentials\.?$/i.test(String(error?.message||''))))return 'password';
 if(Number(error?.status)===429)return 'rate';
 return 'password_unavailable';
}
// The separate client never persists, shares or replaces the current account's session.
// Revoking only the short-lived local password-check session leaves the original signed-in session intact.
export async function verifyCurrentLoginPassword(createCheckClient,email,password,userId){
 let checker,hasSession=false,outcome=failure('password_unavailable');
 try{
  checker=createCheckClient();
  const {data,error}=await checker.auth.signInWithPassword({email,password});
  hasSession=!!data?.session;
  if(error)outcome=failure(passwordFailure(error));
  else if(hasSession&&data.user?.id===userId&&data.session.user?.id===userId&&normalized(data.user.email)===normalized(email))outcome={ok:true};
 }catch(error){outcome=failure(passwordFailure(error));}
 finally{
  password='';
  if(hasSession){try{const {error}=await checker.auth.signOut({scope:'local'});if(error)outcome=failure('password_unavailable');}catch{outcome=failure('password_unavailable');}}
 }
 return outcome;
}
// Injectable controller logic: no DOM, no local email/account writes, no privileged Auth API.
export async function requestVerifiedLoginEmailChange({configurationVerified,isCurrent,readIdentity,checkPassword,auth,confirm,newEmail,confirmEmail,password,redirect=LOGIN_EMAIL_REDIRECT}){
 let next=normalized(newEmail);
 if(!configurationVerified)return failure('configuration');
 if(!isCurrent())return failure('session');
 if(!validLoginEmail(next)||next!==normalized(confirmEmail)||!password)return failure('input');
 let before;
 try{before=await readIdentity();}catch{return failure('session');}
 if(!isCurrent()||!eligibleEmailUser(before))return failure('session');
 const oldEmail=normalized(before.email);
 if(oldEmail===next)return failure('same');
 if(!await confirm(oldEmail,next)||!isCurrent())return failure('cancelled');
 let passwordCheck;
 try{passwordCheck=await checkPassword(before.email,password,before.id);}catch{return failure('password_unavailable');}
 finally{password='';}
 if(!isCurrent())return failure('session');
 if(!passwordCheck?.ok)return failure(passwordCheck?.code||'password_unavailable');
 // The password test must not silently replace the main account, even across another tab.
 let current;
 try{current=await readIdentity();}catch{return failure('session');}
 if(!isCurrent()||!eligibleEmailUser(current)||current.id!==before.id||normalized(current.email)!==oldEmail)return failure('session');
 try{
  const {data,error}=await auth.updateUser({email:next},{emailRedirectTo:redirect});
  if(!isCurrent())return failure('session');
  if(error)return failure(Number(error.status)===429?'rate':'request');
  // No immediate success claim. Auth must retain current email until both confirmations.
  if(data?.user?.id!==before.id)return failure('uncertain');
  if(normalized(data.user.email)!==oldEmail)return failure('unexpected');
  let verified;
  try{verified=await readIdentity();}catch{return {ok:true,pending:next,current:oldEmail,confirmedState:false};}
  if(!isCurrent()||verified?.id!==before.id||normalized(verified.email)!==oldEmail)return failure('uncertain');
  return {ok:true,pending:normalized(verified.new_email)||next,current:oldEmail,confirmedState:true,user:verified};
 }catch{return failure('uncertain');}
}
const messageFor={
 configuration:'Email changes are disabled until both-address verification is confirmed by KPM.',
 session:'Your secure session or account changed. Refresh or sign in again before requesting an email change.',
 input:'Enter matching valid new email addresses and your current password.',
 same:'The new email must be different from your current verified login email.',
 password:'Current password is incorrect. No email change request was sent.',
 rate:'Too many requests. Wait before trying again and check your account status.',
 password_unavailable:'Current password could not be verified safely. No email change request was sent.',
 request:'The email change request was not accepted. Your verified login email has not been changed by this page. Check status before retrying.',
 uncertain:'The email change request result could not be confirmed. Refresh account status and check both inboxes before retrying.',
 unexpected:'The authentication service returned an unexpected email change state. Stop and contact KPM support; check your actual verified login email.'
};
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
export function createLoginEmailSettings({host,auth,getScope,readIdentity,createCheckClient,confirm,onVerifiedEmail,configurationVerified=LOGIN_EMAIL_CHANGE_RELEASE_VERIFIED}){
 let generation=0,card=null;
 function hide(){generation++;if(card){for(const p of card.querySelectorAll('input[type=password]'))p.value='';card.remove();card=null;}}
 async function show(){
  hide();const scope=getScope();if(!scope)return;
  const token=generation,live=()=>token===generation&&getScope()?.key===scope.key;
  const verifiedIdentity=()=>readIdentity(scope);
  card=el('section',undefined,'panel');card.id='login-email-settings';card.setAttribute('aria-labelledby','login-email-heading');
  const title=el('h3','Change Login Email');title.id='login-email-heading';
  const explanation=el('p','Change only your own verified email sign-in. Your account ID, hospital access, license, password and records stay the same. Both the current and new inboxes must confirm.','muted');
  const current=el('p','Checking your verified email…'),pending=el('p',undefined,'notice');pending.hidden=true;pending.setAttribute('role','status');
  const launch=el('button','Change Login Email','secondary');launch.type='button';launch.disabled=true;
  const refresh=el('button','Refresh email status','secondary');refresh.type='button';refresh.disabled=true;
  const actions=el('div',undefined,'branding-actions');actions.append(launch,refresh);
  const feedback=el('p');feedback.setAttribute('role','status');feedback.setAttribute('aria-live','polite');
  const form=el('form');form.hidden=true;
  function field(id,label,type,autocomplete,max){const l=el('label',label),i=el('input');l.htmlFor=id;i.id=id;i.type=type;i.autocomplete=autocomplete;i.maxLength=max;i.required=true;form.append(l,i);return i;}
  const email=field('login-email-new','New login email','email','email',254),repeat=field('login-email-repeat','Confirm new login email','email','off',254),password=field('login-email-password','Current password','password','current-password',1024);
  const submit=el('button','Send verification emails','primary');submit.type='submit';const cancel=el('button','Cancel','secondary');cancel.type='button';
  const controls=el('div',undefined,'branding-actions');controls.append(submit,cancel);form.append(controls);
  card.append(title,explanation,current,pending,actions,form,feedback);host.append(card);
  let busy=false,currentUser=null;
  function clearForm(){email.value='';repeat.value='';password.value='';form.hidden=true;}
  function render(user){
   if(!live())return;
   currentUser=user;current.textContent='Current verified login email: '+user.email;
   onVerifiedEmail?.(user);
   const waiting=normalized(user.new_email);
   pending.hidden=!waiting;
   pending.textContent=waiting?'Pending email change to '+waiting+'. Confirm the links in both inboxes; continue using your current verified email until authentication confirms the change.':'';
   launch.textContent=waiting?'Request email verification again':'Change Login Email';
   launch.disabled=!configurationVerified||busy;refresh.disabled=busy;
  }
  async function refreshState(){
   if(!live())return;refresh.disabled=true;launch.disabled=true;
   try{
    const user=await verifiedIdentity();if(!live())return;
    if(!eligibleEmailUser(user)){hide();return;}
    render(user);feedback.textContent=configurationVerified?'Latest verified account status loaded.':messageFor.configuration;
   }catch{if(live()){current.textContent='Verified email status could not be loaded.';currentUser=null;launch.disabled=true;refresh.disabled=false;feedback.textContent=messageFor.session;}}
  }
  launch.onclick=()=>{if(!live()||busy||!currentUser||!configurationVerified)return;clearForm();form.hidden=false;feedback.textContent='';email.focus();};
  cancel.onclick=()=>{if(!busy)clearForm();};
  refresh.onclick=()=>{if(!busy){clearForm();void refreshState();}};
  form.onsubmit=async event=>{
   event.preventDefault();if(busy||!live()||!configurationVerified||!form.reportValidity())return;
   busy=true;launch.disabled=true;refresh.disabled=true;submit.disabled=true;cancel.disabled=true;
   const next=email.value,again=repeat.value;let secret=password.value;password.value='';
   try{
    const result=await requestVerifiedLoginEmailChange({configurationVerified,isCurrent:live,readIdentity:verifiedIdentity,
     checkPassword:(old,pwd,id)=>verifyCurrentLoginPassword(createCheckClient,old,pwd,id),auth,
     confirm:(old,next)=>confirm('Request a login email change from '+old+' to '+next+'? Both inboxes must confirm. Until then your current login stays active.',{title:'Confirm login email change',button:'Send verification emails'}),
     newEmail:next,confirmEmail:again,password:secret});
    if(!live())return;
    if(result.ok){
     if(result.user)render(result.user);
     pending.hidden=false;pending.textContent='Verification request submitted for '+result.pending+'. Check both inboxes. Your verified login email is still '+result.current+' until the change is confirmed.';
     feedback.textContent=result.confirmedState?'Request accepted. It is pending; the email has not changed.':'Request accepted. Refresh status to verify the current account before retrying.';
     clearForm();
    }else if(result.code!=='cancelled'){feedback.textContent=messageFor[result.code]||messageFor.uncertain;if(result.code==='unexpected'||result.code==='uncertain'||result.code==='session')clearForm();}
   }catch{if(live())feedback.textContent=messageFor.uncertain;}
   finally{secret='';password.value='';busy=false;if(live()){launch.disabled=!configurationVerified||!currentUser;refresh.disabled=false;submit.disabled=false;cancel.disabled=false;}}
  };
  await refreshState();
 }
 return {show,hide};
}
