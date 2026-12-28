import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.49.4';
// Same public production Auth client/session as the existing Admin Portal.
// This page never accepts passwords, secrets, URL credentials or real case IDs in source.
const publicKey='sb_publishable_fyXsOSIl3es7pfmqFlx_6A_BqTFF6e2';
const baseURL='https://whkiqnytlecomiucyyeg.supabase.co';
const client=createClient(baseURL,publicKey,{auth:{persistSession:true,autoRefreshToken:true,storageKey:'kpm-production-auth-v2',detectSessionInUrl:false}});
const $=id=>document.getElementById('continuity-'+id);
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IDLE_MS=24*60*60*1000;
const checks=['same-person','credentials','role','assignments','retire'];
let operator=null,review=null,generation=0,previewing=false,executing=false,executionAttempted=false,lastActivityWrite=0;
function sessionId(session){const value=session?.access_token?.split('.')[1];if(!value)throw Error('Session unavailable');const padded=value.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(value.length/4)*4,'=');const id=JSON.parse(atob(padded)).session_id;if(typeof id!=='string'||!id)throw Error('Session unavailable');return id;}
function idleValid(id){try{const n=Number(localStorage.getItem('kpm-idle-v2:'+id));return Number.isFinite(n)&&n>0&&n<=Date.now()+60000&&Date.now()-n<IDLE_MS;}catch{return false;}}
function status(message){$('status').textContent=message;}
function facts(root,entries){root.replaceChildren();for(const [label,value] of entries){const card=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=String(value??'—');card.append(dt,dd);root.append(card);}}
function clearEvidence(){for(const key of checks)$(key).checked=false;$('identity-evidence').value='';$('credential-evidence').value='';$('execute-button').disabled=true;}
function invalidateReview(){generation++;review=null;$('review-panel').hidden=true;$('preview-facts').replaceChildren();clearEvidence();if($('confirm').open)$('confirm').close();}
function lock(message){operator=null;invalidateReview();for(const key of ['hospital','source','target','appointment'])$(key).value='';setCaseDisabled(true);$('input-panel').hidden=true;$('result-panel').hidden=true;$('result-facts').replaceChildren();$('locked').hidden=false;document.body.classList.remove('kpm-loading');status(message);}
function setCaseDisabled(on){for(const name of ['hospital','source','target','appointment','preview-button'])$(name).disabled=on;}
function readIds(values){const ids=Object.fromEntries(Object.entries(values).map(([key,value])=>[key,String(value||'').trim().toLowerCase()]));if(!['h','source_id','target_id','appointment_id'].every(k=>UUID.test(ids[k]||''))||ids.source_id===ids.target_id)throw Error('Enter four valid case identifiers and select two distinct accounts.');return ids;}
function caseIds(){return readIds({h:$('hospital').value,source_id:$('source').value,target_id:$('target').value,appointment_id:$('appointment').value});}
function sameIds(a,b){return ['h','source_id','target_id','appointment_id'].every(k=>a?.[k]===b?.[k]);}
function validPreview(data,ids){return data&&data.eligible===true&&String(data.appointment_id).toLowerCase()===ids.appointment_id&&typeof data.source_display_name==='string'&&!!data.source_display_name.trim()&&typeof data.source_username_or_email==='string'&&!!data.source_username_or_email.trim()&&typeof data.target_username_or_email==='string'&&!!data.target_username_or_email.trim()&&Number.isSafeInteger(data.assignment_count)&&data.assignment_count>=0&&Number.isSafeInteger(data.licensed_users)&&data.licensed_users>=1&&typeof data.assignment_fingerprint==='string'&&data.assignment_fingerprint.length>0&&data.assignment_fingerprint.length<=1024&&data.qualification_required==='BPT'&&data.designation_required==='Physiotherapist'&&typeof data.scheduled_at==='string'&&data.scheduled_at.length>0&&Number.isFinite(new Date(data.scheduled_at).getTime());}
function validEvidence(value){return typeof value==='string'&&value.trim().length>=10&&value.trim().length<=240&&!/[\x00-\x1f\x7f]/.test(value);}
function payloadForReview(preview,attestations,identityReference,credentialReference){
 if(!checks.every(k=>attestations[k]===true)||!validEvidence(identityReference)||!validEvidence(credentialReference))throw Error('Complete every independent check and enter both actual evidence references.');
 return {same_person_verified:true,credentials_verified:true,existing_clinical_role_authorized:true,continue_all_active_assignments:true,retire_source_confirmed:true,qualification:'BPT',designation_key:'physiotherapist',identity_reference:identityReference.trim(),evidence_reference:credentialReference.trim(),expected_assignment_count:preview.assignment_count,expected_assignment_fingerprint:preview.assignment_fingerprint,expected_licensed_users:preview.licensed_users};
}
function currentPayload(){if(!review||!sameIds(caseIds(),review.ids))throw Error('Preview the exact case again.');const attestations=Object.fromEntries(checks.map(k=>[k,$(k).checked]));return payloadForReview(review.data,attestations,$('identity-evidence').value,$('credential-evidence').value);}
function validResult(data,ids,preview){return data?.applied===true&&data.case_id!=null&&typeof data.case_id!=='object'&&String(data.case_id).length>0&&String(data.appointment_id).toLowerCase()===ids.appointment_id&&String(data.canonical_user_id).toLowerCase()===ids.target_id&&String(data.retired_user_id).toLowerCase()===ids.source_id&&Number.isSafeInteger(data.assignments_continued)&&data.assignments_continued===preview.assignment_count&&Number.isSafeInteger(data.licensed_users)&&data.licensed_users>=0;}
async function verifyOperator(expected=null){
 const {data:s,error:se}=await client.auth.getSession();if(se||!s?.session)throw Error('Sign in through Admin Portal.');const id=sessionId(s.session);
 if(!idleValid(id))throw Error('Your session has expired. Sign in through Admin Portal.');
 const [{data:u,error:ue},{data:a,error:ae},response]=await Promise.all([
  client.auth.getUser(),client.auth.mfa.getAuthenticatorAssuranceLevel(),
  fetch(baseURL+'/functions/v1/account-overview',{method:'POST',headers:{Authorization:'Bearer '+s.session.access_token,apikey:publicKey,'Content-Type':'application/json'},body:'{}',cache:'no-store'})
 ]);
 if(ue||ae||!u?.user?.id||u.user.id!==s.session.user.id||!u.user.email_confirmed_at||u.user.is_anonymous||!a||!response.ok)throw Error('Unable to confirm operator access.');
 if(a.nextLevel==='aal2'&&a.currentLevel!=='aal2')throw Error('Complete the required authenticator step in Admin Portal.');
 const overview=await response.json();if(overview?.mode!=='super')throw Error('This case review is restricted to authorized KPM platform operators.');
 const {data:latest,error:le}=await client.auth.getSession();if(le||!latest?.session||latest.session.user.id!==u.user.id||sessionId(latest.session)!==id||!idleValid(id))throw Error('Session changed. Reopen this page after signing in.');
 if(expected&&(expected.userId!==u.user.id||expected.sessionId!==id))throw Error('Session changed. Sign in again.');
 return {userId:u.user.id,sessionId:id};
}
async function bootstrap(){try{const initial=++generation,verified=await verifyOperator();if(initial!==generation)return;operator=verified;$('locked').hidden=true;$('input-panel').hidden=false;document.body.classList.remove('kpm-loading');status('Operator session verified. Preview the exact authorized case.');}catch(e){lock(e.message||'Operator access unavailable.');}}
function noteActivity(event){if(!operator||!event.isTrusted||document.hidden)return;if(!idleValid(operator.sessionId)){lock('Your session has expired. Sign in through Admin Portal.');return;}if(Date.now()-lastActivityWrite>=30000){try{localStorage.setItem('kpm-idle-v2:'+operator.sessionId,String(Date.now()));lastActivityWrite=Date.now();}catch{lock('Session verification unavailable.');}}}
for(const name of ['pointerdown','keydown','scroll','touchstart'])window.addEventListener(name,noteActivity,{passive:true,capture:true});
setInterval(()=>{if(operator&&!idleValid(operator.sessionId))lock('Your session has expired. Sign in through Admin Portal.');},30000);
window.addEventListener('storage',()=>{if(operator&&!idleValid(operator.sessionId))lock('Your session has expired. Sign in through Admin Portal.');});
client.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'){lock('Your session ended. Sign in through Admin Portal.');return;}if(operator&&session){try{if(session.user.id!==operator.userId||sessionId(session)!==operator.sessionId)lock('Account changed. Reopen the case with an authorized operator.');}catch{lock('Session verification unavailable.');}}});
for(const key of ['hospital','source','target','appointment'])$(key).addEventListener('input',()=>{if(!executing&&!executionAttempted){invalidateReview();status('Preview the exact identifiers before verification.');}});
$('preview-form').addEventListener('submit',async event=>{
 event.preventDefault();if(!operator||previewing||executing||executionAttempted||!event.currentTarget.reportValidity())return;
 let ids;try{ids=caseIds();}catch(e){status(e.message);return;}
 invalidateReview();const request=++generation,expected=operator;previewing=true;setCaseDisabled(true);status('Checking the exact case…');
 try{
  await verifyOperator(expected);if(request!==generation||!operator)return;
  const {data,error}=await client.rpc('kpm_identity_continuity_review',{...ids,op:'preview',payload:{}});
  if(request!==generation||!operator)return;
  if(error||!validPreview(data,ids))throw Error('The exact case could not be verified or is not eligible. No account changes were made.');
  review={ids,data};facts($('preview-facts'),[
   ['Source display name',data.source_display_name],['Source login (to retire)',data.source_username_or_email],['Canonical login (to retain)',data.target_username_or_email],['Appointment reference',data.appointment_id],
   ['Scheduled time (IST)',new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(data.scheduled_at))+' IST'],
   ['Active assignments to continue',data.assignment_count],['Licensed users before execution',data.licensed_users],['Required independently verified qualification',data.qualification_required+' · '+data.designation_required]
  ]);$('review-panel').hidden=false;status('Preview verified. No account changes have been made. Review and independently verify the case.');
 }catch(e){if(request===generation&&operator)status(e.message||'Preview unavailable. No account changes were made.');}
 finally{previewing=false;if(operator&&!executionAttempted)setCaseDisabled(false);}
});
function updateExecute(){try{currentPayload();$('execute-button').disabled=!!(executing||executionAttempted||!operator);}catch{$('execute-button').disabled=true;}}
$('execute-form').addEventListener('input',updateExecute);
$('execute-form').addEventListener('submit',event=>{
 event.preventDefault();if(!operator||!review||executing||executionAttempted||!event.currentTarget.reportValidity())return;
 try{currentPayload();$('confirm-summary').textContent='Retire access for '+review.data.source_username_or_email+' and continue '+review.data.assignment_count+' active assignment(s) under '+review.data.target_username_or_email+'. Current licensed users: '+review.data.licensed_users+'.';$('confirm').showModal();$('cancel').focus();}
 catch(e){status(e.message||'Final confirmation unavailable.');}
});
$('cancel').addEventListener('click',()=>$('confirm').close());
$('confirm').addEventListener('cancel',event=>{event.preventDefault();$('confirm').close();});
$('apply').addEventListener('click',async()=>{
 if(!operator||!review||executing||executionAttempted)return;
 let payload,snapshot=review;try{payload=currentPayload();}catch(e){status(e.message);$('confirm').close();return;}
 executing=true;executionAttempted=true;setCaseDisabled(true);$('execute-button').disabled=true;$('apply').disabled=true;$('cancel').disabled=true;$('confirm').close();
 for(const key of [...checks,'identity-evidence','credential-evidence'])$(key).disabled=true;
 const expected=operator,request=++generation;status('Applying the independently verified continuity case…');
 try{
  await verifyOperator(expected);if(request!==generation||!operator)throw Error('Operator session changed before submission.');
  const {data,error}=await client.rpc('kpm_identity_continuity_review',{...snapshot.ids,op:'execute',payload});
  if(request!==generation||!operator)return;
  if(error||!validResult(data,snapshot.ids,snapshot.data))throw Error('The execution outcome could not be confirmed. Check the authorized case audit before attempting anything again.');
  invalidateReview();$('result-panel').hidden=false;facts($('result-facts'),[
   ['Case reference',data.case_id],['Appointment reference',data.appointment_id],['Canonical user ID',data.canonical_user_id],['Retired source user ID',data.retired_user_id],['Assignments continued',data.assignments_continued],['Licensed users after execution',data.licensed_users]
  ]);status('Identity continuity case applied and confirmed by the server.');
 }catch(e){if(request===generation&&operator){invalidateReview();status(e.message||'Execution could not be confirmed. Check the authorized audit before any retry.');}}
 finally{executing=false;clearEvidence();payload=null;}
});
void bootstrap();
