import {normalizeTreatment,treatmentKey,validTreatment,ageAtVisit} from './physio-report.js?v=1';
const el=(tag,value,classes)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=value;if(classes)n.className=classes;return n;};
function field(parent,label,type='text',options={}){const wrap=el('label',label,'kpm-form-field'),n=el(type==='select'||type==='textarea'?type:'input');if(n.tagName==='INPUT')n.type=type;Object.assign(n,options);n.setAttribute('aria-label',label);wrap.append(n);parent.append(wrap);return n;}
function button(text,fn,primary=false){const b=el('button',text,primary?'primary':'secondary');b.type='button';b.onclick=fn;return b;}
function option(select,value,label){const o=el('option',label);o.value=value;select.append(o);}
function form(parent,title){const f=el('form');f.append(el('h3',title));parent.append(f);return f;}
function fmtDate(v){if(!v)return '';return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(v)).filter(x=>['year','month','day'].includes(x.type)).sort((a,b)=>['year','month','day'].indexOf(a.type)-['year','month','day'].indexOf(b.type)).map(x=>x.value).join('-');}
export function courseReportLayout(snapshot,patient){
 const c=snapshot?.course,sessions=snapshot?.sessions;
 if(!c?.id||!c.patient_id||c.patient_id!==patient?.id||!Array.isArray(sessions)||!sessions.length||snapshot.completed_count!==sessions.length||!snapshot.fingerprint)throw Error('Refresh the actual saved course and sessions.');
 const rows=[...sessions].sort((a,b)=>String(a.session_date).localeCompare(String(b.session_date)));
 if(rows.some(x=>x.course_id!==c.id||x.doctor_id!==c.doctor_id||!x.session_date||!Number.isInteger(x.minutes)||!Array.isArray(x.treatments)||!x.treatments.length||!x.response))throw Error('Saved session details unavailable.');
 const last=rows.at(-1),age=ageAtVisit(patient.date_of_birth,last.session_date);
 return {layout:'physio',reportDate:last.session_date,sessionRows:rows.map(x=>[x.session_date,String(x.minutes),x.treatments.join(' · '),x.response]),
 physio:{age:age===null?'Not recorded':age+' years',sex:c.recorded_sex||patient.sex||'Not recorded',reference:c.referring_doctor||'Nil',goal:c.functional_goal,planned:String(c.planned_visits),completed:String(rows.length),next:last.next_session||'',home:last.home_care||'',pain:last.pain_score==null?'':last.pain_score+'/10'},
 sections:[['Course reference',c.id],['Course started',c.started_on],['Initial assessment',c.assessment],['Treatment process / care plan',c.care_plan],['Latest recorded progress',last.response],['Course status',c.status==='closed'?'Closed — '+(c.close_note||''):'Active']]};
}
export async function mountPhysioCourseWorkspace(parent,{patients,today,api,loadCatalog,saveTreatment,isCurrent,confirm,previewActions,generateReport,demo=false}){
 const panel=el('section',undefined,'panel');panel.append(el('h2','Physiotherapy treatment courses'),el('p','Start the actual treatment course once, record each completed daily session, reopen its saved history, then generate a private report from those records. Only your assigned patients are eligible.','muted'));parent.append(panel);
 if(demo)panel.append(el('p','FICTIONAL DEMO ONLY. Changes stay in this demo tab; do not enter real patient or credential information.','notice'));
 const patient=field(panel,'Assigned patient','select');option(patient,'','Choose patient…');for(const p of patients)option(patient,p.id,p.full_name+' · '+p.mrn);
 const status=el('p','Choose an assigned patient.','muted');status.setAttribute('role','status');const content=el('div'),detail=el('div');panel.append(status,content,detail);
 let generation=0,active=null,catalog=[],catalogLoaded=false;
 const alive=token=>isCurrent()&&panel.isConnected&&generation===token;
 const selectedPatient=()=>patients.find(x=>x.id===patient.value);
 const warn=(message)=>{status.textContent=message;};
 function unlock(){patient.disabled=false;}
 function setBusy(on){patient.disabled=on;}
 async function list(preferred=''){
  const token=++generation,p=selectedPatient();active=null;content.replaceChildren();detail.replaceChildren();if(!p)return warn('Choose an assigned patient.');warn('Loading saved courses…');setBusy(true);
  try{
   const courses=await api('list',{patient_id:p.id});if(!alive(token))return;if(!Array.isArray(courses))throw Error('Course list unavailable.');
   const select=field(content,'Saved treatment course','select');option(select,'','Choose course…');for(const c of courses)option(select,c.id,c.started_on+' · '+c.completed_count+'/'+c.planned_visits+' sessions · '+(c.status==='active'?'Active':'Closed'));
   const open=courses.find(x=>x.id===preferred)||courses.find(x=>x.status==='active')||courses[0];if(open)select.value=open.id;
   select.onchange=()=>{if(select.value)void showCourse(select.value);else{++generation;active=null;detail.replaceChildren();warn('Choose a saved course.');}};
   if(!courses.some(c=>c.status==='active'))createCourse(content,p);else content.append(el('p','An active course exists. Open it to record the next session; do not create a duplicate.','muted'));
   warn(courses.length?'Saved courses loaded.':'No saved course for this patient.');if(open)await showCourse(open.id);
  }catch(e){if(alive(token)){warn(e.message||'Unable to load authorized treatment courses.');content.replaceChildren();detail.replaceChildren();}}finally{if(alive(token))unlock();}
 }
 function createCourse(host,p){
  const f=form(host,'Start treatment course'),day=field(f,'Initial assessment date','date',{value:today(),required:true}),assessment=field(f,'Initial assessment','textarea',{required:true,maxLength:2000}),goal=field(f,'Functional goal','textarea',{required:true,maxLength:600}),plan=field(f,'Treatment process / care plan','textarea',{required:true,maxLength:2000}),planned=field(f,'Planned number of visits','number',{required:true,min:1,max:120,step:1}),ref=field(f,'Referring doctor (actual name; optional)','text',{maxLength:120}),sex=field(f,'Recorded sex (optional)','select');
  for(const [value,label] of [['','Not recorded'],['Female','Female'],['Male','Male'],['Intersex','Intersex'],['Other recorded','Other recorded']])option(sex,value,label);
  const save=el('button','Save treatment course','primary');save.type='submit';f.append(save);let request=crypto.randomUUID(),busy=false;
  f.onsubmit=async e=>{e.preventDefault();if(busy||!isCurrent()||selectedPatient()?.id!==p.id||!f.reportValidity())return;
   const values={patient_id:p.id,request_key:request,started_on:day.value,assessment:assessment.value.trim(),functional_goal:goal.value.trim(),care_plan:plan.value.trim(),planned_visits:Number(planned.value),referring_doctor:ref.value.trim()||null,recorded_sex:sex.value||null,confirmed:true};
   if(!await confirm('Save this actual initial assessment and treatment plan as the patient’s private physiotherapy course?')||!isCurrent()||selectedPatient()?.id!==p.id||busy)return;busy=true;save.disabled=true;setBusy(true);
   try{const r=await api('create',values);if(!isCurrent()||selectedPatient()?.id!==p.id)return;if(!r?.course_id)throw Error('Course save unconfirmed.');await list(r.course_id);}catch(e){if(isCurrent()&&selectedPatient()?.id===p.id)warn(e.message||'Course save could not be confirmed. Refresh before retrying.');}finally{busy=false;save.disabled=false;unlock();}
  };
 }
 async function showCourse(id){
  const token=++generation,p=selectedPatient();active=null;detail.replaceChildren();if(!p)return;warn('Loading saved course and sessions…');setBusy(true);
  try{
   const snapshot=await api('get',{course_id:id});if(!alive(token))return;if(snapshot?.course?.id!==id||snapshot.course.patient_id!==p.id||!Array.isArray(snapshot.sessions)||snapshot.completed_count!==snapshot.sessions.length)throw Error('Saved course state unavailable.');active=snapshot;renderCourse(snapshot,p,token);warn('Saved course loaded. Completed sessions: '+snapshot.completed_count+'.');
  }catch(e){if(alive(token)){warn(e.message||'Unable to load the authorized course.');detail.replaceChildren();}}finally{if(alive(token))unlock();}
 }
 function renderCourse(snapshot,p,token){
  const c=snapshot.course,rows=snapshot.sessions,latest=rows.at(-1);detail.replaceChildren();
  const head=el('div',undefined,'kpm-staff-row');head.append(el('h3','Treatment course · '+c.started_on),el('p',snapshot.completed_count+' of '+c.planned_visits+' planned visits documented · '+(c.status==='active'?'Active':'Closed'),'kpm-live-total'));
  for(const [label,value] of [['Initial assessment',c.assessment],['Functional goal',c.functional_goal],['Treatment process / plan',c.care_plan],['Reference',c.referring_doctor||'Nil'],['Next session',latest?.next_session||'Not recorded'],['Closure note',c.close_note]])if(value){const line=el('p');line.append(el('strong',label+': '),document.createTextNode(value));head.append(line);}detail.append(head);
  const listBox=el('div',undefined,'table-wrap'),table=el('table',undefined,'care-records'),thead=el('thead'),tr=el('tr'),tbody=el('tbody');for(const label of ['Date','Minutes','Treatments','Response / progress','Next session','Visit']){const th=el('th',label);th.scope='col';tr.append(th);}thead.append(tr);table.append(thead,tbody);for(const row of rows){const tr=el('tr');for(const value of [row.session_date,row.minutes,row.treatments.join(' · '),row.response,row.next_session||'—',row.appointment_id?'Linked appointment':'Date-only session'])tr.append(el('td',String(value)));tbody.append(tr);}listBox.append(table);detail.append(el('h3','Saved completed sessions'),rows.length?listBox:el('p','No completed sessions yet.','muted'));
  if(rows.length){const actions=el('div',undefined,'clinical-actions');const fresh=async()=>{if(!alive(token))throw Error('Course workspace changed');const r=await api('get',{course_id:c.id});if(!alive(token))throw Error('Course workspace changed');courseReportLayout(r,p);return r;};
   actions.append(previewActions(async()=>{const current=await fresh();return generateReport(current,p,true);}));
   const save=button('Generate private course report',async()=>{if(save.disabled||!alive(token))return;if(!await confirm('Generate a private PDF from the exact saved treatment course and completed sessions? Report release and electronic attestation are separate.')||!alive(token))return;save.disabled=true;setBusy(true);try{const current=await fresh();const result=await generateReport(current,p,false);if(alive(token)){warn(result?.existingFinal?'A released or cancelled report already exists for this exact snapshot; no records were changed.':result?.already_saved?'Existing private course report confirmed. Use the registry to review it.':'Private course report saved. Use the Medical reports registry to review and release it.');save.disabled=true;}}catch(e){if(alive(token))warn(e.message||'Report generation could not be confirmed. Check the report registry before retrying.');}finally{if(alive(token)){unlock();save.disabled=false;}}},true);actions.append(save);detail.append(actions);
  }
  if(c.status==='active'){recordSession(detail,snapshot,p,token);const close=form(detail,'Close treatment course'),reason=field(close,'Actual closure reason','textarea',{required:true,maxLength:600}),b=el('button','Close course','secondary');b.type='submit';close.append(el('p','Closing preserves the course and every saved session. A closed course cannot be edited or receive further sessions.','muted'),b);close.onsubmit=async e=>{e.preventDefault();if(!alive(token)||b.disabled||!close.reportValidity()||!await confirm('Close this actual treatment course and keep all recorded history read-only?')||!alive(token))return;b.disabled=true;setBusy(true);try{await api('close',{course_id:c.id,close_note:reason.value.trim(),confirmed:true});if(alive(token))await list(c.id);}catch(e){if(alive(token))warn(e.message||'Closure could not be confirmed.');}finally{b.disabled=false;unlock();}};}
 }
 async function refreshCatalog(token,datalist,note){
  if(!alive(token))return;
  try{if(!catalogLoaded){const r=await loadCatalog();if(!alive(token))return;if(!Array.isArray(r))throw Error();catalog=r.filter(validTreatment);catalogLoaded=true;}
   datalist.replaceChildren(...catalog.map(n=>{const o=el('option');o.value=n;return o;}));note.textContent='Choose a saved treatment or enter a new generic name.';
  }catch{if(alive(token))note.textContent='Catalog unavailable. Treatment names can still be added to this session only.';}
 }
 function recordSession(host,snapshot,p,token){
  const c=snapshot.course,f=form(host,'Record next completed session'),day=field(f,'Session date (IST)','date',{value:today(),required:true}),visit=field(f,'Link actual appointment (optional)','select'),minutes=field(f,'Treatment minutes','number',{required:true,min:1,max:1440,step:1}),input=field(f,'Search / enter treatment name','text',{maxLength:100,autocomplete:'off'}),datalist=el('datalist');datalist.id='course-treatments-'+crypto.randomUUID();input.setAttribute('list',datalist.id);f.append(datalist);
  const note=el('p','Loading treatment suggestions…','muted');note.setAttribute('role','status');const chips=el('ul');f.append(note,chips);const selected=[];let visits=[];
  function showVisits(){const old=visit.value;visit.replaceChildren();option(visit,'','No linked appointment (date-only session)');for(const v of visits){if(fmtDate(v.scheduled_at)!==day.value)continue;option(visit,v.id,new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'}).format(new Date(v.scheduled_at))+' IST · '+v.status);}if([...visit.options].some(o=>o.value===old))visit.value=old;}
  showVisits();day.addEventListener('change',showVisits);void api('visits',{patient_id:p.id}).then(v=>{if(alive(token)&&Array.isArray(v)){visits=v;showVisits();}}).catch(()=>{});
  const drawChips=()=>chips.replaceChildren(...selected.map((name,i)=>{const li=el('li',name+' '),b=button('Remove',()=>{selected.splice(i,1);drawChips();});b.setAttribute('aria-label','Remove '+name);li.append(b);return li;}));
  function addName(name){if(!validTreatment(name)){note.textContent='Enter a treatment name, 2–100 characters.';return false;}const normalized=catalog.find(x=>treatmentKey(x)===treatmentKey(name))||normalizeTreatment(name);if(!selected.some(x=>treatmentKey(x)===treatmentKey(normalized))){if(selected.length>=10){note.textContent='Maximum ten treatments per session.';return false;}selected.push(normalized);}input.value='';drawChips();note.textContent='Added to this session.';return true;}
  const controls=el('div',undefined,'clinical-actions'),add=button('Add treatment',()=>addName(input.value)),saveCatalog=button('Save reusable treatment & add',async()=>{const name=input.value;if(!validTreatment(name)){note.textContent='Enter a valid generic treatment name.';return;}if(saveCatalog.disabled||!alive(token)||!await confirm('Save this generic treatment name to this hospital’s reusable catalog? Do not include patient information.')||!alive(token))return;saveCatalog.disabled=true;try{const result=await saveTreatment(normalizeTreatment(name));if(!alive(token)||!result||!validTreatment(result.name))throw Error();if(!catalog.some(x=>treatmentKey(x)===treatmentKey(result.name)))catalog.push(result.name);datalist.replaceChildren(...catalog.map(n=>{const o=el('option');o.value=n;return o;}));addName(result.name);note.textContent=result.added?'Saved reusable treatment and added.':'Existing saved treatment added.';}catch{if(alive(token))note.textContent='Catalog save unconfirmed. Add to this session only or retry.';}finally{saveCatalog.disabled=false;}});controls.append(add,saveCatalog);f.append(controls);input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();addName(input.value);}});void refreshCatalog(token,datalist,note);
  const response=field(f,'Actual response / progress','textarea',{required:true,maxLength:600}),pain=field(f,'Actual pain score (optional, 0–10)','number',{min:0,max:10,step:1}),home=field(f,'Home-care advice (optional)','textarea',{maxLength:600}),next=field(f,'Next session / review date (optional)','date'),save=el('button','Save completed session','primary');save.type='submit';f.append(save);const request=crypto.randomUUID();let busy=false;
  f.onsubmit=async e=>{e.preventDefault();if(!alive(token)||busy||!f.reportValidity())return;if(input.value.trim()||!selected.length){note.textContent='Add at least one actual treatment to this session and clear the search before saving.';return;}
   const values={course_id:c.id,request_key:request,session_date:day.value,minutes:Number(minutes.value),treatments:[...selected],response:response.value.trim(),next_session:next.value||null,pain_score:pain.value===''?null:Number(pain.value),home_care:home.value.trim()||null,appointment_id:visit.value||null,confirmed:true};if(!await confirm('Save the actual completed physiotherapy session under this patient’s course? The saved session is append-only.')||!alive(token)||busy)return;busy=true;save.disabled=true;setBusy(true);
   try{const r=await api('add_session',values);if(!alive(token))return;if(!r?.session_id)throw Error('Session save unconfirmed.');await showCourse(c.id);}catch(e){if(alive(token))warn(e.message||'Completed session could not be confirmed. Reopen before retrying.');}finally{busy=false;save.disabled=false;unlock();}
  };
 }
 patient.onchange=()=>void list();
 return {panel};
}
