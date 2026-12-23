import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {createClinicalWorkspace} from './clinical-workspace.js';
const $=id=>document.getElementById(id);
const clinical=createClinicalWorkspace($('clinical-workspace'),$('clinical-nav'),()=>{},()=>setWorkspaceTab('readiness'));
let verifiedClinicalItems=[];
const status=s=>{$('status').textContent=s;};
function employeeAlias(username){
  username=username.trim().toLowerCase();
  if(!/^[a-z0-9][a-z0-9._-]{2,47}$/.test(username)||username.includes('..')||username.endsWith('.'))throw Error('Invalid employee login');
  return username+'@staff.kpm.invalid';
}
function loginMode(){const employee=$('login-mode').value==='employee';$('email-login-fields').hidden=employee;$('employee-login-fields').hidden=!employee;$('email').disabled=employee;$('email').required=!employee;for(const id of ['login-username']){$(id).disabled=!employee;$(id).required=employee;}$('password').value='';}
$('login-mode').addEventListener('change',loginMode);
function staffMode(){const email=$('staff-login-type').value==='email';$('staff-email-fields').hidden=!email;$('staff-username-fields').hidden=email;$('staff-email').disabled=!email;$('staff-email').required=email;for(const id of ['staff-username','staff-temp-password']){$(id).disabled=email;$(id).required=!email;}$('staff-username-label').textContent=$('staff-login-type').value==='employee_name'?'Employee name / username':'Employee ID';$('staff-invite-button').textContent=email?'Create staff invitation link':'Create employee account';}
function clearEmployeeSecret(){$('staff-temp-password').value='';$('staff-temp-password').type='password';$('staff-toggle-password').textContent='Show password';}
$('staff-login-type').addEventListener('change',()=>{clearStaffLink();clearEmployeeSecret();staffMode();});
$('staff-toggle-password').addEventListener('click',()=>{const p=$('staff-temp-password');p.type=p.type==='password'?'text':'password';$('staff-toggle-password').textContent=p.type==='password'?'Show password':'Hide password';});
$('staff-generate-password').addEventListener('click',()=>{const bytes=crypto.getRandomValues(new Uint8Array(18));$('staff-temp-password').value='Kp!'+Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');});
const fragment=new URLSearchParams(location.hash.slice(1));
const type=fragment.get('type');
let inviteToken=type==='invite'?fragment.get('token_hash'):null;
if(inviteToken)history.replaceState(null,'',location.pathname);
const invite=type==='invite'||type==='recovery';
const publicKey="sb_publishable_fyXsOSIl3es7pfmqFlx_6A_BqTFF6e2";
const client=createClient('https://whkiqnytlecomiucyyeg.supabase.co',publicKey,{auth:{persistSession:true,autoRefreshToken:true,storageKey:'kpm-production-auth-v2',detectSessionInUrl:true}});
let factorId=null,accessVersion=0,manageVersion=0,staffVersion=0;
const IDLE_MS=24*60*60*1000;
let idleKey=null,idleTimer=null,idleEnding=false,lastWrite=0;
function sessionIdentity(session){
  const value=session?.access_token?.split('.')[1];if(!value)throw Error('Missing session id');
  const padded=value.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(value.length/4)*4,'=');
  const id=JSON.parse(atob(padded)).session_id;if(typeof id!=='string'||!id)throw Error('Missing session id');
  return id;
}
function stopIdle(remove=false){clearTimeout(idleTimer);if(remove&&idleKey){try{localStorage.removeItem(idleKey);localStorage.removeItem(idleKey+':password-setup');}catch{}}idleKey=null;lastWrite=0;}
function idleLast(){try{const n=Number(localStorage.getItem(idleKey));return Number.isFinite(n)&&n>0&&n<=Date.now()+60000?n:0;}catch{return 0;}}
function idleRemaining(){const last=idleLast();return last?Math.max(0,IDLE_MS-(Date.now()-last)):0;}
async function endIdle(){
  if(idleEnding)return;idleEnding=true;stopIdle(true);resetLocal('Signed out after 24 hours of inactivity.');
  try{await client.auth.signOut({scope:'local'});}catch{}finally{idleEnding=false;status('Signed out after 24 hours of inactivity.');}
}
function scheduleIdle(){
  clearTimeout(idleTimer);if(!idleKey)return;
  const remaining=idleRemaining();if(!remaining){void endIdle();return;}
  idleTimer=setTimeout(scheduleIdle,Math.min(remaining,2147483647));
}
function startIdle(session,fresh=false){
  stopIdle();idleKey='kpm-idle-v2:'+sessionIdentity(session);
  if(fresh){localStorage.setItem(idleKey,String(Date.now()));lastWrite=Date.now();}
  if(!idleRemaining()){void endIdle();return false;}
  scheduleIdle();return true;
}
function noteActivity(event){
  if(!idleKey||document.hidden||!event.isTrusted)return;
  if(!idleRemaining()){void endIdle();return;}
  if(Date.now()-lastWrite>=30000){try{localStorage.setItem(idleKey,String(Date.now()));lastWrite=Date.now();}catch{void endIdle();return;}}
  scheduleIdle();
}
for(const event of ['pointerdown','keydown','scroll','touchstart'])window.addEventListener(event,noteActivity,{passive:true,capture:true});
window.addEventListener('storage',event=>{if(idleKey&&event.key===idleKey)scheduleIdle();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&idleKey)scheduleIdle();});
window.addEventListener('focus',()=>{if(idleKey)scheduleIdle();});
function passwordSetupPending(){try{return !!idleKey&&localStorage.getItem(idleKey+':password-setup')==='1';}catch{return false;}}
function markPasswordSetup(pending){if(!idleKey)return;if(pending)localStorage.setItem(idleKey+':password-setup','1');else localStorage.removeItem(idleKey+':password-setup');}
let workspaceMode=null, canManageStaff=false, superRows=[],readOnlySession=false;
function show(id){
  for(const x of ['login','accept-invitation','password-setup','employee-password-change','limited-account','enroll','qr','verify','done','hospital-admin','admin'])$(x).hidden=x!==id;
  const dashboard=id==='admin'||id==='hospital-admin';
  $('production-card').classList.toggle('production-admin',dashboard);
  $('production-shell').classList.toggle('production-workspace',dashboard);
  $('production-sidebar').hidden=!dashboard;$('production-topbar').hidden=!dashboard;
  $('release-panel').hidden=true;$('account-security-panel').hidden=true;$('readonly-notice').hidden=true;
  if(!dashboard){clinical.reset();verifiedClinicalItems=[];workspaceMode=null;canManageStaff=false;$('workspace-name').textContent='KPM Health Care';$('workspace-role').textContent='';$('production-nav').classList.remove('mobile-open');$('mobile-nav').setAttribute('aria-expanded','false');}
  $('page-heading').textContent=id==='admin'?'Super Admin Dashboard':id==='hospital-admin'?'Hospital Admin Dashboard':'Secure your hospital account';
  $('setup-description').hidden=id==='admin'||id==='hospital-admin'||id==='limited-account';
  if(id==='limited-account')$('page-heading').textContent='Your KPM account';
}
function clearAccess(){
  readOnlySession=false;verifiedClinicalItems=[];clinical.reset();$('limited-identity').textContent='';$('security-status').textContent='';clearEmployeeSecret();$('staff-username').value='';$('employee-new-password').value='';$('employee-confirm-password').value='';
  for(const id of ['own-count','own-approved','own-active'])$(id).textContent='—';
  accessVersion++;
  manageVersion++;$('manage-list').replaceChildren();$('manage-hospital').replaceChildren();$('manage-result').hidden=true;$('manage-status').textContent='';$('manage-hospital').disabled=false;$('own-hospitals').replaceChildren();$('hospital-admin-email').textContent='';$('hospital-admin').hidden=true;
  staffVersion++;clearStaffLink();$('staff-onboarding').hidden=true;$('staff-table').replaceChildren();$('staff-hospital').replaceChildren();$('staff-hospital').disabled=false;$('staff-email').value='';$('staff-role').value='';$('staff-login-type').value='employee_id';$('staff-status').textContent='';staffBusy(false);
  clearInvitation();$('invite-hospital').replaceChildren();$('invite-email').value='';$('invite-status').textContent='';
  $('admin-email').textContent='';superRows=[];$('super-hospital-search').value='';$('hospital-chart-label').textContent='Loading hospital status.';$('active-bar').value=0;$('inactive-bar').value=0;$('new-hospital-name').value='';$('new-hospital-code').value='';$('create-hospital-status').textContent='';$('create-hospital-btn').disabled=false;
  $('hospital-list').replaceChildren();
  for(const id of ['hospital-count','active-count','inactive-count'])$(id).textContent='—';
  $('admin').hidden=true;
}
function resetLocal(message){
  stopIdle();clearAccess();clearSecret();inviteToken=null;factorId=null;$('signout').hidden=true;show('login');status(message);
}
async function loadAccess(){
  clearAccess();const version=accessVersion;show('done');
  $('access-message').textContent='Checking your production permissions…';status('Checking secure access…');
  try{
    const {data:s,error:se}=await client.auth.getSession();if(se||!s.session)throw Error();
    const {data:a,error:ae}=await client.auth.mfa.getAuthenticatorAssuranceLevel();if(ae||a.currentLevel!=='aal2')throw Error();
    if(!idleKey||!idleRemaining()){void endIdle();return;}
    const [{data:u,error:ue},{data:role,error:re}]=await Promise.all([client.auth.getUser(),client.from('platform_admins').select('user_id').eq('user_id',s.session.user.id).maybeSingle()]);if(ue||!u.user||u.user.id!==s.session.user.id||re)throw Error();
    if(version!==accessVersion)return;
    if(!role){
      const {response,data:own}=await staffRequest({action:'self'});
      if(version!==accessVersion)return;
      if(response.ok&&own.password_change_required){show('employee-password-change');status('Authenticator verified. Set your private password to continue.');return;}
      if(response.ok&&Array.isArray(own.items)&&own.items.length){
        $('hospital-admin-email').textContent=u.user.app_metadata?.kpm_employee===true?u.user.app_metadata.kpm_username:u.user.email||'Authorized administrator';
        for(const h of own.items){const article=document.createElement('article'),title=document.createElement('h2'),p=document.createElement('p'),state=document.createElement('p');
          title.textContent=h.name+' ('+h.code+')';
          p.textContent=roleLabel(h.role)+' onboarding: '+(h.approved?'Approved':'Pending approval');
          state.textContent='Hospital: '+(h.hospital_active?'Active':'Inactive / production hold')+' · Membership: '+(h.membership_active?'Active':'Inactive');
          article.append(title,p,state);$('own-hospitals').append(article);
        }
        const isAdmin=own.items.some(h=>h.role==='hospital_admin');
        $('own-role').textContent=isAdmin?'Hospital Admin':Array.from(new Set(own.items.map(h=>roleLabel(h.role)))).join(' · ');
        const eligible=own.items.filter(h=>h.can_manage);
        for(const h of eligible){const o=document.createElement('option');o.value=h.id;o.textContent=h.name+' ('+h.code+')';$('staff-hospital').append(o);}
        $('own-count').textContent=new Set(own.items.map(h=>h.id)).size;$('own-approved').textContent=own.items.filter(h=>h.approved).length;$('own-active').textContent=own.items.filter(h=>h.membership_active).length;
        show('hospital-admin');verifiedClinicalItems=own.items;workspaceMode=isAdmin?'hospital':'staff';canManageStaff=eligible.length>0;
        $('workspace-name').textContent=own.items.length===1?own.items[0].name:'Assigned hospitals';
        $('workspace-role').textContent=isAdmin?'Hospital Admin':Array.from(new Set(own.items.map(h=>roleLabel(h.role)))).join(' · ');
        configureNavigation();
        status('Secure session established. Hospital onboarding status loaded.');
        return;
      }
      $('access-message').textContent='Two-step verification is active. Hospital staff access could not be confirmed. Contact KPM Health Care.';status('Secure session established.');return;
    }
    const {data:rows,error:he}=await client.from('hospitals').select('id,name,code,active').order('name').limit(1000);if(he)throw he;
    if(version!==accessVersion)return;
    superRows=rows;renderSuperRows();
    $('admin-email').textContent=u.user.email||'Authorized administrator';
    $('hospital-count').textContent=rows.length;
    $('active-count').textContent=rows.filter(h=>h.active).length;
    $('inactive-count').textContent=rows.filter(h=>!h.active).length;
    const aCount=rows.filter(h=>h.active).length,iCount=rows.length-aCount;
    $('active-bar').value=aCount;$('inactive-bar').value=iCount;
    $('active-bar').max=Math.max(rows.length,1);$('inactive-bar').max=Math.max(rows.length,1);
    $('hospital-chart-label').textContent=aCount+' active · '+iCount+' inactive';
    $('hospital-chart').setAttribute('aria-label','Hospital status: '+aCount+' active, '+iCount+' inactive');
    const options=rows.filter(h=>!h.active).map(h=>{const o=document.createElement('option');o.value=h.id;o.textContent=h.name+' ('+h.code+')';return o;});
    const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent=options.length?'Select hospital':'No inactive hospitals';placeholder.disabled=true;placeholder.selected=true;
    $('invite-hospital').replaceChildren(placeholder,...options);
    $('create-invite').disabled=!options.length;
    const manageOptions=rows.map(h=>{const o=document.createElement('option');o.value=h.id;o.textContent=h.name+' ('+h.code+')';return o;});
    const managePlaceholder=document.createElement('option');managePlaceholder.value='';managePlaceholder.textContent='Select hospital';managePlaceholder.disabled=true;managePlaceholder.selected=true;
    $('manage-hospital').replaceChildren(managePlaceholder,...manageOptions);
    $('check-onboarding').disabled=!manageOptions.length;
    if(rows.length===1)$('manage-hospital').value=rows[0].id;
    show('admin');workspaceMode='super';$('workspace-name').textContent='KPM platform';$('workspace-role').textContent='Super Admin';configureNavigation();status('Secure session established. Production access verified.');

  }catch{
    if(version!==accessVersion)return;
    clearAccess();show('done');$('access-message').textContent='Production permissions could not be verified. No hospital data is displayed. Sign out and sign in again if retry fails.';status('Unable to verify production access.');
  }
}
client.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'){stopIdle(true);resetLocal(idleEnding?'Signed out after 24 hours of inactivity.':'Signed out.');return;}if(idleKey&&session&&(event==='SIGNED_IN'||event==='TOKEN_REFRESHED')){try{if(idleKey!=='kpm-idle-v2:'+sessionIdentity(session))resetLocal('Account changed in another tab. Refresh to reopen your session.');}catch{resetLocal('Session could not be verified. Refresh to continue.');}}});
$('retry-access').addEventListener('click',e=>run(e.currentTarget,loadAccess));
$('refresh-hospitals').addEventListener('click',e=>run(e.currentTarget,refreshWorkspace));
async function onboardingRequest(payload){
  const {data:s,error}=await client.auth.getSession();if(error||!s.session)throw Error();
  const response=await fetch('https://whkiqnytlecomiucyyeg.supabase.co/functions/v1/hospital-onboarding',{method:'POST',headers:{Authorization:'Bearer '+s.session.access_token,apikey:publicKey,'Content-Type':'application/json'},body:JSON.stringify(payload),cache:'no-store'});
  return {response,data:await response.json()};
}
async function reviewOnboarding(action='status',user_id){
  const hospital_id=$('manage-hospital').value;if(!hospital_id)return;
  const v=accessVersion,seq=++manageVersion;
  $('manage-result').hidden=true;$('manage-list').replaceChildren();$('manage-status').textContent=action==='status'?'Checking administrator onboarding…':'Recording onboarding decision…';
  $('check-onboarding').disabled=true;$('manage-hospital').disabled=true;
  try{
    const {response,data}=await onboardingRequest({action,hospital_id,user_id});
    if(v!==accessVersion||seq!==manageVersion)return;
    if(!response.ok){$('manage-status').textContent=typeof data.error==='string'?data.error:'Unable to review onboarding.';return;}
    for(const m of data.administrators){
      const tr=document.createElement('tr');
      for(const value of [m.email,m.verified?'Verified':'Pending',m.mfa?'Verified':'Pending',m.approved?'Approved':'Pending approval']){
        const td=document.createElement('td');td.textContent=value;tr.append(td);
      }
      const td=document.createElement('td'),button=document.createElement('button');button.type='button';button.className='secondary';button.textContent=m.approved?'Revoke approval':'Approve onboarding';
      button.disabled=!!data.hospital_active||!!m.membership_active||(!m.approved&&(!m.verified||!m.mfa));
      button.addEventListener('click',()=>{
        const next=m.approved?'revoke':'approve';
        if(window.confirm((m.approved?'Revoke onboarding approval for ':'Confirm the authorized identity and approve onboarding for ')+m.email+'? Hospital activation and clinical access are unchanged.'))void reviewOnboarding(next,m.user_id);
      });
      td.append(button);tr.append(td);$('manage-list').append(tr);
    }
    if(!data.administrators.length){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=5;td.textContent='No hospital administrator invited yet.';tr.append(td);$('manage-list').append(tr);}
    $('clinical-state').textContent=data.hospital_active?'Active':'Inactive / production hold';
    $('manage-result').hidden=false;$('manage-status').textContent=action==='approve'?'Onboarding approval recorded. Hospital remains inactive.':action==='revoke'?'Onboarding approval revoked.':'Administrator verification status updated.';
  }catch{if(v===accessVersion&&seq===manageVersion)$('manage-status').textContent='Unable to check onboarding. Try again.';}
  finally{if(v===accessVersion&&seq===manageVersion){$('check-onboarding').disabled=false;$('manage-hospital').disabled=false;}}
}
$('manage-form').addEventListener('submit',e=>{e.preventDefault();void reviewOnboarding();});
$('manage-hospital').addEventListener('change',()=>{manageVersion++;$('manage-result').hidden=true;$('manage-list').replaceChildren();$('manage-status').textContent='';void reviewOnboarding();});
$('refresh-own').addEventListener('click',e=>run(e.currentTarget,refreshWorkspace));
const roleLabel=role=>({hospital_admin:'Hospital Admin',doctor:'Doctor / clinician',nurse:'Nurse',receptionist:'Receptionist',accountant:'Billing / accountant',pharmacist:'Pharmacist',lab_technician:'Lab technician'}[role]||role);
async function staffRequest(payload){
  const {data:s,error}=await client.auth.getSession();if(error||!s.session)throw Error();
  const response=await fetch('https://whkiqnytlecomiucyyeg.supabase.co/functions/v1/hospital-staff-onboarding',{method:'POST',headers:{Authorization:'Bearer '+s.session.access_token,apikey:publicKey,'Content-Type':'application/json'},body:JSON.stringify(payload),cache:'no-store'});
  return {response,data:await response.json()};
}
function clearStaffLink(){$('staff-link').value='';$('staff-email-draft').removeAttribute('href');$('staff-invite-result').hidden=true;}
function staffBusy(busy){for(const id of ['staff-hospital','staff-refresh','staff-invite-button','staff-login-type','staff-email','staff-role','staff-username','staff-temp-password','staff-generate-password','staff-toggle-password'])$(id).disabled=busy;if(!busy)staffMode();}
async function refreshStaff(action='list',target={}){
  const hospital_id=$('staff-hospital').value;if(!hospital_id)return;
  const v=accessVersion,seq=++staffVersion;staffBusy(true);$('staff-table').replaceChildren();$('staff-status').textContent='Checking staff onboarding…';
  try{
    const {response,data}=await staffRequest({action,hospital_id,...target});
    if(v!==accessVersion||seq!==staffVersion)return;
    if(!response.ok){$('staff-status').textContent=data.error||'Staff access could not be verified.';return;}
    for(const m of data.staff){const tr=document.createElement('tr');
      const login=m.account_type==='employee'?m.username+' (employee)':m.email;
      for(const val of [login,roleLabel(m.role),m.verified?'Complete':'Pending',m.mfa?'Verified':'Pending',m.approved?'Approved':'Pending approval']){const td=document.createElement('td');td.textContent=val;tr.append(td);}
      const td=document.createElement('td'),btn=document.createElement('button');btn.type='button';btn.className='secondary';btn.textContent=m.approved?'Revoke approval':'Approve onboarding';btn.disabled=m.membership_active||(!m.approved&&(!m.verified||!m.mfa));
      btn.addEventListener('click',()=>{if(window.confirm((m.approved?'Revoke onboarding for ':'Approve identity onboarding for ')+login+'? Clinical access remains inactive.'))void refreshStaff(m.approved?'revoke':'approve',{user_id:m.user_id,role:m.role});});td.append(btn);tr.append(td);$('staff-table').append(tr);
    }
    if(!data.staff.length){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=6;td.textContent='No staff invited yet.';tr.append(td);$('staff-table').append(tr);}
    $('staff-status').textContent=action==='approve'?'Staff onboarding approved.':action==='revoke'?'Staff onboarding approval revoked.':'Staff directory updated.';
  }catch{if(v===accessVersion&&seq===staffVersion)$('staff-status').textContent='Could not load staff. Try again.';}
  finally{if(v===accessVersion&&seq===staffVersion)staffBusy(false);}
}
$('staff-refresh').addEventListener('click',()=>void refreshStaff());
$('staff-hospital').addEventListener('change',()=>{clearStaffLink();clearEmployeeSecret();$('staff-username').value='';void refreshStaff();});
$('staff-email').addEventListener('input',clearStaffLink);$('staff-role').addEventListener('change',clearStaffLink);
$('staff-invite-form').addEventListener('submit',e=>{
  e.preventDefault();const hospital_id=$('staff-hospital').value,email=$('staff-email').value.trim(),role=$('staff-role').value,login_type=$('staff-login-type').value,username=$('staff-username').value.trim(),password=$('staff-temp-password').value;const employee=login_type!=='email';if(employee&&!window.confirm('Create this employee account? Make sure you have securely recorded the temporary password to share privately.'))return;const v=accessVersion,seq=++staffVersion;clearStaffLink();clearEmployeeSecret();staffBusy(true);$('staff-status').textContent=employee?'Creating employee account…':'Creating staff invitation…';
  (async()=>{try{
    const {response,data}=await staffRequest(employee?{action:'create_employee',hospital_id,role,username,password,login_type}:{action:'invite',hospital_id,email,role});if(v!==accessVersion||seq!==staffVersion)return;
    if(!response.ok){$('staff-status').textContent=data.error||'Unable to create invitation.';return;}
    if(employee){$('staff-username').value='';await refreshStaff();if(v===accessVersion)$('staff-status').textContent='Employee account created. Login: '+data.username+'. Share the temporary password privately; clinical access is pending.';return;}
    const link=new URL(data.link);if(link.origin!==location.origin||!['/auth/production-setup.html','/auth/production-setup'].includes(link.pathname)||!new URLSearchParams(link.hash.slice(1)).get('token_hash'))throw Error();
    $('staff-link').value=link.href;$('staff-email-draft').href='mailto:'+encodeURIComponent(email)+'?subject='+encodeURIComponent('KPM Health Care staff invitation')+'&body='+encodeURIComponent('Your private KPM account invitation (do not share):\n\n'+link.href+'\n\nSet a password and authenticator. Clinical access remains pending.');
    $('staff-invite-result').hidden=false;$('staff-status').textContent='Invitation created. Send it privately to '+email+'. Refresh staff to view the pending account.';
  }catch{if(v===accessVersion&&seq===staffVersion)$('staff-status').textContent='Unable to create invitation. Contact KPM if the issue persists.';}finally{if(v===accessVersion&&seq===staffVersion)staffBusy(false);}})();
});
$('staff-copy').addEventListener('click',async()=>{try{await navigator.clipboard.writeText($('staff-link').value);$('staff-status').textContent='Invitation copied. Share privately.';}catch{$('staff-link').select();$('staff-status').textContent='Copy the selected link manually.';}});
$('staff-hide').addEventListener('click',()=>{clearStaffLink();$('staff-status').textContent='Invitation hidden.';});
function renderSuperRows(){
  const query=$('super-hospital-search').value.trim().toLowerCase();const rows=superRows.filter(h=>(h.name+' '+h.code).toLowerCase().includes(query));const frag=document.createDocumentFragment();
  for(const h of rows){const tr=document.createElement('tr');for(const value of [h.name,h.code,h.active?'Active':'Inactive / onboarding pending']){const td=document.createElement('td');td.textContent=value;tr.append(td);}
    const td=document.createElement('td'),b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=readOnlySession?'Verification required':'Review';b.disabled=readOnlySession;b.addEventListener('click',()=>{if(workspaceMode!=='super'||readOnlySession)return;$('manage-hospital').value=h.id;setWorkspaceTab('hospitals');});td.append(b);tr.append(td);frag.append(tr);}
  if(!rows.length){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=4;td.textContent='No matching hospitals found.';tr.append(td);frag.append(tr);}$('hospital-list').replaceChildren(frag);
}
$('super-hospital-search').addEventListener('input',renderSuperRows);
$('open-create').addEventListener('click',()=>setWorkspaceTab('create'));
$('quick-review').addEventListener('click',()=>setWorkspaceTab('hospitals'));
$('quick-invite').addEventListener('click',()=>setWorkspaceTab('invite'));
$('quick-release').addEventListener('click',()=>setWorkspaceTab('readiness'));
$('create-hospital-form').addEventListener('submit',e=>{
  e.preventDefault();if(workspaceMode!=='super')return;const v=accessVersion,name=$('new-hospital-name').value.trim(),code=$('new-hospital-code').value.trim().toUpperCase();
  if(!window.confirm('Create inactive production hospital '+name+' ('+code+')? Clinical access will remain disabled.'))return;
  $('create-hospital-btn').disabled=true;$('create-hospital-status').textContent='Staging hospital…';
  (async()=>{try{const {data:s,error}=await client.auth.getSession();if(error||!s.session)throw Error();const response=await fetch('https://whkiqnytlecomiucyyeg.supabase.co/functions/v1/hospital-create',{method:'POST',headers:{Authorization:'Bearer '+s.session.access_token,apikey:publicKey,'Content-Type':'application/json'},body:JSON.stringify({name,code}),cache:'no-store'});const data=await response.json();if(v!==accessVersion)return;
    if(!response.ok){$('create-hospital-status').textContent=data.error||'Hospital could not be created.';return;}
    await loadAccess();if(workspaceMode==='super'){status('Hospital '+data.hospital.code+' staged successfully. Clinical access remains disabled.');}
  }catch{if(v===accessVersion)$('create-hospital-status').textContent='Unable to confirm creation. Refresh the directory before retrying.';}finally{if(v===accessVersion)$('create-hospital-btn').disabled=false;}})();
});
function configureNavigation(){
  if(readOnlySession)clinical.reset();else clinical.configure(workspaceMode,verifiedClinicalItems);
  $('nav-create').hidden=readOnlySession||workspaceMode!=='super';$('nav-hospitals').hidden=readOnlySession||workspaceMode!=='super';$('nav-invite').hidden=readOnlySession||workspaceMode!=='super';$('nav-staff').hidden=readOnlySession||!canManageStaff;
  $('staff-shortcut').hidden=readOnlySession||!canManageStaff;
  for(const id of ['open-create','quick-review','quick-invite'])$(id).disabled=readOnlySession;
  $('readonly-notice').hidden=!readOnlySession;$('session-pill').textContent=readOnlySession?'Read-only · 2FA off':'Secure session';
  $('security-state').className='security-state '+(readOnlySession?'off':'on');$('security-state').textContent=readOnlySession?'Disabled':'Enabled';
  $('security-description').textContent=readOnlySession?'Two-factor authentication is currently off. You can view the dashboard. Turn it on to unlock protected operations.':'Authenticator verification protects your hospital account. You may turn it off for a read-only dashboard, but protected actions require verification.';
  $('security-disable-notice').hidden=readOnlySession;$('disable-mfa').hidden=readOnlySession;$('security-enable').hidden=!readOnlySession;
  setWorkspaceTab('overview');
}
function setWorkspaceTab(tab){
  if(!workspaceMode)return;
  const allowed=readOnlySession?['overview','readiness','security']:workspaceMode==='super'?['overview','create','hospitals','invite','readiness','security']:canManageStaff?['overview','staff','readiness','security']:['overview','readiness','security'];
  if(!allowed.includes(tab)&&!clinical.allowed().includes(tab))return;
  clinical.hide();
  $('hospital-overview').hidden=tab!=='overview';$('platform-overview').hidden=tab!=='overview';
  $('staff-onboarding').hidden=!(tab==='staff'&&canManageStaff);
  $('platform-create').hidden=!(tab==='create'&&workspaceMode==='super');
  $('platform-management').hidden=!(tab==='hospitals'&&workspaceMode==='super');
  $('platform-invite').hidden=!(tab==='invite'&&workspaceMode==='super');
  $('hospital-hold').hidden=tab!=='overview';$('platform-hold').hidden=tab!=='overview';
  $('release-panel').hidden=tab!=='readiness';$('account-security-panel').hidden=tab!=='security';
  const titles={overview:workspaceMode==='super'?'Super Admin Dashboard':workspaceMode==='hospital'?'Hospital Admin Dashboard':$('workspace-role').textContent+' Dashboard',create:'Add hospital',hospitals:'Hospital management',staff:'Staff management',invite:'Invite hospital administrator',readiness:'Production release status',security:'Account security'};
  const title=titles[tab]||clinical.title(tab);$('page-heading').textContent=title;$('workspace-breadcrumb').textContent=title;
  if(clinical.allowed().includes(tab))clinical.show(tab);
  for(const b of $('production-nav').querySelectorAll('[data-tab]')){const active=b.dataset.tab===tab;b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');}
  $('production-nav').classList.remove('mobile-open');$('mobile-nav').setAttribute('aria-expanded','false');
  if(tab==='staff'&&canManageStaff)void refreshStaff();
  if(tab==='hospitals'&&workspaceMode==='super'&&$('manage-hospital').value)void reviewOnboarding();
}
$('production-nav').addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(b&&!b.hidden)setWorkspaceTab(b.dataset.tab);});
$('open-staff').addEventListener('click',()=>setWorkspaceTab('staff'));
$('sidebar-signout').addEventListener('click',()=>$('signout').click());
$('mobile-nav').addEventListener('click',()=>{const open=$('production-nav').classList.toggle('mobile-open');$('mobile-nav').setAttribute('aria-expanded',String(open));});
function clearInvitation(){
  $('invite-link').value='';$('email-invite').removeAttribute('href');$('invite-result').hidden=true;
}
$('invite-form').addEventListener('submit',e=>{
  e.preventDefault();const v=accessVersion,button=$('create-invite');button.disabled=true;clearInvitation();
  const email=$('invite-email').value.trim(),hospital=$('invite-hospital').value;
  $('invite-status').textContent='Creating a secure invitation…';
  (async()=>{try{
    const {data:s,error:se}=await client.auth.getSession();if(se||!s.session)throw Error();
    const response=await fetch('https://whkiqnytlecomiucyyeg.supabase.co/functions/v1/hospital-admin-invite',{method:'POST',headers:{Authorization:'Bearer '+s.session.access_token,apikey:publicKey,'Content-Type':'application/json'},body:JSON.stringify({email,hospital_id:hospital}),cache:'no-store'});
    const data=await response.json();
    if(v!==accessVersion)return;
    if(!response.ok){$('invite-status').textContent=typeof data.error==='string'?data.error:'Invitation could not be created.';return;}
    const link=new URL(data.link);
    if(link.origin!==location.origin||!['/auth/production-setup.html','/auth/production-setup'].includes(link.pathname)||!new URLSearchParams(link.hash.slice(1)).get('token_hash'))throw Error();
    $('invite-link').value=link.href;
    $('email-invite').href='mailto:'+encodeURIComponent(email)+'?subject='+encodeURIComponent('Your KPM Health Care invitation')+'&body='+encodeURIComponent('You have been invited to set up your KPM Health Care hospital administrator account. Open this private link and set your own password and authenticator. Do not share the link.\n\n'+link.href+'\n\nHospital access remains pending approval.');
    $('invite-result').hidden=false;$('invite-status').textContent='Invitation created. Send the link directly to '+email+'.';
  }catch{if(v===accessVersion)$('invite-status').textContent='Could not create an invitation. Contact your operator if the problem persists.';}finally{if(v===accessVersion)button.disabled=false;}})();
});
$('copy-invite').addEventListener('click',async()=>{try{await navigator.clipboard.writeText($('invite-link').value);$('invite-status').textContent='Invitation link copied. Share privately with the recipient.';}catch{$('invite-link').select();$('invite-status').textContent='Copy the selected link manually.';}});
$('clear-invite').addEventListener('click',()=>{clearInvitation();$('invite-status').textContent='Link hidden. It cannot be retrieved from this screen.';});
$('invite-email').addEventListener('input',clearInvitation);
$('invite-hospital').addEventListener('change',clearInvitation);
$('accept-invite').addEventListener('click',e=>run(e.currentTarget,async()=>{
  if(!inviteToken)throw Error();
  const {data,error}=await client.auth.verifyOtp({token_hash:inviteToken,type:'invite'});
  if(error||!data.session){status('This invitation is invalid or expired. Contact KPM Health Care.');return;}
  inviteToken=null;if(!startIdle(data.session,true))return;markPasswordSetup(true);$('signout').hidden=false;show('password-setup');status('Set your account password.');
}));
function clearSecret(){$('qr-image').removeAttribute('src');$('setup-key').textContent='';$('qr').hidden=true;$('factor').value='';}
async function refreshWorkspace(){if(readOnlySession)return showLimitedAccount();return loadAccess();}
async function showLimitedAccount(){
  clearAccess();show('done');$('access-message').textContent='Loading your authorized dashboard…';status('Checking account access…');
  const v=accessVersion;
  const {data:s,error:se}=await client.auth.getSession();if(se||!s.session||!idleKey||!idleRemaining())throw Error('Session unavailable');
  const {data,error}=await client.auth.getUser();
  if(error||!data.user||!data.user.email_confirmed_at||v!==accessVersion||!idleKey||!idleRemaining())throw Error('Account could not be verified');
  const identity=data.user.app_metadata?.kpm_employee===true?data.user.app_metadata.kpm_username:data.user.email||'Signed-in account';
  const response=await fetch('https://whkiqnytlecomiucyyeg.supabase.co/functions/v1/account-overview',{method:'POST',headers:{Authorization:'Bearer '+s.session.access_token,apikey:publicKey,'Content-Type':'application/json'},body:'{}',cache:'no-store'});
  const overview=await response.json();
  if(v!==accessVersion||!idleKey||!idleRemaining())return;
  if(!response.ok)throw Error('Overview unavailable');
  $('signout').hidden=false;
  if(overview.mode==='super'&&Array.isArray(overview.hospitals)){
    show('admin');readOnlySession=true;workspaceMode='super';$('workspace-name').textContent='KPM platform';$('workspace-role').textContent='Super Admin';$('admin-email').textContent=identity;
    superRows=overview.hospitals;renderSuperRows();
    const a=superRows.filter(h=>h.active).length,b=superRows.length-a;
    $('hospital-count').textContent=superRows.length;$('active-count').textContent=a;$('inactive-count').textContent=b;
    $('active-bar').max=$('inactive-bar').max=Math.max(superRows.length,1);$('active-bar').value=a;$('inactive-bar').value=b;$('hospital-chart-label').textContent=a+' active · '+b+' inactive';$('hospital-chart').setAttribute('aria-label','Hospital status: '+a+' active, '+b+' inactive');
    configureNavigation();status('Signed in with password. Super Admin dashboard is read-only.');return;
  }
  if(overview.mode==='staff'&&Array.isArray(overview.items)&&overview.items.length){
    const items=overview.items,isAdmin=items.some(h=>h.role==='hospital_admin'),role=isAdmin?'Hospital Admin':Array.from(new Set(items.map(h=>roleLabel(h.role)))).join(' · ');
    show('hospital-admin');readOnlySession=true;workspaceMode=isAdmin?'hospital':'staff';canManageStaff=false;
    $('workspace-name').textContent=items.length===1?items[0].name:'Assigned hospitals';$('workspace-role').textContent=role;$('own-role').textContent=role;$('hospital-admin-email').textContent=identity;
    for(const h of items){const article=document.createElement('article'),title=document.createElement('h2'),p=document.createElement('p'),state=document.createElement('p');title.textContent=h.name+' ('+h.code+')';p.textContent=roleLabel(h.role)+' onboarding: '+(h.approved?'Approved':'Pending approval');state.textContent='Hospital: '+(h.hospital_active?'Active':'Inactive / production hold')+' · Membership: '+(h.membership_active?'Active':'Inactive');article.append(title,p,state);$('own-hospitals').append(article);}
    $('own-count').textContent=new Set(items.map(h=>h.id)).size;$('own-approved').textContent=items.filter(h=>h.approved).length;$('own-active').textContent=items.filter(h=>h.membership_active).length;
    configureNavigation();status('Signed in with password. Hospital dashboard is read-only.');return;
  }
  show('limited-account');$('limited-identity').textContent=identity;status(overview.mode==='setup'?'Complete your employee account setup by enabling verification.':'Signed in. No hospital assignment has been confirmed.');
}
async function disableMfa(){
  if(!window.confirm('Turn off two-factor authentication? Protected hospital features will be locked and you will need to sign in again.'))return;
  const {data:level,error:le}=await client.auth.mfa.getAuthenticatorAssuranceLevel();if(le||level.currentLevel!=='aal2'){status('Verify your authenticator before changing this setting.');return;}
  const {data:f,error:fe}=await client.auth.mfa.listFactors();if(fe)throw fe;
  const factors=f.all.filter(x=>x.status==='verified');
  // Remove only factors owned by the current user through Supabase Auth. Never change RLS.
  clearAccess();show('none');status('Turning off two-factor authentication…');
  let failed=false;
  for(const factor of factors){try{const {error}=await client.auth.mfa.unenroll({factorId:factor.id});if(error){failed=true;break;}}catch{failed=true;break;}}
  let remaining=true;try{const {data,error}=await client.auth.mfa.listFactors();remaining=!!error||data.all.some(x=>x.status==='verified');}catch{}
  stopIdle(true);resetLocal('Signing out…');
  const {error}=await client.auth.signOut({scope:'global'});
  resetLocal(error?'The security change could not be fully confirmed. Close the browser and sign in again.':failed||remaining?'Some factors could not be removed. Sign in and verify your remaining authenticator to retry.':'Two-factor authentication is off. Sign in with your password for the read-only dashboard.');
}
$('disable-mfa').addEventListener('click',e=>run(e.currentTarget,disableMfa));
function enableProtected(){clearAccess();show('enroll');status('Set up two-factor authentication to unlock protected features.');}
for(const id of ['enable-mfa','readonly-enable','security-enable'])$(id).addEventListener('click',enableProtected);
$('cancel-enrollment').addEventListener('click',e=>run(e.currentTarget,showLimitedAccount));
async function advance(){
  clearSecret();
  const {data,error}=await client.auth.mfa.getAuthenticatorAssuranceLevel();
  if(error)throw error;
  $('signout').hidden=false;
  if(data.currentLevel==='aal2'&&data.nextLevel==='aal2'){await loadAccess();return;}
  const {data:f,error:e}=await client.auth.mfa.listFactors();if(e)throw e;
  const active=f.totp.find(x=>x.status==='verified');
  if(active){factorId=active.id;show('verify');status('Enter the code from your enrolled authenticator.');}
  else{factorId=null;await showLimitedAccount();}
}
async function run(button,action){button.disabled=true;try{await action();}catch{status('Unable to complete this step. Check the details and try again.');}finally{button.disabled=false;}}
$('login').addEventListener('submit',e=>{e.preventDefault();run(e.submitter,async()=>{const email=$('login-mode').value==='employee'?employeeAlias($('login-username').value):$('email').value.trim(),password=$('password').value; $('password').value='';const {data,error}=await client.auth.signInWithPassword({email,password});if(error||!data.session)throw error||Error();if(!startIdle(data.session,true))return;await advance();});});
$('password-setup').addEventListener('submit',e=>{e.preventDefault();run(e.submitter,async()=>{const password=$('new-password').value;$('new-password').value='';const {error}=await client.auth.updateUser({password});if(error)throw error;markPasswordSetup(false);await advance();});});
$('employee-password-change').addEventListener('submit',e=>{e.preventDefault();run(e.submitter,async()=>{const password=$('employee-new-password').value,confirm=$('employee-confirm-password').value;if(password!==confirm){status('Passwords do not match.');return;}$('employee-new-password').value='';$('employee-confirm-password').value='';const {response,data}=await staffRequest({action:'change_employee_password',password});if(!response.ok||!data.changed){status(data.error||'Password change failed.');return;}await client.auth.signOut({scope:'global'});resetLocal('Password saved. Sign in with your new password and authenticator.');});});
$('start-enrollment').addEventListener('click',e=>run(e.currentTarget,async()=>{const {data,error}=await client.auth.mfa.enroll({factorType:'totp',friendlyName:'KPM Health Care'});if(error)throw error;factorId=data.id;show('verify');if(data.totp.qr_code.startsWith('data:image/svg+xml'))$('qr-image').src=data.totp.qr_code;$('setup-key').textContent=data.totp.secret;$('qr').hidden=false;status('Scan the QR code and verify the six-digit code.');}));
$('verify').addEventListener('submit',e=>{e.preventDefault();run(e.submitter,async()=>{if(!factorId)throw Error();const code=$('factor').value;$('factor').value='';const {error}=await client.auth.mfa.challengeAndVerify({factorId,code});if(error)throw error;await advance();});});
$('signout').addEventListener('click',e=>run(e.currentTarget,async()=>{stopIdle(true);resetLocal('Signing out…');show('none');const {error}=await client.auth.signOut({scope:'local'});if(error){status('Sign-out could not be confirmed. Close this tab.');return;}resetLocal('Signed out.');}));
(async()=>{try{if(inviteToken){show('accept-invitation');status('Invitation received. Accept it to set up your account.');return;}const {data,error}=await client.auth.getSession();if(error)throw error; if(location.hash||location.search)history.replaceState(null,'',location.pathname);if(data.session){const freshLink=invite&&!!fragment.get('access_token')&&fragment.get('access_token')===data.session.access_token;if(!startIdle(data.session,freshLink))return;$('signout').hidden=false;if(freshLink)markPasswordSetup(true);if(passwordSetupPending()){show('password-setup');status('Set your account password.');}else await advance();}else{show('login');status('Sign in with your invited production account.');}}catch{clearSecret();show('login');status('Unable to validate the setup link. Use your invited account or contact your administrator.');}})();
