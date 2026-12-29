import {createClientOffboarding} from './client-offboarding.js?v=offboarding1';
import {createBackupMonitor} from './backup-monitor.js?v=graphics1-monitor4';
import {hospitalDesignKeys,mountHospitalDesignWorkspace,resetHospitalDesignWorkspace,hospitalDesignIcon} from './hospital-design-workspace.js?v=design-library1-visual-reference1-nav-stability1-physio-flow1';
import {renderDoctorSignatureSettings} from './doctor-signature.js?v=full-theme2';
import {createLoginEmailSettings} from './login-email-settings.js?v=secure-email1';
import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {createPatientHub,markWorkspaceLoading} from './patient-hub.js?v=ecg-module1-visual-reference1';
import {clinicianDisplayName,fetchDoctorCredentials,credentialControl,closeProfessionalCredentialDialog} from './doctor-credentials.js?v=1';
import {revenueDashboard,hospitalVerificationWhatsApp,notifyClinic} from './clinic-operations.js?v=design-library1-r4-inner-payment-gateway1-visual-reference1-physio-flow1';

import {renderSubscriptionBilling} from './subscription-billing.js?v=full-theme2';
import {renderSubscriptionUpiSettings,renderSubscriptionQuote,renderSubscriptionQuoteApproval} from './subscription-upi.js?v=subscription-qr1';
import {mountGatewaySuperAdmin} from './optional-payment-gateway.js?v=gateway1';
import {mountInvoiceAddresses} from './hospital-invoice-addresses.js?v=1';
import {selectHospitalTheme,neutralHospitalTheme,clearHospitalThemeSession,rememberHospitalTheme,mountHospitalTheme} from './hospital-theme.js?v=physio-theme2';
const $=id=>document.getElementById(id);
const loginTitle=$('login').dataset.roleTitle;
let clinical,patientHub,loginEmailSettings,backupMonitor;
let designRouteSeq=0,designLibraryClose=null,designLegacyDetails=null;
async function ensureClinical(){
  if(clinical)return;
  const {createClinicalWorkspace}=await import('./clinical-workspace.js?v=design-library1-r4-inner-payment-gateway1-visual-reference1-nav-stability1-physio-flow1');
  clinical??=createClinicalWorkspace($('clinical-workspace'),$('clinical-nav'),(tab,context)=>setWorkspaceTab(tab,context),()=>setWorkspaceTab('readiness'),()=>client,kpmConfirm);
}
let verifiedClinicalItems=[],clientOffboarding;

let workspaceBrandName='KPM Health Care',brandVersion=0,brandLoadSeq=0,activeKpmDialog=null,workspaceThemeSeq=0;
function clearWorkspaceTheme(){workspaceThemeSeq++;clearHospitalThemeSession();}
function applyWorkspaceThemeFor(h,seq){return selectHospitalTheme(client,h||'',{isCurrent:()=>seq===workspaceThemeSeq&&workspaceMode!=='super'});}
function authorizedThemeHospitals(items){return [...new Set((items||[]).filter(x=>x.approved&&x.membership_active&&x.hospital_active).map(x=>x.id))];}
async function preloadVerifiedTheme(items,version){const ids=authorizedThemeHospitals(items);if(ids.length===1)await selectHospitalTheme(client,ids[0],{isCurrent:()=>version===accessVersion&&!!idleRemaining()});else neutralHospitalTheme();}
function closeKpmDialog(){activeKpmDialog?.finish(false);}
function kpmDialog({title='Confirm action',message,button='Confirm',danger=false,inputLabel='',account='',role=''}){
 const version=accessVersion;closeKpmDialog();
 return new Promise(resolve=>{
  const d=document.createElement('dialog');d.className='kpm-action-dialog';d.setAttribute('aria-labelledby','kpm-dialog-title');d.setAttribute('aria-describedby','kpm-dialog-message');
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
  const head=el('div',undefined,'kpm-dialog-header'),mark=el('span',danger?'!':'✓','kpm-dialog-icon');mark.setAttribute('aria-hidden','true');
  const brand=el('div',undefined,'kpm-dialog-brand');brand.append(el('strong',workspaceBrandName),el('small','Secure workspace action'));head.append(mark,brand);
  const close=el('button','×','kpm-dialog-close');close.type='button';close.setAttribute('aria-label','Cancel and close');head.append(close);
  const body=el('div',undefined,'kpm-dialog-body'),h=el('h2',title),desc=el('p',message);h.id='kpm-dialog-title';desc.id='kpm-dialog-message';body.append(h,desc);
  if(account){const box=el('div',undefined,'kpm-dialog-identity');box.append(el('small','Staff account'),el('strong',account),el('span',role));body.append(box);}
  const f=el('form');f.noValidate=true;let input=null;
  if(inputLabel){const label=el('label',inputLabel);input=el('input');input.id='kpm-dialog-name';input.type='text';input.maxLength=120;input.required=true;input.placeholder='Enter verified employee name';input.autocomplete='off';label.htmlFor=input.id;f.append(label,input,el('small','Use the verified name as it should appear to patients.','kpm-dialog-help'));}
  const error=el('p','','kpm-dialog-error');error.setAttribute('role','alert');f.append(error);
  const footer=el('div',undefined,'kpm-dialog-footer'),cancel=el('button','Cancel','secondary'),confirm=el('button',button,danger?'kpm-dialog-danger':'primary');cancel.type='button';confirm.type='submit';footer.append(cancel,confirm);f.append(footer);body.append(f);d.append(head,body);document.body.append(d);
  let settled=false;const finish=result=>{if(settled)return;settled=true;if(activeKpmDialog?.dialog===d)activeKpmDialog=null;if(d.open)d.close();d.remove();resolve(result&&version===accessVersion&&idleRemaining()?result:false);};
  activeKpmDialog={dialog:d,finish};close.onclick=cancel.onclick=()=>finish(false);d.addEventListener('cancel',event=>{event.preventDefault();finish(false)});d.addEventListener('close',()=>finish(false));
  f.addEventListener('submit',event=>{event.preventDefault();const name=input?.value.trim();if(input&&(name.length<2||name.length>120)){error.textContent='Enter a verified employee display name (2–120 characters).';input.focus();return;}finish(input?{name}:true);});
  try{d.showModal();(input||cancel).focus();}catch{finish(false);}
 });
}
async function kpmConfirm(message,options={}){return !!(await kpmDialog({message,...options}));}

const status=s=>{$('status').textContent=s;};
function employeeAlias(username){
  username=username.trim().toLowerCase();
  if(!/^[a-z0-9][a-z0-9._-]{2,47}$/.test(username)||username.includes('..')||username.endsWith('.'))throw Error('Invalid employee login');
  return username+'@staff.kpm.invalid';
}
// Resolve admin email and employee username to an existing identity only.
function resolveLoginIdentifier(mode,email,username){
 if(mode==='employee')return employeeAlias(username);
 const value=email.trim();
 if(mode==='administrator'&&!value.includes('@'))return employeeAlias(value);
 return value;
}
// Account overview is server-derived; input mode never conveys permission.
function administratorPortalEligible(overview,user){
 if(overview?.mode==='super')return true;
 if(overview?.mode!=='staff'||!Array.isArray(overview.items))return false;
 const employee=user?.app_metadata?.kpm_employee===true;
 return overview.items.some(item=>item.role==='hospital_admin'&&(!employee||(item.approved===true&&item.membership_active===true&&item.hospital_active===true&&item.can_manage===true)));
}
function denyAdministratorPortal(overview,user){
 show('done');
 $('access-message').textContent='This account does not have active Hospital Admin access. Sign in through your assigned portal, or sign out to use another administrator account.';
 const other=$('access-other-login');const employee=user?.app_metadata?.kpm_employee===true,patient=overview?.mode==='staff'&&Array.isArray(overview.items)&&overview.items.length>0&&overview.items.every(x=>x.role==='patient');
 other.href=employee?'/auth/employee':patient?'/auth/patient':'/auth/staff';other.textContent=employee?'Open Employee Portal':patient?'Open Patient Portal':'Open Staff Portal';other.hidden=false;
 status('Administrator access is unavailable for this account.');
}
function loginMode(){const employee=$('login-mode').value==='employee';$('email-login-fields').hidden=employee;$('employee-login-fields').hidden=!employee;$('email').disabled=employee;$('email').required=!employee;for(const id of ['login-username']){$(id).disabled=!employee;$(id).required=employee;}$('password').value='';}
$('login-mode').addEventListener('change',loginMode);
let staffLicense=null;
function staffMode(){const email=$('staff-login-type').value==='email';$('staff-email-fields').hidden=!email;$('staff-username-fields').hidden=email;$('staff-email').disabled=!email;$('staff-email').required=email;for(const id of ['staff-username','staff-temp-password']){$(id).disabled=email;$(id).required=!email;}$('staff-username-label').textContent=$('staff-login-type').value==='employee_name'?'Employee name / username':'Employee ID';$('staff-invite-button').textContent=email?'Create staff invitation link':'Create employee account';}
const customOptions=[
 ['patients','Patients','Register patients and manage contact details',false],
 ['appointments','Appointments & queue','Book and manage appointments',false],
 ['consultation','Consultations','Qualified doctor / clinician',true],
 ['lab','Laboratory','Qualified lab technician; doctor-only verification remains restricted',true],
 ['reports','Medical reports','Qualified laboratory report responsibility',true],
 ['prescriptions','Prescriptions','Qualified doctor / clinician only',true],
 ['pharmacy','Pharmacy','Qualified pharmacist; dispensing, stock and pharmacy payments',true],
 ['followups','Follow-ups','Qualified nurse; follow-up scheduling and completion',true],
 ['billing','Billing & payments','Billing / accountant',false],
 ['notifications','Notifications','Authorized staff notices',false]
];
let staffCustom=null;
function syncCustom(){const active=$('staff-role').value==='custom';$('staff-custom-summary').hidden=!active;$('staff-custom-selected').textContent=staffCustom?staffCustom.modules.map(id=>customOptions.find(x=>x[0]===id)?.[1]||id).join(' · '):'No modules selected';}
function clearCustom(){staffCustom=null;syncCustom();}
function chooseCustomRole(){
 const version=accessVersion,hospital=$('staff-hospital').value;closeKpmDialog();
 return new Promise(resolve=>{
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
  const d=el('dialog',undefined,'kpm-action-dialog');d.setAttribute('aria-labelledby','custom-role-title');
  const head=el('div',undefined,'kpm-dialog-header'),badge=el('span','✓','kpm-dialog-icon'),brand=el('div',undefined,'kpm-dialog-brand'),close=el('button','×','kpm-dialog-close');close.type='button';close.setAttribute('aria-label','Close custom role');brand.append(el('strong',workspaceBrandName),el('small','Staff access control'));head.append(badge,brand,close);
  const body=el('div',undefined,'kpm-dialog-body'),title=el('h2','Custom Role');title.id='custom-role-title';body.append(title,el('p','Select the exact modules this employee needs. Unselected modules stay blocked. Clinical responsibilities require independently verified qualifications.'));
  const f=el('form'),grid=el('div',undefined,'kpm-custom-role-grid'),checks=[];
  for(const [id,name,description,qualified] of customOptions){const label=el('label',undefined,'kpm-custom-role-card'),input=el('input');input.type='checkbox';input.value=id;input.checked=staffCustom?.modules.includes(id)||false;const text=el('span');text.append(el('strong',name),el('small',description));label.append(input,text);grid.append(label);checks.push({id,qualified,input});}
  f.append(grid);
  const attest=el('div',undefined,'kpm-custom-role-attest'),reference=el('input'),referenceLabel=el('label','Clinical qualification reference (registration, license or verified credential)');reference.id='custom-role-qualification';referenceLabel.htmlFor=reference.id;reference.maxLength=240;reference.autocomplete='off';reference.value=staffCustom?.qualification_reference||'';
  const checked=el('input'),confirmLabel=el('label');checked.type='checkbox';checked.checked=staffCustom?.qualification_verified===true;confirmLabel.append(checked,el('span','I independently verified the employee is qualified and authorized for every selected clinical duty. Do not select doctor privileges for non-doctors.'));attest.append(referenceLabel,reference,confirmLabel);f.append(attest);
  function refresh(){const clinical=checks.some(x=>x.qualified&&x.input.checked);attest.hidden=!clinical;reference.required=clinical;checked.required=clinical;}
  for(const x of checks)x.input.addEventListener('change',()=>{checked.checked=false;refresh();});refresh();
  const error=el('p','','kpm-dialog-error');error.setAttribute('role','alert');const footer=el('div',undefined,'kpm-dialog-footer'),cancel=el('button','Cancel','secondary'),save=el('button','Save selected access','primary');cancel.type='button';save.type='submit';footer.append(cancel,save);f.append(error,footer);body.append(f);d.append(head,body);document.body.append(d);
  let settled=false;const finish=result=>{if(settled)return;settled=true;if(activeKpmDialog?.dialog===d)activeKpmDialog=null;if(d.open)d.close();d.remove();resolve(result&&version===accessVersion&&hospital===$('staff-hospital').value&&workspaceMode==='hospital'&&idleRemaining()?result:null);};
  activeKpmDialog={dialog:d,finish};close.onclick=cancel.onclick=()=>finish(null);d.addEventListener('cancel',e=>{e.preventDefault();finish(null);});d.addEventListener('close',()=>finish(null));
  f.noValidate=true;f.onsubmit=e=>{e.preventDefault();const selected=checks.filter(x=>x.input.checked);if(!selected.length){error.textContent='Select at least one module.';return;}const clinical=selected.some(x=>x.qualified),qualification=reference.value.trim();if(clinical&&(!checked.checked||qualification.length<5||qualification.length>240)){error.textContent='Verify clinical qualifications and enter the credential reference.';return;}finish({modules:selected.map(x=>x.id),qualification_reference:clinical?qualification:'',qualification_verified:clinical&&checked.checked});};
  try{d.showModal();checks[0].input.focus();}catch{finish(null);}
 });
}
async function openStaffCustom(){const result=await chooseCustomRole();if($('staff-role').value!=='custom')return;if(result)staffCustom=result;else if(!staffCustom)$('staff-role').value='';syncCustom();}
$('staff-custom-edit').addEventListener('click',()=>void openStaffCustom());
function clearEmployeeSecret(){$('staff-temp-password').value='';$('staff-temp-password').type='password';$('staff-toggle-password').textContent='Show password';}
$('staff-login-type').addEventListener('change',()=>{clearStaffLink();clearEmployeeSecret();staffMode();});
$('staff-toggle-password').addEventListener('click',()=>{const p=$('staff-temp-password');p.type=p.type==='password'?'text':'password';$('staff-toggle-password').textContent=p.type==='password'?'Show password':'Hide password';});
$('staff-generate-password').addEventListener('click',()=>{const bytes=crypto.getRandomValues(new Uint8Array(18));$('staff-temp-password').value='Kp!'+Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');});
const fragment=new URLSearchParams(location.hash.slice(1));
const type=fragment.get('type');
const callbackQuery=new URLSearchParams(location.search);
const emailChangeReturn=type==='email_change'||callbackQuery.get('type')==='email_change'||/email change|other email/i.test(String(fragment.get('message')||callbackQuery.get('message')||fragment.get('error_description')||callbackQuery.get('error_description')||''));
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
function stopIdle(remove=false){clearTimeout(idleTimer);if(remove&&idleKey){clearWorkspaceTab();try{localStorage.removeItem(idleKey);localStorage.removeItem(idleKey+':password-setup');}catch{}}idleKey=null;lastWrite=0;}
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
  if(fresh){clearWorkspaceTab();localStorage.setItem(idleKey,String(Date.now()));lastWrite=Date.now();}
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
let releaseSeq=0;
let dashboardClinicalSeq=0,revenueSeq=0,revenueTimer=null;
let workspaceMode=null, canManageStaff=false, superRows=[],sessionMfa=false,sessionClinicalVerified=false;
let planLoadSeq=0,subscriptionSeq=0,planNotificationSeq=0,planNotificationTimer=null,expiryTimer=null,expiryCheckBusy=false,expiryNoticeKey='';
function allSubscriptionsExpired(){if(!['hospital','staff'].includes(workspaceMode))return false;const relevant=verifiedClinicalItems.filter(x=>x.role!=='patient'&&x.approved&&x.membership_active&&x.hospital_active&&!x.plan_unavailable);return relevant.length>0&&relevant.every(x=>x.plan_expired);}
function showSubscriptionExpired(){const key=String(idleKey)+':expired';if(expiryNoticeKey===key)return;expiryNoticeKey=key;void kpmConfirm('Subscription expired. Hospital application functions are inactive until payment is verified and your subscription is renewed. Contact your Hospital Admin or KPM Super Admin for renewal.',{title:'Subscription expired – renewal required',button:'OK'});}
async function checkSubscriptionTransition(){if(expiryCheckBusy||document.hidden||!idleRemaining()||!['hospital','staff'].includes(workspaceMode)||!verifiedClinicalItems.some(x=>x.plan_expires_on))return;const today=subscriptionToday();if(!verifiedClinicalItems.some(x=>x.plan_expired||x.plan_expires_on&&x.plan_expires_on<today))return;const version=accessVersion;expiryCheckBusy=true;try{const next=await hospitalPlanItems(verifiedClinicalItems);if(version!==accessVersion)return;if(next.some((x,i)=>!x.plan_unavailable&&x.plan_expired!==verifiedClinicalItems[i]?.plan_expired)){await loadAccess();}}finally{expiryCheckBusy=false;}}

function setWorkspaceLoading(on){document.body.classList.toggle('kpm-loading',on);if(on)document.title='Opening secure workspace…';}
function workspaceRouteKey(){return idleKey?'kpm-workspace-route:'+idleKey:null;}
function readWorkspaceTab(){try{const key=workspaceRouteKey();const x=key&&JSON.parse(sessionStorage.getItem(key));return x?.mode===workspaceMode&&typeof x.tab==='string'?x.tab:null;}catch{return null;}}
function saveWorkspaceTab(tab){try{const key=workspaceRouteKey();if(key)sessionStorage.setItem(key,JSON.stringify({mode:workspaceMode,tab}));}catch{}}
function clearWorkspaceTab(){try{const key=workspaceRouteKey();if(key)sessionStorage.removeItem(key);}catch{}}
function show(id,keepLoading=false){
  clearDesignRoute();
  setWorkspaceLoading(keepLoading);
  for(const x of ['login','patient-register','accept-invitation','password-setup','employee-password-change','limited-account','enroll','qr','verify','done','hospital-admin','admin'])$(x).hidden=x!==id;
  const dashboard=id==='admin'||id==='hospital-admin';
  $('production-card').classList.toggle('production-admin',dashboard);
  $('production-shell').classList.toggle('production-workspace',dashboard);
  $('production-sidebar').hidden=!dashboard;$('production-topbar').hidden=!dashboard;
  $('access-other-login').hidden=true;$('release-panel').hidden=true;$('release-documents-panel').hidden=true;$('patient-hub-panel').hidden=true;$('hospital-subscription-panel').hidden=true;$('hospital-branding-panel').hidden=true;$('account-security-panel').hidden=true;$('readonly-notice').hidden=true;$('dashboard-security-shortcut').hidden=true;
  if(!dashboard){delete $('production-shell').dataset.assignedNavigation;clearWorkspaceTheme();setWorkspaceBrand(keepLoading?'Secure workspace':'KPM Health Care',!keepLoading);document.title=keepLoading?'Opening secure workspace…':loginTitle?loginTitle+' | KPM Health Care':'KPM Health Care | Sign in';clinical?.reset();verifiedClinicalItems=[];workspaceMode=null;canManageStaff=false;$('workspace-name').textContent='KPM Health Care';$('workspace-role').textContent='';$('production-nav').classList.remove('mobile-open');$('mobile-nav').setAttribute('aria-expanded','false');}
  $('page-heading').textContent=id==='admin'?'Super Admin Dashboard':id==='hospital-admin'?'Hospital Admin Dashboard':id==='login'?(loginTitle||'Welcome back'):'Secure your hospital account';
  $('setup-description').hidden=id==='admin'||id==='hospital-admin'||id==='limited-account';
  if(id==='limited-account')$('page-heading').textContent='Your KPM account';if(id==='patient-register')$('page-heading').textContent='Create patient account';
}
function clearAccess(){
  clearDesignRoute();delete $('production-shell').dataset.assignedNavigation;
  backupMonitor?.hide();
  loginEmailSettings?.hide();
  closeProfessionalCredentialDialog();closeStaffDetail();clearStaffIdentityWarning();$('staff-display-name').value='';
  $('doctor-signature-panel')?.remove();
  clearWorkspaceTheme();$('hospital-theme-editor')?.replaceChildren();
  planLoadSeq++;subscriptionSeq++;planNotificationSeq++;clearInterval(planNotificationTimer);clearInterval(expiryTimer);$('plan-upgrade-badge').hidden=true;$('plan-upgrade-banner').hidden=true;$('hospital-subscription-panel').hidden=true;$('hospital-subscription-content').replaceChildren();$('platform-plans').hidden=true;$('plan-content').replaceChildren();
  revenueSeq++;clearInterval(revenueTimer);$('hospital-revenue-panel').hidden=true;$('revenue-content').replaceChildren();$('revenue-hospital').replaceChildren();
  patientHub?.hide();$('patient-hub-panel').hidden=true;
  closeKpmDialog();$('clinic-feedback')?.remove();$('invoice-address-settings')?.remove();brandVersion++;brandLoadSeq++;$('hospital-branding-panel').hidden=true;$('branding-name').value='';$('branding-status').textContent='';$('branding-hospital').replaceChildren();currentProfile=null;clearProfileDraft();
  releaseSeq++;$('release-documents-list').replaceChildren();$('release-documents-hospital').replaceChildren();$('release-documents-status').textContent='';$('release-feedback').hidden=true;
  closeAccountControls();
  sessionMfa=false;sessionClinicalVerified=false;verifiedClinicalItems=[];clinical?.reset();$('limited-identity').textContent='';$('security-status').textContent='';clearEmployeeSecret();$('staff-username').value='';$('employee-new-password').value='';$('employee-confirm-password').value='';
  for(const id of ['own-count','own-approved','own-active'])$(id).textContent='—';
  accessVersion++;
  manageVersion++;$('manage-list').replaceChildren();$('manage-hospital').replaceChildren();$('manage-result').hidden=true;$('manage-status').textContent='';$('manage-hospital').disabled=false;$('own-hospitals').replaceChildren();$('hospital-admin-email').textContent='';$('hospital-admin').hidden=true;
  staffVersion++;staffLicense=null;$('staff-license-notice')?.remove();clearStaffLink();$('staff-onboarding').hidden=true;$('staff-table').replaceChildren();$('staff-hospital').replaceChildren();$('staff-hospital').disabled=false;$('staff-email').value='';$('staff-role').value='';clearCustom();$('staff-login-type').value='employee_id';$('staff-status').textContent='';staffBusy(false);
  clearInvitation();$('invite-hospital').replaceChildren();$('invite-email').value='';$('invite-status').textContent='';
  $('admin-email').textContent='';superRows=[];$('super-hospital-search').value='';$('hospital-chart-label').textContent='Loading hospital status.';$('active-bar').value=0;$('inactive-bar').value=0;$('new-hospital-name').value='';$('new-hospital-code').value='';$('create-hospital-status').textContent='';$('create-hospital-btn').disabled=false;
  $('hospital-list').replaceChildren();
  for(const id of ['hospital-count','active-count','inactive-count'])$(id).textContent='—';
  $('admin').hidden=true;
}
function resetLocal(message){
  $('doctor-signature-panel')?.remove();
  stopIdle();clearAccess();clearSecret();inviteToken=null;factorId=null;$('signout').hidden=true;show('login');status(message);
}
async function loadAccess(){
  setWorkspaceLoading(true);clearAccess();const version=accessVersion;show('done',true);
  $('access-message').textContent='Checking your access…';status('Checking secure access…');
  try{
    const [{data:s,error:se},{data:a,error:ae}]=await Promise.all([client.auth.getSession(),client.auth.mfa.getAuthenticatorAssuranceLevel()]);if(se||!s.session||ae)throw Error();
    if(!idleKey||!idleRemaining()){void endIdle();return;}
    const [{data:u,error:ue},response]=await Promise.all([client.auth.getUser(),fetch('https://whkiqnytlecomiucyyeg.supabase.co/functions/v1/account-overview',{method:'POST',headers:{Authorization:'Bearer '+s.session.access_token,apikey:publicKey,'Content-Type':'application/json'},body:'{}',cache:'no-store'}),ensureClinical()]);if(ue||!u.user||u.user.id!==s.session.user.id||!response.ok)throw Error();
    const overview=await response.json();
    if(version!==accessVersion||!idleKey||!idleRemaining())return;
    sessionMfa=a.nextLevel==='aal2';sessionClinicalVerified=a.currentLevel==='aal2'||(a.currentLevel==='aal1'&&!sessionMfa);
    // Pending password setup is self-service only, not workspace access.
    if(overview.mode==='setup'){show('employee-password-change');status('Set your private password to continue.');return;}
    if(loginTitle==='Administrator sign in'&&!administratorPortalEligible(overview,u.user)){denyAdministratorPortal(overview,u.user);return;}
    if(overview.mode!=='super'){
      const own=overview;
      const patientOnly=(own.mode==='staff'&&Array.isArray(own.items)&&(own.items.length>0||loginTitle==='Patient sign in')&&own.items.every(x=>x.role==='patient'))||(own.mode==='unassigned'&&loginTitle==='Patient sign in');
      if(patientOnly){
        await preloadVerifiedTheme(own.items,version);if(version!==accessVersion||!idleRemaining())return;
        show('hospital-admin',true);verifiedClinicalItems=Array.isArray(own.items)?own.items:[];workspaceMode='patient';canManageStaff=false;
        $('workspace-name').textContent='My hospitals';$('workspace-role').textContent='Patient';setWorkspaceBrand('My health account');
        configureNavigation();status('Secure patient session established. Choose your hospital.');setWorkspaceLoading(false);return;
      }
      if(overview.mode==='staff'&&Array.isArray(own.items)&&own.items.length){
        $('hospital-admin-email').textContent=u.user.app_metadata?.kpm_employee===true?u.user.app_metadata.kpm_username:u.user.email||'Authorized administrator';
        for(const h of own.items){const article=document.createElement('article'),title=document.createElement('h2'),p=document.createElement('p'),state=document.createElement('p');
          title.textContent=h.name+' ('+h.code+')';
          p.textContent=roleLabel(h.role)+' · '+(h.approved?'Approved':'Pending approval');
          state.textContent=h.approved&&h.membership_active&&h.hospital_active?'Access active':h.approved?'Access unavailable':'Awaiting approval';
          article.append(title,p,state);article.dataset.hospital=h.id;$('own-hospitals').append(article);
        }
        const isAdmin=own.items.some(h=>h.role==='hospital_admin');const doctorAdmin=isAdmin&&own.items.some(h=>h.role==='doctor'&&h.membership_active&&h.approved&&own.items.some(a=>a.id===h.id&&a.role==='hospital_admin'&&a.membership_active));
        $('own-role').textContent=isAdmin?(doctorAdmin?'Doctor · Hospital Admin':'Hospital Admin'):Array.from(new Set(own.items.map(h=>Array.isArray(h.custom_modules)?'Custom Role':roleLabel(h.role)))).join(' · ');
        const eligible=own.items.filter(h=>h.can_manage);
        for(const h of eligible){const o=document.createElement('option');o.value=h.id;o.textContent=h.name+' ('+h.code+')';$('staff-hospital').append(o);}
        $('own-count').textContent=new Set(own.items.map(h=>h.id)).size;$('own-approved').textContent=own.items.filter(h=>h.approved).length;$('own-active').textContent=own.items.filter(h=>h.approved).length;
        const plannedItems=await hospitalPlanItems(own.items);if(version!==accessVersion||!idleRemaining())return;
        const assigned=[...new Map(own.items.map(x=>[x.id,x])).values()];
        const [,profile]=await Promise.all([preloadVerifiedTheme(plannedItems,version),assigned.length===1?preloadWorkspaceProfile(assigned[0].id):Promise.resolve(null)]);if(version!==accessVersion||!idleRemaining())return;
        show('hospital-admin',true);verifiedClinicalItems=plannedItems;for(const article of $('own-hospitals').children){const item=plannedItems.find(x=>x.id===article.dataset.hospital);if(item?.role==='hospital_admin'){const line=document.createElement('p');line.textContent=item.plan_unavailable?'Plan unavailable; refresh to verify':item.plan_key?('Plan: '+planTitle(item.plan_key)+(item.plan_monthly_minor!=null?' · '+planMoney(item.plan_monthly_minor)+' / month':'')):'Plan: Existing access (not assigned)';article.append(line);}}workspaceMode=isAdmin?'hospital':'staff';canManageStaff=eligible.some(e=>!plannedItems.some(x=>x.id===e.id&&x.role==='hospital_admin'&&x.plan_expired));for(const opt of [...$('staff-hospital').options])if(plannedItems.some(x=>x.id===opt.value&&x.role==='hospital_admin'&&x.plan_expired))opt.remove();
        $('workspace-name').textContent=assigned.length===1?(profile?.display_name||assigned[0].name):'Assigned hospitals';setWorkspaceBrand(assigned.length===1?(profile?.display_name||assigned[0].name):'Assigned hospitals',false,profile);
        $('workspace-role').textContent=isAdmin?(doctorAdmin?'Doctor · Hospital Admin':'Hospital Admin'):Array.from(new Set(own.items.map(h=>Array.isArray(h.custom_modules)?'Custom Role':roleLabel(h.role)))).join(' · ');
        configureNavigation();
        status('Secure session established.');setWorkspaceLoading(false);
        return;
      }
      setWorkspaceLoading(false);$('access-message').textContent='Hospital staff access could not be confirmed. Contact KPM Health Care.';status('Secure session established.');return;
    }
    const rows=overview.hospitals;if(!Array.isArray(rows)||rows.some(h=>!h.id))throw Error();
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
    show('admin');workspaceMode='super';setWorkspaceBrand('KPM Health Care',true);$('workspace-name').textContent='KPM platform';$('workspace-role').textContent='Super Admin';configureNavigation();status('Secure session established. Production access verified.');

  }catch{
    if(version!==accessVersion)return;
    clearAccess();show('done');$('access-message').textContent='Your access could not be verified. No hospital data is displayed. Sign out and sign in again if retry fails.';status('Unable to verify account access.');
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
function displayHospitalControl(h, state, serverActive, version, seq){
  const button=$('hospital-toggle'),summary=$('access-summary');
  const hospital=superRows.find(x=>x.id===h);
  const current=()=>workspaceMode==='super'&&accessVersion===version&&seq===manageVersion&&$('manage-hospital').value===h;
  button.disabled=true;button.onclick=null;
  button.textContent=serverActive?'Disable hospital':'Enable hospital';
  if(!hospital||!state||state.active!==serverActive||typeof state.released!=='boolean'){
    summary.textContent='Unable to confirm access. Refresh status before making changes.';return;
  }
  const reasons=[];
  if(!state.released)reasons.push('Release pending. Security, privacy, recovery, clinical acceptance and billing sign-off must be recorded.');
  else reasons.push('Clinical release recorded.');
  if(!state.permitted)reasons.push('Sign in again as Super Admin to change access.');
  summary.textContent=hospital.name+' • '+(state.active?'Enabled. ':'Disabled. ')+reasons.join(' ');
  button.disabled=state.permitted!==true||(!state.active&&!state.released);
  button.onclick=async()=>{
    if(button.disabled||!current())return;
    const desired=!state.active;
    if(!await kpmConfirm((desired?'Enable clinical access for existing active members at ':'Suspend clinical access for all members at ')+hospital.name+'?',{title:desired?'Enable hospital access':'Suspend hospital access',button:desired?'Enable access':'Suspend access',danger:!desired})||!current())return;
    button.disabled=true;$('manage-hospital').disabled=true;$('check-onboarding').disabled=true;
    summary.textContent='Saving hospital access…';
    try{
      const {data,error}=await client.rpc('kpm_hospital_access_control',{h,desired,expected:state.active});
      if(!current())return;
      if(error||data?.active!==desired)throw Error();
      await loadAccess();
      if(workspaceMode==='super'&&superRows.some(x=>x.id===h)){
        $('manage-hospital').value=h;setWorkspaceTab('hospitals');
        status(hospital.name+(desired?' enabled.':' disabled.'));
      }
    }catch{
      if(current())summary.textContent='Could not confirm the change. Refresh status to check the current setting.';
    }finally{
      if(current()){$('manage-hospital').disabled=false;$('check-onboarding').disabled=false;}
    }
  };
}

// Only the existing hospital-onboarding response may populate this view.
// Privileged operations stay in the project dashboard, with its own authorization.
const dashboard='https://supabase.com/dashboard/project/whkiqnytlecomiucyyeg/auth/';
const redirect='https://kpm-health-care-portal.pages.dev/auth/production-setup.html';
const tasks={
  logs:['Authentication logs','Choose Logs to review sign-in activity for this user.'],
  mfa:['Remove MFA factors','Verify identity independently first. Removing all factors removes the extra sign-in check. Arrange immediate re-enrollment on the replacement device.'],
  ban:['Ban user','Check the impact on all hospital roles. Choose Ban user and set the duration in Supabase.'],
  delete:['Delete user','Deletion is permanent. Review linked memberships and clinical records first. These links may prevent deletion. To suspend access, use Ban user.']
};
const pending=new Set();

function closeAccountControls(){
  const dialog=document.getElementById('admin-account');
  if(dialog){dialog.close();dialog.remove();}
}

function openAccountControls({member,hospital,current,review,auth}){
  if(!current())return;
  closeAccountControls();
  const d=document.createElement('dialog');
  d.id='admin-account';
  d.setAttribute('aria-labelledby','ac-title');
  // Static markup only. All values from the server are assigned through textContent.
  d.innerHTML=`
    <div class="ac-head">
      <div><small id="ac-hospital"></small><h2 id="ac-title"></h2></div>
      <button type="button" class="ac-close" aria-label="Close account controls" autofocus>×</button>
    </div>
    <nav aria-label="Account views">
      <button type="button" data-view="summary">Overview</button>
      <button type="button" data-view="json">Raw JSON</button>
      <button type="button" data-view="logs">Logs</button>
    </nav>
    <section id="ac-summary">
      <div class="ac-group">
        <div class="ac-row"><div><strong>Email</strong><span id="ac-email"></span></div>
          <a id="ac-provider" target="_blank" rel="noopener noreferrer">Configure email provider ↗</a></div>
        <div class="ac-row"><div><strong>Reset password</strong><span>Email a password recovery link.</span></div>
          <button class="secondary" type="button" data-send="recovery">Send password recovery</button></div>
        <div class="ac-row"><div><strong>Magic link</strong><span>Email a one-time sign-in link.</span></div>
          <button class="secondary" type="button" data-send="magic">Send magic link</button></div>
      </div>
      <p role="status" class="ac-message"></p>
      <h3>Danger zone</h3>
      <p>These actions affect the whole account. Review and confirm in Supabase.</p>
      <div class="ac-group ac-danger">
        <div class="ac-row"><div><strong>Remove MFA factors</strong><span id="ac-factor"></span></div>
          <button class="secondary" type="button" data-task="mfa">Remove MFA factors</button></div>
        <div class="ac-row"><div><strong>Ban user</strong><span>Restrict sign-in for a set duration.</span></div>
          <button class="secondary" type="button" data-task="ban">Ban user</button></div>
        <div class="ac-row"><div><strong>Delete user</strong><span>Permanently remove the sign-in account.</span></div>
          <button class="secondary" type="button" data-task="delete">Delete user</button></div>
      </div>
    </section>
    <section id="ac-json" hidden><p>Hospital administrator details only. Private authentication data is excluded.</p><pre></pre></section>
    <section id="ac-task" hidden>
      <h3 tabindex="-1"></h3><p id="ac-warning"></p>
      <p>Open Supabase Users with project access. Search for this user ID and check the email above before continuing.</p>
      <div class="ac-row"><code></code><button class="secondary" type="button" id="ac-copy">Copy user ID</button></div>
      <p id="ac-copy-status" role="status"></p>
      <a id="ac-users" target="_blank" rel="noopener noreferrer">Open Supabase Users ↗</a>
      <p class="ac-note">Return to Hospitals and select Refresh status after any change.</p>
    </section>`;
  const find=s=>d.querySelector(s);
  const {email,user_id,verified,mfa,approved,membership_active}=member;
  const live=()=>current()&&d.isConnected&&d.open;
  find('#ac-hospital').textContent=hospital+' · Hospital administrator';
  find('#ac-title').textContent=email;
  find('#ac-email').textContent=(verified?'Verified':'Verification pending')+' · Provider settings apply to all users.';
  find('#ac-factor').textContent=mfa?'Authenticator enabled':'No verified authenticator reported';
  find('#ac-provider').href=dashboard+'providers';
  find('#ac-users').href=dashboard+'users';
  find('code').textContent=user_id;
  find('pre').textContent=JSON.stringify({user_id,email,verified,mfa,approved,membership_active},null,2);
  find('.ac-close').onclick=()=>d.close();
  d.addEventListener('close',()=>d.remove(),{once:true});
  function view(name){
    const task=tasks[name];
    find('#ac-summary').hidden=name!=='summary';
    find('#ac-json').hidden=name!=='json';
    find('#ac-task').hidden=!task;
    for(const b of d.querySelectorAll('[data-view]'))b.setAttribute('aria-pressed',String(name===b.dataset.view));
    if(task){
      find('#ac-task h3').textContent=task[0];
      find('#ac-warning').textContent=task[1];
      find('#ac-copy-status').textContent='';
      find('#ac-task h3').focus();
    }
    d.scrollTop=0;
  }
  for(const b of d.querySelectorAll('[data-view],[data-task]'))b.onclick=()=>view(b.dataset.view||b.dataset.task);
  find('#ac-copy').onclick=async()=>{
    try{await navigator.clipboard.writeText(user_id);find('#ac-copy-status').textContent='User ID copied.';}
    catch{find('#ac-copy-status').textContent='Select and copy the ID above.';}
  };
  const message=find('.ac-message');
  const sends=d.querySelectorAll('[data-send]');
  const eligible=verified===true&&typeof email==='string'&&email.includes('@')&&!email.endsWith('@staff.kpm.invalid');
  function busy(value){for(const b of sends)b.disabled=value||!eligible;}
  busy(pending.has(user_id));
  if(!eligible)message.textContent='Complete email verification before sending links.';
  else if(pending.has(user_id))message.textContent='A request is in progress. Reopen account controls to check again.';
  for(const b of sends)b.onclick=async()=>{
    if(!live()||!eligible||pending.has(user_id))return;
    const recovery=b.dataset.send==='recovery';
    if(!await kpmConfirm('Send a '+(recovery?'password recovery':'one-time sign-in')+' link to '+email+'?',{title:'Send secure account link',button:'Send link'})||!live())return;
    busy(true);pending.add(user_id);message.textContent='Checking the administrator…';
    try{
      const fresh=await review();
      if(!live())return;
      if(!fresh?.some(x=>x.user_id===user_id&&x.email===email&&x.verified===true)){
        message.textContent='Access or account details changed. Close this panel and refresh status.';return;
      }
      message.textContent='Requesting email…';
      const {error}=recovery
        ?await auth.resetPasswordForEmail(email,{redirectTo:redirect})
        :await auth.signInWithOtp({email,options:{shouldCreateUser:false,emailRedirectTo:redirect}});
      if(!live())return;
      if(error?.status===429)message.textContent='Email limit reached. Please wait before trying again.';
      else if(error)message.textContent='Email request failed. Check email settings and try again.';
      else message.textContent='Request accepted. Ask the administrator to check their inbox and spam folder.';
    }catch{if(live())message.textContent='Request could not be confirmed. Check status before retrying.';}
    finally{pending.delete(user_id);if(live())busy(false);}
  };
  view('summary');
  document.body.append(d);d.showModal();
}

// Super Admin must independently verify the existing doctor-administrator.
const combinedRoleOptions=[
 ['doctor','Doctor / clinician','Consultations, prescribing, assigned clinical access and independent lab verification'],
 ['nurse','Nurse responsibilities','Follow-ups and permitted nursing duties'],
 ['receptionist','Reception / appointments','Patient registration and scheduling'],
 ['accountant','Billing and accounts','Service invoices and actual payment verification'],
 ['pharmacist','Pharmacy responsibilities','Authorized dispensing, inventory and payments'],
 ['lab_technician','Laboratory responsibilities','Authorized specimen and result entry; no self-verification']
];
function chooseDoctorAdmin(member,hospital,state,current){
 const version=accessVersion;closeKpmDialog();
 return new Promise(resolve=>{
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
  const d=el('dialog',undefined,'kpm-action-dialog'),head=el('div',undefined,'kpm-dialog-header'),badge=el('span','✓','kpm-dialog-icon'),brand=el('div',undefined,'kpm-dialog-brand'),close=el('button','×','kpm-dialog-close');d.setAttribute('aria-labelledby','doctor-admin-title');brand.append(el('strong','KPM Hospital Admin'),el('small','Hospital staff authorization'));close.type='button';close.setAttribute('aria-label','Close role review');head.append(badge,brand,close);
  const body=el('div',undefined,'kpm-dialog-body'),title=el('h2','Doctor-admin combined access');title.id='doctor-admin-title';body.append(title,el('p',hospital+' · '+member.email),el('p','One sign-in with the selected responsibilities. Verify the doctor registration and qualifications or legal scope for every clinical duty. Existing Hospital Admin access is retained.'));
  const f=el('form'),grid=el('div',undefined,'kpm-custom-role-grid'),checks=[];
  for(const [role,label,description] of combinedRoleOptions){const card=el('label',undefined,'kpm-custom-role-card'),box=el('input');box.type='checkbox';box.checked=state?.roles?.length?state.roles.includes(role):role==='doctor';box.disabled=role==='doctor';const text=el('span');text.append(el('strong',label),el('small',description));card.append(box,text);grid.append(card);checks.push({role,box});}
  f.append(el('h3','1. Select responsibilities'),el('p','Only selected duties are granted. Existing Hospital Admin permissions remain.','muted'),grid);
  const nameLabel=el('label','Verified doctor display name'),name=el('input');name.type='text';name.required=true;name.maxLength=100;name.value=state?.display_name||'';nameLabel.append(name);
  const evidenceBox=el('div',undefined,'kpm-custom-role-attest'),credentialItems=[];
  evidenceBox.append(el('h3','2. Verify additional responsibilities'),el('p','Existing verified duties reuse the approved record. New clinical duties require a real independently verified credential reference. No patient information.','muted'));
  const evidenceOptions=[
   {roles:['doctor'],label:'Medical registration / verified physician credential',short:'Doctor',hint:'Registration number or verified credential file reference'},
   {roles:['nurse'],label:'Nursing qualification / verified clinical scope',short:'Nursing',hint:'Verified nursing qualification or authorized scope reference'},
   {roles:['pharmacist'],label:'Pharmacy qualification / verified dispensing scope',short:'Pharmacy',hint:'Registration or authorized dispensing scope reference'},
   {roles:['lab_technician'],label:'Laboratory qualification / verified result-entry scope',short:'Lab',hint:'Verified laboratory credential or authorized scope reference'},
   {roles:['receptionist','accountant'],label:'Hospital authorization for operational duties',short:'Operations',hint:'Hospital authorization record for selected reception / billing duties'}
  ];
  for(const item of evidenceOptions){const card=el('div'),label=el('label',undefined,'kpm-custom-role-card'),check=el('input'),details=el('label','Verified reference'),ref=el('input');check.type='checkbox';ref.type='text';ref.maxLength=90;ref.placeholder=item.hint;ref.setAttribute('aria-label',item.label+' reference');label.append(check,el('strong',item.label));details.append(ref);card.append(label,details);evidenceBox.append(card);credentialItems.push({...item,card,check,details,ref});}

  const attest=el('label'),verified=el('input');verified.type='checkbox';attest.append(verified,el('span',' I independently verified this doctor’s credentials and authorization for each selected clinical responsibility.'));
  const allLabel=el('label'),all=el('input');all.type='checkbox';all.checked=!!state?.all_patients;allLabel.append(all,el('span',' Enable access to all patients of this verified hospital, not just individually assigned patients.'));
  const scopeLabel=el('label'),scope=el('input');scope.type='checkbox';scopeLabel.append(scope,el('span',' I independently confirmed this doctor is authorized to manage the entire hospital patient roster.'));
  function selectedRoles(){return checks.filter(x=>x.box.checked).map(x=>x.role);}
 const needsEvidence=(item,roles)=>item.roles.some(r=>roles.includes(r)&&(!state?.enabled||!state.roles?.includes(r)));
  function sync(){scopeLabel.hidden=!all.checked;if(!all.checked)scope.checked=false;const roles=selectedRoles();for(const item of credentialItems){const applicable=needsEvidence(item,roles);item.card.hidden=!applicable;item.check.disabled=!applicable;item.details.hidden=!applicable||!item.check.checked;item.ref.disabled=!applicable||!item.check.checked;}}
  all.onchange=()=>{scope.checked=false;sync();};for(const x of checks)x.box.onchange=()=>{verified.checked=false;scope.checked=false;sync();};for(const item of credentialItems){item.check.onchange=()=>{verified.checked=false;sync();};item.ref.oninput=()=>verified.checked=false;}name.oninput=()=>verified.checked=false;sync();
  const box=el('div',undefined,'kpm-custom-role-attest');box.append(nameLabel,evidenceBox,el('h3','3. Confirm access scope'),attest,allLabel,scopeLabel);f.append(box,el('p','Laboratory result entry and independent verification must be performed by different qualified accounts. Finalized clinical records and receipts cannot be silently erased.','muted'));
  const error=el('p','','kpm-dialog-error');error.setAttribute('role','alert');const footer=el('div',undefined,'kpm-dialog-footer'),cancel=el('button','Cancel','secondary'),save=el('button',state?.enabled?'Update verified responsibilities':'Enable doctor-admin access','primary');cancel.type='button';save.type='submit';footer.append(cancel,save);f.append(error,footer);body.append(f);d.append(head,body);document.body.append(d);
  let settled=false;const finish=result=>{if(settled)return;settled=true;if(activeKpmDialog?.dialog===d)activeKpmDialog=null;if(d.open)d.close();d.remove();resolve(result&&version===accessVersion&&current()?result:null);};
  activeKpmDialog={dialog:d,finish};close.onclick=cancel.onclick=()=>finish(null);d.addEventListener('cancel',e=>{e.preventDefault();finish(null);});d.addEventListener('close',()=>finish(null));
  f.noValidate=true;f.onsubmit=e=>{e.preventDefault();const roles=selectedRoles(),required=credentialItems.filter(item=>needsEvidence(item,roles));if(name.value.trim().length<2){error.textContent='Enter the verified doctor’s display name.';name.focus();return;}const missing=required.find(item=>!item.check.checked||item.ref.value.trim().length<3);if(missing){error.textContent='Select and enter the verified reference for '+missing.label+'.';missing.check.focus();return;}if(!verified.checked){error.textContent='Confirm that you independently verified each selected responsibility.';verified.focus();return;}if(all.checked&&!scope.checked){error.textContent='Confirm whole-hospital patient scope, or leave it disabled.';scope.focus();return;}const reference=required.map(item=>item.short+': '+item.ref.value.trim()).join('; ')+'; duties: '+roles.join(', ');if(reference.length>500){error.textContent='Keep evidence references concise (500 characters total).';return;}finish({roles,display_name:name.value.trim(),qualification_reference:reference,qualification_verified:true,use_existing_verified_roles:!!state?.enabled,all_patients:all.checked,all_patients_verified:scope.checked});};
  try{d.showModal();name.focus();}catch{finish(null);}
 });
}
async function doctorAdminRPC(h,target,op,payload={}){const {data,error}=await client.rpc('kpm_doctor_admin_access',{h,target,op,payload});if(error)throw Error(error.message||'Combined role request failed');return data;}
function confirmExistingDoctorPromotion(doctor,hospital,current){
 closeKpmDialog();return new Promise(resolve=>{const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};const d=el('dialog',undefined,'kpm-action-dialog'),head=el('div',undefined,'kpm-dialog-header'),badge=el('span','✓','kpm-dialog-icon'),brand=el('div',undefined,'kpm-dialog-brand'),close=el('button','×','kpm-dialog-close');d.setAttribute('aria-label','Grant Doctor + Hospital Admin');brand.append(el('strong','KPM Hospital Admin'),el('small','Existing verified doctor'));close.type='button';close.setAttribute('aria-label','Close');head.append(badge,brand,close);
 const body=el('div',undefined,'kpm-dialog-body'),form=el('form'),info=el('div',undefined,'notice');body.append(el('h2','Grant Doctor + Hospital Admin'),el('p',hospital),el('h3',doctor.name));info.append(el('strong','Existing KPM doctor approval'),el('p','Existing doctor login remains unchanged. Hospital Admin access is added only for this hospital. The original doctor approval is linked automatically.'));form.append(info);
 const vLabel=el('label',undefined,'kpm-custom-role-card'),vCheck=el('input'),aLabel=el('label',undefined,'kpm-custom-role-card'),aCheck=el('input');vCheck.type=aCheck.type='checkbox';vLabel.append(vCheck,el('span','I independently confirm the existing doctor credential verification remains valid.'));aLabel.append(aCheck,el('span','I authorize this doctor to manage this hospital as Hospital Admin.'));form.append(vLabel,aLabel);
 const remarkLabel=el('label','Remarks (optional)'),remark=el('textarea');remark.maxLength=300;remark.placeholder='Optional note for this access approval';remarkLabel.append(remark);form.append(remarkLabel);const err=el('p','','kpm-dialog-error');err.setAttribute('role','alert');const foot=el('div',undefined,'kpm-dialog-footer'),cancel=el('button','Cancel','secondary'),save=el('button','Grant Doctor + Hospital Admin','primary');cancel.type='button';save.type='submit';save.disabled=true;foot.append(cancel,save);form.append(err,foot);body.append(form);d.append(head,body);document.body.append(d);
 function sync(){save.disabled=!vCheck.checked||!aCheck.checked;}vCheck.onchange=aCheck.onchange=sync;
 let settled=false;const finish=value=>{if(settled)return;settled=true;if(activeKpmDialog?.dialog===d)activeKpmDialog=null;if(d.open)d.close();d.remove();resolve(value&&current()?value:null);};activeKpmDialog={dialog:d,finish};cancel.onclick=close.onclick=()=>finish(null);d.addEventListener('cancel',e=>{e.preventDefault();finish(null);});d.addEventListener('close',()=>finish(null));form.onsubmit=e=>{e.preventDefault();if(!vCheck.checked||!aCheck.checked)return;finish({confirmed:true,verified_existing_record:true,remark:remark.value.trim().replace(/\s+/g,' ')});};try{d.showModal();vCheck.focus();}catch{finish(null);}
 });}
async function reviewOnboarding(action='status',user_id){
  closeAccountControls();
  const hospital_id=$('manage-hospital').value;if(!hospital_id)return;
  const v=accessVersion,seq=++manageVersion;
  $('manage-result').hidden=true;$('manage-list').replaceChildren();$('manage-status').textContent=action==='status'?'Checking administrator onboarding…':'Recording onboarding decision…';
  $('check-onboarding').disabled=true;$('manage-hospital').disabled=true;
  try{
    const [{response,data},control]=await Promise.all([onboardingRequest({action,hospital_id,user_id}),client.rpc('kpm_hospital_access_control',{h:hospital_id,desired:null,expected:null}).then(r=>r.error?null:r.data,()=>null)]);
    if(v!==accessVersion||seq!==manageVersion)return;
    if(!response.ok){$('manage-status').textContent=typeof data.error==='string'?data.error:'Unable to review onboarding.';return;}
    displayHospitalControl(hospital_id,control,data.hospital_active,v,seq);
    const clientAdministrators=data.administrators.filter(m=>!String(m.email||'').endsWith('@staff.kpm.invalid'));for(const m of clientAdministrators){
      const tr=document.createElement('tr');
      for(const value of [m.email,m.verified?'Verified':'Pending',m.mfa?'Enabled':'Off (optional)',m.approved?'Active (onboarding)':'Pending approval',m.membership_active?'Active':'Inactive']){
        const td=document.createElement('td');td.textContent=value;tr.append(td);
      }
      const td=document.createElement('td'),button=document.createElement('button');button.type='button';button.className='secondary';button.textContent=m.approved?'Deactivate portal membership':'Activate portal membership';
      button.disabled=!!data.hospital_active||!!m.membership_active||(!m.approved&&!m.verified);
      button.addEventListener('click',async()=>{
        const next=m.approved?'revoke':'approve';
        if(await kpmConfirm((m.approved?'Deactivate portal membership for ':'Confirm the authorized identity and activate portal membership for ')+m.email+'? Hospital activation and clinical access are unchanged.',{title:m.approved?'Deactivate portal membership':'Activate portal membership',button:m.approved?'Deactivate':'Activate',danger:m.approved})&&v===accessVersion&&seq===manageVersion)void reviewOnboarding(next,m.user_id);
      });
      const clinicalBtn=document.createElement('button');clinicalBtn.type='button';clinicalBtn.className='secondary';clinicalBtn.textContent=m.membership_active?'Clinical membership active':'Activate clinical membership';clinicalBtn.disabled=!!m.membership_active||!data.hospital_active||!m.approved||!m.verified||control?.released!==true||control?.permitted!==true;
      const reason=document.createElement('p');reason.className='muted';reason.textContent=m.membership_active?'':!data.hospital_active?(control?.released?'Enable this hospital before activating membership.':'Hospital release pending.'):!m.approved||!m.verified?'Complete administrator onboarding first.':!control?.released?'Clinical release approval required.':!control.permitted?'Sign in again with your Super Admin account.':'Ready for activation.';
      clinicalBtn.addEventListener('click',async()=>{if(!await kpmConfirm('This will activate clinical membership for the verified administrator. It does not release an inactive hospital.',{title:'Activate clinical administrator',button:'Activate membership'})||v!==accessVersion||seq!==manageVersion)return;clinicalBtn.disabled=true;try{const {error}=await client.rpc('kpm_activate_clinical_admin',{h:hospital_id,target:m.user_id});if(v!==accessVersion||seq!==manageVersion)return;if(error){$('manage-status').textContent='Clinical activation blocked. Check release approval, account setup and your session.';clinicalBtn.disabled=false;return;}await reviewOnboarding();$('manage-status').textContent='Clinical administrator membership activated.';}catch{if(v===accessVersion&&seq===manageVersion){$('manage-status').textContent='Clinical activation unavailable.';clinicalBtn.disabled=false;}}});
      const account=document.createElement('button'),actions=document.createElement('div');
      actions.className='account-actions';
      account.type='button';account.className='secondary';account.textContent='Account controls';
      account.setAttribute('aria-haspopup','dialog');
      account.addEventListener('click',()=>{
        const current=()=>workspaceMode==='super'&&v===accessVersion&&seq===manageVersion&&$('manage-hospital').value===hospital_id&&!!idleRemaining();
        if(!current())return;
        openAccountControls({
          member:m,hospital:$('manage-hospital').selectedOptions[0].textContent,current,auth:client.auth,
          review:async()=>{
            const check=await onboardingRequest({action:'status',hospital_id});
            return check.response.ok?check.data.administrators:null;
          }
        });
      });
      actions.append(account,button,clinicalBtn);
      td.append(actions,reason);if(m.verified)hospitalVerificationWhatsApp(td,superRows.find(r=>r.id===hospital_id)?.name||'Selected hospital',()=>workspaceMode==='super'&&v===accessVersion&&seq===manageVersion&&$('manage-hospital').value===hospital_id&&!$('platform-management').hidden&&!!idleRemaining());tr.append(td);$('manage-list').append(tr);
    }
    if(!clientAdministrators.length){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=6;td.textContent='No hospital administrator invited yet.';tr.append(td);$('manage-list').append(tr);}
    $('clinical-state').textContent=data.hospital_active?'Active':'Inactive / production hold';
    $('manage-result').hidden=false;$('manage-status').textContent=action==='approve'?'Portal membership activated. Clinical access remains unchanged.':action==='revoke'?'Portal membership deactivated.':'Administrator verification status updated.';
  }catch{if(v===accessVersion&&seq===manageVersion)$('manage-status').textContent='Unable to check onboarding. Try again.';}
  finally{if(v===accessVersion&&seq===manageVersion){$('check-onboarding').disabled=false;$('manage-hospital').disabled=false;}}
}
$('manage-form').addEventListener('submit',e=>{e.preventDefault();void reviewOnboarding();});
$('manage-hospital').addEventListener('change',()=>{manageVersion++;$('manage-result').hidden=true;$('manage-list').replaceChildren();$('manage-status').textContent='';void reviewOnboarding();});
$('refresh-own').addEventListener('click',e=>run(e.currentTarget,refreshWorkspace));
const roleLabel=role=>({hospital_admin:'Hospital Admin',doctor:'Doctor / clinician',nurse:'Nurse',receptionist:'Receptionist',accountant:'Billing / accountant',pharmacist:'Pharmacist',lab_technician:'Lab technician',patient:'Patient',custom:'Custom Role',doctor_admin:'Doctor + Hospital Admin'}[role]||role);
async function employeeRecoveryRequest(payload){const {data:s,error}=await client.auth.getSession();if(error||!s.session)throw Error('Sign in again');const r=await fetch('https://whkiqnytlecomiucyyeg.supabase.co/functions/v1/employee-password-recovery',{method:'POST',headers:{Authorization:'Bearer '+s.session.access_token,apikey:publicKey,'Content-Type':'application/json'},body:JSON.stringify(payload),cache:'no-store'});return {response:r,data:await r.json()};}
function generateRecoveryPassword(){const bytes=new Uint8Array(18);crypto.getRandomValues(bytes);return btoa(String.fromCharCode(...bytes));}
function openEmployeeRecovery(h,m,login,current){
 if(!current())return;closeKpmDialog();const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};const d=el('dialog',undefined,'kpm-action-dialog'),head=el('div',undefined,'kpm-dialog-header'),badge=el('span','✓','kpm-dialog-icon'),brand=el('div',undefined,'kpm-dialog-brand'),close=el('button','×','kpm-dialog-close');brand.append(el('strong','KPM Hospital Admin'),el('small','Employee credential recovery'));close.type='button';close.setAttribute('aria-label','Close');head.append(badge,brand,close);const body=el('div',undefined,'kpm-dialog-body'),form=el('form');body.append(el('h2','Reset employee password'),el('p',login),el('p','This replaces the employee password, blocks old sessions and requires the employee to choose their own new password at next sign-in. Roles and patient assignments do not change.'));
 const label=el('label',undefined,'kpm-custom-role-card'),verified=el('input');verified.type='checkbox';label.append(verified,el('span','I independently verified this employee’s identity and authorization for password recovery.'));
 const passwordLabel=el('label','Generated temporary password'),password=el('input');password.type='password';password.readOnly=true;password.value=generateRecoveryPassword();password.autocomplete='off';passwordLabel.append(password);
 const reveal=el('button','Show password','secondary'),regenerate=el('button','Generate new password','secondary'),copy=el('button','Copy temporary password','secondary'),save=el('button','Reset password','primary'),info=el('p','Share the temporary password privately with the verified employee only. No email or WhatsApp is sent.','muted'),footer=el('div',undefined,'kpm-dialog-footer');reveal.type=regenerate.type=copy.type='button';copy.hidden=true;save.type='submit';save.disabled=true;footer.append(save);form.append(label,passwordLabel,reveal,regenerate,copy,info,footer);body.append(form);d.append(head,body);document.body.append(d);d.setAttribute('aria-label','Employee password reset');
 let busy=false,finished=false,closed=false;const finish=()=>{if(busy||closed)return;closed=true;password.value='';if(activeKpmDialog?.dialog===d)activeKpmDialog=null;if(d.open)d.close();d.remove();if(finished&&current())void refreshStaff();};activeKpmDialog={dialog:d,finish};close.onclick=finish;d.addEventListener('cancel',e=>{e.preventDefault();finish();});
 verified.onchange=()=>save.disabled=busy||finished||!verified.checked;reveal.onclick=()=>{password.type=password.type==='password'?'text':'password';reveal.textContent=password.type==='password'?'Show password':'Hide password';};regenerate.onclick=()=>{if(!busy&&!finished)password.value=generateRecoveryPassword();};copy.onclick=async()=>{try{await navigator.clipboard.writeText(password.value);info.textContent='Temporary password copied. Share privately with the employee.';}catch{password.type='text';password.select();info.textContent='Copy the selected password privately.';}};
 form.onsubmit=async e=>{e.preventDefault();if(busy||finished||!verified.checked||!current())return;busy=true;save.disabled=verified.disabled=regenerate.disabled=close.disabled=true;info.textContent='Resetting password…';try{const {response,data}=await employeeRecoveryRequest({action:'reset',hospital_id:h,user_id:m.user_id,identity_verified:true,password:password.value});if(!current())return;if(!response.ok||!data.changed)throw Error(data.error||'Password reset not confirmed');finished=true;password.type='text';copy.hidden=false;reveal.textContent='Hide password';save.textContent='Password reset';info.textContent=data.audit_warning?'Password reset completed; approval request recorded. Check audit status. Share privately.':'Reset completed. Copy the temporary password and share it privately. Employee must choose a new password after sign-in.';}catch(e){if(current()){info.textContent=e?.message||'Reset outcome could not be confirmed. Do not generate another password until you check the account.';copy.hidden=false;save.disabled=false;verified.disabled=regenerate.disabled=false;}}finally{busy=false;close.disabled=false;}};try{d.showModal();verified.focus();}catch{finish();}
}

let activeStaffDetail=null;
function closeStaffDetail(){activeStaffDetail?.finish();}
function staffRoleText(m){return roleLabel(m.role)+(m.role==='custom'?' · '+(m.modules||[]).map(id=>customOptions.find(x=>x[0]===id)?.[1]||id).join(', '):m.role==='doctor_admin'?' · '+(m.qualified_roles||[]).map(roleLabel).join(', '):'');}
function staffGroups(rows){const byUser=new Map();for(const row of rows){const key=row.user_id||Symbol();if(!byUser.has(key))byUser.set(key,[]);byUser.get(key).push(row);}return [...byUser.values()];}
function staffSummary(rows,key,yes,no){return rows.every(x=>x[key])?yes:rows.every(x=>!x[key])?no:'Mixed';}
function staffDetailNode(tag,text,cls){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;}
function staffDetailSection(parent,title){const section=staffDetailNode('section',undefined,'staff-detail-section');section.append(staffDetailNode('h3',title));parent.append(section);return section;}
function staffDetailFacts(parent,facts){const list=staffDetailNode('dl',undefined,'staff-detail-facts');for(const [key,value] of facts){const pair=staffDetailNode('div');pair.append(staffDetailNode('dt',key),staffDetailNode('dd',value));list.append(pair);}parent.append(list);}
function openStaffDetail(trigger,name,login,content,current){
 if(!current())return;closeStaffDetail();
 const inline=$('staff-onboarding').querySelector('.design-staff-details');
 if(inline&&$('production-shell').dataset.assignedDesign&&!$('staff-onboarding').hidden){
  const selected=trigger.closest('tr'),hTitle=staffDetailNode('h3','Staff details'),close=staffDetailNode('button','×','secondary design-staff-detail-close'),header=staffDetailNode('div',undefined,'design-staff-detail-heading');
  close.type='button';close.setAttribute('aria-label','Close staff details');header.append(hTitle,close);
  const profile=staffDetailNode('div',undefined,'design-staff-profile'),avatar=staffDetailNode('span',name.trim().split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase()||'—','design-staff-avatar'),copy=staffDetailNode('div');
  const roleBadges=staffDetailNode('div',undefined,'design-staff-badges');
  for(const badge of selected?.querySelectorAll('.design-staff-role')||[])roleBadges.append(staffDetailNode('span',badge.textContent,badge.className));
  copy.append(staffDetailNode('strong',name),roleBadges,staffDetailNode('small',login,'muted'));profile.append(avatar,copy);
  const feedback=staffDetailNode('p',undefined,'staff-detail-feedback muted');feedback.setAttribute('aria-live','polite');feedback.setAttribute('role','status');
  inline.replaceChildren(header,profile,content,feedback);selected?.classList.add('design-staff-selected');trigger.setAttribute('aria-pressed','true');
  const source=$('staff-status'),observer=new MutationObserver(()=>{if(current()&&activeStaffDetail?.content===content)feedback.textContent=source.textContent;});observer.observe(source,{childList:true,characterData:true,subtree:true});let closed=false;
  const finish=()=>{if(closed)return;closed=true;observer.disconnect();closeProfessionalCredentialDialog();if(activeStaffDetail?.content===content)activeStaffDetail=null;selected?.classList.remove('design-staff-selected');trigger.setAttribute('aria-pressed','false');inline.replaceChildren(staffDetailNode('h3','Staff details'),staffDetailNode('p','Select View beside an authorized staff account.','muted'));};
  activeStaffDetail={dialog:inline,content,finish};close.onclick=()=>{finish();if(trigger.isConnected)trigger.focus();};return;
 }
 const d=staffDetailNode('dialog',undefined,'kpm-action-dialog staff-detail-dialog'),head=staffDetailNode('div',undefined,'kpm-dialog-header'),headText=staffDetailNode('div',undefined,'staff-detail-header-text'),title=staffDetailNode('h2',name),close=staffDetailNode('button','×','kpm-dialog-close'),body=staffDetailNode('div',undefined,'kpm-dialog-body'),feedback=staffDetailNode('p',undefined,'staff-detail-feedback muted');
 title.id='staff-detail-title';headText.append(staffDetailNode('small','Staff profile'),title,staffDetailNode('p',login));head.append(headText,close);close.type='button';close.setAttribute('aria-label','Close staff profile');d.setAttribute('aria-labelledby',title.id);feedback.setAttribute('role','status');feedback.setAttribute('aria-live','polite');body.append(feedback,content);d.append(head,body);document.body.append(d);
 const source=$('staff-status'),observer=new MutationObserver(()=>{if(current())feedback.textContent=source.textContent;});observer.observe(source,{childList:true,characterData:true,subtree:true});let closed=false;
 const finish=()=>{if(closed)return;closed=true;observer.disconnect();if(activeStaffDetail?.dialog===d)activeStaffDetail=null;if(d.open)d.close();d.remove();if(trigger.isConnected)trigger.focus();};activeStaffDetail={dialog:d,content,finish};close.onclick=finish;d.addEventListener('cancel',e=>{e.preventDefault();finish();});d.addEventListener('close',finish);try{d.showModal();close.focus();}catch{finish();}
}

function attachHospitalStaffControls(td,h,m,login,v,seq,actorId,{accountRoot=td,includeReset=true,isDetailCurrent=()=>true}={}){const current=()=>workspaceMode==='hospital'&&v===accessVersion&&seq===staffVersion&&$('staff-hospital').value===h&&!!idleRemaining();if(!current()||!actorId||m.user_id===actorId)return;
 if(includeReset&&m.account_type==='employee'){const reset=document.createElement('button');reset.type='button';reset.className='secondary';reset.textContent='Reset password';reset.onclick=async()=>{if(!current()||!isDetailCurrent())return;reset.disabled=true;try{const {data,error}=await client.rpc('kpm_employee_recovery_allowed',{h,target:m.user_id});if(!current())return;if(error||data!==true)throw Error('Password reset is restricted to verified employees of this hospital.');if(isDetailCurrent())openEmployeeRecovery(h,m,login,current);}catch(e){if(current())$('staff-status').textContent=e.message;}finally{if(current())reset.disabled=false;}};accountRoot.append(reset);}
 if(m.role==='doctor'&&m.verified&&m.membership_active){const grant=document.createElement('button');grant.type='button';grant.className='secondary';grant.textContent='Grant Doctor + Hospital Admin';grant.onclick=async()=>{if(!current()||!isDetailCurrent())return;try{const {data,error}=await client.rpc('kpm_promote_verified_doctor',{h,target:null,op:'list',payload:{}});if(!current()||!isDetailCurrent())return;const doctor=(data||[]).find(x=>x.id===m.user_id);if(error||!doctor)throw Error('Verified doctor is not eligible for promotion');const answer=await confirmExistingDoctorPromotion(doctor,$('staff-hospital').selectedOptions[0]?.textContent||'Selected hospital',current);if(!answer||!current())return;grant.disabled=true;const r=await client.rpc('kpm_promote_verified_doctor',{h,target:m.user_id,op:'grant',payload:answer});if(!current())return;if(r.error||!r.data?.enabled)throw Error(r.error?.message||'Access not granted');await refreshStaff();$('staff-status').textContent=doctor.name+' now has Doctor + Hospital Admin access.';}catch(e){if(current())$('staff-status').textContent=e.message;}finally{if(current())grant.disabled=false;}};td.append(grant);}
 if(m.role==='doctor_admin'){const manage=document.createElement('button');manage.type='button';manage.className='secondary';manage.textContent='Manage clinical duties';manage.onclick=async()=>{if(!current()||!isDetailCurrent())return;try{const state=await doctorAdminRPC(h,m.user_id,'get');if(!current()||!isDetailCurrent())return;const answer=await chooseDoctorAdmin({...m,email:login},$('staff-hospital').selectedOptions[0]?.textContent||'Selected hospital',state,current);if(!answer||!current())return;manage.disabled=true;await doctorAdminRPC(h,m.user_id,'enable',answer);if(current()){await refreshStaff();$('staff-status').textContent='Combined responsibilities updated.';}}catch(e){if(current())$('staff-status').textContent=e.message;}finally{if(current())manage.disabled=false;}};td.append(manage);if(m.account_type==='employee'){const revoke=document.createElement('button');revoke.type='button';revoke.className='secondary';revoke.textContent='Revoke additional admin access';revoke.onclick=async()=>{if(!current()||!isDetailCurrent()||!await kpmConfirm('Remove Hospital Admin access from this promoted employee? Independent Doctor access and historical records remain.',{title:'Revoke additional admin access',button:'Revoke',danger:true})||!current())return;try{const r=await client.rpc('kpm_promote_verified_doctor',{h,target:m.user_id,op:'revoke',payload:{confirmed:true}});if(r.error)throw Error(r.error.message);if(current())await refreshStaff();}catch(e){if(current())$('staff-status').textContent=e.message;}};td.append(revoke);}}
}

async function staffRequest(payload){
  const {data:s,error}=await client.auth.getSession();if(error||!s.session)throw Error();
  const response=await fetch('https://whkiqnytlecomiucyyeg.supabase.co/functions/v1/hospital-staff-onboarding',{method:'POST',headers:{Authorization:'Bearer '+s.session.access_token,apikey:publicKey,'Content-Type':'application/json'},body:JSON.stringify(payload),cache:'no-store'});
  return {response,data:await response.json()};
}

let duplicateIdentityProof=null,blockedIdentityKey=null;
function staffIdentityKey(){return JSON.stringify([$('staff-hospital').value,$('staff-display-name').value.trim(),$('staff-login-type').value,$('staff-username').value.trim().toLowerCase(),$('staff-email').value.trim().toLowerCase(),$('staff-role').value]);}
function clearStaffIdentityWarning(){duplicateIdentityProof=null;blockedIdentityKey=null;$('staff-identity-warning').hidden=true;$('staff-identity-message').textContent='';$('staff-identity-matches').replaceChildren();$('staff-identity-distinct').hidden=true;$('staff-identity-reference').value='';$('staff-identity-credential').value='';$('staff-identity-confirm').checked=false;}
function renderStaffIdentityWarning(data,key){
 clearStaffIdentityWarning();const matches=Array.isArray(data.duplicate_matches)?data.duplicate_matches:[];if(!matches.length||key!==staffIdentityKey())return;
 $('staff-identity-warning').hidden=false;$('staff-identity-message').textContent=data.error||'Matching staff account found.';
 for(const m of matches){const item=document.createElement('li');item.textContent=[m.name,m.login,m.role,m.pending?'Pending account reconciliation':''].filter(Boolean).join(' · ');const row=[...$('staff-table').children].find(r=>r.dataset.staffUserId===m.identity_key);if(row){const open=document.createElement('button');open.type='button';open.className='secondary';open.textContent='View existing account';open.onclick=()=>row.querySelector('.staff-view-action')?.click();item.append(' ',open);}$('staff-identity-matches').append(item);}
 if(data.can_disambiguate===true&&typeof data.identity_match_token==='string'){
  duplicateIdentityProof={key,token:data.identity_match_token,clinical:data.clinical_identity===true};
  $('staff-identity-distinct').hidden=false;$('staff-identity-credential-wrap').hidden=!duplicateIdentityProof.clinical;
  const byId=$('staff-login-type').value==='employee_id';$('staff-identity-reference').value=byId?$('staff-username').value.trim():'';$('staff-identity-reference').readOnly=byId;
 }else blockedIdentityKey=key;
 $('staff-identity-warning').scrollIntoView({block:'nearest'});
}
function staffIdentityPayload(){
 const base={staff_display_name:$('staff-display-name').value.trim()};if(blockedIdentityKey===staffIdentityKey())return null;
 if(!duplicateIdentityProof||duplicateIdentityProof.key!==staffIdentityKey())return base;
 const ref=$('staff-identity-reference').value.trim(),credential=$('staff-identity-credential').value.trim();
 if(!$('staff-identity-confirm').checked||!ref||(duplicateIdentityProof.clinical&&credential.length<5))return null;
 return {...base,identity_distinct_verified:true,identity_match_token:duplicateIdentityProof.token,identity_staff_reference:ref,identity_credential_reference:duplicateIdentityProof.clinical?credential:''};
}
for(const id of ['staff-hospital','staff-display-name','staff-login-type','staff-username','staff-email','staff-role'])$(id).addEventListener('input',clearStaffIdentityWarning);
$('staff-identity-view').addEventListener('click',()=>{$('staff-table').closest('.table-wrap')?.scrollIntoView({block:'start'});$('staff-table').querySelector('button')?.focus();});

function clearStaffLink(){$('staff-link').value='';$('staff-email-draft').removeAttribute('href');$('staff-invite-result').hidden=true;}
function staffBusy(busy){for(const id of ['staff-hospital','staff-refresh','staff-invite-button','staff-login-type','staff-email','staff-role','staff-username','staff-temp-password','staff-generate-password','staff-toggle-password','staff-custom-edit','staff-display-name','staff-identity-reference','staff-identity-credential','staff-identity-confirm'])$(id).disabled=busy;if(!busy){staffMode();$('staff-invite-button').disabled=!staffLicense?.allowed||staffLicense.hospital!==$('staff-hospital').value;}}
function staffLicenseResult(h,data,error){
 const unavailable='Unable to verify user licenses. Refresh and try again.';
 if(error||!data||typeof data!=='object')return {hospital:h,allowed:false,reason:unavailable};
 if(!data.plan_key)return {hospital:h,allowed:false,reason:'No subscription plan assigned. Contact Super Admin in Account Security.',security:true};
 if(data.term_status==='expired')return {hospital:h,allowed:false,reason:'Subscription expired. Renew in Account Security.',security:true};
 if(data.term_status!=='active'||!Object.hasOwn(data,'included_users'))return {hospital:h,allowed:false,reason:unavailable};
 const used=Number(data.licensed_users);
 if(data.licensed_users==null||!Number.isSafeInteger(used)||used<0)return {hospital:h,allowed:false,reason:unavailable};
 if(data.included_users==null)return {hospital:h,allowed:true,summary:'Staff user licenses: '+used+' used · Unlimited available ('+planTitle(data.plan_key)+')'};
 const limit=Number(data.seat_limit),included=Number(data.included_users),addOns=Number(data.additional_users);
 if(data.seat_limit==null||data.additional_users==null||!Number.isSafeInteger(limit)||limit<1||!Number.isSafeInteger(included)||included<1||!Number.isSafeInteger(addOns)||addOns<0||limit!==included+addOns)return {hospital:h,allowed:false,reason:unavailable};
 const remaining=Math.max(0,limit-used);
 return {hospital:h,allowed:remaining>0,summary:'Staff user licenses: '+used+' of '+limit+' used · '+included+' included · '+addOns+' additional · '+remaining+' available',reason:remaining?'':'No user licenses available. Request additional users in Account Security.',security:remaining===0};
}
function renderStaffLicense(h,data,error){
 staffLicense=staffLicenseResult(h,data,error);let panel=$('staff-license-notice');if(!panel){panel=planNode('div',undefined,'notice');panel.id='staff-license-notice';panel.setAttribute('role','status');panel.setAttribute('aria-live','polite');$('staff-invite-form').before(panel);}
 const badge=$('staff-onboarding').querySelector('.design-staff-license-count');if(badge){const count=Number(data?.licensed_users);badge.textContent=!error&&data?.licensed_users!=null&&Number.isSafeInteger(count)&&count>=0?'Licensed accounts: '+count:'Licensed accounts: unavailable';}
 panel.replaceChildren();if(staffLicense.summary)panel.append(planNode('strong',staffLicense.summary));if(staffLicense.reason)panel.append(planNode('p',staffLicense.reason));if(staffLicense.security)panel.append(planAction('Open Account Security',()=>setWorkspaceTab('security',{hospitalId:h})));
}
async function loadStaffLicense(h,v,seq){
 let data,error;try{({data,error}=await client.rpc('kpm_plan_access',{h}));}catch(e){error=e;}
 if(v===accessVersion&&seq===staffVersion&&$('staff-hospital').value===h)renderStaffLicense(h,data,error);
}
const timingDays=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const validTiming=(s,end=false)=>/^(?:[01]\d|2[0-3]):(?:00|15|30|45)$/.test(s)||(end&&s==='24:00');
function parseDoctorTiming(value){const match=/^([A-Za-z, ]+) · (\d{2}:\d{2})–(\d{2}:\d{2})(?:; (\d{2}:\d{2})–(\d{2}:\d{2}))?$/.exec(value||'');if(!match)return null;const days=match[1].split(', ');try{const timing=formatDoctorTiming(days,match[2],match[3],match[4]||'',match[5]||'');return timing===value?{days,from:match[2],to:match[3],secondFrom:match[4]||'',secondTo:match[5]||''}:null;}catch{return null;}}
function formatDoctorTiming(days,from,to,from2='',to2=''){if(!days.length||days.some(d=>!timingDays.includes(d)))throw Error('Select working days.');if(!validTiming(from)||!validTiming(to,true)||from>=to)throw Error('Select a valid start and end time.');if(from2||to2){if(!validTiming(from2)||!validTiming(to2,true)||from2>=to2||from2<to)throw Error('Second shift must start after the first shift ends.');}return timingDays.filter(d=>days.includes(d)).join(', ')+' · '+from+'–'+to+(from2?'; '+from2+'–'+to2:'');}
function doctorTimingSelect(label,selected,end=false){const wrap=document.createElement('label'),select=document.createElement('select'),blank=document.createElement('option');wrap.textContent=label;select.setAttribute('aria-label',label);blank.value='';blank.textContent='Select time';select.append(blank);for(let min=0;min<1440+(end?1:0);min+=15){const h=Math.floor(min/60),m=min%60,value=String(h).padStart(2,'0')+':'+String(m).padStart(2,'0'),option=document.createElement('option');option.value=value;option.textContent=min===1440?'12:00 AM (end of day)':(h%12||12)+':'+String(m).padStart(2,'0')+(h<12?' AM':' PM');select.append(option);}select.value=selected||'';wrap.append(select);return {wrap,select};}
async function refreshStaff(action='list',target={}){
  closeProfessionalCredentialDialog();closeStaffDetail();
  const hospital_id=$('staff-hospital').value;if(workspaceMode==='hospital'&&!$('staff-onboarding').hidden){applyAssignedInnerDesign(hospital_id);const seq=++workspaceThemeSeq;void applyWorkspaceThemeFor(authorizedThemeHospitals(verifiedClinicalItems).includes(hospital_id)?hospital_id:'',seq);}if(!hospital_id){staffLicense=null;staffBusy(false);return;}
  const v=accessVersion,seq=++staffVersion;staffLicense=null;staffBusy(true);$('staff-license-notice')?.remove();$('staff-table').replaceChildren();if(action==='list')markWorkspaceLoading($('staff-status'));else $('staff-status').textContent='Updating staff access…';
  try{
    const {response,data}=await staffRequest({action,hospital_id,...target});
    if(v!==accessVersion||seq!==staffVersion)return;
    if(!response.ok){renderStaffLicense(hospital_id,null,true);$('staff-status').textContent=data.error||'Staff access could not be verified.';return;}
    await loadStaffLicense(hospital_id,v,seq);if(v!==accessVersion||seq!==staffVersion)return;
    const {data:who}=await client.auth.getUser();if(v!==accessVersion||seq!==staffVersion)return;const actorId=who?.user?.id;const [timingProfiles,credentials]=await Promise.all([client.from('staff_profiles').select('user_id,role,display_name,consultation_hours').eq('hospital_id',hospital_id),fetchDoctorCredentials(client,hospital_id).catch(()=>null)]);if(v!==accessVersion||seq!==staffVersion)return;const profiles=timingProfiles.data||[],timingByDoctor=new Map(profiles.filter(p=>p.role==='doctor').map(p=>[p.user_id,p])),credentialsByDoctor=new Map((credentials||[]).map(p=>[p.user_id,p]));

    for(const group of staffGroups(data.staff)){const tr=document.createElement('tr'),m=group.find(x=>x.role==='doctor'||x.role==='doctor_admin')||group[0];
      const login=m.account_type==='employee'?m.username+' (employee)':m.email,doctorProfile=timingByDoctor.get(m.user_id),credential=credentialsByDoctor.get(m.user_id),employeeProfile=doctorProfile||profiles.find(p=>p.user_id===m.user_id&&p.role===m.role)||profiles.find(p=>p.user_id===m.user_id);
      tr.dataset.staffUserId=m.user_id;const displayName=employeeProfile?.display_name?clinicianDisplayName(employeeProfile.display_name,credential):m.identity_name?m.identity_name+' · Name pending verification':'Name pending verification';
      const details=staffDetailNode('div',undefined,'staff-detail-sections'),identityCell=staffDetailNode('td',undefined,'staff-identity-cell');identityCell.append(staffDetailNode('strong',displayName),staffDetailNode('small',login,'muted'));
      const current=()=>v===accessVersion&&seq===staffVersion&&$('staff-hospital').value===hospital_id&&workspaceMode==='hospital'&&!$('staff-onboarding').hidden&&!!idleRemaining();
      const assigned=!!$('staff-onboarding').querySelector('.design-staff-workbench'),roleCell=staffDetailNode('td',[...new Set(group.map(x=>roleLabel(x.role)))].join(' · ')),stateCell=staffDetailNode('td'),rowTiming=staffDetailNode('td',group.some(x=>x.role==='doctor'||x.role==='doctor_admin')?(timingProfiles.error?'Unavailable':doctorProfile?.consultation_hours||'Not set'):'—'),actionCell=staffDetailNode('td');
      stateCell.append(staffDetailNode('span',staffSummary(group,'membership_active','Active','Inactive'),'staff-list-status'),staffDetailNode('small',staffSummary(group,'approved','Portal approved','Approval pending'),'muted'));
      const view=staffDetailNode('button','View','secondary staff-view-action');view.type='button';view.setAttribute('aria-label','View '+displayName);view.onclick=()=>openStaffDetail(view,assigned?(employeeProfile?.display_name||m.identity_name||'Name pending verification'):displayName,login,details,current);actionCell.append(view);for(const [cell,label] of [[identityCell,'Employee'],[roleCell,'Role'],[stateCell,'Access'],[rowTiming,'Timing (IST)'],[actionCell,'Manage']])cell.dataset.label=label;if(assigned){
       const shortName=employeeProfile?.display_name||m.identity_name||'Name pending verification';
       identityCell.replaceChildren(staffDetailNode('strong',shortName));
       const roleBadges=staffDetailNode('div',undefined,'design-staff-badges');for(const role of [...new Set(group.map(x=>x.role))])roleBadges.append(staffDetailNode('span',role==='doctor'?'Doctor':roleLabel(role),'design-staff-role design-staff-role-'+role));roleCell.replaceChildren(roleBadges);
       const loginCell=staffDetailNode('td',login,'design-staff-login');loginCell.dataset.label='Login';
       stateCell.firstElementChild.classList.add(group.every(x=>x.membership_active)?'design-staff-active':'design-staff-pending');
       view.setAttribute('aria-pressed','false');tr.append(identityCell,roleCell,loginCell,stateCell,actionCell);
      }else tr.append(identityCell,roleCell,stateCell,rowTiming,actionCell);
      if(assigned){
       const summary=staffDetailSection(details,'Professional designation');
       const designation=credential?.verified_at&&credential.professional_designation?[credential.professional_designation,credential.professional_qualification].filter(Boolean).join(' · '):(doctorProfile?'Not yet verified':'Not applicable');
       summary.append(staffDetailNode('strong',designation));
       const permission=staffDetailSection(details,'Permission summary'),facts=staffDetailNode('ul',undefined,'design-staff-permission-list');permission.append(facts);
       for(const item of group){const row=staffDetailNode('li',undefined,item.membership_active?'is-active':'is-pending');row.append(staffDetailNode('span',item.membership_active?'✓':'—'),staffDetailNode('div',staffRoleText(item)+' · '+(item.membership_active?'Active clinical membership':'Clinical membership inactive')));facts.append(row);}
       permission.append(staffDetailNode('p','Actual module, plan and patient-scope checks remain in effect.','muted'));
       // A signature control only for the verified clinician's own account.
       const ownsVerifiedDoctor=actorId===m.user_id&&sessionClinicalVerified&&!!credential?.verified_at&&group.some(x=>x.role==='doctor'&&x.verified&&x.membership_active)&&verifiedClinicalItems.some(x=>x.id===hospital_id&&x.role==='doctor'&&x.approved&&x.membership_active&&x.hospital_active&&!x.plan_expired&&!x.plan_unavailable);
       if(ownsVerifiedDoctor){
        const signature=staffDetailSection(details,'Signature (for own profile)'),upload=staffDetailNode('button','Upload signature','secondary design-staff-signature-upload'),mount=staffDetailNode('div');
        upload.type='button';signature.append(staffDetailNode('p','PNG or JPG (max 2 MB)','muted'),upload,mount);
        upload.onclick=()=>{const valid=()=>current()&&activeStaffDetail?.content===details&&mount.isConnected;if(!valid())return;upload.hidden=true;void renderDoctorSignatureSettings(mount,verifiedClinicalItems.filter(x=>x.id===hospital_id&&x.role==='doctor'),client,valid,kpmConfirm);};
       }
      }
      const identity=staffDetailSection(details,'Identity & professional designation');
      staffDetailFacts(identity,[['Employee name',displayName],['Login',login],['Roles',group.map(staffRoleText).join(' · ')],['Account setup',staffSummary(group,'verified','Complete','Pending')],['Authenticator',staffSummary(group,'mfa','Enabled','Off (optional)')]]);
      if(doctorProfile){if(!credentials){identity.append(staffDetailNode('p','Professional credentials unavailable','muted'));}else{if(!credential)identity.append(staffDetailNode('p','Professional designation not verified','muted'));identity.append(credentialControl(client,hospital_id,{...doctorProfile,...credential,user_id:m.user_id},{isCurrent:current,onSaved:()=>refreshStaff(),confirm:message=>kpmConfirm(message),disabled:!sessionClinicalVerified||!m.membership_active}));}}
      const timingSection=staffDetailSection(details,'Consultation timing (IST)'),timingCell=staffDetailNode('div');timingSection.append(timingCell);
      if(m.role==='doctor'||m.role==='doctor_admin'){
        if(timingProfiles.error)timingCell.textContent='Unable to load timing';
        else if(!doctorProfile)timingCell.textContent='—';
        else{const timingText=document.createElement('p'),editTiming=document.createElement('button');timingText.textContent=doctorProfile.consultation_hours||'Not set';editTiming.type='button';editTiming.className='secondary';editTiming.textContent='Edit timing';editTiming.disabled=!sessionClinicalVerified||!m.membership_active;timingCell.append(timingText,editTiming);
          editTiming.onclick=()=>{if(v!==accessVersion||seq!==staffVersion||$('staff-hospital').value!==hospital_id||workspaceMode!=='hospital')return;
            const existing=parseDoctorTiming(doctorProfile.consultation_hours),daysBox=document.createElement('fieldset'),legend=document.createElement('legend'),save=document.createElement('button'),cancel=document.createElement('button'),clear=document.createElement('button'),note=document.createElement('p');legend.textContent='Working days';daysBox.append(legend);const dayInputs=timingDays.map(day=>{const label=document.createElement('label'),input=document.createElement('input');label.style.cssText='display:inline-flex;align-items:center;gap:.25rem;margin:0 .55rem .35rem 0';input.type='checkbox';input.style.width='auto';input.checked=existing?.days.includes(day)||false;label.append(input,document.createTextNode(' '+day));daysBox.append(label);return [day,input];});
            const start=doctorTimingSelect('Start time (IST)',existing?.from),end=doctorTimingSelect('End time (IST)',existing?.to,true),secondToggle=document.createElement('input'),secondLabel=document.createElement('label'),secondBox=document.createElement('div'),start2=doctorTimingSelect('Second shift start (IST)',existing?.secondFrom),end2=doctorTimingSelect('Second shift end (IST)',existing?.secondTo,true);secondToggle.type='checkbox';secondToggle.style.width='auto';secondToggle.checked=!!existing?.secondFrom;secondLabel.style.cssText='display:flex;align-items:center;gap:.35rem';secondLabel.append(secondToggle,document.createTextNode(' Add second shift'));secondBox.append(start2.wrap,end2.wrap);secondBox.hidden=!secondToggle.checked;secondToggle.onchange=()=>{secondBox.hidden=!secondToggle.checked;};
            save.type=cancel.type=clear.type='button';save.className='primary';cancel.className=clear.className='secondary';save.textContent='Save timing';cancel.textContent='Cancel';clear.textContent='Clear timing';note.className='muted';if(doctorProfile.consultation_hours&&!existing)note.textContent='Previous timing: '+doctorProfile.consultation_hours+'. Select days and times to replace it.';else note.textContent='Select working days and consultation shift timings.';timingCell.replaceChildren(daysBox,start.wrap,end.wrap,secondLabel,secondBox,note,save,cancel);if(doctorProfile.consultation_hours)timingCell.append(clear);cancel.onclick=()=>timingCell.replaceChildren(timingText,editTiming);
            const current=()=>v===accessVersion&&seq===staffVersion&&$('staff-hospital').value===hospital_id&&workspaceMode==='hospital';
            const controls=[...dayInputs.map(([,i])=>i),start.select,end.select,secondToggle,start2.select,end2.select,save,cancel,clear];async function persistTiming(hours){if(!current())return;controls.forEach(x=>x.disabled=true);try{const result=await client.from('staff_profiles').update({consultation_hours:hours}).eq('hospital_id',hospital_id).eq('user_id',m.user_id).eq('role','doctor').select('consultation_hours').maybeSingle();if(!current())return;if(result.error||!result.data)throw Error('Timing was not saved.');doctorProfile.consultation_hours=result.data.consultation_hours;timingText.textContent=doctorProfile.consultation_hours||'Not set';rowTiming.textContent=timingText.textContent;timingCell.replaceChildren(timingText,editTiming);$('staff-status').textContent='Doctor timing saved.';}catch(e){if(current()){note.textContent=e.message||'Timing could not be saved.';controls.forEach(x=>x.disabled=false);}}}
            save.onclick=async()=>{if(!current())return;let hours;try{hours=formatDoctorTiming(dayInputs.filter(([,i])=>i.checked).map(([day])=>day),start.select.value,end.select.value,secondToggle.checked?start2.select.value:'',secondToggle.checked?end2.select.value:'');if(secondToggle.checked&&(!start2.select.value||!end2.select.value))throw Error('Select both second shift times.');}catch(e){note.textContent=e.message;return;}await persistTiming(hours);};clear.onclick=async()=>{if(current()&&await kpmConfirm('Clear this doctor’s consultation timing?')&&current())await persistTiming(null);};
          };}
      }else timingCell.textContent='—';

      const accountSection=staffDetailSection(details,'Account security'),accountControls=staffDetailNode('div',undefined,'staff-detail-actions');accountSection.append(accountControls);
      const members=staffDetailSection(details,'Membership & assigned access');
      for(const [membershipIndex,m] of group.entries()){
      const membershipSection=staffDetailNode('section',undefined,'staff-detail-membership');members.append(membershipSection);membershipSection.append(staffDetailNode('h4',staffRoleText(m)));staffDetailFacts(membershipSection,[['Account setup',m.verified?'Complete':'Pending'],['Portal membership',m.approved?'Active (onboarding)':'Pending approval'],['Clinical membership',m.membership_active?'Active':'Inactive']]);
      const td=staffDetailNode('div',undefined,'staff-detail-actions'),btn=document.createElement('button');btn.type='button';btn.className='secondary';const active=!!data.hospital_active,enabled=active?m.membership_active:m.approved;btn.textContent=active?(enabled?'Revoke clinical membership':'Activate clinical membership'):(enabled?'Deactivate portal membership':'Activate portal membership');btn.disabled=active?(!sessionClinicalVerified||(!enabled&&!m.verified)):(!enabled&&!m.verified);if(m.role==='doctor_admin'){btn.disabled=true;btn.textContent='Combined access active';}
      btn.addEventListener('click',async()=>{
 if(activeStaffDetail?.content!==details||!current())return;
 const nameRequired=active&&!enabled,title=active?(enabled?'Revoke clinical membership':'Activate clinical membership'):(enabled?'Deactivate portal membership':'Activate portal membership');
 const choice=await kpmDialog({title,message:enabled?'Confirm that you want to revoke this staff member’s access.':active?(m.role==='custom'?'Confirm this employee’s identity and independently verified qualifications for all selected clinical duties.':'Confirm the staff member’s verified identity before granting clinical access.'):'Confirm the staff member’s verified identity. Clinical access remains inactive.',button:enabled?'Revoke access':'Activate membership',danger:enabled,account:login,role:roleLabel(m.role),inputLabel:nameRequired?'Verified employee display name'+(m.identity_name?' (recorded: '+m.identity_name+')':''):''});
 if(!choice||v!==accessVersion||seq!==staffVersion||$('staff-hospital').value!==hospital_id||workspaceMode!=='hospital')return;
 void refreshStaff(enabled?'revoke':'approve',{user_id:m.user_id,role:m.role,display_name:nameRequired?choice.name:null});
});td.append(btn);const reason=document.createElement('p');reason.className='muted';
      if(!active){const clinicalBtn=document.createElement('button');clinicalBtn.type='button';clinicalBtn.className='secondary';clinicalBtn.textContent='Activate clinical membership';clinicalBtn.disabled=true;td.append(clinicalBtn);reason.textContent='Hospital access is not yet active.';}
      else if(!sessionClinicalVerified)reason.textContent='Sign in again to manage clinical membership.';else if(!enabled&&!m.verified)reason.textContent='Complete employee account setup first.';
      td.append(reason);attachHospitalStaffControls(td,hospital_id,m,login,v,seq,actorId,{accountRoot:accountControls,includeReset:membershipIndex===0,isDetailCurrent:()=>activeStaffDetail?.content===details});membershipSection.append(td);

      }
      if(!accountControls.children.length)accountControls.append(staffDetailNode('p','Password recovery is unavailable for this account.','muted'));
      $('staff-table').append(tr);
    }
    if(!data.staff.length){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=5;td.textContent='No staff invited yet.';tr.append(td);$('staff-table').append(tr);}
    if($('staff-onboarding').querySelector('.design-staff-workbench'))filterAssignedStaff(true);
    $('staff-status').textContent=action==='approve'?'Staff approval recorded. Check portal and clinical membership separately.':action==='revoke'?'Staff approval revoked.':'Staff directory updated.';
  }catch{if(v===accessVersion&&seq===staffVersion){renderStaffLicense(hospital_id,null,true);$('staff-status').textContent='Could not load staff. Try again.';}}
  finally{if(v===accessVersion&&seq===staffVersion)staffBusy(false);}
}
$('staff-refresh').addEventListener('click',()=>void refreshStaff());
$('staff-hospital').addEventListener('change',()=>{clearStaffLink();clearEmployeeSecret();$('staff-username').value='';$('staff-role').value='';clearCustom();void refreshStaff();});
$('staff-email').addEventListener('input',clearStaffLink);$('staff-role').addEventListener('change',()=>{clearStaffLink();if($('staff-role').value==='custom'){syncCustom();void openStaffCustom();}else clearCustom();});
$('staff-invite-form').addEventListener('submit',async e=>{
  e.preventDefault();const hospital_id=$('staff-hospital').value,email=$('staff-email').value.trim(),role=$('staff-role').value,login_type=$('staff-login-type').value,username=$('staff-username').value.trim(),password=$('staff-temp-password').value;const employee=login_type!=='email';const extra=role==='custom'?staffCustom:null;const identityKey=staffIdentityKey(),identity=staffIdentityPayload();if(!identity){$('staff-status').textContent='Confirm the actual different staff identity and requested verified reference before continuing.';return;}if(!staffLicense?.allowed||staffLicense.hospital!==hospital_id){$('staff-status').textContent=staffLicense?.reason||'Unable to verify user licenses. Refresh and try again.';return;}if(role==='custom'&&!extra){$('staff-status').textContent='Choose module access before saving.';void openStaffCustom();return;}if(employee&&!await kpmConfirm('Make sure you have securely recorded the temporary password to share privately.',{title:'Create employee account',button:'Create account'}))return;if($('staff-hospital').value!==hospital_id||workspaceMode!=='hospital')return;const v=accessVersion,seq=++staffVersion;clearStaffLink();clearEmployeeSecret();staffBusy(true);$('staff-status').textContent=employee?'Creating employee account…':'Creating staff invitation…';
  (async()=>{try{
    const {response,data}=await staffRequest(employee?{action:'create_employee',hospital_id,role,username,password,login_type,...extra,...identity}:{action:'invite',hospital_id,email,role,...extra,...identity});if(v!==accessVersion||seq!==staffVersion)return;
    if(!response.ok){const message=data.error||'Unable to create invitation.';if(Array.isArray(data.duplicate_matches))renderStaffIdentityWarning(data,identityKey);await loadStaffLicense(hospital_id,v,seq);if(v===accessVersion&&seq===staffVersion)$('staff-status').textContent=message;return;}clearStaffIdentityWarning();$('staff-display-name').value='';
    if(employee){$('staff-username').value='';$('staff-role').value='';clearCustom();await refreshStaff();if(v===accessVersion)$('staff-status').textContent='Employee account created. Login: '+data.username+'. Share the temporary password privately; clinical access is pending.';return;}
    const link=new URL(data.link);if(link.origin!==location.origin||!['/auth/production-setup.html','/auth/production-setup'].includes(link.pathname)||!new URLSearchParams(link.hash.slice(1)).get('token_hash'))throw Error();
    $('staff-link').value=link.href;$('staff-email-draft').href='mailto:'+encodeURIComponent(email)+'?subject='+encodeURIComponent('KPM Health Care staff invitation')+'&body='+encodeURIComponent('Your private KPM account invitation (do not share):\n\n'+link.href+'\n\nSet a password. Authenticator setup is optional. Clinical access remains pending.');
    $('staff-invite-result').hidden=false;$('staff-role').value='';clearCustom();await refreshStaff();if(v===accessVersion)$('staff-status').textContent='Invitation created. Send it privately to '+email+'.';
  }catch{if(v===accessVersion&&seq===staffVersion)$('staff-status').textContent='Unable to create invitation. Contact KPM if the issue persists.';}finally{if(v===accessVersion&&seq===staffVersion)staffBusy(false);}})();
});
$('staff-copy').addEventListener('click',async()=>{try{await navigator.clipboard.writeText($('staff-link').value);$('staff-status').textContent='Invitation copied. Share privately.';}catch{$('staff-link').select();$('staff-status').textContent='Copy the selected link manually.';}});
$('staff-hide').addEventListener('click',()=>{clearStaffLink();$('staff-status').textContent='Invitation hidden.';});
function renderSuperRows(){
  const query=$('super-hospital-search').value.trim().toLowerCase();const rows=superRows.filter(h=>(h.name+' '+h.code).toLowerCase().includes(query));const frag=document.createDocumentFragment();
  for(const h of rows){const tr=document.createElement('tr');for(const value of [h.name,h.code,h.active?'Active':'Inactive / onboarding pending']){const td=document.createElement('td');td.textContent=value;tr.append(td);}
    const td=document.createElement('td'),b=document.createElement('button');b.type='button';b.className='secondary';b.textContent='Manage access';b.addEventListener('click',()=>{if(workspaceMode!=='super')return;$('manage-hospital').value=h.id;setWorkspaceTab('hospitals');});const assign=document.createElement('button');assign.type='button';assign.className='secondary';assign.textContent='Assign plan';assign.onclick=()=>setWorkspaceTab('plans',{hospitalId:h.id});const off=document.createElement('button');off.type='button';off.className='secondary';off.textContent='Offboarding';off.onclick=()=>{if(workspaceMode==='super')setWorkspaceTab('offboarding',{hospitalId:h.id});};td.append(b,assign,off);tr.append(td);frag.append(tr);}
  if(!rows.length){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=4;td.textContent='No matching hospitals found.';tr.append(td);frag.append(tr);}$('hospital-list').replaceChildren(frag);
}
$('super-hospital-search').addEventListener('input',renderSuperRows);
$('open-create').addEventListener('click',()=>setWorkspaceTab('create'));
$('review-upgrade-notifications').addEventListener('click',()=>setWorkspaceTab('plans'));
$('quick-review').addEventListener('click',()=>setWorkspaceTab('hospitals'));
$('quick-invite').addEventListener('click',()=>setWorkspaceTab('invite'));
$('quick-release').addEventListener('click',()=>setWorkspaceTab('readiness'));
$('create-hospital-form').addEventListener('submit',e=>{
  e.preventDefault();if(workspaceMode!=='super')return;const v=accessVersion,name=$('new-hospital-name').value.trim(),code=$('new-hospital-code').value.trim().toUpperCase();
  if($('create-hospital-btn').disabled)return;
  if(name.length<2||name.length>120||!(/^[A-Z0-9][A-Z0-9-]{1,29}$/).test(code)||code.startsWith('DEMO-')){$('create-hospital-status').textContent='Enter a registered hospital name and a unique production code (2–30 letters, numbers or hyphens).';return;}
  $('create-hospital-btn').disabled=true;$('create-hospital-status').textContent='Creating hospital…';
  (async()=>{try{const {data:s,error}=await client.auth.getSession();if(error||!s.session)throw Error();const response=await fetch('https://whkiqnytlecomiucyyeg.supabase.co/functions/v1/hospital-create',{method:'POST',headers:{Authorization:'Bearer '+s.session.access_token,apikey:publicKey,'Content-Type':'application/json'},body:JSON.stringify({name,code}),cache:'no-store'});const data=await response.json();if(v!==accessVersion)return;
    if(!response.ok){$('create-hospital-status').textContent=data.error||'Hospital could not be created.';return;}
    const created=data.hospital;if(!created?.id||!created.code)throw Error();
    await loadAccess();if(workspaceMode==='super'){
      if(Array.from($('invite-hospital').options).some(o=>o.value===created.id)){setWorkspaceTab('invite');$('invite-hospital').value=created.id;status('Hospital '+created.name+' ('+created.code+') created. Invite its administrator to continue onboarding.');$('invite-email').focus();}
      else{status('Hospital '+created.code+' created. Refresh the hospital directory to continue onboarding.');}
    }
  }catch{if(v===accessVersion)$('create-hospital-status').textContent='Unable to confirm creation. Refresh the directory before retrying.';}finally{if(v===accessVersion)$('create-hospital-btn').disabled=false;}})();
});
async function refreshDashboardClinicalStatus(){
 const seq=++dashboardClinicalSeq,version=accessVersion,banner=$('hospital-hold'),title=$('hospital-access-title'),description=$('hospital-access-description');
 banner.classList.remove('clinical-status-active');title.textContent='Checking clinical access';description.textContent='Checking your hospital access.';
 const unique=[...new Map(verifiedClinicalItems.map(h=>[h.id,h])).values()];
 const results=await Promise.all(unique.map(async h=>{if(!sessionClinicalVerified||!h.hospital_active||!h.membership_active)return {name:h.name,ready:false};try{const {data,error}=await client.rpc('kpm_clinical_ready',{h:h.id});return {name:h.name,ready:!error&&data===true};}catch{return {name:h.name,ready:false};}}));
 if(version!==accessVersion||seq!==dashboardClinicalSeq||banner.hidden)return;
 const ready=results.filter(r=>r.ready),pending=results.filter(r=>!r.ready);
 if(ready.length&&pending.length===0){banner.hidden=true;}
 else if(ready.length){title.textContent='Some hospital memberships are pending';description.textContent='Active: '+ready.map(r=>r.name).join(', ')+'. Pending or unavailable: '+pending.map(r=>r.name).join(', ')+'.';}
 else{title.textContent='Clinical operations unavailable';description.textContent='Your hospital access is currently unavailable. Refresh or contact your hospital administrator.';}
}

let readinessSeq=0;
async function refreshReadiness(){
 if(workspaceMode!=='super')return;
 ++readinessSeq;const out=$('release-access-status'),active=superRows.filter(h=>h.active),pending=superRows.filter(h=>!h.active);
 out.textContent='Platform modules are deployed. Active hospitals: '+(active.map(h=>h.name).join(', ')||'None')+'. Inactive or onboarding: '+(pending.map(h=>h.name).join(', ')||'None')+'. Review hospital-specific clinical approvals below.';
}

// A design assignment is presentation-only. The existing plan, role and clinical
// readiness checks remain the authority; absent/unknown assignments render legacy.
function clearDesignRoute(){
 clientOffboarding?.hide();
 designRouteSeq++;restoreAssignedStaffLayout();
 if(typeof designLibraryClose==='function')designLibraryClose();else designLibraryClose?.destroy?.();designLibraryClose=null;
 const library=$('hospital-design-library-panel');if(library){library.hidden=true;library.replaceChildren();}
 const host=$('hospital-design-host');if(host){resetHospitalDesignWorkspace(host);host.replaceChildren();host.hidden=true;}
 if(designLegacyDetails){const parent=designLegacyDetails.parentNode;if(parent){for(const child of [...designLegacyDetails.children])if(child.tagName!=='SUMMARY')parent.insertBefore(child,designLegacyDetails);}designLegacyDetails.remove();designLegacyDetails=null;}
 delete $('production-shell').dataset.assignedDesign;
}
async function showDesignLibrary(hospitalId){
 const token=designRouteSeq,version=accessVersion,host=$('hospital-design-library-panel');
 const current=()=>token===designRouteSeq&&version===accessVersion&&workspaceMode==='super'&&!!idleRemaining()&&!$('admin').hidden;
 if(!current())return;host.hidden=false;
 try{const {mountHospitalDesignLibrary}=await import('./hospital-design-library.js?v=design-library1');if(!current())return;
 const dispose=await mountHospitalDesignLibrary(host,{hospitals:superRows.map(h=>({id:h.id,name:h.name})),c:client,confirm:kpmConfirm,isCurrent:current,selectedHospitalId:hospitalId,onOpenPlans:id=>{if(current())setWorkspaceTab('plans',{hospitalId:id});},onChanged:()=>{if(current())notifyClinic('Design library updated. Only the selected action was applied.');}});
 if(!current()){if(typeof dispose==='function')dispose();else dispose?.destroy?.();return;}designLibraryClose=dispose;
 }catch{if(current()){host.replaceChildren(planNode('p','Hospital design library could not be loaded. Refresh to try again.','notice'));}}
}
function assignedDesignScopes(items){
 const valid=items.filter(x=>x.approved&&x.membership_active&&x.hospital_active&&!x.plan_unavailable&&!x.plan_expired&&['basic','premium','enterprise','custom'].includes(x.plan_key)&&hospitalDesignKeys.includes(x.design_template)&&x.role!=='patient');
 return [...new Map(valid.map(x=>[x.id,x])).values()];
}
let assignedStaffArrangement=null;
function restoreAssignedStaffLayout(){
 if(!assignedStaffArrangement)return;closeStaffDetail();const {work,anchors,headers}=assignedStaffArrangement;
 for(const [node,anchor] of anchors)if(anchor.isConnected)anchor.replaceWith(node);
 for(const [node,value] of headers)node.textContent=value;
 $('staff-onboarding').querySelector('.design-staff-hidden-heading')?.classList.remove('design-staff-hidden-heading');
 const notice=work.querySelector('#staff-license-notice');if(notice)$('staff-invite-form').before(notice);for(const row of $('staff-table').querySelectorAll('tr[data-staff-user-id]'))row.hidden=false;work.remove();assignedStaffArrangement=null;
}
function filterAssignedStaff(selectFirst=false){
 const panel=$('staff-onboarding'),search=panel.querySelector('.design-staff-search'),result=panel.querySelector('.design-staff-search-status');if(!search)return;
 const q=search.value.trim().toLocaleLowerCase();let first=null,visible=0;
 for(const row of $('staff-table').querySelectorAll('tr[data-staff-user-id]')){const match=!q||row.textContent.toLocaleLowerCase().includes(q);row.hidden=!match;if(match){visible++;first??=row.querySelector('.staff-view-action');}else if(row.classList.contains('design-staff-selected'))closeStaffDetail();}
 if(result)result.textContent=visible?'':q?'No matching staff accounts.':'No authorized staff accounts loaded.';
 if(selectFirst&&!activeStaffDetail&&first)first.click();
}
function arrangeAssignedStaffLayout(){
 const panel=$('staff-onboarding');if(!panel||panel.hidden||assignedStaffArrangement)return;
 const table=panel.querySelector(':scope > .table-wrap'),form=$('staff-invite-form'),head=panel.querySelector(':scope > .panel-heading');if(!table||!form||!head)return;
 const work=planNode('div',undefined,'design-staff-workbench'),tabbar=planNode('nav',undefined,'design-staff-tabs'),section=planNode('div',undefined,'design-staff-top'),grid=planNode('div',undefined,'design-staff-grid'),list=planNode('section',undefined,'design-staff-list'),detail=planNode('aside',undefined,'design-staff-details');
 tabbar.setAttribute('aria-label','Settings sections');detail.setAttribute('aria-label','Staff details');
 const choose=(route,{scroll,report=false}={})=>{const h=$('staff-hospital').value;if(!h)return;if(report&&!clinical.allowed().includes('reports'))return;setWorkspaceTab(route,{hospitalId:h});if(scroll)requestAnimationFrame(()=>$(scroll)?.scrollIntoView({block:'start',behavior:'smooth'}));};
 for(const [label,run,active] of [['Clinic profile',()=>choose('security',{scroll:'hospital-branding-panel'}),false],['Staff & access',()=>{},true],['Report layouts',()=>choose('reports',{report:true}),false],['Account security',()=>choose('security',{scroll:'account-security-panel'}),false]]){
  const b=planAction(label,run);b.className='design-staff-tab'+(active?' is-active':'');if(active)b.setAttribute('aria-current','page');if(label==='Report layouts'&&!clinical.allowed().includes('reports')){b.disabled=true;b.title='Report access is not enabled for your current role and plan';}tabbar.append(b);
 }
 const info=planNode('div'),title=planNode('h2','Staff & access'),badge=planNode('strong','Licensed accounts: checking…','design-staff-license-count');info.append(title,planNode('p','Manage clinic staff, their roles, and system access.','muted'));section.append(info,badge);
 const controls=planNode('div',undefined,'design-staff-toolbar'),search=planNode('input',undefined,'design-staff-search');search.type='search';search.placeholder='Search staff by name, role, or login…';search.setAttribute('aria-label','Search staff by name, role, or login');
 const add=planAction('+ Add employee',()=>{invite.open=!invite.open;if(invite.open)$('staff-display-name').focus();});add.className='primary design-staff-add';add.setAttribute('aria-expanded','false');controls.append(search,add);
 const searchStatus=planNode('p',undefined,'design-staff-search-status');searchStatus.setAttribute('role','status');
 const invite=planNode('details',undefined,'design-staff-invite'),summary=planNode('summary','Create employee or invite staff');invite.append(summary);invite.addEventListener('toggle',()=>add.setAttribute('aria-expanded',String(invite.open)));
 const workspace=planNode('div',undefined,'design-staff-workspace'),label=panel.querySelector(':scope > label[for="staff-hospital"]'),intro=panel.querySelector(':scope > p:not(#staff-status)'),formHeading=panel.querySelector(':scope > h2');
 const refresh=$('staff-refresh');const original=[head,intro,label,$('staff-hospital'),table,formHeading,$('staff-license-notice'),form,$('staff-status'),$('staff-invite-result')].filter(Boolean).filter(n=>n.parentNode===panel);
 const anchors=[];for(const node of original){const anchor=document.createComment('assigned staff placement');node.before(anchor);anchors.push([node,anchor]);}
 panel.prepend(work);
 // Keep the original refresh and hospital switch controls; the technical intro remains in the invitation area.
 head.classList.add('design-staff-hidden-heading');workspace.append(label,$('staff-hospital'),head);
 invite.append(formHeading,intro);if($('staff-license-notice'))invite.append($('staff-license-notice'));invite.append(form,$('staff-invite-result'));
 list.append(controls,searchStatus,table,invite,$('staff-status'));detail.append(planNode('h3','Staff details'),planNode('p','Select View beside an authorized staff account.','muted'));
 grid.append(list,detail);work.append(tabbar,section,workspace,grid);search.addEventListener('input',()=>filterAssignedStaff());
 const headers=[...table.querySelectorAll('thead th')].map(x=>[x,x.textContent]);['Staff name','Role','Login','Status','Action'].forEach((v,i)=>headers[i][0].textContent=v);
 assignedStaffArrangement={work,anchors,headers};filterAssignedStaff();
}
function applyAssignedInnerDesign(hospitalId){const shell=$('production-shell');const scope=assignedDesignScopes(verifiedClinicalItems).find(x=>x.id===hospitalId);if(scope&&['hospital','staff'].includes(workspaceMode)){shell.dataset.assignedDesign=scope.design_template;arrangeAssignedStaffLayout();}else{delete shell.dataset.assignedDesign;restoreAssignedStaffLayout();}}
async function showAssignedHospitalDesign(context){
 const token=designRouteSeq,version=accessVersion,host=$('hospital-design-host'),overview=$('hospital-overview');
 const current=()=>token===designRouteSeq&&version===accessVersion&&['hospital','staff'].includes(workspaceMode)&&!!idleRemaining()&&!overview.hidden&&!$('hospital-admin').hidden;
 if(!current())return;
 // Refresh assignment at Overview entry, not only on sign-in. A Super Admin
 // can assign or restore a template while a hospital account is already open.
 const candidates=[...new Map(verifiedClinicalItems.filter(x=>x.approved&&x.membership_active&&x.hospital_active&&!x.plan_unavailable&&!x.plan_expired&&['basic','premium','enterprise','custom'].includes(x.plan_key)&&x.role!=='patient').map(x=>[x.id,x])).values()];
 if(!candidates.length)return;
 const statusMessage=(message,retry=false)=>{
  if(!current())return;
  host.hidden=false;host.replaceChildren();
  const box=planNode('section',undefined,'panel');const p=planNode('p',message,'notice');p.setAttribute('role','status');box.append(p);
  if(retry)box.append(planAction('Retry design',()=>{if(current()){clearDesignRoute();void showAssignedHospitalDesign(context);}}));
  host.append(box);
 };
 if(candidates.some(h=>hospitalDesignKeys.includes(h.design_template)))statusMessage('Checking your assigned hospital design…');
 const results=await Promise.all(candidates.map(async h=>[h.id,await optionalDesignAssignment(h.id)]));
 if(!current())return;
 const refreshed=new Map(results);
 const next=verifiedClinicalItems.map(x=>{const r=refreshed.get(x.id);return r?{...x,design_template:resolvedDesignKey(r)}:x;});
 const failed=results.some(([,r])=>r.error);
 const changed=next.some((x,i)=>x.design_template!==verifiedClinicalItems[i].design_template);
 verifiedClinicalItems=next;
 if(changed){clinical.configure(workspaceMode,verifiedClinicalItems);if(typeof updateAssignedNavigationLabels==='function')updateAssignedNavigationLabels();}
 const eligible=assignedDesignScopes(verifiedClinicalItems);
 if(!eligible.length){if(failed)statusMessage('The assigned design could not be checked. Your existing functions remain available.',true);else{host.hidden=true;host.replaceChildren();}return;}
 const scope=eligible.find(x=>x.id===context.hospitalId)||(eligible.length===1?eligible[0]:null);
 // Multiple tenant accounts must choose a hospital explicitly; never merge clinical data.
 if(!scope&&eligible.length>1){const chooser=planNode('section',undefined,'panel');const label=planNode('label','Select assigned hospital workspace'),select=planNode('select');planOptions(select,eligible.map(x=>[x.id,x.name]),'Choose a hospital');label.append(select);chooser.append(label);host.replaceChildren(chooser);host.hidden=false;select.onchange=()=>{if(current()&&eligible.some(x=>x.id===select.value))setWorkspaceTab('overview',{hospitalId:select.value});};return;}
 if(!scope)return;
 const h=scope.id,scoped=verifiedClinicalItems.filter(x=>x.id===h&&x.approved&&x.membership_active&&x.hospital_active&&!x.plan_unavailable&&!x.plan_expired);
 const available=()=>current()&&verifiedClinicalItems.some(x=>x.id===h&&x.approved&&x.membership_active&&x.hospital_active&&!x.plan_unavailable&&!x.plan_expired&&x.design_template===scope.design_template);
 try{
  statusMessage('Opening your assigned '+scope.design_template.replaceAll('_',' ')+' design…');
  const [gate,mod]=await Promise.all([client.rpc('kpm_clinical_ready',{h}),import('./clinical-workspace.js?v=design-library1-r4-inner-payment-gateway1-visual-reference1-nav-stability1-physio-flow1')]);
  if(!available())return;
  if(gate.error||gate.data!==true){statusMessage('The design is assigned, but clinical access could not be verified. Your existing management tools remain available.',true);return;}
  // Module list is derived from the exact same role and plan predicate as navigation.
  const allowed=mod.permittedModules(scoped).map(x=>x.id).filter(id=>clinical.allowed().includes(id));
  const canNavigate=id=>available()&&allowed.includes(id)&&clinical.allowed().includes(id);
  const render=rows=>{
   if(!available())return false;
   return mountHospitalDesignWorkspace(host,{templateKey:scope.design_template,hospitalId:h,hospitalName:eligible.length===1&&verifiedClinicalItems.every(x=>x.id===h)?workspaceBrandName:scope.name,allowedModuleIds:allowed,appointments:rows,appointmentHospitalId:h,includeAppointmentNames:allowed.includes('patients'),isCurrent:available,canNavigate,navigate:(id,cx)=>{if(canNavigate(id))setWorkspaceTab(id,{...cx,hospitalId:h});},theme:'inherit'});
  };
  // Publish the real layout first. Optional appointment or profile reads
  // must never prevent an authorized assigned dashboard from rendering.
  host.replaceChildren();
  if(!render(null)){statusMessage('The assigned design could not be displayed. Retry without changing your records.',true);return;}
  host.hidden=false;$('production-shell').dataset.assignedDesign=scope.design_template;
  const details=planNode('details',undefined,'kpm-assigned-legacy-details');details.append(planNode('summary','Hospital account & existing management tools'));
  for(const child of [...overview.children])if(child!==host)details.append(child);
  overview.append(details);designLegacyDetails=details;
  const switcher=()=>{if(eligible.length>1){const label=planNode('label','Switch assigned hospital workspace'),select=planNode('select');planOptions(select,eligible.map(x=>[x.id,x.name]));select.value=h;label.append(select);host.prepend(label);select.onchange=()=>{if(available()&&eligible.some(x=>x.id===select.value))setWorkspaceTab('overview',{hospitalId:select.value});};return label;}};
  let switchControl=switcher();
  void Promise.resolve(selectHospitalTheme(client,h,{isCurrent:available})).catch(()=>{});
  if(!allowed.includes('appointments'))return;
  try{
   const now=new Date(),today=new Date(now.getTime()+330*60000).toISOString().slice(0,10),midnight=new Date(today+'T00:00:00+05:30').toISOString();
   const result=await client.from('appointments').select('hospital_id,scheduled_at,status,patient_id,doctor_id').eq('hospital_id',h).gte('scheduled_at',midnight).order('scheduled_at',{ascending:true}).limit(60);
   if(!available())return;
   if(result.error||!Array.isArray(result.data)||!result.data.every(x=>x.hospital_id===h))return;
   let rows=result.data;
   if(allowed.includes('patients')&&rows.length){
    const pids=[...new Set(rows.map(r=>r.patient_id).filter(Boolean))],dids=[...new Set(rows.map(r=>r.doctor_id).filter(Boolean))];
    try{
     const [pts,staff]=await Promise.all([pids.length?client.from('patients').select('hospital_id,id,full_name').eq('hospital_id',h).in('id',pids):Promise.resolve({data:[]}),dids.length?client.from('staff_profiles').select('hospital_id,user_id,display_name').eq('hospital_id',h).eq('role','doctor').in('user_id',dids):Promise.resolve({data:[]})]);
     if(!available())return;
     if(!pts.error&&!staff.error&&pts.data?.every(x=>x.hospital_id===h)&&staff.data?.every(x=>x.hospital_id===h)){const patients=new Map(pts.data.map(x=>[x.id,x.full_name])),doctors=new Map(staff.data.map(x=>[x.user_id,x.display_name]));rows=rows.map(x=>({...x,patientName:patients.get(x.patient_id),doctorName:doctors.get(x.doctor_id)}));}
    }catch{/* Keep the existing assignment and anonymous visit rows. */}
   }
   if(available()){switchControl?.remove();render(rows);switchControl=switcher();}
  }catch{/* Optional clinical worklist unavailable; layout and existing routes remain visible. */}
 }catch{if(current()&&!$('production-shell').dataset.assignedDesign)statusMessage('Unable to display the assigned design. Retry; all existing management tools are unchanged.',true);}
}

function updateAssignedNavigationLabels(){const active=verifiedClinicalItems.filter(x=>x.approved&&x.membership_active&&x.hospital_active&&!x.plan_unavailable&&!x.plan_expired);const styled=['hospital','staff'].includes(workspaceMode)&&active.length>0&&new Set(active.map(x=>x.id)).size===1&&active.every(x=>hospitalDesignKeys.includes(x.design_template))&&new Set(active.map(x=>x.design_template)).size===1;const shell=$('production-shell');if(styled)shell.dataset.assignedNavigation='true';else delete shell.dataset.assignedNavigation;for(const [id,label,legacy,key,glyph] of [['nav-overview','Today','Dashboard','calendar','▦'],['nav-security','Settings','Account security','grid','⚿'],['nav-staff','Staff & access','Staff management','person','♙']]){const n=$(id);if(!n)continue;const mark=styled?hospitalDesignIcon(document,key):planNode('span',glyph);mark.setAttribute('aria-hidden','true');n.replaceChildren(mark,document.createTextNode(' '+(styled?label:legacy)));}}
function configureNavigation(){
  clinical.configure(workspaceMode,verifiedClinicalItems);updateAssignedNavigationLabels();const locked=allSubscriptionsExpired();clearInterval(expiryTimer);if(['hospital','staff'].includes(workspaceMode))expiryTimer=setInterval(()=>void checkSubscriptionTransition(),60000);
  const patientMode=workspaceMode==='patient';$('nav-patient-connect').hidden=!patientMode;$('nav-overview').hidden=patientMode||locked;$('nav-readiness').hidden=workspaceMode!=='super';$('nav-backups').hidden=workspaceMode!=='super';$('nav-designs').hidden=workspaceMode!=='super';$('nav-offboarding').hidden=workspaceMode!=='super';if(locked)$('clinical-nav').hidden=true;if(patientMode)$('clinical-nav').hidden=true;
  $('nav-plans').hidden=workspaceMode!=='super';clearInterval(planNotificationTimer);if(workspaceMode==='super'){void refreshPlanNotifications();planNotificationTimer=setInterval(()=>{if(!document.hidden&&idleRemaining())void refreshPlanNotifications();},30000);}$('nav-create').hidden=workspaceMode!=='super';$('nav-hospitals').hidden=workspaceMode!=='super';$('nav-invite').hidden=workspaceMode!=='super';$('nav-staff').hidden=!canManageStaff;
  $('staff-shortcut').hidden=!canManageStaff;
  for(const id of ['open-create','quick-review','quick-invite'])$(id).disabled=false;
  $('readonly-notice').hidden=true;$('session-pill').textContent=sessionMfa?'2FA enabled':'Password session';
  $('security-state').className='security-state '+(sessionMfa?'on':'off');$('security-state').textContent=sessionMfa?'Enabled':'Disabled';
  $('security-description').textContent=sessionMfa?'Two-factor authentication adds protection to your account. You can turn it off in your account settings.':'Two-factor authentication is currently optional. Enable it to reduce the risk of account takeover.';
  $('security-disable-notice').hidden=!sessionMfa;$('disable-mfa').hidden=!sessionMfa;$('security-enable').hidden=sessionMfa;
  $('dashboard-mfa-state').className='security-state '+(sessionMfa?'on':'off');$('dashboard-mfa-state').textContent=sessionMfa?'Enabled':'Off';$('dashboard-mfa-summary').textContent=sessionMfa?'Your account uses a second sign-in step.':'2FA is already off. You can turn it on at any time.';$('dashboard-mfa-action').textContent=sessionMfa?'Turn off 2FA':'Turn on 2FA';
  if(locked){setWorkspaceTab('security');showSubscriptionExpired();return;}expiryNoticeKey='';const saved=readWorkspaceTab();if(!saved||!setWorkspaceTab(saved))setWorkspaceTab(patientMode?'patient-connect':'overview');
}
// The self-service control is available only to an approved Hospital Admin currently
// in their own authorized account security page. Employee-ID aliases cannot change email sign-in.
function loginEmailScope(){
 if(workspaceMode!=='hospital'||$('account-security-panel').hidden||!sessionClinicalVerified||!idleKey||!idleRemaining()
 ||!verifiedClinicalItems.some(x=>x.role==='hospital_admin'&&x.approved&&x.membership_active))return null;
 return {key:accessVersion+':'+idleKey,idleKey};
}
function accountLoginEmailSettings(){
 loginEmailSettings??=createLoginEmailSettings({
  host:$('account-security-panel'),auth:client.auth,getScope:loginEmailScope,confirm:kpmConfirm,
  createCheckClient:()=>createClient('https://whkiqnytlecomiucyyeg.supabase.co',publicKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'kpm-password-check-'+crypto.randomUUID()}}),
  readIdentity:async scope=>{
   const [{data:s,error:se},{data:u,error:ue},{data:a,error:ae}]=await Promise.all([client.auth.getSession(),client.auth.getUser(),client.auth.mfa.getAuthenticatorAssuranceLevel()]);
   if(se||ue||ae||!s?.session||!u?.user||u.user.id!==s.session.user.id||loginEmailScope()?.key!==scope.key
   ||'kpm-idle-v2:'+sessionIdentity(s.session)!==scope.idleKey
   ||!(a?.currentLevel==='aal2'||(a?.currentLevel==='aal1'&&a?.nextLevel!=='aal2')))throw Error('Verified current account required');
   return u.user;
  },
  onVerifiedEmail:user=>{$('hospital-admin-email').textContent=user.email;}
 });
 return loginEmailSettings;
}
function setWorkspaceTab(tab,context={}){
  if(!workspaceMode)return;
  if(allSubscriptionsExpired()&&tab!=='security'){setWorkspaceTab('security');showSubscriptionExpired();return true;}
  const allowed=workspaceMode==='patient'?['patient-connect','security']:workspaceMode==='super'?['overview','create','hospitals','plans','invite','readiness','security','backups','designs','offboarding']:canManageStaff?['overview','staff','security']:['overview','security'];
  if(!allowed.includes(tab)&&(workspaceMode==='patient'||!clinical.allowed().includes(tab)))return;
  clearDesignRoute();
  saveWorkspaceTab(tab);
  if(tab!=='staff')closeStaffDetail();
  clinical.hide();
  // Same-hospital routes keep the resolved palette. A different authorized
  // tenant is selected atomically by the shared controller, never reset first.
  const routeThemeSeq=++workspaceThemeSeq;
  if(workspaceMode==='super')neutralHospitalTheme();
  else if(!clinical.allowed().includes(tab)&&tab!=='patient-connect'){
   const ids=authorizedThemeHospitals(verifiedClinicalItems),candidate=context.hospitalId||(tab==='staff'?$('staff-hospital').value:tab==='security'&&workspaceMode==='hospital'?$('branding-hospital').value:'');
   const selected=ids.includes(candidate)?candidate:ids.length===1?ids[0]:'';if(['staff','security'].includes(tab))applyAssignedInnerDesign(selected);void applyWorkspaceThemeFor(selected,routeThemeSeq);
  }
  const patientSelected=tab==='patient-connect'&&workspaceMode==='patient';$('patient-hub-panel').hidden=!patientSelected;if(patientSelected)void patientHub.show();else patientHub.hide();
  $('hospital-overview').hidden=tab!=='overview';$('platform-overview').hidden=tab!=='overview';
  if(tab==='overview'&&['hospital','staff'].includes(workspaceMode))void showAssignedHospitalDesign(context);
  if(tab==='designs'&&workspaceMode==='super')void showDesignLibrary(context.hospitalId||'');
  if(tab==='offboarding'&&workspaceMode==='super'){clientOffboarding??=createClientOffboarding({host:$('client-offboarding-panel'),client,allowed:()=>workspaceMode==='super'&&!!idleRemaining()&&!$('admin').hidden,confirm:kpmConfirm,onChanged:(h,c)=>{if(typeof c.hospital_access_active==='boolean'){const item=superRows.find(x=>x.id===h);if(item)item.active=c.hospital_access_active;renderSuperRows();}}});void clientOffboarding.show(superRows,context.hospitalId||'');}else clientOffboarding?.hide();
  clearInterval(revenueTimer);revenueSeq++;const canRevenue=tab==='overview'&&workspaceMode==='hospital'&&verifiedClinicalItems.some(x=>x.role==='hospital_admin'&&!x.plan_unavailable&&x.plan_modules?.includes('billing'));$('hospital-revenue-panel').hidden=!canRevenue;if(canRevenue){void prepareRevenueDashboard();revenueTimer=setInterval(()=>{if(!document.hidden&&idleRemaining()&&!$('hospital-revenue-panel').hidden)void refreshRevenueDashboard();},30000);}
  $('staff-onboarding').hidden=!(tab==='staff'&&canManageStaff);
  $('platform-plans').hidden=!(tab==='plans'&&workspaceMode==='super');if(!$('platform-plans').hidden)void renderSubscriptionPlans(context.hospitalId||'',context.upgradePlan||'',context.billingPeriod||'');else{planLoadSeq++;$('plan-content').replaceChildren();}
  $('platform-create').hidden=!(tab==='create'&&workspaceMode==='super');
  $('platform-management').hidden=!(tab==='hospitals'&&workspaceMode==='super');
  $('platform-invite').hidden=!(tab==='invite'&&workspaceMode==='super');
  $('hospital-hold').hidden=tab!=='overview'||workspaceMode==='super'||workspaceMode==='patient';$('platform-hold').hidden=tab!=='overview';
  if(!$('hospital-hold').hidden)void refreshDashboardClinicalStatus();else dashboardClinicalSeq++;
  const showSubscription=tab==='security'&&workspaceMode==='hospital';$('hospital-subscription-panel').hidden=!showSubscription;if(showSubscription)void renderHospitalSubscription(context.hospitalId||'');else{subscriptionSeq++;$('hospital-subscription-content').replaceChildren();}
  const showBrand=tab==='security'&&workspaceMode==='hospital'&&!allSubscriptionsExpired();$('hospital-branding-panel').hidden=!showBrand;if(showBrand)void prepareBranding(context.hospitalId||'');else{brandVersion++;currentProfile=null;clearProfileDraft();}
  const showRelease=workspaceMode==='super'&&['security','readiness'].includes(tab);
  $('release-documents-panel').hidden=!showRelease;if(showRelease)void prepareReleaseDocuments();else{releaseSeq++;$('release-documents-list').replaceChildren();dismissReleaseFeedback();}
  if(tab==='backups'&&workspaceMode==='super'){
    backupMonitor??=createBackupMonitor({host:$('backup-monitor-panel'),client,allowed:()=>workspaceMode==='super'&&!!idleRemaining()&&!$('admin').hidden});
    void backupMonitor.show();
  }else backupMonitor?.hide();
  $('release-panel').hidden=tab!=='readiness'||workspaceMode!=='super';if(!$('release-panel').hidden)void refreshReadiness();else readinessSeq++;$('account-security-panel').hidden=tab!=='security';if(tab==='security')void accountLoginEmailSettings().show();else loginEmailSettings?.hide();if(tab==='security'&&allSubscriptionsExpired()&&workspaceMode==='staff')$('security-status').textContent='Subscription expired. Contact your Hospital Admin for renewal.';$('dashboard-security-shortcut').hidden=tab!=='overview';
 if(tab==='security'&&['hospital','staff'].includes(workspaceMode)&&!allSubscriptionsExpired()){const signatureAccessVersion=accessVersion;void renderDoctorSignatureSettings($('account-security-panel'),verifiedClinicalItems,client,()=>signatureAccessVersion===accessVersion&&['hospital','staff'].includes(workspaceMode)&&!$('account-security-panel').hidden,kpmConfirm);}else $('doctor-signature-panel')?.remove();
  const titles={'patient-connect':'My hospitals & appointments',overview:workspaceMode==='super'?'Super Admin Dashboard':workspaceMode==='hospital'?'Hospital Admin Dashboard':$('workspace-role').textContent+' Dashboard',create:'Add hospital',hospitals:'Hospital management',plans:'Subscription plans',staff:'Staff management',invite:'Invite hospital administrator',backups:'Monitor',designs:'Hospital design library',offboarding:'Client offboarding',readiness:'Production release status',security:'Account security'};
  const title=tab==='staff'&&$('production-shell').dataset.assignedDesign?'Settings':titles[tab]||clinical.title(tab);$('page-heading').textContent=title;document.title=title+' | '+workspaceBrandName;$('workspace-breadcrumb').textContent=title;
  if(clinical.allowed().includes(tab))clinical.show(tab,context.hospitalId||'',false,context);
  if($('production-nav').classList.contains('mobile-open')){
    $('page-heading').tabIndex=-1;
    $('page-heading').focus();
  }
  for(const b of $('production-nav').querySelectorAll('[data-tab]')){const active=b.dataset.tab===tab;b.classList.toggle('active',active);if(active){b.setAttribute('aria-current','page');const legacy=b.closest('details.clinical-legacy-modules');if(legacy)legacy.open=true;}else b.removeAttribute('aria-current');}
  $('production-nav').classList.remove('mobile-open');$('mobile-nav').setAttribute('aria-expanded','false');
  if(tab==='staff'&&canManageStaff)void refreshStaff();
  if(tab==='hospitals'&&workspaceMode==='super'&&$('manage-hospital').value)void reviewOnboarding();
  return true;
}
$('production-nav').addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(b&&!b.hidden)setWorkspaceTab(b.dataset.tab);});
$('open-staff').addEventListener('click',()=>setWorkspaceTab('staff'));
$('top-security').addEventListener('click',()=>setWorkspaceTab('security'));
$('dashboard-mfa-action').addEventListener('click',e=>{if(sessionMfa)void run(e.currentTarget,disableMfa);else enableProtected();});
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
    $('email-invite').href='mailto:'+encodeURIComponent(email)+'?subject='+encodeURIComponent('Your KPM Health Care invitation')+'&body='+encodeURIComponent('You have been invited to set up your KPM Health Care hospital administrator account. Open this private link and set your own password. Authenticator setup is optional. Do not share the link.\n\n'+link.href+'\n\nHospital access remains pending approval.');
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
async function refreshWorkspace(){return loadAccess();}
async function showLimitedAccount(){return loadAccess();}
async function disableMfa(){
  if(!await kpmConfirm('Your password alone will allow access to your authorized features. You will need to sign in again.',{title:'Turn off two-factor authentication',button:'Turn off 2FA',danger:true}))return;
  const {data:level,error:le}=await client.auth.mfa.getAuthenticatorAssuranceLevel();if(le)throw le;if(level.currentLevel!=='aal2'){await advance();status('Verify your authenticator, then select Turn off 2FA again.');return;}
  const {data:f,error:fe}=await client.auth.mfa.listFactors();if(fe)throw fe;
  const factors=f.all.filter(x=>x.status==='verified');
  // Remove only factors owned by the current user through Supabase Auth. Never change RLS.
  clearAccess();show('none');status('Turning off two-factor authentication…');
  let failed=false;
  for(const factor of factors){try{const {error}=await client.auth.mfa.unenroll({factorId:factor.id});if(error){failed=true;break;}}catch{failed=true;break;}}
  let remaining=true;try{const {data,error}=await client.auth.mfa.listFactors();remaining=!!error||data.all.some(x=>x.status==='verified');}catch{}
  stopIdle(true);resetLocal('Signing out…');
  const {error}=await client.auth.signOut({scope:'global'});
  resetLocal(error?'The security change could not be fully confirmed. Close the browser and sign in again.':failed||remaining?'Some factors could not be removed. Sign in and verify your remaining authenticator to retry.':'Two-factor authentication is off. Sign in with your password.');
}
$('disable-mfa').addEventListener('click',e=>run(e.currentTarget,disableMfa));
function enableProtected(){clearAccess();show('enroll');status('Set up optional two-factor authentication to protect your account.');}
for(const id of ['enable-mfa','readonly-enable','security-enable'])$(id).addEventListener('click',enableProtected);
$('cancel-enrollment').addEventListener('click',e=>run(e.currentTarget,showLimitedAccount));
async function advance(){
  setWorkspaceLoading(true);clearSecret();
  const {data,error}=await client.auth.mfa.getAuthenticatorAssuranceLevel();
  if(error)throw error;
  $('signout').hidden=false;
  const verified=data.currentLevel==='aal2'&&data.nextLevel==='aal2';
  if(passwordSetupPending()&&(verified||data.nextLevel==='aal1')){
    show('password-setup');status('Set your account password.');return;
  }
  if(verified){await loadAccess();return;}
  const {data:f,error:e}=await client.auth.mfa.listFactors();if(e)throw e;
  const active=f.totp.find(x=>x.status==='verified');
  if(active){factorId=active.id;show('verify');status('Enter the code from your enrolled authenticator.');}
  else if(passwordSetupPending()){throw Error('Verification required');}
  else{factorId=null;await showLimitedAccount();}
}
async function run(button,action){button.disabled=true;try{await action();}catch{setWorkspaceLoading(false);status('Unable to complete this step. Check the details and try again.');}finally{button.disabled=false;}}
// Password sign-in feedback is shared by every generated role-specific login page.
const credentialFailure='Incorrect username/email or password. Please try again.';
const loginForm=$('login'),loginFeedback=document.createElement('p');
loginFeedback.id='login-feedback';loginFeedback.className='notice';loginFeedback.hidden=true;loginFeedback.setAttribute('role','alert');loginFeedback.setAttribute('aria-atomic','true');
$('password').insertAdjacentElement('afterend',loginFeedback);
const describedBy=$('password').getAttribute('aria-describedby');
$('password').setAttribute('aria-describedby',[describedBy,loginFeedback.id].filter(Boolean).join(' '));
function clearLoginFeedback(){loginFeedback.hidden=true;loginFeedback.textContent='';$('password').removeAttribute('aria-invalid');}
function signInFailure(error){
  const code=error?.code||'',http=Number(error?.status),message=String(error?.message||'');
  if(['invalid_credentials','user_not_found','email_not_confirmed','phone_not_confirmed','user_banned'].includes(code)||(!code&&/^(invalid login credentials|invalid credentials|invalid username or password|invalid email or password)\.?$/i.test(message)))return credentialFailure;
  if(http===429||['over_request_rate_limit','over_email_send_rate_limit'].includes(code))return 'Too many sign-in attempts. Please wait a moment before trying again.';
  if(http>=500||error?.name==='AuthRetryableFetchError'||error instanceof TypeError)return 'Unable to reach the secure sign-in service. Check your connection and try again.';
  return 'Sign-in could not be completed. Please try again or contact your administrator.';
}
function showLoginFeedback(message){
  setWorkspaceLoading(false);document.title=loginTitle?loginTitle+' | KPM Health Care':'KPM Health Care | Sign in';status('');loginFeedback.hidden=false;loginFeedback.textContent=message;
  if(message===credentialFailure)$('password').setAttribute('aria-invalid','true');
  $('password').focus();
}
loginForm.addEventListener('input',clearLoginFeedback);
loginForm.addEventListener('change',clearLoginFeedback);
loginForm.addEventListener('submit',async e=>{
  e.preventDefault();const button=e.submitter||loginForm.querySelector('button[type=submit]');if(button.disabled)return;
  button.disabled=true;clearLoginFeedback();
  let password=$('password').value,authenticated=false;$('password').value='';
  try{
    let email;
    try{email=resolveLoginIdentifier($('login-mode').value,$('email').value,$('login-username').value);}
    catch{showLoginFeedback(credentialFailure);return;}
    setWorkspaceLoading(true);
    const {data,error}=await client.auth.signInWithPassword({email,password});password='';
    if(error||!data?.session){showLoginFeedback(signInFailure(error));return;}
    authenticated=true;
    if(!startIdle(data.session,true))return;
    await advance();
  }catch(error){
    if(!authenticated)showLoginFeedback(signInFailure(error));
    else{
      // Password was accepted. Never label a later session/MFA/permission problem a bad password.
      clearAccess();$('signout').hidden=false;show('none');status('Signed in, but secure workspace access could not be verified. Refresh to retry or sign out.');
    }
  }finally{password='';button.disabled=false;setWorkspaceLoading(false);}
});
$('password-setup').addEventListener('submit',e=>{e.preventDefault();run(e.submitter,async()=>{const password=$('new-password').value;$('new-password').value='';const {error}=await client.auth.updateUser({password});if(error)throw error;markPasswordSetup(false);await advance();});});
$('employee-password-change').addEventListener('submit',e=>{e.preventDefault();run(e.submitter,async()=>{const password=$('employee-new-password').value,confirm=$('employee-confirm-password').value;if(password!==confirm){status('Passwords do not match.');return;}$('employee-new-password').value='';$('employee-confirm-password').value='';const {data:u}=await client.auth.getUser();const {response,data}=u?.user?.app_metadata?.kpm_password_recovery===true?await employeeRecoveryRequest({action:'complete',password}):await staffRequest({action:'change_employee_password',password});if(!response.ok||!data.changed){status(data.error||'Password change failed.');return;}await client.auth.signOut({scope:'global'});resetLocal('Password saved. Sign in with your new password.');});});
$('start-enrollment').addEventListener('click',e=>run(e.currentTarget,async()=>{const {data,error}=await client.auth.mfa.enroll({factorType:'totp',friendlyName:'KPM Health Care'});if(error)throw error;factorId=data.id;show('verify');if(data.totp.qr_code.startsWith('data:image/svg+xml'))$('qr-image').src=data.totp.qr_code;$('setup-key').textContent=data.totp.secret;$('qr').hidden=false;status('Scan the QR code and verify the six-digit code.');}));
$('verify').addEventListener('submit',e=>{e.preventDefault();run(e.submitter,async()=>{if(!factorId)throw Error();const code=$('factor').value;$('factor').value='';const {error}=await client.auth.mfa.challengeAndVerify({factorId,code});if(error)throw error;await advance();});});
$('signout').addEventListener('click',e=>run(e.currentTarget,async()=>{stopIdle(true);resetLocal('Signing out…');show('none');const {error}=await client.auth.signOut({scope:'local'});if(error){status('Sign-out could not be confirmed. Close this tab.');return;}resetLocal('Signed out.');}));


// Original specialty line symbols, inferred locally from the hospital display name.
// Original KPM specialty illustration. The uploaded logo/photo is not used here.
let workspaceLogoMotionPaused=false;
try{workspaceLogoMotionPaused=sessionStorage.getItem('kpm-workspace-logo-motion-paused')==='1';}catch{}
function setWorkspaceMotionAvailable(available){
 const mark=$('workspace-brand-mark'),toggle=$('workspace-brand-motion-toggle');if(mark)mark.dataset.motionPaused=String(workspaceLogoMotionPaused);
 if(toggle){toggle.hidden=!available;toggle.textContent=workspaceLogoMotionPaused?'Resume logo motion':'Pause logo motion';toggle.setAttribute('aria-pressed',String(workspaceLogoMotionPaused));}
}
$('workspace-brand-motion-toggle')?.addEventListener('click',()=>{
 if($('workspace-brand-motion-toggle')?.hidden||$('workspace-brand-mark')?.dataset.specialty!=='physio')return;
 workspaceLogoMotionPaused=!workspaceLogoMotionPaused;
 try{sessionStorage.setItem('kpm-workspace-logo-motion-paused',workspaceLogoMotionPaused?'1':'0');}catch{}
 setWorkspaceMotionAvailable(true);
});
function workspaceIconKind(name,platform=false){
 if(platform)return 'platform';const n=String(name||'').toLowerCase();
 if(/physio|rehab|physical therapy|sports therapy/.test(n))return 'physio';
 if(/dental|dentist|orthodont/.test(n))return 'dental';
 if(/eye care|ophthal|optical|vision/.test(n))return 'eye';
 if(/cardio|heart care/.test(n))return 'heart';
 if(/paediatr|pediatr|children/.test(n))return 'child';
 return 'hospital';
}
function renderWorkspaceIcon(name,platform=false){
 const mark=$('workspace-brand-mark');if(!mark)return;const kind=workspaceIconKind(name,platform);mark.dataset.specialty=kind;mark.replaceChildren();setWorkspaceMotionAvailable(kind==='physio');if(kind==='platform'){mark.textContent='+';return;}
 if(kind==='physio'){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
  for(const [key,value] of Object.entries({viewBox:'0 0 32 32',width:'30',height:'30',fill:'none',stroke:'currentColor','stroke-width':'2','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'}))svg.setAttribute(key,value);
  svg.setAttribute('class','workspace-physio-mark');
  const make=(tag,attributes)=>{const node=document.createElementNS(ns,tag);for(const [key,value] of Object.entries(attributes))node.setAttribute(key,String(value));return node;};
  // A neutral person in a gentle therapeutic stride, with subtle movement arcs.
  const trace=make('g',{class:'workspace-physio-trace','stroke-width':'1.3',opacity:'.65'});
  trace.append(make('path',{d:'M3.8 7.4C6.3 4.3 9.4 3.2 12.6 3.4'}),make('path',{d:'M27.4 18.5c.6 3.5-.5 6.4-2.8 8.7'}));
  const figure=make('g',{class:'workspace-physio-figure'});
  figure.append(make('circle',{cx:17.3,cy:5.5,r:2.9}),make('path',{d:'M16.2 10.1 13.8 16.1l-5.3 4.1-3.2 5.5M13.8 16.1l6.1 3.7 3.2 6.3M16.2 10.1l5.2 3.6 5.3-1.5M15.5 11l-5.6 2.6-4.9-1.4'}));
  svg.append(trace,figure);mark.append(svg);return;
 }
 const paths={
  dental:['M6.5 3.5C9 2 11 4 12 4s3-2 5.5-.5C23 6 18 13 17 17c-.7 3-2.5 4-3 0s-3.5-4-4 0-2.5 3-3 0C6 13 1 6 6.5 3.5z','M9 6c1 .5 4 .5 6 0'],
  eye:['M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z','M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0'],
  heart:['M12 21 4 13C-1 7 6 1 12 7c6-6 13 0 8 6z','M3 12h5l2-3 2 6 2-3h7'],
  child:['M15 6a3 3 0 1 1-6 0 3 3 0 1 1 6 0','M4 20v-2a8 8 0 0 1 16 0v2','M9 11l3 3 3-3','M12 14v5'],
  hospital:['M3 21h18M5 21V8h14v13M9 8V3h6v5M9 21v-5h6v5','M11 5.5h2M12 4.5v2','M8 11h1M15 11h1M8 14h1M15 14h1']
 };
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('width','28');svg.setAttribute('height','28');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.65');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('aria-hidden','true');for(const pd of paths[kind]){const path=document.createElementNS(ns,'path');path.setAttribute('d',pd);svg.append(path);}mark.append(svg);
}
function setWorkspaceBrand(name,platform=false,profile=null){
 workspaceBrandName=(typeof name==='string'&&name.trim())?name:'KPM Health Care';
 $('workspace-brand-name').textContent=workspaceBrandName;$('workspace-top-brand').textContent=workspaceBrandName;
 $('workspace-brand-caption').textContent=platform?'Production workspace':profile?.primary_doctor?'Primary doctor: '+profile.primary_doctor:'Client workspace';renderWorkspaceIcon(workspaceBrandName,platform);if(!platform&&profile?.logo_png)renderProfileLogo($('workspace-brand-mark'),profile.logo_png,()=>renderWorkspaceIcon(workspaceBrandName,false));
 if(workspaceMode)document.title=$('page-heading').textContent+' | '+workspaceBrandName;
}
// The logo is local, private raster data returned by the verified hospital profile RPC.
function renderProfileLogo(mark,png,fallback){
 if(!mark)return;
 if(typeof png!=='string'||png.length>174764||!/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(png)){fallback();return;}
 const img=document.createElement('img');img.alt='';img.className='hospital-custom-logo';img.onerror=()=>{if(mark.contains(img))fallback();};img.src='data:image/png;base64,'+png;if(mark.id==='workspace-brand-mark')setWorkspaceMotionAvailable(false);mark.replaceChildren(img);
}
export async function normalizeHospitalLogo(file){
 if(!file||!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size<1||file.size>3*1024*1024)throw Error('Choose a PNG, JPEG or WebP image up to 3 MB.');
 const url=URL.createObjectURL(file);let image;
 try{
  image=new Image();image.src=url;await image.decode();
  if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth>8192||image.naturalHeight>8192)throw Error('Image dimensions exceed the supported limit.');
  for(const size of [384,320,256,192,128]){
   const ratio=Math.min(1,size/Math.max(image.naturalWidth,image.naturalHeight)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));const ctx=canvas.getContext('2d');if(!ctx)throw Error('Image processing is not available in this browser.');ctx.drawImage(image,0,0,canvas.width,canvas.height);const encoded=canvas.toDataURL('image/png');canvas.width=canvas.height=1;
   if(encoded.startsWith('data:image/png;base64,')&&encoded.length<=174786)return encoded.substring('data:image/png;base64,'.length);
  }
  throw Error('The logo cannot be compressed to the supported size. Choose a simpler logo.');
 }finally{URL.revokeObjectURL(url);}
}
async function profileRPC(h,op='get',payload={}){const {data,error}=await client.rpc('kpm_hospital_profile',{h,op,payload});if(error||!data)throw Error(error?.message||'Hospital profile unavailable');return data;}
async function preloadWorkspaceProfile(h){
 // The RPC independently authorizes this hospital profile. The caller uses
 // its verified registered name if the profile or logo cannot resolve in time.
 let timer;
 const deadline=new Promise(resolve=>{timer=setTimeout(()=>resolve(null),5000);});
 const read=async()=>{
  try{
   const result=await profileRPC(h);
   if(result.logo_png&&/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(result.logo_png)&&result.logo_png.length<=174764){const img=new Image();img.src='data:image/png;base64,'+result.logo_png;try{await img.decode();}catch{return {...result,logo_png:null};}}
   return result;
  }catch{return null;}
 };
 // No DOM writes occur inside the read task, so a late response cannot
 // replace the registered-name fallback or another tenant's brand.
 try{return await Promise.race([read(),deadline]);}finally{clearTimeout(timer);}
}
const brandSelect=$('branding-hospital'),brandInput=$('branding-name'),brandStatus=$('branding-status'),brandSave=$('branding-save'),brandReset=$('branding-reset'),brandDoctor=$('branding-doctor'),brandLogo=$('branding-logo'),brandEdit=$('branding-edit'),brandForm=$('branding-form'),brandRemove=$('branding-remove-logo'),brandCancel=$('branding-cancel');
let currentProfile=null,logoAction='keep',newLogo=null,logoVersion=0;
function brandCurrent(seq,h){return brandVersion===seq&&brandSelect.value===h&&workspaceMode==='hospital'&&!$('hospital-branding-panel').hidden;}
function profilePreview(name,doctor,png){
 $('branding-preview-name').textContent=name||'Hospital';
 $('branding-preview-doctor').textContent=doctor?'Primary doctor: '+doctor:'Primary doctor not set';
 const mark=$('branding-preview-mark'),fallback=()=>{mark.textContent='+';};
 if(png)renderProfileLogo(mark,png,fallback);else fallback();
}
function previewPending(){profilePreview(brandInput.value.trim()||currentProfile?.registered_name,brandDoctor.value.trim(),logoAction==='replace'?newLogo:logoAction==='remove'?null:currentProfile?.logo_png);}
function clearProfileDraft(){logoVersion++;logoAction='keep';newLogo=null;brandLogo.value='';brandForm.hidden=true;brandSave.disabled=false;brandDoctor.value=currentProfile?.primary_doctor||'';brandInput.value=currentProfile?.display_name||'';profilePreview(currentProfile?.display_name,currentProfile?.primary_doctor,currentProfile?.logo_png);}
function applyProfile(d){currentProfile=d;clearProfileDraft();$('branding-registered').textContent='Registered hospital: '+d.registered_name;brandEdit.disabled=!d.editable;brandStatus.textContent=d.editable?'Profile Edit is available for this authorized Hospital Admin.':'This workspace is read-only.';}
async function prepareBranding(preferred=''){
 const opts=[...new Map(verifiedClinicalItems.filter(x=>x.role==='hospital_admin'&&x.approved).map(x=>[x.id,x])).values()];
 const prev=preferred||brandSelect.value;brandSelect.replaceChildren(...opts.map(x=>{const o=document.createElement('option');o.value=x.id;o.textContent=x.name;return o;}));if(opts.some(x=>x.id===prev))brandSelect.value=prev;await refreshBranding();
}
async function refreshBranding(){
 const themeSeq=++workspaceThemeSeq;
 let themeHost=$('hospital-theme-editor');if(!themeHost){themeHost=document.createElement('section');themeHost.id='hospital-theme-editor';themeHost.className='panel';$('hospital-branding-panel').append(themeHost);}themeHost.replaceChildren();
 const seq=++brandVersion,h=brandSelect.value;if(!$('hospital-branding-panel').hidden)applyAssignedInnerDesign(h);void applyWorkspaceThemeFor(authorizedThemeHospitals(verifiedClinicalItems).includes(h)?h:'',themeSeq);currentProfile=null;clearProfileDraft();brandEdit.disabled=true;brandStatus.textContent='Loading hospital profile…';$('branding-registered').textContent='';
 $('invoice-address-settings')?.remove();
 if(!h){brandStatus.textContent='No approved Hospital Admin assignment is available.';return;}
 void mountInvoiceAddresses($('hospital-branding-panel'),client,h,{isCurrent:()=>brandCurrent(seq,h),confirm:kpmConfirm});
 try{const d=await profileRPC(h);if(brandCurrent(seq,h)){applyProfile(d);const themeCurrent=()=>themeSeq===workspaceThemeSeq&&brandSelect.value===h&&workspaceMode==='hospital'&&!$('hospital-branding-panel').hidden;void mountHospitalTheme(themeHost,client,h,{isCurrent:themeCurrent,onLoaded:t=>{if(themeCurrent()){rememberHospitalTheme(h,t);void applyWorkspaceThemeFor(h,themeSeq);}},onSaved:t=>{if(themeCurrent()){rememberHospitalTheme(h,t);void applyWorkspaceThemeFor(h,themeSeq);}}});}}
 catch(e){if(brandCurrent(seq,h))brandStatus.textContent='Unable to load profile: '+e.message;}
}
brandSelect.addEventListener('change',()=>{void refreshBranding();if(!$('hospital-subscription-panel').hidden)void renderHospitalSubscription(brandSelect.value);});
brandEdit.onclick=()=>{if(!currentProfile?.editable||!brandCurrent(brandVersion,brandSelect.value))return;clearProfileDraft();brandForm.hidden=false;brandInput.focus();brandStatus.textContent='Edit your hospital presentation profile, then save.';};
brandInput.oninput=brandDoctor.oninput=previewPending;
brandReset.onclick=()=>{if(currentProfile){brandInput.value=currentProfile.registered_name;previewPending();}};
brandRemove.onclick=()=>{logoVersion++;logoAction='remove';newLogo=null;brandLogo.value='';brandSave.disabled=false;previewPending();brandStatus.textContent='Logo will be removed when you save.';};
brandCancel.onclick=()=>{clearProfileDraft();brandStatus.textContent='Profile edit canceled.';};
brandLogo.onchange=async()=>{
 const file=brandLogo.files?.[0];if(!file)return;const seq=brandVersion,h=brandSelect.value,token=++logoVersion;brandSave.disabled=true;brandStatus.textContent='Processing logo locally…';
 try{const png=await normalizeHospitalLogo(file);if(!brandCurrent(seq,h)||token!==logoVersion||brandForm.hidden)return;logoAction='replace';newLogo=png;previewPending();brandStatus.textContent='Logo preview ready. Save profile to apply.';}
 catch(e){if(brandCurrent(seq,h)&&token===logoVersion){brandLogo.value='';brandStatus.textContent='Unable to prepare logo: '+e.message;}}
 finally{if(brandCurrent(seq,h)&&token===logoVersion)brandSave.disabled=false;}
};
async function saveBranding(){
 const seq=brandVersion,h=brandSelect.value,name=brandInput.value.trim(),doctor=brandDoctor.value.trim();if(!brandCurrent(seq,h)||!currentProfile?.editable||brandForm.hidden||brandSave.disabled)return;
 if(name.length<2||name.length>100||doctor&&(doctor.length<2||doctor.length>100)){brandStatus.textContent='Enter a hospital name and, if provided, doctor display name of 2–100 characters.';return;}
 const draft={display_name:name,primary_doctor:doctor,logo_action:logoAction,logo_png:logoAction==='replace'?newLogo:null};
 if(!await kpmConfirm('Save this presentation profile for your hospital? Registered identity and verified clinical signers are unchanged.',{title:'Save hospital profile',button:'Save profile'})||!brandCurrent(seq,h)||brandForm.hidden)return;
 brandSave.disabled=true;brandEdit.disabled=true;brandStatus.textContent='Saving hospital profile…';
 try{const d=await profileRPC(h,'save',draft);if(!brandCurrent(seq,h))return;applyProfile(d);const ids=[...new Set(verifiedClinicalItems.map(x=>x.id))];if(ids.length===1&&ids[0]===h){brandLoadSeq++;setWorkspaceBrand(d.display_name,false,d);}brandStatus.textContent='Hospital profile saved successfully.';}
 catch(e){if(brandCurrent(seq,h))brandStatus.textContent='Unable to save profile: '+e.message;}
 finally{if(brandCurrent(seq,h)){brandSave.disabled=false;brandEdit.disabled=!currentProfile?.editable;}}
}
brandForm.addEventListener('submit',e=>{e.preventDefault();void saveBranding();});


async function patientAPI(h,op,payload={}){const {data,error}=await client.rpc(['doctors','slots'].includes(op)?'kpm_appointment_availability':'kpm_patient_portal',{h,op,payload});if(error)throw Error(error.message);return data;}
patientHub=createPatientHub($('patient-hub'),patientAPI,{
 confirm:message=>kpmConfirm(message,{title:'Patient account',button:'Continue'}),
 onSelect(h){if(workspaceMode!=='patient'||$('patient-hub-panel').hidden)return;delete $('production-shell').dataset.assignedDesign;clinical?.hide();const routeSeq=++workspaceThemeSeq;void applyWorkspaceThemeFor(h?.linked===true?h.id:'',routeSeq);brandLoadSeq++;setWorkspaceBrand(h?.name||'My health account');$('workspace-name').textContent=h?.registered_name||'My hospitals';},
 async onRecords(h,same){
  if(workspaceMode!=='patient'||!same())return;
  const version=accessVersion,seq=++brandLoadSeq;
  void profileRPC(h.id).then(d=>{if(same()&&workspaceMode==='patient'&&seq===brandLoadSeq&&version===accessVersion)setWorkspaceBrand(d.display_name,false,d);}).catch(()=>{});
  try{
   const {data:s,error}=await client.auth.getSession();if(error||!s.session)throw Error('Sign in again');
   const response=await fetch('https://whkiqnytlecomiucyyeg.supabase.co/functions/v1/account-overview',{method:'POST',headers:{Authorization:'Bearer '+s.session.access_token,apikey:publicKey,'Content-Type':'application/json'},body:'{}',cache:'no-store'});
   if(!response.ok)throw Error('Unable to verify linked records');const overview=await response.json();
   if(!same()||version!==accessVersion||workspaceMode!=='patient')return;
   if(overview.mode!=='staff'||!Array.isArray(overview.items)||overview.items.some(x=>x.role!=='patient')||!overview.items.some(x=>x.id===h.id&&x.approved&&x.membership_active&&x.hospital_active))throw Error('Patient link not yet verified');
   // Presentation is optional and queried only after the selected patient link
   // was freshly verified; unavailable/expired plans keep their existing record access.
   let timer;const presentation=await Promise.race([Promise.all([optionalDesignAssignment(h.id,{attempts:1,timeout:2000}),Promise.resolve(client.rpc('kpm_plan_access',{h:h.id})).catch(()=>({error:true}))]).catch(()=>null),new Promise(resolve=>{timer=setTimeout(()=>resolve(null),2500);})]);clearTimeout(timer);
   if(!same()||version!==accessVersion||workspaceMode!=='patient')return;
   const [design,plan]=presentation||[];const assigned=plan&&!plan.error&&plan.data?.term_status==='active'&&['basic','premium','enterprise','custom'].includes(plan.data.plan_key)&&plan.data.modules?.includes('patient-app')?resolvedDesignKey(design):null;
   if(assigned)$('production-shell').dataset.assignedDesign=assigned;else delete $('production-shell').dataset.assignedDesign;
   verifiedClinicalItems=overview.items.map(x=>x.id===h.id&&x.role==='patient'?{...x,design_template:assigned}:x);clinical.configure('patient',verifiedClinicalItems);$('clinical-nav').hidden=true;
   if(same()&&version===accessVersion)clinical.show('patient-app',h.id,true);
  }catch(e){if(same())status(e.message);}
 }
});
$('patient-register-start')?.addEventListener('click',()=>{if(loginTitle==='Patient sign in'){show('patient-register');status('Use your own email. A verification email is required.');}});
$('patient-register-back').addEventListener('click',()=>{show('login');$('patient-register-password').value='';$('patient-register-confirm').value='';});
$('patient-register-form').addEventListener('submit',async e=>{
 e.preventDefault();if(loginTitle!=='Patient sign in')return;
 const email=$('patient-register-email').value.trim(),password=$('patient-register-password').value,confirm=$('patient-register-confirm').value;
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<8||password!==confirm){status('Enter a valid email and matching password of at least 8 characters.');return;}
 e.submitter.disabled=true;status('Creating your patient account…');
 try{
  const {data,error}=await client.auth.signUp({email,password,options:{emailRedirectTo:location.origin+'/auth/patient'}});
  if(error)throw Error(error.message);
  $('patient-register-password').value='';$('patient-register-confirm').value='';
  if(data.session){await client.auth.signOut({scope:'local'});status('Email verification is required. Contact support if the email was not delivered.');}
  else{show('login');status('Check your email to verify your account, then sign in.');}
 }catch(err){status('Account creation not completed: '+err.message);}finally{e.submitter.disabled=false;}
});

const revenueSelect=$('revenue-hospital'),revenueStatus=$('revenue-status'),revenueContent=$('revenue-content');
async function prepareRevenueDashboard(){
 const prev=revenueSelect.value,items=[...new Map(verifiedClinicalItems.filter(x=>x.role==='hospital_admin'&&x.hospital_active&&x.membership_active&&x.approved&&!x.plan_unavailable&&x.plan_modules?.includes('billing')).map(x=>[x.id,x])).values()];
 revenueSelect.replaceChildren(...items.map(x=>{const o=document.createElement('option');o.value=x.id;o.textContent=x.name;return o;}));if(items.some(x=>x.id===prev))revenueSelect.value=prev;await refreshRevenueDashboard();
}
async function refreshRevenueDashboard(){
 const seq=++revenueSeq,h=revenueSelect.value;const current=()=>seq===revenueSeq&&workspaceMode==='hospital'&&!$('hospital-revenue-panel').hidden&&revenueSelect.value===h;
 revenueContent.replaceChildren();if(!h){revenueStatus.textContent='An active verified Hospital Admin membership is required.';return;}
 revenueStatus.textContent='Loading confirmed payments and stock totals…';
 try{await revenueDashboard(revenueContent,h,client,current);if(current())revenueStatus.textContent='Updated '+new Date().toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata'})+' IST · read only';}
 catch(e){if(current())revenueStatus.textContent='Could not load hospital totals: '+e.message;}
}
revenueSelect.addEventListener('change',refreshRevenueDashboard);
$('revenue-refresh').addEventListener('click',refreshRevenueDashboard);

const releaseBucket='kpm-release-documents';
const releaseStatus=$('release-documents-status');
const releaseList=$('release-documents-list');
const releaseSelect=$('release-documents-hospital');
let releaseToastTimer;
function dismissReleaseFeedback(){clearTimeout(releaseToastTimer);$('release-feedback').hidden=true;}
$('release-feedback-dismiss').addEventListener('click',dismissReleaseFeedback);
function releaseNotify(message,kind='success'){releaseStatus.textContent=message;clearTimeout(releaseToastTimer);const box=$('release-feedback');box.dataset.kind=kind;$('release-feedback-text').textContent=message;box.hidden=false;if(kind==='success')releaseToastTimer=setTimeout(dismissReleaseFeedback,8000);}
function releaseNode(tag,value){const el=document.createElement(tag);if(value!==undefined)el.textContent=value;return el;}
function releaseButton(label,fn,primary=false){const b=releaseNode('button',label);b.type='button';b.className=primary?'primary':'secondary';b.addEventListener('click',fn);return b;}
function releaseField(parent,label,type,options={}){
  const wrap=releaseNode('label',label),field=releaseNode(type==='textarea'?'textarea':'input');
  if(type!=='textarea')field.type=type;for(const [key,val] of Object.entries(options))field[key]=val;
  wrap.append(field);parent.append(wrap);return field;
}
async function releaseRPC(h,op,payload={}){
  const {data,error}=await client.rpc('kpm_release_document_workflow',{h,op,payload});
  if(error)throw Error(error.message||'Request failed');return data;
}
function clearReleaseOnChange(seq,h){return seq===releaseSeq&&h===releaseSelect.value&&!$('release-documents-panel').hidden;}
async function prepareReleaseDocuments(){
  if(workspaceMode!=='super')return;
  const previous=releaseSelect.value;
  const options=workspaceMode==='super'?superRows:verifiedClinicalItems.filter(h=>h.role==='hospital_admin'&&h.approved);
  const unique=[...new Map(options.map(h=>[h.id,h])).values()];
  releaseSelect.replaceChildren(...unique.map(h=>{const o=releaseNode('option',h.name);o.value=h.id;return o;}));
  if(unique.some(h=>h.id===previous))releaseSelect.value=previous;
  await refreshReleaseDocuments();
}
releaseSelect.addEventListener('change',refreshReleaseDocuments);
async function refreshReleaseDocuments(){
  if(workspaceMode!=='super')return;
  const seq=++releaseSeq,h=releaseSelect.value;
  releaseList.replaceChildren();
  if(!h){releaseStatus.textContent='No approved hospital administrator onboarding is available.';return;}
  if(!sessionClinicalVerified){releaseStatus.textContent='Sign in again using your verified account to access release documents.';return;}
  markWorkspaceLoading(releaseStatus);
  try{const data=await releaseRPC(h,'list');if(!clearReleaseOnChange(seq,h))return;
    if(!Array.isArray(data.documents)||data.documents.length!==5)throw Error('Incomplete document list');
    renderReleaseDocuments(h,seq,data);
  }catch(e){if(clearReleaseOnChange(seq,h))releaseNotify('Unable to load the secure document workflow. '+e.message,'error');}
}
async function uploadReleaseFile(h,file){
  const ext={'application/pdf':'pdf','image/png':'png','image/jpeg':'jpg'}[file?.type];
  if(!ext||file.size<1||file.size>5*1024*1024)throw Error('Each attachment must be PDF, PNG or JPG, up to 5 MB.');
  const {data,error}=await client.auth.getUser();if(error||!data.user)throw Error('Session unavailable. Sign in again.');
  const path=h+'/'+data.user.id+'/'+crypto.randomUUID()+'.'+ext;
  const result=await client.storage.from(releaseBucket).upload(path,file,{contentType:file.type,upsert:false,cacheControl:'0'});
  if(result.error)throw Error('Attachment upload failed. '+result.error.message);return path;
}
async function downloadReleaseFile(path,label,button){
  if(workspaceMode!=='super'||!path)return;
  button.disabled=true;
  try{const {data,error}=await client.storage.from(releaseBucket).download(path);
    if(error||!data)throw Error('Attachment access denied or unavailable');
    const url=URL.createObjectURL(data),a=releaseNode('a');a.href=url;a.download=label+'.'+path.split('.').pop();document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
  }catch(e){releaseNotify('Download failed: '+e.message,'error');}finally{button.disabled=false;}
}
function renderReleaseDocuments(h,seq,data){
  releaseList.replaceChildren();
  const hospital=data.mode==='hospital',docs=data.documents;
  const counts=docs.filter(d=>['submitted','approved'].includes(d.status)).length;
  const saved=docs.filter(d=>['draft','submitted','approved'].includes(d.status)).length;
  releaseStatus.textContent=data.hospital+' · '+docs.filter(d=>d.status==='approved').length+'/5 verified · '+saved+'/5 completed · '+counts+'/5 submitted'+(data.released?' · Clinical release recorded':'');
  const notice=releaseNode('p',hospital?'Read each KPM document, enter your signer name and any one verification reference, date or reviewer, then submit all five. Signature and evidence attachments are optional. Only Super Admin can access your attachments. Do not upload patient records, passwords or private signing keys.':'Independently verify the actual evidence before approving, even if no files were attached. Record the verification result in your review note. An uploaded signature image is not cryptographic signature verification. Return incomplete documents with a reason.');
  notice.className='notice';releaseList.append(notice);
  if(!hospital&&workspaceMode==='super')hospitalVerificationWhatsApp(releaseList,data.hospital,()=>workspaceMode==='super'&&clearReleaseOnChange(seq,h)&&!!idleRemaining());
  for(const d of docs){
    const card=releaseNode('article');card.className='panel';
    const title=releaseNode('h3',d.title+' · v'+d.version);const state=releaseNode('p','Status: '+({pending:'Awaiting completion',draft:'Saved; not submitted',submitted:'Submitted for verification',approved:'Verified',returned:'Returned for correction'}[d.status]||d.status));
    card.append(title,state);
    const details=releaseNode('details'),summary=releaseNode('summary','Read KPM document');details.append(summary);
    for(const paragraph of (d.signed_body||d.body).split('\n'))details.append(releaseNode('p',paragraph));
    card.append(details);
    if(d.review_note){card.append(releaseNode('p','Reviewer note: '+d.review_note));}
    if(d.signer&&d.signed_at){card.append(releaseNode('p','Signed by '+d.signer+(d.signer_email?' ('+d.signer_email+')':'')+' · '+new Date(d.signed_at).toLocaleString()));}
    if(!data.released&&hospital&&['pending','returned','draft'].includes(d.status)){
      const form=releaseNode('div');form.className='form-grid';
      const signer=releaseField(form,'Authorized signer name','text',{maxLength:120,required:true,value:d.status==='draft'?d.signer||'':''});
      const ref=releaseField(form,'Verification reference, date OR reviewer (any one; no patient data)','text',{maxLength:1000,required:true,value:d.status==='draft'?d.evidence_reference||'':''});
      const signature=releaseField(form,'Signature attachment (optional; PDF, PNG or JPG)'+(d.status==='draft'&&d.has_signature?' · Already attached':''),'file',{accept:'.pdf,.png,.jpg,.jpeg'});
      const evidence=releaseField(form,'Verification evidence (optional; PDF, PNG or JPG)'+(d.status==='draft'&&d.has_evidence?' · Already attached':''),'file',{accept:'.pdf,.png,.jpg,.jpeg'});
      const consentLabel=releaseNode('label'),consent=releaseNode('input');consent.type='checkbox';consent.className='release-consent';
      consentLabel.append(consent,document.createTextNode(' I have reviewed this version, am authorized to sign for the hospital and confirm the evidence is accurate.'));form.append(consentLabel);
      const save=releaseButton(d.status==='draft'?'Replace signed draft':'Save signed document',async()=>{
        if(!consent.checked||signer.value.trim().length<2||ref.value.trim().length<2){releaseNotify('Enter your authorized signer name and any one verification reference, date or reviewer, then confirm consent. Attachments are optional.','error');return;}
        if(!await kpmConfirm('Save the signed '+d.title+' document for '+data.hospital+'?',{title:'Save release document',button:'Save document'})||!clearReleaseOnChange(seq,h))return;
        save.disabled=true;releaseStatus.textContent='Saving signed document…';
        try{
          const signature_path=signature.files?.[0]?await uploadReleaseFile(h,signature.files[0]):null;const evidence_path=evidence.files?.[0]?await uploadReleaseFile(h,evidence.files[0]):null;
          if(!clearReleaseOnChange(seq,h))return;
          await releaseRPC(h,'save',{key:d.key,version:d.version,signer:signer.value,reference:ref.value,signature_path,evidence_path,consent:true});
          if(clearReleaseOnChange(seq,h)){await refreshReleaseDocuments();if(releaseSelect.value===h&&!$('release-documents-panel').hidden)releaseNotify(d.title+' saved successfully. '+releaseStatus.textContent);}
        }catch(e){if(clearReleaseOnChange(seq,h)){releaseNotify('Could not save: '+e.message,'error');save.disabled=false;}}
      },true);
      form.append(save);if(d.status==='draft'){const editor=releaseNode('details'),caption=releaseNode('summary','Edit saved draft (optional)');editor.append(caption,releaseNode('p','Your draft is saved. Leave files blank to keep attachments already uploaded by your account.'),form);card.append(editor);}else card.append(form);
    }
    if(!hospital&&d.id&&d.submitted_at){
      card.append(releaseNode('p','Evidence reference: '+d.evidence_reference));
      if(d.signature_path){const sig=releaseButton('Download signature',()=>downloadReleaseFile(d.signature_path,d.key+'-signature',sig));card.append(sig);}else card.append(releaseNode('p','Signature attachment: not provided (authenticated in-portal attestation).'));
      if(d.evidence_path){const ev=releaseButton('Download verification evidence',()=>downloadReleaseFile(d.evidence_path,d.key+'-verification',ev));card.append(ev);}else card.append(releaseNode('p','No evidence file attached. Independently verify the referenced evidence before approval.'));
      if(!data.released&&d.status==='submitted'){
        const note=releaseField(card,'Independent verification result / correction reason','textarea',{maxLength:1000,required:true});
        const review=async(op)=>{if(note.value.trim().length<10){releaseNotify('Enter the actual verification result or reason for correction.','error');return;}
          if(!await kpmConfirm((op==='approve'?'Confirm you independently verified the signed document and evidence for ':'Return this document for correction: ')+d.title+'?',{title:op==='approve'?'Verify and approve':'Return for correction',button:op==='approve'?'Approve document':'Return document',danger:op==='return'})||!clearReleaseOnChange(seq,h))return;
          approve.disabled=true;sendBack.disabled=true;
          try{await releaseRPC(h,op,{id:d.id,note:note.value});if(clearReleaseOnChange(seq,h)){await refreshReleaseDocuments();if(releaseSelect.value===h&&!$('release-documents-panel').hidden)releaseNotify(d.title+(op==='approve'?' verified and approved successfully.':' returned for correction.'));}}
          catch(e){if(clearReleaseOnChange(seq,h)){releaseNotify('Review not saved: '+e.message,'error');approve.disabled=false;sendBack.disabled=false;}}};
        const approve=releaseButton('Verify and approve',()=>review('approve'),true),sendBack=releaseButton('Return for correction',()=>review('return'));
        card.append(approve,sendBack);
      }
    }
    releaseList.append(card);
  }
  if(!data.released&&hospital){
    const send=releaseButton('Submit all five documents to Super Admin',async()=>{
      if(!await kpmConfirm('Submit the complete clinical release package for '+data.hospital+'? Your attachments will be locked for review.',{title:'Submit clinical release documents',button:'Submit all five'})||!clearReleaseOnChange(seq,h))return;
      send.disabled=true;
      try{await releaseRPC(h,'submit');if(clearReleaseOnChange(seq,h)){await refreshReleaseDocuments();if(releaseSelect.value===h&&!$('release-documents-panel').hidden)releaseNotify('All five documents submitted successfully to Super Admin.');}}
      catch(e){if(clearReleaseOnChange(seq,h)){releaseNotify('Submission failed: '+e.message,'error');send.disabled=false;}}
    },true);
    send.disabled=!(docs.every(d=>['draft','submitted','approved'].includes(d.status))&&docs.some(d=>d.status==='draft'));releaseList.append(send);
  }else if(!data.released&&!hospital){
    const finalize=releaseButton('Approve release and activate hospital',async()=>{
      if(!await kpmConfirm('Confirm all five independent reviews are complete and verified. This will enable clinical operations for '+data.hospital+' and activate its eligible signing administrators.',{title:'Approve clinical release',button:'Approve and activate'})||!clearReleaseOnChange(seq,h))return;
      finalize.disabled=true;
      try{await releaseRPC(h,'finalize',{confirm:true});if(clearReleaseOnChange(seq,h)){await refreshReleaseDocuments();if(releaseSelect.value===h&&!$('release-documents-panel').hidden)releaseNotify('Clinical release approved and hospital and eligible signing administrators activated.');}}
      catch(e){if(clearReleaseOnChange(seq,h)){releaseNotify('Release was not activated: '+e.message,'error');finalize.disabled=false;}}
    },true);
    finalize.disabled=!docs.every(d=>d.status==='approved');releaseList.append(finalize);
  }
}

(async()=>{try{if(inviteToken){show('accept-invitation');status('Invitation received. Accept it to set up your account.');return;}const {data,error}=await client.auth.getSession();if(error)throw error; if(location.hash||location.search)history.replaceState(null,'',location.pathname);if(data.session){const freshLink=(invite||type==='magiclink'||type==='signup'||type==='email_change')&&!!fragment.get('access_token')&&fragment.get('access_token')===data.session.access_token;if(!startIdle(data.session,freshLink))return;$('signout').hidden=false;if(freshLink&&invite)markPasswordSetup(true);await advance();if(emailChangeReturn&&workspaceMode==='hospital'){setWorkspaceTab('security');status('Email verification link opened. Account Security shows your actual verified login email and any pending change.');}}else{show('login');status(emailChangeReturn?'Sign in using your verified login email. If only one inbox has confirmed, keep using the current email until both confirmations finish.':loginTitle?'':'Use the account your hospital or KPM administrator invited.');}}catch{clearSecret();show('login');status(emailChangeReturn?'The email verification link could not be validated. Sign in using your current verified email and check Account Security.':'Unable to validate the setup link. Use your invited account or contact your administrator.');}})();

// Subscription plans are separate from clinical activation and user permissions.
// Templates are editable; each hospital assignment stores a deliberate snapshot.
const planFeatures=[['patients','Patients'],['appointments','Appointments & queue'],['consultation','Consultations'],['lab','Laboratory'],['reports','Medical reports (including uploaded scan / X-ray reports)'],['prescriptions','Prescriptions'],['pharmacy','Pharmacy & inventory'],['followups','Follow-ups'],['billing','Billing & payments'],['notifications','Notifications'],['patient-app','Patient app']];
function planTitle(key){return ({basic:'Basic',premium:'Premium',enterprise:'Enterprise',custom:'Custom'})[key]||'Not assigned';}
function planMoney(minor){return new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(Number(minor)/100);}
function resolvedDesignKey(response){
 return !response?.error&&response?.data?.design_version===1&&hospitalDesignKeys.includes(response.data.template_key)?response.data.template_key:null;
}
async function optionalDesignAssignment(h,{attempts=2,timeout=6500}={}){
 // Bounded retry preserves login responsiveness without silently treating
 // a slow connection as an unassigned hospital.
 for(let attempt=0;attempt<attempts;attempt++){
  let timer;
  try{
   const result=await Promise.race([Promise.resolve(client.rpc('kpm_hospital_design_template',{h,op:'get',payload:{}})).catch(()=>({error:true})),new Promise(resolve=>{timer=setTimeout(()=>resolve({error:true}),timeout);})]);
   if(!result.error&&result.data&&((result.data.template_key===null&&result.data.design_version===null)||resolvedDesignKey(result)))return result;
  }catch{}finally{clearTimeout(timer);}
 }
 return {error:true};
}
async function hospitalPlanItems(items){
 const ids=[...new Set(items.map(x=>x.id))];
 const results=await Promise.all(ids.map(async h=>{try{const [plan,profile,design]=await Promise.all([client.rpc('kpm_plan_access',{h}),Promise.resolve(client.rpc('kpm_hospital_workspace_profile',{h,op:'get',payload:{}})).catch(()=>({error:true})),items.some(x=>x.id===h&&x.approved&&x.membership_active&&x.hospital_active&&x.role!=='patient')?optionalDesignAssignment(h,{attempts:1,timeout:2500}):Promise.resolve({error:true})]);const {data,error}=plan;if(error||!Array.isArray(data?.modules))throw Error('Plan not verified');return [h,{...data,workspace_key:!profile.error&&profile.data?.workspace_key==='physiotherapy'?'physiotherapy':'standard',design_template:resolvedDesignKey(design)}];}catch{return [h,null];}}));
 const byId=new Map(results);
 return items.map(x=>{const d=byId.get(x.id),actorAdmin=items.some(a=>a.id===x.id&&a.role==='hospital_admin'),licenseReady=!!d&&(d.license_version===1||Object.hasOwn(d,'included_users')||(!actorAdmin&&Object.hasOwn(d,'term_status'))),expired=licenseReady&&d?.term_status==='expired';return {...x,workspace_key:d?.workspace_key||'standard',design_template:!expired&&d?.term_status==='active'&&d?.plan_key?d.design_template||null:null,plan_key:d?.plan_key,plan_modules:expired&&x.role!=='patient'?[]:d?.modules||[],plan_monthly_minor:d?.monthly_minor,plan_unavailable:!d,plan_expired:expired,plan_expires_on:licenseReady?d.expires_on:null};});
}
function planNode(tag,text,className){const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(className)x.className=className;return x;}
function planAction(text,onClick,primary=false){const b=planNode('button',text,primary?'primary':'secondary');b.type='button';b.onclick=onClick;return b;}
function planOptions(select,values,placeholder){select.replaceChildren();if(placeholder){const o=planNode('option',placeholder);o.value='';select.append(o);}for(const [key,text] of values){const o=planNode('option',text);o.value=key;select.append(o);}}
function planPrice(parent,minor){const label=planNode('label','Monthly amount (₹)'),x=planNode('input');x.type='number';x.min='0';x.max='10000000';x.step='0.01';x.value=(Number(minor)/100).toFixed(2);label.append(x);parent.append(label);return x;}
function licenseLabel(n){return n===null||n===undefined?'Unlimited':String(n);}
function licenseRecurring(row){return Number(row.monthly_minor)+Number(row.extra_user_minor||0)*Number(row.additional_users||0);}
function licenseDescription(row){return 'Staff users: '+Number(row.licensed_users||0)+' / '+(row.included_users==null?'Unlimited':Number(row.included_users)+Number(row.additional_users||0))+(row.included_users==null?'':' · '+Number(row.additional_users||0)+' paid add-ons');}
function licenseFields(parent,row,editableIncluded){const included=planNode('input'),price=planNode('input');included.type='number';included.min='1';included.max='100000';included.step='1';included.value=row.included_users==null?'':String(row.included_users);const il=planNode('label','Included users (blank = unlimited)');il.append(included);included.disabled=!editableIncluded;parent.append(il);price.type='number';price.min='0';price.max='10000000';price.step='0.01';price.value=(Number(row.extra_user_minor||0)/100).toFixed(2);const pl=planNode('label','Additional user / month (₹)');pl.append(price);parent.append(pl);const sync=()=>{price.disabled=included.value==='';};included.addEventListener('input',sync);sync();return {values(){const n=included.value===''?null:Number(included.value),p=n===null?0:Math.round(Number(price.value)*100);if(n!==null&&(!Number.isInteger(n)||n<1||n>100000||!/^\d+(\.\d{1,2})?$/.test(price.value)||p<0||p>1000000000))throw Error('Enter valid included users and additional user price.');return {included_users:n,extra_user_minor:p};}};}
function licenseCount(parent,value=0){const l=planNode('label','Additional paid users'),x=planNode('input');x.type='number';x.min='0';x.max='100000';x.step='1';x.value=String(value);l.append(x);parent.append(l);return x;}
function readLicenseCount(x){const n=Number(x?.value||0);if(!Number.isInteger(n)||n<0||n>100000)throw Error('Enter a whole number of additional users.');return n;}
function planChecks(parent,selected,editable=true){
 const set=planNode('fieldset',undefined,'plan-checks');set.append(planNode('legend','Included modules'));
 const inputs=planFeatures.map(([key,label])=>{const l=planNode('label',undefined,'plan-check');const input=planNode('input');input.type='checkbox';input.checked=selected.includes(key);input.disabled=!editable;input.value=key;l.append(input,planNode('span',label));set.append(l);return input;});
 parent.append(set);
 return {get:()=>inputs.filter(x=>x.checked).map(x=>x.value),set:values=>{for(const x of inputs)x.checked=values.includes(x.value);}};
}
function validatePlanForm(amount,mods){
 if(!/^\d+(\.\d{1,2})?$/.test(amount.value)||Number(amount.value)>10000000)throw Error('Enter a valid monthly INR amount.');
 const m=mods.get();if(!m.length)throw Error('Select at least one module.');
 if(!m.includes('patients')&&m.some(x=>x!=='notifications'))throw Error('Patients is required for clinical modules.');
 if(m.includes('pharmacy')&&(!m.includes('billing')||!m.includes('prescriptions')))throw Error('Pharmacy requires Billing and Prescriptions.');
 if(m.includes('patient-app')&&(!m.includes('appointments')||!m.includes('patients')))throw Error('Patient app requires Patients and Appointments.');
 return {monthly_minor:Math.round(Number(amount.value)*100),modules:m};
}
async function planRPC(h,op,payload={}){const {data,error}=await client.rpc('kpm_plan_management',{h,op,payload});if(error)throw Error(error.message);return data;}
async function renderSubscriptionPlans(preselected='',requestedPlan='',requestedPeriod=''){
 const panel=$('platform-plans'),root=$('plan-content'),seq=++planLoadSeq,version=accessVersion;
 const current=()=>workspaceMode==='super'&&!panel.hidden&&seq===planLoadSeq&&version===accessVersion&&!!idleRemaining();
 const status=planNode('p','', 'notice');markWorkspaceLoading(status);root.replaceChildren(status);
 try{
 const [data,upgrades,seats]=await Promise.all([planRPC(null,'list'),planUpgradeRPC(null,'list'),seatRequestRPC(null,'list').catch(()=>({pending_count:0,requests:[],unavailable:true}))]);if(!current())return;applyPlanNotification(Number(upgrades.pending_count||0)+Number(seats.pending_count||0));
 if(!Array.isArray(data.plans)||data.plans.length!==4||!Array.isArray(data.assignments))throw Error('Plan configuration unavailable');
 const plans=new Map(data.plans.map(x=>[x.plan_key,x])),assigned=new Map(data.assignments.map(x=>[x.hospital_id,x]));const licensesAvailable=!seats.unavailable&&data.plans.every(x=>Object.hasOwn(x,'included_users'));
 void renderSubscriptionUpiSettings(root,client,{isCurrent:current,confirm:kpmConfirm,refresh:()=>renderSubscriptionPlans(preselected),notify:notifyClinic});
 const requests=planNode('section',undefined,'panel plan-request-list');requests.append(planNode('h2','Subscription requests'),planNode('p',Number(upgrades.pending_count||0)+' pending client requests. Verify payment before assigning any upgrade.','muted'));root.append(requests);
 for(const request of upgrades.requests||[]){const card=planNode('article',undefined,'plan-request-row');card.append(planNode('strong',request.hospital+' · '+(request.from_plan===request.target_plan?'Renew '+planTitle(request.target_plan):planTitle(request.from_plan)+' → '+planTitle(request.target_plan))),planNode('p','Requested '+new Date(request.requested_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' · '+periodName(request.requested_period),'muted'));
  if(request.qr_managed){
   renderSubscriptionQuoteApproval(card,request,{isCurrent:current,confirm:kpmConfirm,approve:payload=>planUpgradeRPC(request.hospital_id,'approve_qr',payload),refresh:()=>renderSubscriptionPlans(preselected),notify:notifyClinic});
   if(request.quote?.ready!==true)card.append(planAction('Refresh payment quote',async()=>{if(!current())return;try{await planUpgradeRPC(request.hospital_id,'status');if(current())await renderSubscriptionPlans(preselected);}catch(e){if(current())notifyClinic(e.message,true);}}));
  }else card.append(planAction(request.from_plan===request.target_plan?'Review renewal':'Review upgrade',()=>{if(current()){hospital.value=request.hospital_id;updateHospital();select.value=request.target_plan;period.value=request.requested_period;updatePreview();assign.scrollIntoView?.({block:'start'});}},true));
  card.append(planAction('Dismiss request',async()=>{if(!current()||!await kpmConfirm(request.qr_managed?'Independently check the KPM receiving bank account and reconcile any actual payment. Dismiss this request for '+request.hospital+' only if no unreconciled payment remains?':'Dismiss this upgrade request for '+request.hospital+' without changing their subscription?',{title:'Dismiss request',button:'Dismiss'})||!current())return;try{await planUpgradeRPC(request.hospital_id,'dismiss',{id:request.id,no_payment_received:true});if(current())await renderSubscriptionPlans(preselected);}catch(e){if(current())notifyClinic(e.message,true);}}));requests.append(card);}
 if(!upgrades.requests?.length)requests.append(planNode('p','No pending upgrade or renewal requests.','muted'));
 if(licensesAvailable){const seatSection=planNode('section',undefined,'panel plan-request-list');seatSection.append(planNode('h2','Additional user license requests'));root.append(seatSection);if(!seats.requests?.length)seatSection.append(planNode('p','No pending license requests.','muted'));for(const req of seats.requests||[]){const card=planNode('article',undefined,'plan-request-row'),paid=planNode('input'),label=planNode('label',undefined,'plan-check');paid.type='checkbox';label.append(paid,planNode('span','I have independently verified payment for these additional licenses.'));card.append(planNode('strong',req.hospital+' · '+req.requested_seats+' additional users'),planNode('p',planMoney(req.unit_minor*req.requested_seats)+' additional per month'),label);const approve=planAction('Confirm payment & approve licenses',async()=>{if(!current()||!paid.checked)return;approve.disabled=true;try{if(!await kpmConfirm('Confirm payment and grant these additional licenses? Existing term dates stay unchanged.',{title:'Approve licenses',button:'Approve'}))return;await seatRequestRPC(req.hospital_id,'approve',{id:req.id,payment_confirmed:true});if(current())await renderSubscriptionPlans(preselected);}catch(e){if(current())notifyClinic(e.message,true);}finally{approve.disabled=!paid.checked;}},true);approve.disabled=true;paid.onchange=()=>{approve.disabled=!paid.checked};card.append(approve,planAction('Dismiss request',async()=>{if(!current()||!await kpmConfirm('Dismiss this additional license request?',{title:'Dismiss request',button:'Dismiss'}))return;try{await seatRequestRPC(req.hospital_id,'dismiss',{id:req.id});if(current())await renderSubscriptionPlans(preselected);}catch(e){if(current())notifyClinic(e.message,true);}}));seatSection.append(card);}}else root.append(planNode('p','User license and expiry enforcement setup is awaiting database approval. Existing plan assignment remains available.','notice'));
 const intro=planNode('p','Template edits apply to future assignments. Existing client prices and access stay unchanged until you explicitly assign or reapply a plan. No money is collected here.','muted');root.append(intro);
 const grid=planNode('div',undefined,'plan-grid');root.append(grid);
 for(const key of ['basic','premium','enterprise','custom']){
  const row=plans.get(key);if(!row)throw Error('Missing template '+key);
  const card=planNode('article',undefined,'plan-card');card.append(planNode('h3',planTitle(key)),planNode('p',planMoney(row.monthly_minor)+' / month','plan-price'),planNode('p',row.modules.length+' included modules · '+(key==='custom'?'Client-specific options available':'Editable template'),'muted'));
  const amount=planPrice(card,row.monthly_minor),modules=planChecks(card,row.modules);const seat=licensesAvailable?licenseFields(card,row,key==='custom'):null;
  const save=planAction('Save '+planTitle(key)+' template',async()=>{
   if(!current())return;save.disabled=true;
   try{const values={...validatePlanForm(amount,modules),...(seat?seat.values():{})};if(!await kpmConfirm('Save '+planTitle(key)+' at '+planMoney(values.monthly_minor)+' per month with '+values.modules.length+' modules? This updates the template only, not existing hospital assignments.',{title:'Update plan template',button:'Save template'})||!current())return;
    await planRPC(null,'save_template',{plan_key:key,expected_revision:row.revision,...values});if(current()){notifyClinic(planTitle(key)+' template saved.');await renderSubscriptionPlans(hospital.value);const feedback=$('plan-content').querySelector('[role=status]');if(feedback)feedback.textContent=planTitle(key)+' template saved.';}}
   catch(e){if(current()){status.textContent='Unable to save template: '+e.message;notifyClinic(status.textContent,true);}}finally{if(current())save.disabled=false;}
  },true);card.append(save);grid.append(card);
 }
 const profilePanel=planNode('section',undefined,'panel plan-assignment');profilePanel.append(planNode('h2','Workspace plan / specialty'),planNode('p','Choose the default module layout for a client. This does not change its commercial subscription, fees, licenses, data, approvals or assigned role permissions. Other included modules remain available.','muted'));root.append(profilePanel);
 const profileHospital=planNode('select'),profileChoice=planNode('select'),profileStatus=planNode('p','Select a client hospital.','notice'),profileHospitalLabel=planNode('label','Client hospital'),profileChoiceLabel=planNode('label','Specialty workspace');profileHospitalLabel.append(profileHospital);profileChoiceLabel.append(profileChoice);profilePanel.append(profileHospitalLabel,profileChoiceLabel,profileStatus);
 planOptions(profileHospital,superRows.map(h=>[h.id,h.name]),'Choose a client hospital');planOptions(profileChoice,[['standard','Standard hospital workspace'],['physiotherapy','Physiotherapy treatment workspace']]);profileChoice.disabled=true;let profileSeq=0,profileSaved='';
 const profileSave=planAction('Apply workspace profile',async()=>{const token=profileSeq,h=profileHospital.value,key=profileChoice.value;if(!current()||!h||!key||key===profileSaved)return;if(!await kpmConfirm('Apply '+(key==='physiotherapy'?'Physiotherapy':'Standard')+' workspace to this client? Only navigation/layout changes; commercial plan, licenses, expiry and clinical records stay unchanged.',{title:'Apply workspace profile',button:'Apply profile'})||!current()||token!==profileSeq)return;profileSave.disabled=true;profileHospital.disabled=profileChoice.disabled=true;try{const {data,error}=await client.rpc('kpm_hospital_workspace_profile',{h,op:'set',payload:{workspace_key:key,confirmed:true}});if(error||data?.workspace_key!==key)throw Error(error?.message||'Workspace change could not be verified.');if(current()&&token===profileSeq){profileSaved=key;profileStatus.textContent='Workspace profile applied. Client sees the new layout on next sign-in or refresh.';notifyClinic(profileStatus.textContent);}}catch(e){if(current()&&token===profileSeq)profileStatus.textContent='Unable to apply workspace profile: '+e.message;}finally{if(current()&&token===profileSeq){profileHospital.disabled=profileChoice.disabled=false;profileSave.disabled=profileChoice.value===profileSaved;}}},true);profileSave.disabled=true;profilePanel.append(profileSave);
 async function loadWorkspaceProfile(){const h=profileHospital.value,token=++profileSeq;profileSaved='';profileSave.disabled=true;profileChoice.disabled=true;if(!h){profileStatus.textContent='Choose a client hospital.';return;}profileStatus.textContent='Loading workspace profile…';try{const {data,error}=await client.rpc('kpm_hospital_workspace_profile',{h,op:'get',payload:{}});if(error||!['standard','physiotherapy'].includes(data?.workspace_key))throw Error('Workspace profile unavailable');if(current()&&token===profileSeq){profileSaved=data.workspace_key;profileChoice.value=profileSaved;profileChoice.disabled=false;profileStatus.textContent='Current profile: '+(profileSaved==='physiotherapy'?'Physiotherapy treatment':'Standard hospital')+'.';}}catch(e){if(current()&&token===profileSeq)profileStatus.textContent=e.message;}}
 profileHospital.onchange=()=>void loadWorkspaceProfile();profileChoice.onchange=()=>{profileSave.disabled=!profileSaved||profileChoice.value===profileSaved;};if(preselected&&superRows.some(x=>x.id===preselected)){profileHospital.value=preselected;void loadWorkspaceProfile();}
 profilePanel.append(planAction('Open hospital design library',()=>setWorkspaceTab('designs',{hospitalId:profileHospital.value||preselected||''})));
 const assign=planNode('section',undefined,'panel plan-assignment');assign.append(planNode('h2','Assign plan to client hospital'),planNode('p','The assignment takes effect for that client only. Review removed modules before confirming. Existing records, clinical approval and staff roles are retained.','muted'));root.append(assign);
 const hospitalLabel=planNode('label','Client hospital'),hospital=planNode('select');hospitalLabel.append(hospital);assign.append(hospitalLabel);planOptions(hospital,superRows.map(h=>[h.id,h.name]),'Choose a client hospital');
 const active=planNode('div',undefined,'notice'),selectLabel=planNode('label','Select plan'),select=planNode('select'),preview=planNode('div'),periodLabel=planNode('label','Billing period'),period=planNode('select'),termSummary=planNode('div',undefined,'notice'),paidLabel=planNode('label',undefined,'plan-check'),paid=planNode('input');paid.type='checkbox';paidLabel.append(paid,planNode('span','I have independently verified the subscription payment for this client and period (or approved the selected zero-charge amount).'));selectLabel.append(select);periodLabel.append(period);assign.append(active,selectLabel,periodLabel,preview,termSummary,paidLabel);
 planOptions(select,['basic','premium','enterprise','custom'].map(x=>[x,planTitle(x)]),'Choose a plan');planOptions(period,subscriptionPeriods);period.value='monthly';
 let customAmount,customModules,customLicense,additional;
 function assignmentLicense(row){if(!licensesAvailable)return {};const config=row.plan_key==='custom'&&customLicense?customLicense.values():{included_users:row.included_users??null,extra_user_minor:Number(row.extra_user_minor||0)};return {...config,additional_users:config.included_users===null?0:readLicenseCount(additional)};}
 function updateTerm(){paid.checked=false;const row=plans.get(select.value);if(!row){termSummary.textContent='Select a plan and billing period.';return;}let lic;try{lic=assignmentLicense(row);}catch(e){termSummary.textContent=e.message;return;}const amount=(row.plan_key==='custom'&&customAmount?Number(customAmount.value)*100:row.monthly_minor)+Number(lic.extra_user_minor||0)*Number(lic.additional_users||0);const today=subscriptionToday(),expiry=subscriptionExpiry(today,period.value);termSummary.replaceChildren(planNode('strong','Amount for this '+periodName(period.value).toLowerCase()+' term: '+planMoney(Math.round(amount)*periodMonths(period.value))),planNode('p','Starts '+subscriptionDate(today)+' · Expires '+subscriptionDate(expiry)+' (inclusive). This starts a new term on assignment. No automatic charge.'));}
 function updatePreview(){
  preview.replaceChildren();customAmount=null;customModules=null;customLicense=null;additional=null;const row=plans.get(select.value),previous=assigned.get(hospital.value);
  if(!row){updateTerm();return;}
  const custom=row.plan_key==='custom',existing=custom&&previous?.plan_key==='custom'?previous:row;
  preview.append(planNode('h3',planTitle(row.plan_key)+' — assignment preview'));
  if(custom){customAmount=planPrice(preview,existing.monthly_minor);customModules=planChecks(preview,existing.modules);preview.append(planNode('p','Adjust these checkboxes and the monthly base amount for this client only.','muted'));}
  else{preview.append(planNode('p',planMoney(row.monthly_minor)+' / month','plan-price'));planChecks(preview,row.modules,false);}
  if(licensesAvailable){if(custom)customLicense=licenseFields(preview,existing,true);else preview.append(planNode('p','Included staff users: '+licenseLabel(row.included_users)+(row.included_users==null?'':' · Additional: '+planMoney(row.extra_user_minor)+' / user / month')));if((custom?existing.included_users:row.included_users)!=null||custom)additional=licenseCount(preview,previous?.plan_key===row.plan_key?previous.additional_users||0:0);}
  updateTerm();
 }
 const directAddon=planNode('section',undefined,'plan-request-row');active.after(directAddon);
 const autoPaymentHost=planNode('div');directAddon.after(autoPaymentHost);let gatewaySelection=0;
 function renderGatewaySettings(){autoPaymentHost.replaceChildren();const h=hospital.value,token=++gatewaySelection;if(!h)return;const selected=()=>current()&&autoPaymentHost.isConnected&&hospital.value===h&&token===gatewaySelection;void mountGatewaySuperAdmin(autoPaymentHost,client,h,{isCurrent:selected,confirm:kpmConfirm,reload:()=>{if(selected())renderGatewaySettings();}});}
 function renderDirectAddon(){directAddon.replaceChildren();const h=hospital.value,old=assigned.get(h),target=superRows.find(x=>x.id===h);directAddon.hidden=!licensesAvailable||!old||!target||old.included_users==null;if(directAddon.hidden)return;
  directAddon.append(planNode('h3','Add one user license'),planNode('p',licenseDescription(old)));
  if(!old.expires_on||old.expires_on<subscriptionToday()){directAddon.append(planNode('p','Renew the subscription before adding a user.','notice'));return;}
  if(Number(old.additional_users)>=100000){directAddon.append(planNode('p','Additional user limit reached.','notice'));return;}
  if(seats.requests?.some(r=>r.hospital_id===h)){directAddon.append(planNode('p','Review the pending additional user request first.','notice'));return;}
  const label=planNode('label',undefined,'plan-check'),verified=planNode('input');verified.type='checkbox';label.append(verified,planNode('span','I have independently verified payment for one additional user.'));directAddon.append(planNode('p',planMoney(old.extra_user_minor)+' / additional user / month. Current subscription term dates remain unchanged.'),label);
  const add=planAction('Add one user (+1)',async()=>{if(!current()||!verified.checked||hospital.value!==h)return;add.disabled=true;verified.disabled=true;try{if(!await kpmConfirm('Confirm payment and add exactly one user license for '+target.name+' at '+planMoney(old.extra_user_minor)+' per month? The current term dates remain unchanged. No automatic charge.',{title:'Add one user license',button:'Add one'})||!current()||hospital.value!==h)return;await seatRequestRPC(h,'add_one',{expected_revision:old.revision,payment_confirmed:true});if(current()){notifyClinic('One user license added for '+target.name+'.');await renderSubscriptionPlans(h);}}catch(e){if(current())notifyClinic(e.message,true);}finally{verified.disabled=false;verified.checked=false;add.disabled=true;}},true);add.disabled=true;verified.onchange=()=>{add.disabled=!verified.checked};directAddon.append(add);
 }
 function updateHospital(){const previous=assigned.get(hospital.value);active.textContent=previous?'Current assignment: '+planTitle(previous.plan_key)+' · '+periodName(previous.billing_period||'monthly')+' · '+planMoney(licenseRecurring(previous)*periodMonths(previous.billing_period))+' per term · Expires '+subscriptionDate(previous.expires_on)+' · '+previous.modules.length+' enabled modules.'+(licensesAvailable?' '+licenseDescription(previous):''):'No subscription assignment — existing access remains unchanged.';select.value=previous?.plan_key||'';period.value=previous?.billing_period||'monthly';updatePreview();renderDirectAddon();renderGatewaySettings();}
 hospital.onchange=updateHospital;select.onchange=updatePreview;period.onchange=updateTerm;preview.addEventListener('input',updateTerm);preview.addEventListener('change',updateTerm);
 if(superRows.some(x=>x.id===preselected))hospital.value=preselected;else if(superRows.length===1)hospital.value=superRows[0].id;
 updateHospital();if(plans.has(requestedPlan)){select.value=requestedPlan;period.value=subscriptionPeriods.some(x=>x[0]===requestedPeriod)?requestedPeriod:'monthly';updatePreview();}
 const saveAssignment=planAction('Confirm and assign plan',async()=>{
  if(!current())return;const h=hospital.value,target=superRows.find(x=>x.id===h),row=plans.get(select.value),old=assigned.get(h);if(!target||!row){status.textContent='Choose the client hospital and plan first.';return;}
  if((upgrades.requests||[]).some(r=>r.hospital_id===h&&r.qr_managed)){status.textContent='This client has a QR payment request. Review and approve the exact payment above, or reconcile and dismiss the request first.';notifyClinic(status.textContent,true);return;}
  if(!paid.checked){status.textContent='Verify payment for the selected plan and period before enabling.';notifyClinic(status.textContent,true);return;}
  saveAssignment.disabled=true;hospital.disabled=select.disabled=period.disabled=paid.disabled=true;
  try{const billingPeriod=period.value,values={...(row.plan_key==='custom'?validatePlanForm(customAmount,customModules):{modules:row.modules,monthly_minor:row.monthly_minor}),...assignmentLicense(row)};
   const removed=(old?.modules||planFeatures.map(x=>x[0])).filter(x=>!values.modules.includes(x)).map(x=>planFeatures.find(f=>f[0]===x)?.[1]||x);
   const message='Confirm verified payment and enable '+planTitle(row.plan_key)+' for '+target.name+' for a '+periodName(billingPeriod).toLowerCase()+' term at '+planMoney(licenseRecurring(values)*periodMonths(billingPeriod))+' with '+values.modules.length+' modules, starting today?'+(removed.length?' This removes staff access to: '+removed.join(', ')+'. Existing records are retained; ensure active work is handled before changing access.':'')+' No payment will be charged.';
   if(!await kpmConfirm(message,{title:'Confirm client subscription plan',button:'Assign plan'})||!current())return;
   await planRPC(h,'assign',{plan_key:row.plan_key,template_revision:row.revision,expected_revision:old?.revision||0,billing_period:billingPeriod,payment_confirmed:true,...values});if(current()){void refreshPlanNotifications();notifyClinic(planTitle(row.plan_key)+' assigned to '+target.name+'.');await renderSubscriptionPlans(h);const feedback=$('plan-content').querySelector('[role=status]');if(feedback)feedback.textContent=planTitle(row.plan_key)+' assigned to '+target.name+'. Staff must refresh to see the updated navigation.';}
  }catch(e){if(current()){status.textContent='Unable to assign plan: '+e.message;notifyClinic(status.textContent,true);}}finally{if(current()){saveAssignment.disabled=false;hospital.disabled=select.disabled=period.disabled=paid.disabled=false;}}
 },true);assign.append(saveAssignment);
 status.textContent='Four plans loaded. Select a client to assign or change access.';
 }catch(e){if(current())status.textContent='Unable to load subscription plans: '+e.message;}
}

// Subscription term uses calendar dates in IST. The database is authoritative.
const subscriptionPeriods=[['monthly','Monthly'],['quarterly','Quarterly'],['half-yearly','Half-yearly'],['yearly','Yearly']];
function periodName(period){return subscriptionPeriods.find(x=>x[0]===period)?.[1]||'Monthly';}
function periodMonths(period){return ({monthly:1,quarterly:3,'half-yearly':6,yearly:12})[period]||1;}
function subscriptionToday(){const p=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const v=k=>p.find(x=>x.type===k).value;return v('year')+'-'+v('month')+'-'+v('day');}
function subscriptionExpiry(start,period){
 const [y,m,d]=start.split('-').map(Number),month=m-1+periodMonths(period),last=new Date(Date.UTC(y,month+1,0)).getUTCDate(),next=new Date(Date.UTC(y,month,Math.min(d,last)));next.setUTCDate(next.getUTCDate()-1);return next.toISOString().slice(0,10);
}
function subscriptionDate(date){return /^\d{4}-\d{2}-\d{2}$/.test(String(date||''))?new Date(date+'T00:00:00Z').toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric',timeZone:'Asia/Kolkata'}):'Not set';}
async function planUpgradeRPC(h,op,payload={}){const {data,error}=await client.rpc('kpm_plan_upgrade',{h,op,payload});if(error)throw Error(error.message);return data;}
async function seatRequestRPC(h,op,payload={}){const {data,error}=await client.rpc('kpm_seat_request',{h,op,payload});if(error)throw Error(error.message);return data;}
function applyPlanNotification(count){if(workspaceMode!=='super')return;const n=Number(count)||0,badge=$('plan-upgrade-badge'),banner=$('plan-upgrade-banner');badge.hidden=n===0;badge.textContent=String(n);banner.hidden=n===0;$('plan-upgrade-banner-text').textContent=n+' pending subscription '+(n===1?'request':'requests');}
async function refreshPlanNotifications(){
 const seq=++planNotificationSeq,version=accessVersion;
 if(workspaceMode!=='super'||!idleRemaining())return;
 try{const [r,s]=await Promise.all([planUpgradeRPC(null,'list'),seatRequestRPC(null,'list').catch(()=>({pending_count:0}))]);if(seq===planNotificationSeq&&version===accessVersion&&workspaceMode==='super')applyPlanNotification(Number(r.pending_count||0)+Number(s.pending_count||0));}catch{if(seq===planNotificationSeq&&version===accessVersion&&workspaceMode==='super'){$('plan-upgrade-badge').hidden=true;}}
}
async function renderHospitalSubscription(preferred=''){
 const panel=$('hospital-subscription-panel'),root=$('hospital-subscription-content'),token=++subscriptionSeq,version=accessVersion;
 const valid=()=>workspaceMode==='hospital'&&!panel.hidden&&token===subscriptionSeq&&version===accessVersion&&!!idleRemaining();
 const hospitals=[...new Map(verifiedClinicalItems.filter(x=>x.role==='hospital_admin'&&x.approved).map(x=>[x.id,x])).values()];
 root.replaceChildren();const status=planNode('p','', 'notice');markWorkspaceLoading(status);root.append(status);
 if(!hospitals.length){status.textContent='No approved hospital administrator membership.';return;}
 const label=planNode('label','Hospital workspace'),select=planNode('select'),details=planNode('div',undefined,'plan-term-details');label.append(select);root.append(label,details);
 planOptions(select,hospitals.map(x=>[x.id,x.name]));select.value=hospitals.some(x=>x.id===preferred)?preferred:hospitals[0].id;
 select.onchange=()=>{const h=select.value;if(!$('hospital-branding-panel').hidden&&[...brandSelect.options].some(o=>o.value===h)&&brandSelect.value!==h){brandSelect.value=h;void refreshBranding();}else{const seq=++workspaceThemeSeq;void applyWorkspaceThemeFor(authorizedThemeHospitals(verifiedClinicalItems).includes(h)?h:'',seq);}void renderHospitalSubscription(h);};
 const h=select.value;
 try{const {data,error}=await client.rpc('kpm_plan_access',{h});if(error)throw Error(error.message);if(!valid())return;
 if(!data?.plan_key){status.textContent='No subscription plan has been assigned by KPM Super Admin. Existing access remains unchanged.';details.append(planNode('p','Contact KPM Super Admin to choose and activate a plan.'));return;}
 const expired=data.term_status==='expired',licenseReady=data.license_version===1||Object.hasOwn(data,'included_users');status.textContent=expired?(licenseReady?'Subscription expired. Hospital features are locked; request renewal below.':'Subscription period expired. Contact KPM Super Admin to renew.'): 'Your assigned subscription is active.';
 const grid=planNode('div',undefined,'plan-term-grid');for(const [name,value] of [['Assigned plan',planTitle(data.plan_key)],['Billing period',periodName(data.billing_period)],['Start date',subscriptionDate(data.starts_on)],['Expiry date (inclusive)',subscriptionDate(data.expires_on)],['Next renewal date',subscriptionDate(data.renewal_on)],['Recurring amount per term',planMoney(data.term_amount_minor)],...(licenseReady?[['Licensed staff users',licenseDescription(data)],['Additional user / month',data.included_users==null?'Not applicable':planMoney(data.extra_user_minor)]]:[]),['Payment verification',data.payment_confirmed?'Confirmed by Super Admin':'Not recorded (existing assignment)']]){const card=planNode('div');card.append(planNode('span',name,'muted'),planNode('strong',value));grid.append(card);}details.append(grid);if(!expired)planChecks(details,data.modules||[],false);void renderSubscriptionBilling(details,client,h,{isCurrent:valid,expectedRevision:data.revision});
 if(licenseReady&&data.included_users!=null&&!expired){const pending=await seatRequestRPC(h,'status');if(!valid())return;const card=planNode('section',undefined,'plan-request-row');card.append(planNode('h3','Additional user licenses'),planNode('p',licenseDescription(data)+' · '+planMoney(data.extra_user_minor)+' per additional user/month'));if(pending?.id){card.append(planNode('p',pending.requested_seats+' additional licenses requested. Awaiting payment confirmation.','notice'));}else{const label=planNode('label','Additional users required'),qty=planNode('select'),estimate=planNode('p',undefined,'notice');planOptions(qty,Array.from({length:100},(_,i)=>[String(i+1),String(i+1)]));label.append(qty);const calc=()=>estimate.textContent='Additional monthly charge: '+planMoney(Number(qty.value)*data.extra_user_minor);qty.onchange=calc;calc();const ask=planAction('Request additional licenses',async()=>{if(!valid())return;ask.disabled=true;try{const n=Number(qty.value);if(!await kpmConfirm('Request '+n+' additional licenses? Super Admin must verify payment before access increases.',{title:'Request user licenses',button:'Request'}))return;await seatRequestRPC(h,'request',{requested_seats:n,expected_revision:data.revision});if(valid())await renderHospitalSubscription(h);}catch(e){if(valid())notifyClinic(e.message,true);}finally{ask.disabled=false;}},true);card.append(label,estimate,ask);}details.append(card);}
 let paymentRequest=null;
 if(data.pending_upgrade){try{paymentRequest=await planUpgradeRPC(h,'status');if(!valid())return;}catch(e){if(!valid())return;details.append(planNode('p','Payment quote unavailable. Do not pay until the quote can be verified.','notice'));}}
 if(paymentRequest)renderSubscriptionQuote(details,paymentRequest);
 if(licenseReady&&expired){const renewal=planNode('section',undefined,'plan-request-row');renewal.append(planNode('h3','Subscription renewal required'));const ask=planAction(data.pending_upgrade?'Request pending':'Request renewal',async()=>{if(!valid()||data.pending_upgrade)return;ask.disabled=true;try{await planUpgradeRPC(h,'renew',{expected_revision:data.revision});if(valid())await renderHospitalSubscription(h);}catch(e){if(valid())notifyClinic(e.message,true);}finally{ask.disabled=!!data.pending_upgrade;}},true);ask.disabled=!!data.pending_upgrade||!data.can_request_upgrade;renewal.append(ask);details.append(renewal);return;}
 const suggestion=data.suggested_upgrade,request=data.pending_upgrade;const upgrade=planNode('section',undefined,'plan-request-row');
 if(suggestion){upgrade.append(planNode('h3',data.plan_key==='custom'?'Request a Custom plan change':'Upgrade to '+planTitle(suggestion.plan_key)),planNode('p','Suggested monthly starting price: '+planMoney(suggestion.monthly_minor)+'. The exact full-term quote and KPM UPI QR appear after request. The plan stays unchanged until Super Admin verifies actual payment.','muted'));
  if(request)upgrade.append(planNode('p','Pending request: '+planTitle(request.target_plan)+' · '+new Date(request.requested_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+'. KPM Super Admin has been notified.','notice'));
  const button=planAction(request?'Upgrade request pending':data.plan_key==='custom'?'Request plan change':'Request upgrade to '+planTitle(suggestion.plan_key),async()=>{
   if(!valid()||request||!data.can_request_upgrade)return;button.disabled=true;status.textContent='Sending in-portal upgrade request…';
   try{const res=await planUpgradeRPC(h,'request',{expected_revision:data.revision});if(!valid())return;notifyClinic('Upgrade request sent to KPM Super Admin.');await renderHospitalSubscription(h);if(workspaceMode==='hospital'&&!panel.hidden)await kpmConfirm('Your request for '+planTitle(res.target_plan)+' is pending with KPM Super Admin. Review the subscription payment QR and exact amount on this page. If the receiving account is unavailable, do not pay yet. Your existing plan remains unchanged until Super Admin verifies receipt.',{title:'Upgrade request sent',button:'OK'});}
   catch(e){if(valid()){status.textContent='Unable to send upgrade request: '+e.message;notifyClinic(status.textContent,true);button.disabled=false;}}
  },true);button.disabled=!!request||!data.can_request_upgrade;upgrade.append(button);}
 details.append(upgrade);
 }catch(e){if(valid())status.textContent='Unable to verify subscription details: '+e.message;}
}
