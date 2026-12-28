// Synthetic integration checks for tenant profile, patient release, and feature wiring.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const live=read('auth/clinical-workspace.js'),demo=read('auth/demo/demo-assets/clinical-workspace.js');
for(const source of [live,demo]){
 const start=source.indexOf('export const modules='),end=source.indexOf('const el=',start);
 assert(start>=0&&end>start);
 const {workspaceModuleGroups}=new Function(source.slice(start,end).replace(/^export /gm,'')+';return {workspaceModuleGroups};')();
 const active={hospital_active:true,membership_active:true,approved:true,plan_unavailable:false,
  plan_modules:['patients','appointments','consultation','lab','reports','prescriptions','pharmacy','followups','billing','notifications','patient-app']};
 const doc={...active,id:'a',role:'doctor',workspace_key:'physiotherapy'},admin={...active,id:'a',role:'hospital_admin',workspace_key:'physiotherapy'};
 const p=workspaceModuleGroups([doc,admin]);assert(p.primary.some(m=>m.id==='treatment-courses'));assert(p.legacy.every(m=>['lab','prescriptions','pharmacy'].includes(m.id)));
 assert(!workspaceModuleGroups([admin]).primary.some(m=>m.id==='treatment-courses'));assert(workspaceModuleGroups([admin]).physioOnly,'Verified admin gets physiology workspace label without clinician privileges');
 assert(!workspaceModuleGroups([{...doc,plan_modules:['patients']}]).primary.some(m=>m.id==='treatment-courses'));
 assert(!workspaceModuleGroups([{...doc,custom_modules:['patients']}]).primary.some(m=>m.id==='treatment-courses'));
 assert(!workspaceModuleGroups([{...doc,workspace_key:'standard'}]).primary.some(m=>m.id==='treatment-courses'));
 const mixed=workspaceModuleGroups([doc,{...admin,id:'b',workspace_key:'standard'}]);assert.equal(mixed.legacy.length,0);
 assert(source.includes("physio:workflow.workspaceKey==='physiotherapy'"));
 assert(source.includes("series:workflow.workspaceKey==='physiotherapy'&&controls.p"));
 assert(source.includes('fetchPatientPhysioIds(c,h,releasedReports'));
 assert(source.includes("onPhysioReports:()=>{choose(2);selectRecords('physiotherapy');}"));
 assert(!source.includes('KPM Health Care • Check release status'));assert(!source.includes('CONSULTATION REPORT  |  KPM HEALTH CARE'));
}
for(const p of ['auth/report-pdf.js','auth/prescription-pdf.js','auth/demo/demo-assets/report-pdf.js','auth/demo/demo-assets/prescription-pdf.js'])assert(!/KPM HEALTH CARE\s*\|/i.test(read(p)),p+' has a product masthead');
const demoPortal=read('auth/demo/demo-assets/portal.js');assert(demoPortal.includes('for(const id of dashboardIds)'));assert(demoPortal.includes('grouped.primary.length?grouped.primary:grouped.legacy'));
const src=read('auth/demo/demo-assets/adapter.js').replace(/^import .*;\n/gm,'').replace(/^export /gm,'');
const {createAdapter,H,D,P,U}=new Function(src+';return {createAdapter,H,D,P,U};')();
const c=createAdapter();assert.equal(c.hospitalName(),'KPM Example Hospital — FICTIONAL DEMO');c.setWorkspaceProfile('physiotherapy');assert.equal((await c.rpc('kpm_hospital_profile',{h:H,op:'get',payload:{}})).data.display_name,'Sample Physio Care — FICTIONAL DEMO');const today=new Date(Date.now()+19800000).toISOString().slice(0,10);
const call=(op,payload)=>c.rpc('kpm_physio_course_workflow',{h:H,op,payload});
const created=await call('create',{patient_id:P,request_key:crypto.randomUUID(),started_on:today,assessment:'Fictional assessment',functional_goal:'Fictional goal',care_plan:'Fictional plan',planned_visits:3,confirmed:true});assert(!created.error,created.error?.message);
const course_id=created.data.course_id;
const entry=await call('add_session',{course_id,request_key:crypto.randomUUID(),session_date:today,minutes:20,treatments:['Fictional exercise'],response:'Fictional response',confirmed:true});assert(!entry.error,entry.error?.message);
const snap=await call('get',{course_id});const report_id=crypto.randomUUID();
const saved=await call('create_report',{course_id,report_id,expected_fingerprint:snap.data.fingerprint,confirmed:true});assert(!saved.error,saved.error?.message);
const ids=()=>c.rpc('kpm_my_released_physio_report_ids',{h:H,report_ids:[report_id,...c.state().reports.filter(x=>x.id!==report_id).map(x=>x.id)]});
assert((await ids()).error,'Doctor cannot use patient classifier');
c.setActor(U);assert.deepEqual((await ids()).data,[],'Draft is not a patient document');
c.setActor(D);const release=await c.rpc('kpm_sign_clinical_action',{h:H,op:'report_release',payload:{id:report_id,consent:true}});assert(!release.error,release.error?.message);
c.setActor(U);assert.deepEqual((await ids()).data,[report_id],'Only explicitly released own course PDF is classified');
assert((await c.rpc('kpm_my_released_physio_report_ids',{h:'other',report_ids:[report_id]})).error);
console.log('PASS reusable specialty profile, role/entitlement gates, profile-only scheduling & billing, no product mastheads, actual fictional draft/release patient classification.');
