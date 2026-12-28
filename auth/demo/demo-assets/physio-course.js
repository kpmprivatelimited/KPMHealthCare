import {normalizeTreatment,treatmentKey,validTreatment,ageAtVisit} from './physio-report.js?v=1';
const el=(tag,value,classes)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=value;if(classes)n.className=classes;return n;};
function field(parent,label,type='text',options={}){const wrap=el('label',label,'kpm-form-field'),n=el(type==='select'||type==='textarea'?type:'input');if(n.tagName==='INPUT')n.type=type;Object.assign(n,options);n.setAttribute('aria-label',label);wrap.append(n);parent.append(wrap);return n;}
function button(text,fn,primary=false){const b=el('button',text,primary?'primary':'secondary');b.type='button';b.onclick=fn;return b;}
function option(select,value,label){const o=el('option',label);o.value=value;select.append(o);}
function form(parent,title){const f=el('form');f.append(el('h3',title));parent.append(f);return f;}
function fmtDate(v){if(!v)return '';return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(v)).filter(x=>['year','month','day'].includes(x.type)).sort((a,b)=>['year','month','day'].indexOf(a.type)-['year','month','day'].indexOf(b.type)).map(x=>x.value).join('-');}
// Structured clinician-entered notes persist in the existing authorized append-only text fields.
// Optional values are never inferred, scored, pre-filled, or silently truncated.
const noteText=value=>String(value??'').trim();
function boundedNote(main,extras,max,label,required=true){
 const base=noteText(main);if(required&&base.length<2)throw Error('Enter the actual '+label+' (at least two characters).');
 const lines=[base,...extras.filter(([,v])=>noteText(v)).map(([key,v])=>key+': '+noteText(v))].filter(Boolean);
 const value=lines.join('\n');if(value.length>max)throw Error(label+' including optional details exceeds '+max+' characters. Shorten the entered notes; nothing has been saved.');
 return value;
}
export function optionalCoursePain(value){
 if(value===null||value===undefined||String(value).trim()==='')return null;
 const n=Number(value);if(!Number.isInteger(n)||n<0||n>10)throw Error('Enter an actual pain score from 0 to 10, or leave it blank.');
 return n;
}
function actualMeasure(name,result){
 const n=noteText(name),r=noteText(result);
 if(!n&&!r)return '';
 if(!n||!r)throw Error('Enter both the actual measure name and recorded result/units, or leave both blank.');
 return n+' — '+r;
}
export function composeCourseAssessment(v){
 const pain=optionalCoursePain(v.baselinePain),measure=actualMeasure(v.measureName,v.measureResult);
 return boundedNote(v.assessment,[['Subjective findings',v.subjective],['Objective / functional baseline',v.objective],
 ['Baseline pain score',pain===null?'':pain+'/10'],['Recorded functional measure',measure],['Precautions / relevant context',v.precautions]],2000,'initial assessment');
}
export function composeCourseCarePlan(v){
 return boundedNote(v.plan,[['Initial clinician-prescribed home exercise / self-management plan',v.initialHome]],2000,'treatment plan');
}
export function composeSessionResponse(v){
 const measure=actualMeasure(v.measureName,v.measureResult),adherence=[noteText(v.adherence),noteText(v.adherenceNote)].filter(Boolean).join(' — ');
 return boundedNote(v.response,[['Recorded functional reassessment',measure],['Home exercise adherence (as reported / observed)',adherence]],600,'session response');
}
export function composeSessionHomeCare(v){
 const value=boundedNote('',[['Clinician-prescribed home exercises',v.exercises],['Clinician-entered advice / instructions',v.advice]],600,'home-care notes',false);
 return value||null;
}
export function reusableSessionTreatments(names,catalog=[]){
 if(!Array.isArray(names)||!names.length||names.length>10||names.some(x=>!validTreatment(x)))throw Error('Previous treatment names are unavailable or invalid; enter only actual treatments.');
 const unique=new Map(),saved=new Map(catalog.filter(validTreatment).map(x=>[treatmentKey(x),normalizeTreatment(x)]));
 for(const name of names){const key=treatmentKey(name);if(!unique.has(key))unique.set(key,saved.get(key)||normalizeTreatment(name));}
 if(!unique.size||unique.size>10)throw Error('Select one to ten actual treatments.');
 return [...unique.values()];
}
export function sortedCourseSessions(rows){
 return [...rows].sort((a,b)=>String(a.session_date).localeCompare(String(b.session_date))||String(a.created_at||'').localeCompare(String(b.created_at||''))||String(a.id||'').localeCompare(String(b.id||'')));
}
export function sessionReviewText(row){
 const pain=row.pain_score==null?'':optionalCoursePain(row.pain_score);
 return [noteText(row.response),pain===''?'':'Recorded pain score: '+pain+'/10',row.home_care?'Recorded home care: '+row.home_care:'',row.next_session?'Next review date: '+row.next_session:''].filter(Boolean).join('\n');
}
function extraSection(parent,title){const d=el('details',undefined,'kpm-physio-optional');d.append(el('summary',title));d.addEventListener('invalid',()=>{d.open=true;},true);parent.append(d);return d;}
function appendRecordedText(parent,value){
 const parts=String(value??'—').split('\n');parts.forEach((part,i)=>{if(i)parent.append(el('br'));parent.append(document.createTextNode(part));});
}
function lengthHint(parent,f,read,max,label){
 const msg=el('p','0 / '+max+' characters in saved '+label+'.','muted');parent.append(msg);
 const refresh=()=>{try{const value=read();msg.textContent=(value?.length||0)+' / '+max+' characters in saved '+label+'.';}catch(e){msg.textContent=e.message||'Review the optional details.';}};
 f.addEventListener('input',refresh);f.addEventListener('change',refresh);return refresh;
}
function dayAfter(day){if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return '';const d=new Date(day+'T00:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==day)return '';d.setUTCDate(d.getUTCDate()+1);return d.toISOString().slice(0,10);}
export function courseReportLayout(snapshot,patient){
 const c=snapshot?.course,sessions=snapshot?.sessions;
 if(!c?.id||!c.patient_id||c.patient_id!==patient?.id||!Array.isArray(sessions)||!sessions.length||snapshot.completed_count!==sessions.length||!snapshot.fingerprint)throw Error('Refresh the actual saved course and sessions.');
 const rows=sortedCourseSessions(sessions);
 if(rows.some(x=>x.course_id!==c.id||x.doctor_id!==c.doctor_id||!x.session_date||!Number.isInteger(x.minutes)||!Array.isArray(x.treatments)||!x.treatments.length||!x.response))throw Error('Saved session details unavailable.');
 const last=rows.at(-1),age=ageAtVisit(patient.date_of_birth,last.session_date);
 return {layout:'physio',reportDate:last.session_date,sessionRows:rows.map(x=>[x.session_date,String(x.minutes),x.treatments.join(' · '),sessionReviewText(x)]),
 physio:{age:age===null?'Not recorded':age+' years',sex:c.recorded_sex||patient.sex||'Not recorded',reference:c.referring_doctor||'Nil',goal:c.functional_goal,planned:String(c.planned_visits),completed:String(rows.length),next:last.next_session||'',home:last.home_care||'',pain:last.pain_score==null?'':last.pain_score+'/10'},
 sections:[['Course reference',c.id],['Course started',c.started_on],['Initial assessment',c.assessment],['Treatment process / care plan',c.care_plan],['Latest recorded progress',last.response],['Course status',c.status==='closed'?'Closed — '+(c.close_note||''):'Active']]};
}
export async function mountPhysioCourseWorkspace(parent,{patients,today,api,loadCatalog,saveTreatment,isCurrent,confirm,previewActions,generateReport,demo=false,verifiedClinicianName=''}){
 const panel=el('section',undefined,'panel kpm-physio-workspace');panel.append(el('h2','Physiotherapy treatment courses'),el('p','Start the actual treatment course once, record each completed daily session, reopen its saved history, then generate a private report from those records. Only your assigned patients are eligible.','muted'));parent.append(panel);
 if(demo)panel.append(el('p','FICTIONAL DEMO ONLY. Changes stay in this demo tab; do not enter real patient or credential information.','notice'));
 const patient=field(panel,'Assigned patient','select');option(patient,'','Choose patient…');for(const p of patients)option(patient,p.id,p.full_name+' · '+p.mrn);
 const status=el('p','Choose an assigned patient.','muted');status.setAttribute('role','status');const content=el('div'),detail=el('div');panel.append(status,content,detail);
 let generation=0,listGeneration=0,active=null,catalog=[],catalogLoaded=false,courseSelect=null;
 const alive=token=>isCurrent()&&panel.isConnected&&generation===token;
 const selectedPatient=()=>patients.find(x=>x.id===patient.value);
 const warn=(message)=>{status.textContent=message;};
 function unlock(){patient.disabled=false;}
 function setBusy(on){patient.disabled=on;}
 async function list(preferred=''){
  const token=++generation,listToken=++listGeneration,p=selectedPatient();active=null;courseSelect=null;content.replaceChildren();detail.replaceChildren();if(!p)return warn('Choose an assigned patient.');warn('Loading saved courses…');setBusy(true);
  try{
   const courses=await api('list',{patient_id:p.id});if(!alive(token))return;if(!Array.isArray(courses))throw Error('Course list unavailable.');
   const select=field(content,'Saved treatment course','select');courseSelect=select;option(select,'','Choose course…');for(const c of courses)option(select,c.id,c.started_on+' · '+c.completed_count+'/'+c.planned_visits+' sessions · '+(c.status==='active'?'Active':'Closed'));
   const open=courses.find(x=>x.id===preferred)||courses.find(x=>x.status==='active')||courses[0];if(open)select.value=open.id;
   select.onchange=()=>{if(select.value)void showCourse(select.value);else{++generation;active=null;detail.replaceChildren();warn('Choose a saved course.');}};
   if(!courses.some(c=>c.status==='active'))createCourse(content,p,listToken);else content.append(el('p','An active course exists. Open it to record the next session; do not create a duplicate.','muted'));
   warn(courses.length?'Saved courses loaded.':'No saved course for this patient.');if(open)await showCourse(open.id);
  }catch(e){if(alive(token)){warn(e.message||'Unable to load authorized treatment courses.');content.replaceChildren();detail.replaceChildren();}}finally{if(alive(token))unlock();}
 }
 function createCourse(host,p,listToken){
  const liveList=()=>isCurrent()&&panel.isConnected&&listGeneration===listToken&&selectedPatient()?.id===p.id;
  const f=form(host,'Start treatment course'),day=field(f,'Initial assessment date','date',{value:today(),required:true,max:today()}),
   assessment=field(f,'Presenting concern / actual initial assessment','textarea',{required:true,maxLength:2000}),
   goal=field(f,'Patient-agreed functional goal','textarea',{required:true,maxLength:600});
  const optional=extraSection(f,'Additional assessment and functional baseline (optional)');
  optional.append(el('p','Enter only the actual findings and clinician-selected measures. No score or clinical recommendation is calculated by KPM.','muted'));
  const subjective=field(optional,'Subjective findings / symptoms (optional)','textarea',{maxLength:500}),
   objective=field(optional,'Objective / functional baseline (optional)','textarea',{maxLength:500}),
   baselinePain=field(optional,'Baseline pain score as recorded (optional, 0–10)','number',{min:0,max:10,step:1}),
   measureName=field(optional,'Functional measure name (optional)','text',{maxLength:100}),
   measureResult=field(optional,'Actual recorded result / units (optional)','text',{maxLength:160}),
   precautions=field(optional,'Precautions / relevant context (optional)','textarea',{maxLength:300});
  const readAssessment=()=>composeCourseAssessment({assessment:assessment.value,subjective:subjective.value,objective:objective.value,baselinePain:baselinePain.value,measureName:measureName.value,measureResult:measureResult.value,precautions:precautions.value});
  lengthHint(f,f,readAssessment,2000,'assessment');
  const plan=field(f,'Clinician-entered treatment process / care plan','textarea',{required:true,maxLength:2000}),
   homeSection=extraSection(f,'Initial prescribed home exercise / self-management (optional)');
  homeSection.append(el('p','Record only exercises and instructions actually prescribed by the treating clinician. Nothing is generated automatically.','muted'));
  const initialHome=field(homeSection,'Actual initial home plan (optional)','textarea',{maxLength:600});
  const readPlan=()=>composeCourseCarePlan({plan:plan.value,initialHome:initialHome.value});
  lengthHint(f,f,readPlan,2000,'treatment plan');
  const planned=field(f,'Planned number of visits','number',{required:true,min:1,max:120,step:1}),ref=field(f,'Referring doctor (actual name; optional)','text',{minLength:2,maxLength:120}),sex=field(f,'Recorded sex (optional)','select');
  for(const [value,label] of [['','Not recorded'],['Female','Female'],['Male','Male'],['Intersex','Intersex'],['Other recorded','Other recorded']])option(sex,value,label);
  const save=el('button','Save treatment course','primary');save.type='submit';f.append(save);const request=crypto.randomUUID();let busy=false;
  f.onsubmit=async e=>{e.preventDefault();if(busy||!liveList()||selectedPatient()?.id!==p.id||!f.reportValidity())return;
   let values;try{const visits=Number(planned.value);if(!day.value||day.value>today()||!Number.isInteger(visits)||visits<1||visits>120||goal.value.trim().length<2)throw Error('Enter the actual assessment date, patient goal and planned visits.');
    values={patient_id:p.id,request_key:request,started_on:day.value,assessment:readAssessment(),functional_goal:goal.value.trim(),care_plan:readPlan(),planned_visits:visits,referring_doctor:ref.value.trim()||null,recorded_sex:sex.value||null,confirmed:true};
   }catch(e){warn(e.message||'Review the entered assessment and plan.');return;}
   if(!await confirm('Save this actual initial assessment, patient-agreed goal and clinician-entered treatment plan as the patient’s private physiotherapy course?')||!liveList()||selectedPatient()?.id!==p.id||busy)return;busy=true;save.disabled=true;setBusy(true);
   try{const r=await api('create',values);if(!liveList()||selectedPatient()?.id!==p.id)return;if(!r?.course_id)throw Error('Course save unconfirmed.');await list(r.course_id);}catch(e){if(liveList()&&selectedPatient()?.id===p.id)warn(e.message||'Course save could not be confirmed. Refresh before retrying.');}finally{busy=false;save.disabled=false;if(liveList())unlock();}
  };
 }
 async function showCourse(id){
  const token=++generation,p=selectedPatient();active=null;detail.replaceChildren();if(!p)return;warn('Loading saved course and sessions…');setBusy(true);
  try{
   const snapshot=await api('get',{course_id:id});if(!alive(token))return;if(snapshot?.course?.id!==id||snapshot.course.patient_id!==p.id||!Array.isArray(snapshot.sessions)||snapshot.completed_count!==snapshot.sessions.length||snapshot.sessions.some(row=>row.course_id!==id||row.doctor_id!==snapshot.course.doctor_id||!row.session_date||!Array.isArray(row.treatments)))throw Error('Saved course state unavailable.');active=snapshot;const optionRow=courseSelect&&[...courseSelect.options].find(x=>x.value===snapshot.course.id);if(optionRow)optionRow.textContent=snapshot.course.started_on+' · '+snapshot.completed_count+'/'+snapshot.course.planned_visits+' sessions · '+(snapshot.course.status==='active'?'Active':'Closed');renderCourse(snapshot,p,token);warn('Saved course loaded. Completed sessions: '+snapshot.completed_count+'.');
  }catch(e){if(alive(token)){warn(e.message||'Unable to load the authorized course.');detail.replaceChildren();}}finally{if(alive(token))unlock();}
 }
 function renderCourse(snapshot,p,token){
  const c=snapshot.course,rows=sortedCourseSessions(snapshot.sessions),latest=rows.at(-1);detail.replaceChildren();
  const appendFact=(host,label,value)=>{const line=el('p');line.append(el('strong',label+': '));appendRecordedText(line,value||'Not recorded');host.append(line);return line;};
  const identity=el('section',undefined,'kpm-physio-identity');identity.setAttribute('aria-label','Selected patient identity');
  identity.append(el('h3',p.full_name||'Assigned patient'));
  const facts=el('div',undefined,'kpm-physio-identity-facts');
  appendFact(facts,'Medical record number',p.mrn);const age=ageAtVisit(p.date_of_birth,latest?.session_date||c.started_on);
  appendFact(facts,'Age at '+(latest?'latest session':'assessment'),age===null?'Not recorded':age+' years');
  appendFact(facts,'Referring clinician',c.referring_doctor||'Not recorded');
  if(c.recorded_sex||p.sex)appendFact(facts,'Recorded sex',c.recorded_sex||p.sex);
  if(noteText(verifiedClinicianName))appendFact(facts,'Verified treating clinician',noteText(verifiedClinicianName)).className='kpm-physio-clinician-fact';
  identity.append(facts);detail.append(identity);

  const overview=el('section',undefined,'kpm-physio-course-overview');overview.append(el('h3','Treatment course · '+c.started_on));
  const progress=el('div',undefined,'kpm-physio-course-progress'),progressText=el('p',snapshot.completed_count+' of '+c.planned_visits+' planned visits documented · '+(c.status==='active'?'Active':'Closed'),'kpm-live-total');
  progress.append(progressText);if(Number.isInteger(c.planned_visits)&&c.planned_visits>0){const bar=el('progress');bar.max=c.planned_visits;bar.value=Math.min(c.planned_visits,snapshot.completed_count);bar.setAttribute('aria-label','Completed visits: '+snapshot.completed_count+' of '+c.planned_visits+' planned');progress.append(bar);}overview.append(progress);
  appendFact(overview,'Patient-agreed functional goal',c.functional_goal);appendFact(overview,'Next planned review',latest?.next_session||'Not recorded');
  const assessment=extraSection(overview,'Saved assessment and clinician-entered treatment plan');appendFact(assessment,'Initial assessment',c.assessment);appendFact(assessment,'Treatment process / plan',c.care_plan);
  if(c.close_note)appendFact(overview,'Closure note',c.close_note);detail.append(overview);

  const grid=el('div',undefined,'kpm-physio-course-grid'),editor=el('section',undefined,'kpm-physio-session-editor'),history=el('section',undefined,'kpm-physio-session-history');
  editor.setAttribute('aria-label','Record completed physiotherapy session');history.setAttribute('aria-label','Saved longitudinal treatment history');grid.append(editor,history);detail.append(grid);
  if(c.status==='active'){
   recordSession(editor,snapshot,p,token);
   const closeBox=extraSection(editor,'Close treatment course');const close=form(closeBox,'Close course'),reason=field(close,'Actual closure reason','textarea',{required:true,maxLength:600}),b=el('button','Close course','secondary');b.type='submit';close.append(el('p','Closing preserves the course and every saved session. A closed course cannot be edited or receive further sessions.','muted'),b);
   close.onsubmit=async e=>{e.preventDefault();if(!alive(token)||b.disabled||!close.reportValidity()||!await confirm('Close this actual treatment course and keep all recorded history read-only?')||!alive(token))return;b.disabled=true;setBusy(true);try{await api('close',{course_id:c.id,close_note:reason.value.trim(),confirmed:true});if(alive(token))await list(c.id);}catch(e){if(alive(token))warn(e.message||'Closure could not be confirmed.');}finally{b.disabled=false;if(alive(token))unlock();}};
  }else editor.append(el('h3','Course closed'),el('p','All documented visits remain read-only. Review history or generate a private report from saved records.','muted'));

  history.append(el('h3','Saved completed sessions'));
  const measured=rows.filter(row=>row.pain_score!==null&&row.pain_score!==undefined);
  if(measured.length){
   const first=measured[0],last=measured.at(-1);
   history.append(el('p',measured.length===1?'Documented pain score: '+first.pain_score+'/10 on '+first.session_date:'Documented pain: '+first.pain_score+'/10 on '+first.session_date+' · latest '+last.pain_score+'/10 on '+last.session_date+'.','notice'),el('p','Only clinician-recorded scores are shown; KPM does not infer improvement or calculate outcome instruments.','muted'));
  }
  if(!rows.length)history.append(el('p','No completed sessions yet.','muted'));
  else{
   [...rows].reverse().forEach((row,index)=>{
    const card=el('details',undefined,'kpm-physio-history-card');card.open=index<3;card.append(el('summary',row.session_date+' · '+row.minutes+' min · '+row.treatments.length+' treatment'+(row.treatments.length===1?'':'s')));
    const fields=el('div',undefined,'kpm-physio-history-fields');appendFact(fields,'Actual treatments',row.treatments.join(' · '));appendFact(fields,'Recorded response / reassessment',row.response);
    if(row.pain_score!==null&&row.pain_score!==undefined)appendFact(fields,'Recorded pain score',row.pain_score+'/10');
    if(row.home_care)appendFact(fields,'Recorded home exercises / advice',row.home_care);
    appendFact(fields,'Next planned review',row.next_session||'Not recorded');appendFact(fields,'Visit link',row.appointment_id?'Linked appointment':'Date-only completed session');
    card.append(fields);history.append(card);
   });
   const actions=el('div',undefined,'clinical-actions');const fresh=async()=>{if(!alive(token))throw Error('Course workspace changed');const r=await api('get',{course_id:c.id});if(!alive(token))throw Error('Course workspace changed');courseReportLayout(r,p);return r;};
   actions.append(previewActions(async()=>{const current=await fresh();return generateReport(current,p,true);}));
   const save=button('Generate private course report',async()=>{if(save.disabled||!alive(token))return;if(!await confirm('Generate a private PDF from the exact saved treatment course and completed sessions? Report release and electronic attestation are separate.')||!alive(token))return;save.disabled=true;setBusy(true);try{const current=await fresh();const result=await generateReport(current,p,false);if(alive(token))warn(result?.existingFinal?'A released or cancelled report already exists for this exact snapshot; no records were changed.':result?.already_saved?'Existing private course report confirmed. Use the registry to review it.':'Private course report saved. Use the Medical reports registry to review and release it.');}catch(e){if(alive(token))warn(e.message||'Report generation could not be confirmed. Check the report registry before retrying.');}finally{if(alive(token)){unlock();save.disabled=false;}}},true);
   actions.append(save);history.append(actions);
  }
 }
 async function refreshCatalog(token,drawOptions,note){
  if(!alive(token))return;
  try{
   if(!catalogLoaded){const r=await loadCatalog();if(!alive(token))return;if(!Array.isArray(r))throw Error();catalog=[...new Map(r.filter(validTreatment).map(x=>[treatmentKey(x),normalizeTreatment(x)])).values()];catalogLoaded=true;}
   drawOptions();note.textContent=catalog.length?'Choose a saved treatment. For a new generic name, save it once to get the dropdown suggestion next time.':'No saved treatments yet. Enter a generic name and optionally save it to this hospital catalog.';
  }catch{if(alive(token))note.textContent='Catalog unavailable. Treatment names can still be entered for this session only.';}
 }
 function recordSession(host,snapshot,p,token){
  const c=snapshot.course,f=form(host,'Record next completed session'),day=field(f,'Session date (IST)','date',{value:today(),required:true,min:c.started_on,max:today()}),
   visit=field(f,'Link actual appointment (optional)','select'),minutes=field(f,'Actual treatment minutes','number',{required:true,min:1,max:1440,step:1});
  const minuteChoices=el('datalist');minuteChoices.id='course-minutes-'+crypto.randomUUID();for(const n of [10,15,20,25,30,40,45,60,90,120]){const opt=el('option');opt.value=String(n);minuteChoices.append(opt);}minutes.setAttribute('list',minuteChoices.id);f.append(minuteChoices);
  const dateHint=el('p',undefined,'muted');f.append(dateHint);
  const choice=field(f,'Saved reusable treatment','select'),input=field(f,'Search / enter another generic treatment name','text',{maxLength:100,autocomplete:'off'}),datalist=el('datalist');
  datalist.id='course-treatments-'+crypto.randomUUID();input.setAttribute('list',datalist.id);f.append(datalist);
  const note=el('p','Loading treatment suggestions…','muted');note.setAttribute('role','status');
  const selectedCount=el('p','0 / 10 treatments selected.','muted'),chips=el('ul');f.append(note,selectedCount,chips);const selected=[];let visits=[],busy=false;
  function showVisits(){const old=visit.value;visit.replaceChildren();option(visit,'','No linked appointment (date-only session)');for(const v of visits){if(fmtDate(v.scheduled_at)!==day.value)continue;option(visit,v.id,new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'}).format(new Date(v.scheduled_at))+' IST · '+v.status);}if([...visit.options].some(o=>o.value===old))visit.value=old;}
  showVisits();day.addEventListener('change',showVisits);void api('visits',{patient_id:p.id}).then(v=>{if(alive(token)&&Array.isArray(v)){visits=v;showVisits();}}).catch(()=>{});
  const drawChips=()=>{
   selectedCount.textContent=selected.length+' / 10 treatments selected.';
   chips.replaceChildren(...selected.map((name,i)=>{const li=el('li',name+' '),b=button('Remove',()=>{if(!alive(token)||busy)return;selected.splice(i,1);drawChips();});b.setAttribute('aria-label','Remove '+name);li.append(b);return li;}));
  };
  function addName(name){
   if(!alive(token)||busy)return false;
   if(!validTreatment(name)){note.textContent='Choose or enter an actual generic treatment name, 2–100 characters.';return false;}
   const normalized=catalog.find(x=>treatmentKey(x)===treatmentKey(name))||normalizeTreatment(name);
   if(selected.some(x=>treatmentKey(x)===treatmentKey(normalized))){input.value='';note.textContent='This treatment is already selected.';return true;}
   if(selected.length>=10){note.textContent='Maximum ten treatments per session.';return false;}
   selected.push(normalized);input.value='';drawChips();note.textContent='Added to this draft session. Review actual delivered treatment before saving.';return true;
  }
  const controls=el('div',undefined,'clinical-actions kpm-physio-treatment-actions'),
   addSaved=button('Add selected treatment',()=>{if(choice.value)addName(choice.value);else note.textContent='Choose a saved reusable treatment.';}),
   add=button('Add entered treatment',()=>addName(input.value));
  addSaved.disabled=true;choice.disabled=true;
  function drawCatalog(){
   const previous=choice.value;choice.replaceChildren();option(choice,'','Choose saved treatment…');
   const names=[...catalog].sort((a,b)=>a.localeCompare(b));for(const name of names)option(choice,name,name);
   if(names.includes(previous))choice.value=previous;
   choice.disabled=!names.length;addSaved.disabled=!names.length;
   datalist.replaceChildren(...names.map(n=>{const o=el('option');o.value=n;return o;}));
  }
  const saveCatalog=button('Save reusable treatment & add',async()=>{
   const name=input.value;if(!validTreatment(name)){note.textContent='Enter a valid generic treatment name.';return;}
   if(selected.length>=10&&!selected.some(x=>treatmentKey(x)===treatmentKey(name))){note.textContent='Remove a selected treatment before adding another.';return;}
   if(saveCatalog.disabled||busy||!alive(token)||!await confirm('Save this generic treatment name to this hospital’s reusable catalog? Do not include patient information.')||!alive(token)||busy)return;
   saveCatalog.disabled=true;try{
    const result=await saveTreatment(normalizeTreatment(name));if(!alive(token)||!result||!validTreatment(result.name))throw Error();
    if(!catalog.some(x=>treatmentKey(x)===treatmentKey(result.name)))catalog.push(result.name);drawCatalog();if(addName(result.name))note.textContent=result.added?'Saved reusable treatment and added to the draft.':'Existing saved treatment added to the draft.';
   }catch{if(alive(token))note.textContent='Catalog save unconfirmed. Add to this session only or retry.';}finally{if(alive(token))saveCatalog.disabled=false;}
  },true);
  controls.append(addSaved,saveCatalog,add);
  const earlier=sortedCourseSessions(snapshot.sessions).at(-1);
  if(earlier){
   const reuse=button('Reuse previous session treatments',async()=>{
    if(!alive(token)||busy||reuse.disabled)return;
    let names;try{names=reusableSessionTreatments(earlier.treatments,catalog);}catch(e){note.textContent=e.message;return;}
    reuse.disabled=true;
    try{if(!await confirm('Reuse only the '+names.length+' treatment name(s) recorded on '+earlier.session_date+' as this session’s draft? This replaces the selected treatment names. Review actual delivered treatment; dates, duration, outcomes, pain, home advice and appointment details are not copied.')||!alive(token)||busy)return;
     selected.splice(0,selected.length,...names);input.value='';drawChips();note.textContent='Previous names loaded as a draft. Remove or add treatments to match what was actually delivered.';
    }finally{if(alive(token))reuse.disabled=false;}
   });controls.append(reuse);
  }
  f.append(controls);input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();addName(input.value);}});void refreshCatalog(token,drawCatalog,note);
  const response=field(f,'Actual response / progress for this completed visit','textarea',{required:true,maxLength:600}),
   pain=field(f,'Pain score as actually recorded (optional, 0–10)','number',{min:0,max:10,step:1});
  const outcomes=extraSection(f,'Functional reassessment and home exercise adherence (optional)');
  outcomes.append(el('p','Record the clinician-selected measure and actual result/units. No validated instrument score, clinical recommendation or improvement judgement is generated.','muted'));
  const measureName=field(outcomes,'Functional measure name (optional)','text',{maxLength:100}),measureResult=field(outcomes,'Actual recorded result / units (optional)','text',{maxLength:160}),
   adherence=field(outcomes,'Home exercise adherence (optional)','select');
  for(const [value,label] of [['','Not assessed / not recorded'],['Patient reports following plan','Patient reports following plan'],['Patient reports partly following plan','Patient reports partly following plan'],['Patient reports not following plan','Patient reports not following plan'],['Patient unable to report','Patient unable to report']])option(adherence,value,label);
  const adherenceNote=field(outcomes,'Actual adherence observations / patient report (optional)','textarea',{maxLength:250});
  const readResponse=()=>composeSessionResponse({response:response.value,measureName:measureName.value,measureResult:measureResult.value,adherence:adherence.value,adherenceNote:adherenceNote.value});
  lengthHint(f,f,readResponse,600,'response and reassessment');
  const home=extraSection(f,'Clinician-prescribed home exercises and advice (optional)');
  home.append(el('p','Record actual instructions prescribed for this patient. No exercise, dosage, instruction or advice is copied or generated automatically.','muted'));
  const exercises=field(home,'Actual home exercises prescribed (optional)','textarea',{maxLength:600}),advice=field(home,'Actual home-care advice / instructions (optional)','textarea',{maxLength:600});
  const readHome=()=>composeSessionHomeCare({exercises:exercises.value,advice:advice.value});lengthHint(home,f,readHome,600,'home-care notes')();
  const next=field(f,'Next planned review / session date (optional)','date'),nextHint=el('p','This records the planned review date; it does not book an appointment.','muted');f.append(nextHint);
  function updateDate(){
   next.min=dayAfter(day.value);
   dateHint.textContent=snapshot.sessions.some(x=>x.session_date===day.value)?'A completed session is already saved for this date. Choose another actual completed date.':'Record only a completed session on or after the course start date.';
  }
  day.addEventListener('change',updateDate);updateDate();
  const sessionFeedback=el('p',undefined,'muted');sessionFeedback.setAttribute('role','status');const save=el('button','Save completed session','primary');save.type='submit';f.append(sessionFeedback,save);
  const request=crypto.randomUUID();
  const fail=message=>{sessionFeedback.textContent=message;warn(message);};
  f.onsubmit=async e=>{e.preventDefault();if(!alive(token)||busy||!f.reportValidity())return;
   if(input.value.trim()||!selected.length){note.textContent='Add at least one actual treatment to this session and clear the search before saving.';return;}
   let values;try{
    const duration=Number(minutes.value);if(!day.value||day.value<c.started_on||day.value>today()||!Number.isInteger(duration)||duration<1||duration>1440)throw Error('Choose the actual completed session date and duration.');
    if(snapshot.sessions.some(x=>x.session_date===day.value))throw Error('A completed session already exists for this date. Reopen the saved history.');
    if(next.value&&next.value<=day.value)throw Error('Next planned review must be after the completed session date.');
    values={course_id:c.id,request_key:request,session_date:day.value,minutes:duration,treatments:[...selected],response:readResponse(),next_session:next.value||null,pain_score:optionalCoursePain(pain.value),home_care:readHome(),appointment_id:visit.value||null,confirmed:true};
   }catch(e){fail(e.message||'Review completed session details.');return;}
   if(!await confirm('Save the actual completed physiotherapy session under this patient’s course? Review the documented treatment, response and any optional clinician-entered instructions. The saved session is append-only.')||!alive(token)||busy)return;
   busy=true;save.disabled=true;setBusy(true);sessionFeedback.textContent='Saving actual completed session…';
   try{const r=await api('add_session',values);if(!alive(token))return;if(!r?.session_id)throw Error('Session save unconfirmed.');await showCourse(c.id);}
   catch(e){if(alive(token))fail(e.message||'Completed session could not be confirmed. Reopen before retrying.');}
   finally{busy=false;save.disabled=false;if(alive(token))unlock();}
  };
 }
 patient.onchange=()=>void list();
 return {panel};
}
