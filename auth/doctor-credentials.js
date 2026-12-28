// Verified professional identity is display metadata, never a clinical role grant.
export const professionalDesignations=Object.freeze([['medical_doctor','Medical Doctor'],['physiotherapist','Physiotherapist'],['dentist','Dentist'],['other','Other verified clinician']]);
const degrees=['MBBS','MD','MS','BDS','MDS','BPT','MPT','BHMS','BAMS','BUMS','BSc','MSc','PhD'];
const clean=v=>typeof v==='string'?v.trim():'';
export function professionalCaption(profile){
 const designation=clean(profile?.professional_designation),qualification=clean(profile?.professional_qualification);
 return [designation,qualification&&qualification!==designation?qualification:''].filter(Boolean).join(' · ');
}
export function clinicianDisplayName(name,profile){const d=clean(name),caption=professionalCaption(profile);return d&&caption?d+' · '+caption:d||'Clinician identity unavailable';}
export function clinicianRoleLabel(label,profile){const designation=clean(profile?.professional_designation);return designation&&designation!=='Medical Doctor'?String(label).replace(/doctor/ig,'clinician'):label;}
export async function fetchDoctorCredentials(client,h){
 const {data,error}=await client.from('doctor_professional_profiles').select('user_id,designation_key,professional_designation,professional_qualification,verified_at').eq('hospital_id',h).limit(250);
 if(error)throw Error(error.message||'Professional profiles unavailable');return Array.isArray(data)?data:[];
}
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
let active=null;
export function closeProfessionalCredentialDialog(){active?.close();}
export function credentialControl(client,h,doctor,{isCurrent=()=>true,onSaved=()=>{},confirm=async()=>false,disabled=false}={}){
 const b=el('button',doctor?.professional_designation?'Edit verified credentials':'Verify professional designation','secondary');b.type='button';b.disabled=disabled;
 b.onclick=()=>{if(!isCurrent())return;closeProfessionalCredentialDialog();
  const dialog=el('dialog',undefined,'kpm-dialog'),head=el('div',undefined,'kpm-dialog-header'),title=el('h2','Professional designation & qualification'),close=el('button','×','kpm-dialog-close');close.type='button';close.setAttribute('aria-label','Close professional credentials');head.append(title,close);title.id='professional-credential-title';dialog.setAttribute('aria-labelledby',title.id);
  const body=el('div',undefined,'kpm-dialog-body'),form=el('form'),name=el('p',doctor.display_name||'Verified clinician'),disclaimer=el('p','Select only the actual independently verified professional title and qualification. This does not grant or expand clinical duties. Do not select Medical Doctor or any degree that has not been verified.','muted');
  const designation=el('select'),designationLabel=el('label','Verified professional designation');designation.id='credential-designation';designationLabel.htmlFor=designation.id;designation.required=true;const empty=el('option','Choose verified designation…');empty.value='';designation.append(empty);for(const [value,label] of professionalDesignations){const opt=el('option',label);opt.value=value;designation.append(opt);}designation.value=doctor.designation_key||'';
  const other=el('input'),otherLabel=el('label','Actual other professional title');other.id='credential-other-title';otherLabel.htmlFor=other.id;other.maxLength=100;other.value=doctor.designation_key==='other'?doctor.professional_designation||'':'';
  const degree=el('select'),degreeLabel=el('label','Verified qualification / degree (optional)');degree.id='credential-degree';degreeLabel.htmlFor=degree.id;const none=el('option','No verified degree recorded');none.value='';degree.append(none);for(const value of degrees){const opt=el('option',value);opt.value=value;degree.append(opt);}const custom=el('option','Other actual verified qualification');custom.value='other';degree.append(custom);degree.value=degrees.includes(doctor.professional_qualification)?doctor.professional_qualification:doctor.professional_qualification?'other':'';
  const otherDegree=el('input'),otherDegreeLabel=el('label','Actual verified qualification / degree');otherDegree.id='credential-other-degree';otherDegreeLabel.htmlFor=otherDegree.id;otherDegree.maxLength=120;otherDegree.value=degree.value==='other'?doctor.professional_qualification:'';
  const evidence=el('input'),evidenceLabel=el('label','Verification evidence / remarks (optional, private)');evidence.id='credential-evidence';evidenceLabel.htmlFor=evidence.id;evidence.maxLength=240;evidence.autocomplete='off';
  const verified=el('input'),verifiedLabel=el('label');verified.type='checkbox';verified.required=true;verifiedLabel.append(verified,document.createTextNode(' I independently verified the selected title and any qualification against the clinician’s actual credentials and authorized scope.'));
  const status=el('p','','muted');status.setAttribute('role','status');const save=el('button','Save verified credentials','primary'),cancel=el('button','Cancel','secondary'),clear=el('button','Clear verified credentials','secondary');save.type='submit';cancel.type=clear.type='button';
  const actions=el('div',undefined,'clinical-actions');actions.append(save,cancel);if(doctor.professional_designation)actions.append(clear);
  form.append(designationLabel,designation,otherLabel,other,degreeLabel,degree,otherDegreeLabel,otherDegree,evidenceLabel,evidence,verifiedLabel,status,actions);body.append(name,disclaimer,form);dialog.append(head,body);document.body.append(dialog);
  function draw(){const isOther=designation.value==='other',customDegree=degree.value==='other';other.hidden=otherLabel.hidden=!isOther;other.required=isOther;other.disabled=!isOther;otherDegree.hidden=otherDegreeLabel.hidden=!customDegree;otherDegree.required=customDegree;otherDegree.disabled=!customDegree;verified.checked=false;}designation.onchange=degree.onchange=draw;other.oninput=otherDegree.oninput=()=>{verified.checked=false;};draw();
  function finish(){if(active?.dialog===dialog)active=null;dialog.remove();}
  active={dialog,close:finish};close.onclick=cancel.onclick=finish;dialog.addEventListener('cancel',e=>{e.preventDefault();finish();});
  async function persist(op,payload){if(!isCurrent()){finish();return;}save.disabled=clear.disabled=true;status.textContent='Saving verified professional identity…';try{const {data,error}=await client.rpc('kpm_doctor_professional',{h,target:doctor.user_id,op,payload});if(error||!data)throw Error(error?.message||'Professional record unavailable');if(isCurrent()){finish();await onSaved(data);}else finish();}catch(e){if(isCurrent())status.textContent='Unable to save: '+e.message;save.disabled=clear.disabled=false;}}
  form.onsubmit=e=>{e.preventDefault();if(!isCurrent()||!form.reportValidity()||!verified.checked)return;void persist('save',{designation_key:designation.value,other_designation:designation.value==='other'?other.value.trim():null,qualification:degree.value==='other'?otherDegree.value.trim():degree.value||null,evidence_reference:evidence.value.trim()||null,verified:true});};
  clear.onclick=async()=>{if(isCurrent()&&await confirm('Clear the current verified designation and qualification? Previously saved clinical snapshots will not change.')&&isCurrent())await persist('clear',{});};
  try{dialog.showModal();designation.focus();}catch{finish();}
 };return b;
}
