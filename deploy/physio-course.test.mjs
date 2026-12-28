import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const helper=read('auth/physio-report.js'),course=read('auth/physio-course.js'),adapter=read('auth/demo/demo-assets/adapter.js'),clinical=read('auth/clinical-workspace.js'),sql=read('deploy/physio-courses.sql');
const {ageAtVisit,normalizeTreatment,treatmentKey,validTreatment}=new Function(helper.replace(/^export\s+/gm,'')+';return {ageAtVisit,normalizeTreatment,treatmentKey,validTreatment};')();
const courseSource=course.replace(/^import .*?;\s*$/gm,'').replace(/^export\s+/gm,'');
const {courseReportLayout,composeCourseAssessment,composeCourseCarePlan,composeSessionResponse,composeSessionHomeCare,optionalCoursePain,reusableSessionTreatments,sessionReviewText}=new Function('ageAtVisit','normalizeTreatment','treatmentKey','validTreatment',courseSource+';return {courseReportLayout,composeCourseAssessment,composeCourseCarePlan,composeSessionResponse,composeSessionHomeCare,optionalCoursePain,reusableSessionTreatments,sessionReviewText};')(ageAtVisit,normalizeTreatment,treatmentKey,validTreatment);
let seq=0;const crypto={randomUUID:()=>('00000000-0000-4000-8000-'+String(++seq).padStart(12,'0'))};const clone=x=>JSON.parse(JSON.stringify(x));
const {createAdapter,H,D,D2,P,U}=new Function('createReportPdf','crypto','structuredClone',adapter.replace(/^import .*?;\s*$/gm,'').replace(/^export\s+/gm,'')+';return {createAdapter,H,D,D2,P,U};')(()=>{},crypto,clone);
const c=createAdapter(),today=new Date(Date.now()+19800000).toISOString().slice(0,10),request=crypto.randomUUID(),call=(op,payload)=>c.rpc('kpm_physio_course_workflow',{h:H,op,payload});
const created={patient_id:P,request_key:request,started_on:today,assessment:'Synthetic initial assessment',functional_goal:'Synthetic functional goal',care_plan:'Synthetic treatment plan',planned_visits:3,confirmed:true};
let r=await call('create',created);assert(!r.error);const id=r.data.course_id;r=await call('create',created);assert.equal(r.data.course_id,id);assert((await call('create',{...created,request_key:crypto.randomUUID()})).error);
const entry={course_id:id,request_key:crypto.randomUUID(),session_date:today,minutes:25,treatments:['Manual therapy','Therapeutic exercise'],response:'Synthetic recorded response',confirmed:true};r=await call('add_session',entry);assert(!r.error);const session=r.data.session_id;r=await call('add_session',entry);assert.equal(r.data.session_id,session);assert((await call('add_session',{...entry,request_key:crypto.randomUUID()})).error);
r=await call('list',{patient_id:P});assert.equal(r.data[0].completed_count,1);r=await call('get',{course_id:id});const snapshot=r.data;assert.equal(snapshot.completed_count,1);const layout=courseReportLayout(snapshot,{id:P,date_of_birth:'1980-01-01'});assert.equal(layout.physio.completed,'1');assert.equal(layout.physio.reference,'Nil');assert.equal(layout.sessionRows[0][2],'Manual therapy · Therapeutic exercise');assert.throws(()=>courseReportLayout({...snapshot,completed_count:99},{id:P}));
const reportId=crypto.randomUUID();assert((await call('create_report',{course_id:id,report_id:reportId,expected_fingerprint:'stale',confirmed:true})).error);r=await call('create_report',{course_id:id,report_id:reportId,expected_fingerprint:snapshot.fingerprint,confirmed:true});assert(!r.error);assert.equal(r.data.report_id,reportId);r=await call('create_report',{course_id:id,report_id:crypto.randomUUID(),expected_fingerprint:snapshot.fingerprint,confirmed:true});assert.equal(r.data.report_id,reportId);assert.equal(r.data.already_saved,true);assert.equal(c.state().reports.find(x=>x.id===reportId).released,false);
c.setActor(D2);assert((await call('get',{course_id:id})).error);c.setActor(U);assert((await call('list',{patient_id:P})).error);c.setActor(D);assert(!(await call('close',{course_id:id,close_note:'Synthetic closure',confirmed:true})).error);assert((await call('add_session',{...entry,request_key:crypto.randomUUID()})).error);
assert(clinical.includes('mountPhysioCourseWorkspace'));assert(clinical.includes("expected_fingerprint:snapshot.fingerprint"));assert(clinical.includes("storage.upload(expected,file,{contentType:'application/pdf',upsert:false})"));assert(sql.includes('unique(hospital_id,course_id,session_date)'));assert(sql.includes('unique(hospital_id,course_id,snapshot_fingerprint)'));assert(sql.includes("a.user_id=actor and a.active"));assert(sql.includes('kpm_private.physio_course_report_bindings'));assert.equal(course,read('auth/demo/demo-assets/physio-course.js'));
console.log('PASS durable physiotherapy course workflow: demo adapter actual create/reopen, daily sessions, saved counts, stale/same snapshot safeguards, private reports, doctor ownership, closure, exact PDF layout data.');

// Structured optional fields use the same existing RPC columns: no schema change, inferred advice,
// fabricated defaults, copied clinical response, or silent truncation.
assert.equal(composeCourseAssessment({assessment:'Historical plain note'}),'Historical plain note');
assert.equal(composeCourseCarePlan({plan:'Historical plain plan'}),'Historical plain plan');
assert.equal(composeSessionResponse({response:'Historical actual response'}),'Historical actual response');
assert.equal(composeSessionHomeCare({}),null);
assert.equal(optionalCoursePain(''),null);assert.equal(optionalCoursePain(0),0);assert.throws(()=>optionalCoursePain(11));assert.throws(()=>optionalCoursePain(2.5));
assert.throws(()=>composeCourseAssessment({assessment:'Actual assessment',measureName:'Measure only'}));
assert.throws(()=>composeSessionResponse({response:'Actual response',measureResult:'Result without name'}));
assert.throws(()=>composeCourseAssessment({assessment:'x'.repeat(2000),objective:'Additional actual finding'}));
assert.throws(()=>composeSessionResponse({response:'x'.repeat(600),adherence:'Reported actual adherence'}));
assert.throws(()=>composeSessionHomeCare({exercises:'x'.repeat(600)}));
const previous=['manual therapy','Therapeutic exercise'];assert.deepEqual(reusableSessionTreatments(previous,['Manual therapy']),['Manual therapy','Therapeutic exercise']);assert.deepEqual(previous,['manual therapy','Therapeutic exercise']);
assert.throws(()=>reusableSessionTreatments(['']));assert.throws(()=>reusableSessionTreatments(Array.from({length:11},(_,i)=>'Treatment '+i)));
assert.equal(sessionReviewText({response:'Actual response',pain_score:0,home_care:null,next_session:null}),'Actual response\nRecorded pain score: 0/10');
assert.equal(sessionReviewText({response:'Actual response',pain_score:null,home_care:null,next_session:null}),'Actual response');

// Exercise actual course renderer against the isolated demo adapter. Synthetic DOM and fake patients only.
function dom(tag,text=''){
 const n={tagName:tag.toUpperCase(),children:[],attrs:{},listeners:{},textContent:text,className:'',value:'',disabled:false,isConnected:true,hidden:false,open:false,
  append(...x){this.children.push(...x);},replaceChildren(...x){this.children=x;},
  setAttribute(k,v){this.attrs[k]=String(v);},addEventListener(k,fn){(this.listeners[k]??=[]).push(fn);},
  reportValidity(){return true;},get options(){return this.children.filter(x=>x?.tagName==='OPTION');}};
 return n;
}
const document={createElement:tag=>dom(tag),createTextNode:value=>dom('#text',String(value))};
const {mountPhysioCourseWorkspace}=new Function('ageAtVisit','normalizeTreatment','treatmentKey','validTreatment','document','crypto',courseSource+';return {mountPhysioCourseWorkspace};')(ageAtVisit,normalizeTreatment,treatmentKey,validTreatment,document,crypto);
const root=dom('main'),confirmations=[],apiCalls=[],catalogWrites=[];
const patient=c.state().patients.find(x=>x.id===P);
assert(patient?.full_name&&patient?.mrn,'synthetic fixture patient required');
const api=async(op,payload)=>{apiCalls.push([op,clone(payload)]);const result=await call(op,payload);if(result.error)throw Error(result.error.message||String(result.error));return result.data;};
const scope={live:true};
const mounted=await mountPhysioCourseWorkspace(root,{patients:[patient],today:()=>today,api,loadCatalog:async()=>['Manual therapy','Therapeutic exercise'],
 saveTreatment:async name=>{catalogWrites.push(name);return {name,added:true};},isCurrent:()=>scope.live,confirm:async msg=>{confirmations.push(msg);return true;},
 previewActions:()=>dom('button','Preview saved course PDF'),generateReport:async()=>({}),demo:true,verifiedClinicianName:'Synthetic verified clinician'});
const all=(n,pred)=>[...(pred(n)?[n]:[]),...n.children.flatMap(x=>all(x,pred))];
const byLabel=(host,label)=>{const x=all(host,n=>n.attrs['aria-label']===label)[0];assert(x,'missing field: '+label);return x;};
const byButton=(host,text)=>{const x=all(host,n=>n.tagName==='BUTTON'&&n.textContent===text)[0];assert(x,'missing button: '+text);return x;};
const byForm=(host,title)=>{const x=all(host,n=>n.tagName==='FORM'&&n.children.some(z=>z.tagName==='H3'&&z.textContent===title))[0];assert(x,'missing form: '+title);return x;};
const set=(host,label,value)=>{byLabel(host,label).value=String(value);};
const tick=()=>new Promise(r=>setTimeout(r,0));
const waitFor=async predicate=>{for(let i=0;i<30;i++){if(predicate())return;await tick();}throw Error('synthetic UI did not settle');};
const yesterday=new Date(new Date(today+'T00:00:00Z').getTime()-86400000).toISOString().slice(0,10);
set(mounted.panel,'Assigned patient',P);byLabel(mounted.panel,'Assigned patient').onchange();
await waitFor(()=>all(root,n=>n.tagName==='FORM'&&n.children.some(z=>z.textContent==='Start treatment course')).length);
let courseForm=byForm(root,'Start treatment course');
set(courseForm,'Initial assessment date',yesterday);set(courseForm,'Presenting concern / actual initial assessment','Synthetic patient-reported concern');
set(courseForm,'Patient-agreed functional goal','Synthetic agreed functional goal');
set(courseForm,'Subjective findings / symptoms (optional)','Synthetic subjective finding');
set(courseForm,'Objective / functional baseline (optional)','Synthetic objective baseline');
set(courseForm,'Baseline pain score as recorded (optional, 0–10)',0);
set(courseForm,'Functional measure name (optional)','Synthetic clinician-selected measure');
set(courseForm,'Actual recorded result / units (optional)','Synthetic actual baseline result');
set(courseForm,'Precautions / relevant context (optional)','Synthetic reviewed context');
set(courseForm,'Clinician-entered treatment process / care plan','Synthetic actual plan');
set(courseForm,'Actual initial home plan (optional)','Synthetic actual initial home instructions');
set(courseForm,'Planned number of visits',4);
await courseForm.onsubmit({preventDefault(){}});
await waitFor(()=>all(root,n=>n.tagName==='FORM'&&n.children.some(z=>z.textContent==='Record next completed session')).length);
const structuredCreate=apiCalls.find(([op,p])=>op==='create'&&p.functional_goal==='Synthetic agreed functional goal')[1];
assert.equal(structuredCreate.assessment,composeCourseAssessment({assessment:'Synthetic patient-reported concern',subjective:'Synthetic subjective finding',objective:'Synthetic objective baseline',baselinePain:0,measureName:'Synthetic clinician-selected measure',measureResult:'Synthetic actual baseline result',precautions:'Synthetic reviewed context'}));
assert.equal(structuredCreate.care_plan,composeCourseCarePlan({plan:'Synthetic actual plan',initialHome:'Synthetic actual initial home instructions'}));
const activeCourse=(await call('list',{patient_id:P})).data.find(x=>x.status==='active');assert(activeCourse);
assert.equal(activeCourse.assessment,structuredCreate.assessment);assert.equal(activeCourse.care_plan,structuredCreate.care_plan);
let sessionForm=byForm(root,'Record next completed session');
await waitFor(()=>!byLabel(sessionForm,'Saved reusable treatment').disabled);
set(sessionForm,'Session date (IST)',yesterday);set(sessionForm,'Actual treatment minutes',25);
set(sessionForm,'Saved reusable treatment','Manual therapy');byButton(sessionForm,'Add selected treatment').onclick();
set(sessionForm,'Search / enter another generic treatment name','Therapeutic exercise');byButton(sessionForm,'Add entered treatment').onclick();
set(sessionForm,'Actual response / progress for this completed visit','Synthetic observed response');
set(sessionForm,'Pain score as actually recorded (optional, 0–10)',0);
set(sessionForm,'Functional measure name (optional)','Synthetic clinician-selected measure');
set(sessionForm,'Actual recorded result / units (optional)','Synthetic actual reassessment result');
set(sessionForm,'Home exercise adherence (optional)','Patient reports partly following plan');
set(sessionForm,'Actual adherence observations / patient report (optional)','Synthetic actual adherence observation');
set(sessionForm,'Actual home exercises prescribed (optional)','Synthetic clinician-prescribed exercise instructions');
set(sessionForm,'Actual home-care advice / instructions (optional)','Synthetic clinician-entered advice');
set(sessionForm,'Next planned review / session date (optional)',today);
await sessionForm.onsubmit({preventDefault(){}});
await waitFor(()=>all(root,n=>n.tagName==='BUTTON'&&n.textContent==='Reuse previous session treatments').length);
assert([...byLabel(root,'Saved treatment course').options].some(o=>o.value===activeCourse.id&&o.textContent.includes('1/4 sessions')),'Course selector refreshes count immediately');
const first=(await call('get',{course_id:activeCourse.id})).data.sessions[0];
assert.equal(first.pain_score,0);assert.match(first.response,/Synthetic actual reassessment result/);assert.match(first.response,/Patient reports partly following plan/);
assert.match(first.home_care,/Clinician-prescribed home exercises/);assert.match(first.home_care,/Clinician-entered advice/);assert.equal(first.next_session,today);
const originalFirst=clone(first);
sessionForm=byForm(root,'Record next completed session');
await byButton(sessionForm,'Reuse previous session treatments').onclick();
assert(confirmations.some(x=>x.includes('outcomes, pain, home advice')&&x.includes('draft')));
assert.equal(all(sessionForm,n=>n.attrs['aria-label']==='Remove Manual therapy').length,1);
assert.equal(all(sessionForm,n=>n.attrs['aria-label']==='Remove Therapeutic exercise').length,1);
for(const label of ['Actual treatment minutes','Actual response / progress for this completed visit','Pain score as actually recorded (optional, 0–10)','Actual recorded result / units (optional)','Home exercise adherence (optional)','Actual home exercises prescribed (optional)','Actual home-care advice / instructions (optional)','Next planned review / session date (optional)','Link actual appointment (optional)'])assert.equal(byLabel(sessionForm,label).value,'','reuse must not copy '+label);
assert.equal(byLabel(sessionForm,'Session date (IST)').value,today);
assert.equal(catalogWrites.length,0,'prior-session reuse never writes to reusable hospital catalog');
set(sessionForm,'Actual treatment minutes',30);
set(sessionForm,'Actual response / progress for this completed visit','Synthetic independent second response');
await sessionForm.onsubmit({preventDefault(){}});
await waitFor(()=>all(root,n=>n.className==='kpm-physio-history-card').length===2);
assert([...byLabel(root,'Saved treatment course').options].some(o=>o.value===activeCourse.id&&o.textContent.includes('2/4 sessions')),'Course selector count matches two saved sessions');
const structured=(await call('get',{course_id:activeCourse.id})).data;
assert.equal(structured.sessions.length,2);assert.deepEqual(structured.sessions[0],originalFirst,'previous completed session is immutable');
assert.equal(structured.sessions[1].response,'Synthetic independent second response');assert.equal(structured.sessions[1].pain_score,null);assert.equal(structured.sessions[1].home_care,null);assert.equal(structured.sessions[1].next_session,null);
assert.deepEqual(structured.sessions[1].treatments,originalFirst.treatments);
const report=courseReportLayout(structured,patient);
assert.equal(report.sessionRows.length,2);assert.match(report.sessionRows[0][3],/Recorded pain score: 0\/10/);assert.match(report.sessionRows[0][3],/Synthetic clinician-entered advice/);assert.match(report.sessionRows[0][3],/Next review date:/);
assert.equal(report.sessionRows[1][3],'Synthetic independent second response');
assert(all(root,n=>n.className==='kpm-physio-identity').length===1);assert(all(root,n=>n.className==='kpm-physio-course-grid').length===1);
const progress=all(root,n=>n.tagName==='PROGRESS')[0];assert.equal(progress.value,2);assert.equal(progress.max,4);
assert.match(read('auth/dashboard.css'),/\.kpm-physio-course-grid\{display:grid/);
assert.match(read('auth/dashboard.css'),/@media\(max-width:1060px\)\{#clinical-workspace \.kpm-physio-course-grid\{grid-template-columns:minmax\(0,1fr\)/);
assert.match(read('auth/demo/demo-assets/dashboard.css'),/\.kpm-physio-course-grid\{display:grid/);
for(const path of ['auth/dashboard.css','auth/demo/demo-assets/dashboard.css']){const css=read(path);assert.match(css,/--physio-blue:#1b6485;--physio-teal:#08766d/);assert.match(css,/#clinical-workspace :is\(\.kpm-physio-session-editor,\.kpm-physio-session-history\) \.primary:not\(\.kpm-dialog-danger\)\{background:#1b6485/);}
console.log('PASS structured optional clinician-entered notes, baseline pain/function, initial HEP, treatment dropdown, explicit prior-treatment reuse, true append-only persistence, longitudinal report, optional fields blank, responsive course UI.');
