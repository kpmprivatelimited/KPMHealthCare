// Client offboarding is a reviewed Super Admin workflow, not a browser-side data purge.
const STATES={none:'No offboarding case',preparing:'Preparing exit',suspended:'Suspended · frozen',purge_requested:'Deletion requested · operator review',database_erased:'Database erased · identity and backup review',completed:'Offboarding completed',cancelled:'Cancelled'};
export const clientOffboardingStateLabel=state=>STATES[state]||'Unverified case state';
export function permanentDeletionEligible(c,today=new Date(Date.now()+330*60000).toISOString().slice(0,10)){
 return c?.state==='suspended'&&c.retention_hold===false&&typeof c.retain_until==='string'&&c.retain_until<=today&&c.preliminary_export_recorded===true&&c.final_export_recorded===true&&c.retention_review_recorded===true&&c.backup_review_recorded===true;
}
export function createClientOffboarding({host,client,allowed,confirm,onChanged}){
 const doc=host.ownerDocument;
 const n=(tag,txt,cls)=>{const x=doc.createElement(tag);if(txt!==undefined)x.textContent=txt;if(cls)x.className=cls;return x;};
 let generation=0;
 function hide(){generation++;host.hidden=true;host.replaceChildren();}
 async function show(hospitals,selectedHospitalId=''){
  hide();const token=generation;
  const current=()=>token===generation&&allowed()&&!host.hidden;
  host.hidden=false;if(!current()){hide();return;}
  const h2=n('h2','Client offboarding'),intro=n('p','Super Admin only. Confirm a client’s written exit request, arrange a secure export, freeze their hospital, review retention, then request permanent deletion. No hospital or account is deleted just by opening this page.','muted');
  const note=n('p','Shared sign-ins and other clients’ data are never deleted as part of a hospital request. Do not enter patient names, clinical data, passwords, backup keys, or file contents in reference fields.','notice');
  const picker=n('select');picker.className='field';
  const label=n('label','Select client hospital');label.append(picker);
  const opt=n('option','Choose an existing hospital');opt.value='';picker.append(opt);
  const map=new Map(hospitals.filter(h=>typeof h.id==='string'&&h.id&&typeof h.name==='string').map(h=>[h.id,h]));
  for(const h of map.values()){const o=n('option',h.name);o.value=h.id;picker.append(o);}
  const status=n('p','Choose a hospital to begin.','notice');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const body=n('div'),history=n('div');
  host.append(h2,intro,note,label,status,body,history);
  let requestGeneration=0,busy=false;
  const scope=(rid,h)=>current()&&rid===requestGeneration&&picker.value===h;
  async function rpc(h,op,payload={}){
   if(!current())throw Error('Offboarding unavailable');
   const {data,error}=await client.rpc('kpm_client_offboarding',{h,op,payload});
   if(error||!data||typeof data!=='object')throw Error(error?.message||'Could not verify the operation.');
   return data;
  }
  async function loadHistory(){
   try{const data=await rpc(null,'list');if(!current()||!Array.isArray(data.cases))return;history.replaceChildren(n('h3','Offboarding case history'));
    const table=n('table'),thead=n('thead'),header=n('tr');for(const title of ['Hospital code','Case status','Last confirmed step'])header.append(n('th',title));thead.append(header);table.append(thead);const tb=n('tbody');
    for(const c of data.cases){const tr=n('tr');for(const value of [c.hospital_code,clientOffboardingStateLabel(c.state),c.completed_at||c.db_erased_at||c.suspended_at||'Case opened'])tr.append(n('td',String(value??'—')));tb.append(tr);}table.append(tb);const wrap=n('div',undefined,'table-wrap');wrap.append(table);history.append(wrap);if(!data.cases.length)history.append(n('p','No offboarding cases recorded.','muted'));
   }catch{if(current())history.replaceChildren(n('p','Case history could not be verified. Refresh to try again.','notice'));}
  }
  const field=(parent,name,{type='text',placeholder='',max=160}={})=>{const l=n('label',name),x=n('input');x.type=type;x.required=true;if(type==='text'){x.maxLength=max;x.autocomplete='off';x.placeholder=placeholder;}l.append(x);parent.append(l);return x;};
  const check=(parent,name,checked=false)=>{const x=n('input');x.type='checkbox';x.checked=checked;const l=n('label',undefined,'plan-check');l.append(x,n('span',name));parent.append(l);return x;};
  function render(c,h,rid){
   if(!scope(rid,h))return;
   body.replaceChildren();
   status.textContent=clientOffboardingStateLabel(c.state);
   const selected=map.get(h);
   if(!selected||c.hospital_id!==h||!Number.isInteger(c.revision)||typeof c.hospital_code!=='string'||!Object.hasOwn(STATES,c.state)){status.textContent='Case scope could not be verified. No changes permitted.';return;}
   body.append(n('h3',selected.name+' · '+clientOffboardingStateLabel(c.state)));
   const receipt=n('p',undefined,'muted');
   if(c.case_id)receipt.textContent='Case: '+c.case_id+' · revision '+c.revision;
   body.append(receipt);
   function section(title,desc){
    const s=n('section',undefined,'panel');s.append(n('h3',title),n('p',desc,'muted'));body.append(s);return s;
   }
   function action(parent,title,operation,values,description,{danger=false,enabled=true}={}){
    const code=field(parent,'Type hospital code to confirm',{placeholder:c.hospital_code,max:30});
    const b=n('button',title,danger?'danger':'primary');b.type='button';b.disabled=!enabled;parent.append(b);
    b.onclick=async()=>{
     if(!scope(rid,h)||busy||b.disabled)return;
     if(code.value.trim()!==c.hospital_code){status.textContent='Type the exact selected hospital code: '+c.hospital_code;return;}
     let payload;try{payload=values();}catch(e){status.textContent=e.message;return;}
     busy=true;b.disabled=true;picker.disabled=true;
     try{
      if(!await confirm(selected.name+': '+description,{title,button:title,danger})||!scope(rid,h))return;
      status.textContent='Saving and verifying…';
      const saved=await rpc(h,operation,{...payload,confirmed:true,hospital_code:code.value.trim(),expected_revision:c.revision});
      if(!scope(rid,h))return;
      if(saved.hospital_id!==h||!Number.isInteger(saved.revision)||saved.revision<=c.revision)throw Error('Could not verify the saved revision. Refresh before retrying.');
      onChanged?.(h,saved);
      render(saved,h,rid);void loadHistory();
     }catch(e){if(scope(rid,h))status.textContent='Not confirmed: '+String(e.message||'Refresh and try again.').slice(0,300);}
     finally{busy=false;if(scope(rid,h)){picker.disabled=false;if(b.isConnected)b.disabled=!enabled;}}
    };
   }
   function getRef(x){const v=x.value.trim();if(v.length<3||v.length>160)throw Error('Enter a valid non-sensitive written evidence reference (3–160 characters).');return v;}
   if(c.state==='none'||c.state==='cancelled'){
    const s=section('1 · Record client exit authorization','Confirm the hospital’s authorized representative has requested closure in writing. This records a workflow case only; access and records remain unchanged.');
    const ref=field(s,'Client authorization reference');
    action(s,'Start offboarding','start',()=>({authorization_reference:getRef(ref)}),'Start the documented exit process. Hospital access and records will remain unchanged.');
    return;
   }
   const progress=section('Exit readiness','Reference-only checklist. Keep the signed evidence and encrypted export in the authorized secure records, not this form.');
   const list=n('ul');for(const [name,ok] of [['Verified client exit authorization',c.authorization_recorded],['Preliminary encrypted export / backup handoff',c.preliminary_export_recorded],['Final frozen-state export handed to authorized client',c.final_export_recorded],['Retention review recorded',c.retention_review_recorded],['Backup disposition review recorded',c.backup_review_recorded]])list.append(n('li',(ok?'✓ ':'Not recorded · ')+name));progress.append(list);
   if(c.state==='preparing'){
    const s=section('2 · Preliminary export or backup','Arrange a hospital-scoped secure export with the authorized client; confirm the delivery/backup reference. This portal does not expose clinical exports to Super Admin.');
    const ref=field(s,'Preliminary export / encrypted backup reference');
    action(s,'Record export handoff','record_preliminary_export',()=>({export_reference:getRef(ref)}),'Record the evidence reference; this does not export or delete anything.');
    const freeze=section('3 · Suspend hospital','Freeze the selected hospital’s operational records while completing the exit. Shared sign-ins and other hospitals remain unaffected.');
    action(freeze,'Suspend hospital','suspend',()=>({}),'Suspend this hospital and prevent operational edits. No patient records will be deleted.',{danger:true,enabled:c.preliminary_export_recorded===true});
   }
   if(c.state==='suspended'){
    const s=section('4 · Final export, retention and backups','Confirm delivery of the final frozen snapshot. Check mandatory clinical, privacy, billing and litigation retention with the authorized responsible person. Shared encrypted backup sets cannot be deleted wholesale: record approved client-specific expiry or verified selective disposition.');
    const final=field(s,'Final export handoff reference'),review=field(s,'Retention decision evidence reference'),date=field(s,'Retain records until',{type:'date'}),backup=field(s,'Backup disposition review reference');
    const hold=check(s,'Retention or legal hold remains (blocks permanent deletion)',true);
    if(c.retain_until)date.value=c.retain_until;if(c.retention_review_recorded===true)hold.checked=c.retention_hold!==false;
    action(s,'Record retention and final handoff','record_clearance',()=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(date.value))throw Error('Choose reviewed retention date.');return {final_export_reference:getRef(final),retention_review_reference:getRef(review),retain_until:date.value,retention_hold:hold.checked,backup_review_reference:getRef(backup)};},'Record the reviewed handoff, retention date and evidence. This will not erase records.');
    const e=section('5 · Request permanent deletion','No automatic deletion occurs. This locks the request for controlled operator review, with a 24-hour safety period. The operator must use approved Storage and Auth APIs, verify the exact tenant, and reconcile backup retention before closing the case.');
    if(!permanentDeletionEligible(c))e.append(n('p','Blocked until all handoff evidence is recorded, retention date has passed, and retention hold is cleared.','notice'));
    const phrase=field(e,'Type permanent deletion phrase',{placeholder:'DELETE '+c.hospital_code,max:80});
    action(e,'Request permanent deletion','request_permanent_delete',()=>{if(phrase.value.trim()!=='DELETE '+c.hospital_code)throw Error('Type DELETE '+c.hospital_code+' exactly.');return {delete_phrase:phrase.value.trim()};},'Record the irreversible deletion request for this hospital only. Actual data erasure requires separate privileged operator review.',{danger:true,enabled:permanentDeletionEligible(c)});
   }
   if(c.state==='preparing'||c.state==='suspended'||(c.state==='purge_requested'&&c.can_cancel===true)){
    const s=section('Cancel offboarding','Cancel before the 24-hour cooling period ends. Records are retained. Restore access only if this hospital was active before suspension and existing clinical release checks still permit it. After the deadline, operator review is required.');
    const restore=check(s,'Restore prior active hospital access',false);
    action(s,'Cancel offboarding','cancel',()=>({restore_access:restore.checked}),'Cancel this case. Access is restored only if selected and previously active.');
   }
   if(c.state==='purge_requested'){
    const s=section('Deletion requested — not yet erased','The hospital remains suspended. Operator review is needed for retained files, backups and precise tenant-scoped database erasure. Do not reactivate or assume records are deleted.');
    s.append(n('p','Earliest operator review: '+String(c.not_before||'Not verified'),'notice'));
    if(c.can_cancel===true)s.append(n('p','You can still cancel during the 24-hour cooling period. The server enforces the exact cutoff.'));
   }else if(c.state==='database_erased'){
    section('Database erasure verified — closure not yet complete','The operator must finish identity and backup disposition checks. Shared identities remain protected.');
   }else if(c.state==='completed'){
    section('Offboarding completed','The minimal offboarding audit receipt remains. The verified case was closed after scoped data, files, identity and backup disposition checks.');
   }
  }
  async function load(){
   const rid=++requestGeneration,h=picker.value;body.replaceChildren();
   if(!map.has(h)){status.textContent='Choose a hospital to begin.';return;}
   status.textContent='Loading verified case…';
   try{const c=await rpc(h,'get');if(scope(rid,h))render(c,h,rid);}
   catch(e){if(scope(rid,h))status.textContent='Could not verify this case. No actions enabled. '+String(e.message||'').slice(0,200);}
  }
  picker.onchange=()=>{if(!busy)void load();};
  if(map.has(selectedHospitalId))picker.value=selectedHospitalId;
  await Promise.all([load(),loadHistory()]);
 }
 return {show,hide};
}
