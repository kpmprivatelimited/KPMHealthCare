import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const src=read('auth/demo/demo-assets/adapter.js').replace(/^import .*;\n/gm,'').replace(/^export /gm,'');
const {createAdapter,H,D,D2,U,L}=new Function(src+';return {createAdapter,H,D,D2,U,L};')();
const c=createAdapter();
const encounter=c.state().encounters[0], e=encounter.id;
const before=structuredClone(encounter), beforeAppointments=structuredClone(c.state().appointments);
const call=(op,payload={},extra={})=>c.rpc('kpm_consultation_followup',{h:H,e,op,payload,...extra});
const payload={due_at:new Date(Date.now()+86400000*9).toISOString(),instructions:'Fictional clinician-entered next step; sample only.',confirmed:true};
assert.deepEqual((await call('get')).data,{linked:false});
assert((await call('create',{...payload,confirmed:false})).error);
assert((await call('create',{...payload,due_at:'2020-01-01T00:00:00.000Z'})).error);
assert((await call('create',{...payload,instructions:' '})).error);
assert((await call('create',{...payload,instructions:'X'.repeat(1001)})).error);
assert((await call('create',payload,{h:'other'})).error);
assert((await call('create',payload,{e:'missing'})).error);
for(const actor of [D2,U,L]){c.setActor(actor);assert((await call('get')).error);assert((await call('create',payload)).error);}
c.setActor(D);
const saved=await call('create',payload);assert(!saved.error,saved.error?.message);assert(saved.data.linked);assert.equal(saved.data.already_linked,false);
const retry=await call('create',{...payload,instructions:'Different fictional entry'});assert.equal(retry.data.followup_id,saved.data.followup_id);assert.equal(retry.data.instructions,payload.instructions);assert(retry.data.already_linked);
assert.equal(c.state().consultation_followup_links.length,1);
assert.deepEqual(c.state().encounters[0],before);assert.deepEqual(c.state().appointments,beforeAppointments);
c.setActor(U);
const ownTask=(await c.from('followups').select('*').eq('id',saved.data.followup_id)).data[0];assert.equal(ownTask.instructions,payload.instructions);assert(!('encounter_id' in ownTask));assert((await c.from('consultation_followup_links').select('*')).error);
assert.deepEqual((await c.rpc('kpm_my_released_consultations',{h:H})).data,[]);
c.setActor(D);
const release=await c.rpc('kpm_sign_clinical_action',{h:H,op:'consultation_release',payload:{encounter_id:e,consent:true}});assert(!release.error,release.error?.message);
c.setActor(U);
const snapshots=(await c.rpc('kpm_my_released_consultations',{h:H})).data;assert.equal(snapshots.length,1);assert.equal(snapshots[0].care_plan,before.care_plan);assert(!('followup_id' in snapshots[0]));
for(const file of ['auth/clinical-workspace.js','auth/demo/demo-assets/clinical-workspace.js']){
 const ui=read(file), summary=ui.slice(ui.indexOf('function releasedVisitSummary(snapshot)'),ui.indexOf('const consultationRows='));
 assert(summary.includes("rpc('kpm_my_released_consultations',{})"));assert(summary.includes('ids.includes(y.patient_id)'));assert(summary.includes('y.release_id===snapshot.release_id'));assert(summary.includes('attempt!==request'));assert(!summary.includes('innerHTML'));assert(!summary.includes("fresh.clinical_note]"));assert(summary.includes('fresh.care_plan'));
 const controls=ui.slice(ui.indexOf('function linkedFollowupControls(record)'),ui.indexOf('function drawHistory()'));assert(controls.includes("confirmed:true"));assert(controls.includes('patient-facing'));assert(controls.includes('does not release'));
}
const sql=read('deploy/consultation-linked-followup.review.sql');
for(const token of ["enable row level security","revoke all on kpm_private.consultation_followup_links","for update","x.hospital_id=h and x.id=e and x.clinician_id=actor","active_consultation_doctor(h,actor)","assigned(h,enc.patient_id","subscription_current(h)","custom_module_allowed(h,'followups')","custom_module_allowed(h,'consultation')","payload->'confirmed'","insert into public.audit_events"])assert(sql.includes(token),token);
assert(!/update public\.(encounters|appointments|prescriptions)|insert into kpm_private\.consultation_release_snapshots/i.test(sql));
console.log('PASS fictional original doctor gate, wrong hospital/role/encounter denial, input validation, duplicate safety, unchanged encounter and appointment, private link, explicit patient task, existing consultation release and summary source checks.');
