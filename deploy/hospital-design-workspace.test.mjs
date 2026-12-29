import test from 'node:test';
import assert from 'node:assert/strict';
import {
 hospitalDesignKeys,hospitalDesignModuleOrder,mountHospitalDesignWorkspace,resetHospitalDesignWorkspace
} from '../auth/hospital-design-workspace.js';

// Deliberately dependency-free minimal DOM contract, not a visual browser claim.
class Node {
 constructor(doc,tag){this.ownerDocument=doc;this.tagName=tag;this.children=[];this.dataset={};this.className='';this.attributes={};this.handlers={};this._text='';this.parent=null;this.style={values:{},setProperty:(k,v)=>this.style.values[k]=v};}
 set textContent(x){this._text=x;this.children=[];}get textContent(){return this._text+this.children.map(x=>x.textContent).join(' ');}
 append(...nodes){for(const n of nodes){this.children.push(n);n.parent=this;}}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(c=>c!==this);this.parent=null;}
 setAttribute(k,v){this.attributes[k]=v;}
 addEventListener(k,cb){this.handlers[k]=cb;}
 click(){this.handlers.click?.();}
 get isConnected(){return this===this.ownerDocument.documentElement||!!this.parent?.isConnected;}
}
function dom(){
 const doc={createElement:tag=>new Node(doc,tag),createElementNS:(_,tag)=>new Node(doc,tag)};
 doc.documentElement=new Node(doc,'html');const root=doc.createElement('div');doc.documentElement.append(root);
 return{doc,root};
}
const allowed=['patients','appointments','consultation','lab','treatment-courses','reports','prescriptions','pharmacy','followups','billing','notifications','patient-app'];
const now=new Date('2026-12-29T05:00:00Z');
function walk(n){return [n,...n.children.flatMap(walk)];}
const actions=n=>walk(n).filter(x=>x.dataset.designModule);
function setup(key='physiotherapy',options={},root=dom().root){
 const calls=[];let current=true;const opts={
 templateKey:key,hospitalId:'h-one',hospitalName:'Registered Hospital',allowedModuleIds:allowed,navigate:(...a)=>calls.push(a),isCurrent:()=>current,today:now,...options
 };
 const mounted=mountHospitalDesignWorkspace(root,opts);
 return {root,calls,opts,mounted,cancel:()=>{current=false;}};
}
const record=(status='scheduled',h='h-one')=>({hospital_id:h,scheduled_at:'2026-12-29T06:30:00Z',status,patientName:'Patient One',doctorName:'Doctor One'});

test('exact 20 reviewed specialty keys render, with real distinct modes and no sample data',()=>{
 assert.deepEqual(hospitalDesignKeys,['general_hospital','physiotherapy','dental','ophthalmology','dermatology','ent','pediatrics','orthopedics','gynecology','cardiology','neurology','urology','diagnostics','multi_specialty','gastroenterology','nephrology','mental_health','oncology','emergency_care','respiratory']);
 const titles=new Set(),modes=new Set(),palettes=new Set();
 for(const key of hospitalDesignKeys){
  const {root,mounted}=setup(key);
  assert.equal(mounted,true);const p=root.children[0];
  assert.equal(p.dataset.templateKey,key);modes.add(p.dataset.designMode);
  titles.add(walk(p).find(x=>x.tagName==='h1').textContent);
  palettes.add(p.style.values['--dw-accent']);
  assert.match(p.textContent,/Registered Hospital/);assert.doesNotMatch(p.textContent,/Sample Patient|Sample Hospital|Uma Physio Care/);
  assert.match(p.textContent,/not available|does not create treatment rights/i);
  assert.deepEqual(new Set(actions(p).map(x=>x.dataset.designModule)),new Set(allowed));
 }
 assert.equal(titles.size,20);assert.equal(modes.size,4);assert.ok(palettes.size>=15);
});
test('pure module ordering filters unknown values, deduplicates and preserves authorization',()=>{
 for(const key of [...hospitalDesignKeys,null,'__proto__','unassigned']){
  assert.deepEqual(new Set(hospitalDesignModuleOrder(key,['billing','patients','billing','ward_admission','__proto__'])),new Set(['patients','billing']));
 }
 assert.equal(hospitalDesignModuleOrder('physiotherapy',['patients','appointments'])[0],'appointments');
 assert.equal(hospitalDesignModuleOrder('dermatology',['patients','consultation'])[0],'consultation');
 assert.deepEqual(hospitalDesignModuleOrder('physiotherapy',null),[]);
});
test('render exposes only exact provided enabled modules and no unsupported actions',()=>{
 for(const key of hospitalDesignKeys){
  const {root,calls}=setup(key,{allowedModuleIds:['billing','reports','not_real']});
  const buttons=actions(root);assert.deepEqual(new Set(buttons.map(x=>x.dataset.designModule)),new Set(['billing','reports']));
  for(const b of buttons)b.click();
  assert.ok(calls.length);assert.ok(calls.every(([id,scope])=>['billing','reports'].includes(id)&&scope.hospitalId==='h-one'));
 }
 const {root}=setup('dental',{allowedModuleIds:[]});assert.equal(actions(root).length,0);
 assert.match(root.textContent,/No enabled clinical workspaces/);
});
test('unassigned legacy, invalid template or invalid hospital leaves original content intact',()=>{
 const {root,doc}=dom();const old=doc.createElement('p');old.textContent='Existing dashboard';root.append(old);
 for(const key of [null,'legacy','__proto__','constructor',undefined]){assert.equal(setup(key,{templateKey:key},root).mounted,false);assert.deepEqual(root.children,[old]);}
 assert.equal(setup('dental',{hospitalName:''},root).mounted,false);assert.deepEqual(root.children,[old]);
 assert.equal(setup('dental',{},root).mounted,true);assert.equal(root.children.length,2);
 resetHospitalDesignWorkspace(root);assert.deepEqual(root.children,[old]);
});
test('old detached controls cannot navigate after reset or a tenant switch',()=>{
 const {root,calls,opts}=setup('general_hospital');const oldButton=actions(root)[0];
 oldButton.click();assert.equal(calls.length,1);
 const next=setup('dental',{hospitalId:'h-two',hospitalName:'Second Hospital'},root);oldButton.click();assert.equal(calls.length,1);
 assert.match(root.textContent,/Second Hospital/);assert.doesNotMatch(root.textContent,/Registered Hospital/);
 const stale={...opts,isCurrent:()=>false};
 assert.equal(mountHospitalDesignWorkspace(root,stale),false);assert.match(root.textContent,/Second Hospital/);
 const b=actions(root)[0];b.click();assert.equal(next.calls.length,1);assert.equal(next.calls[0][1].hospitalId,'h-two');
 resetHospitalDesignWorkspace(root);b.click();assert.equal(next.calls.length,1);
});
test('navigation rechecks the current view and optional host gate',()=>{
 const x=setup('physiotherapy',{canNavigate:()=>false});actions(x.root)[0].click();assert.equal(x.calls.length,0);
 const y=setup('physiotherapy');y.cancel();actions(y.root)[0].click();assert.equal(y.calls.length,0);
});
test('only same-hospital authorized appointments contribute time/status/count; names explicit opt-in',()=>{
 const args={appointments:[record(),record('completed')],appointmentHospitalId:'h-one'};
 const x=setup('physiotherapy',args);assert.match(x.root.textContent,/Scheduled/);assert.match(x.root.textContent,/Completed/);
 assert.doesNotMatch(x.root.textContent,/Patient One|Doctor One/);assert.match(x.root.textContent,/Today’s loaded visits 2/);
 const y=setup('physiotherapy',{...args,includeAppointmentNames:true});assert.match(y.root.textContent,/Patient One/);assert.match(y.root.textContent,/Doctor One/);
 const b=setup('ophthalmology',{...args,includeAppointmentNames:true});assert.match(b.root.textContent,/Scheduled · 1/);
 const s=setup('dental',{...args});assert.match(s.root.textContent,/Tue,? 29 Dec,? 2026/);
});
test('foreign or mixed tenant row, invalid date/status, missing scope and no entitlement never expose rows',()=>{
 for(const opts of [
  {appointments:[record('scheduled','h-other')],appointmentHospitalId:'h-other'},
  {appointments:[record(),record('scheduled','h-other')],appointmentHospitalId:'h-one'},
  {appointments:[{...record(),scheduled_at:'bogus'}],appointmentHospitalId:'h-one'},
  {appointments:[record('unknown')],appointmentHospitalId:'h-one'},
  {appointments:[record()]},
  {appointments:[record()],appointmentHospitalId:'h-one',allowedModuleIds:['reports']}
 ]){
  const x=setup('physiotherapy',{...opts,includeAppointmentNames:true});assert.doesNotMatch(x.root.textContent,/Patient One|Doctor One/);
  if(!opts.allowedModuleIds)assert.match(x.root.textContent,/Appointment data has not been loaded/);
 }
});
test('selected hospital palette preserved without global style writes',()=>{
 const {root,doc}=dom();doc.documentElement.dataset.hospitalTheme='plum';
 const x=setup('physiotherapy',{},root),p=x.root.children[0];assert.match(p.style.values['--dw-accent'],/^var\(--theme-accent/);
 assert.deepEqual(doc.documentElement.style.values,{});
 const y=setup('physiotherapy',{theme:{accent:'#123456',navy:'#234567',pale:'#abcdef'}},root);
 assert.equal(y.root.children[0].style.values['--dw-accent'],'#123456');
 const z=setup('physiotherapy',{theme:null},root);assert.equal(z.root.children[0].style.values['--dw-accent'],'#087c83');
});
