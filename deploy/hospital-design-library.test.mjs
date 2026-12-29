import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../auth/hospital-design-library.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../auth/hospital-design-library.css',import.meta.url),'utf8');
assert(!/\.innerHTML\b|\.outerHTML\b|insertAdjacentHTML|document\.write\(/.test(source),'no HTML injection paths');
class Node{
 constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.attrs={};this.dataset={};this.style={setProperty(k,v){this[k]=v;}};this.className='';this.value='';this.hidden=false;this.disabled=false;this._text='';this.parentNode=null;this.root=false;}
 get isConnected(){return this.root||!!this.parentNode?.isConnected;}
 get textContent(){return this._text+this.children.map(x=>x.textContent).join('');}
 set textContent(v){this._text=String(v);this.children.forEach(x=>{x.parentNode=null;});this.children=[];}
 append(...nodes){for(const n of nodes){n.parentNode=this;this.children.push(n);}}
 replaceChildren(...nodes){this.textContent='';this.append(...nodes);}
 remove(){if(this.parentNode){this.parentNode.children=this.parentNode.children.filter(n=>n!==this);this.parentNode=null;}}
 setAttribute(k,v){this.attrs[k]=String(v);}
 querySelector(s){return traverse(this,n=>s.startsWith('#')&&n.id===s.slice(1))[0]||null;}
}
function traverse(root,pred){return [...(pred(root)?[root]:[]),...root.children.flatMap(x=>traverse(x,pred))];}
const document={createElement:tag=>new Node(tag)};
const {HOSPITAL_DESIGN_TEMPLATES:T,mountHospitalDesignLibrary:mount,renderHospitalDesignPreview:render,getHospitalDesignTemplate:get}=new Function('document',source.replace(/^export\s+/gm,'')+';return {HOSPITAL_DESIGN_TEMPLATES,mountHospitalDesignLibrary,renderHospitalDesignPreview,getHospitalDesignTemplate};')(document);
const exact=['general_hospital','physiotherapy','dental','ophthalmology','dermatology','ent','pediatrics','orthopedics','gynecology','cardiology','neurology','urology','diagnostics','multi_specialty','gastroenterology','nephrology','mental_health','oncology','emergency_care','respiratory'];
assert.deepEqual(T.map(x=>x.key),exact);assert.equal(new Set(T.map(x=>x.title)).size,20);assert(T.every(x=>x.designVersion===1));assert.equal(get('nonexistent'),null);assert(css.includes('#hospital-design-library .kpm-design-steps'));
for(const t of T){const n=new Node('div');render(n,t.key);assert.equal(n.children[0].dataset.templateKey,t.key);assert(n.textContent.includes(t.clinic));assert(n.textContent.includes(t.panel));assert(n.textContent.includes('Preview only'));assert(!traverse(n,x=>['BUTTON','INPUT','SELECT'].includes(x.tagName)).length,'preview is read-only');}
const clone=x=>JSON.parse(JSON.stringify(x));
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002',C='00000000-0000-4000-8000-000000000003';
function backend(){
 const templates=T.map(x=>({template_key:x.key,design_version:1,approved:false,concept_reviewed:true}));
 const assignments={
 [A]:{template_key:null,design_version:null,revision:0,plan_key:'enterprise',plan_eligible:true,plan_status:'active',plan_revision:7,plan_modules:['consultations','reports']},
 [B]:{template_key:null,design_version:null,revision:0,plan_key:null,plan_eligible:false,plan_status:'missing',plan_revision:0,plan_modules:[]},
 [C]:{template_key:'dental',design_version:1,revision:4,plan_key:'basic',plan_eligible:false,plan_status:'expired',plan_revision:2,plan_modules:['patients']}
 };
 const calls=[];
 const api={async rpc(name,{h,op,payload}){assert.equal(name,'kpm_hospital_design_template');calls.push(clone({h,op,payload}));const catalog=templates.find(t=>t.template_key===payload.template_key),a=assignments[h];
  if(op==='list'){assert.equal(h,null);return {data:clone({templates})};}
  if(op==='get'){assert(a);return {data:clone(a)};}
  if(op==='approve'){assert.equal(h,null);assert.equal(payload.confirmed,true);assert.equal(payload.design_version,1);catalog.approved=true;return {data:clone(catalog)};}
  if(op==='set'){assert.equal(payload.confirmed,true);assert(a);assert(catalog.approved);assert.equal(payload.expected_revision,a.revision);if(payload.expected_plan_revision!==a.plan_revision)return {error:{code:'40001',message:'stale plan'}};assert(a.plan_eligible);a.template_key=payload.template_key;a.design_version=payload.design_version;a.revision++;return {data:clone(a)};}
  if(op==='clear'){assert.equal(payload.confirmed,true);assert(a);assert.equal(payload.expected_revision,a.revision);assert(!Object.hasOwn(payload,'expected_plan_revision'));a.template_key=null;a.design_version=null;a.revision++;return {data:clone(a)};}
  throw Error('unexpected RPC '+op);
 }};
 return {api,templates,assignments,calls};
}
const root=()=>{const n=new Node('main');n.root=true;return n;};
const hs=[{id:A,name:'Sample A'},{id:B,name:'Sample B'},{id:C,name:'Expired C'}];
const byLabel=(n,label)=>{const x=traverse(n,z=>z.attrs['aria-label']===label)[0];assert(x,'missing '+label);return x;};
const byButton=(n,label)=>{const x=traverse(n,z=>z.tagName==='BUTTON'&&z.textContent===label)[0];assert(x,'missing '+label);return x;};
const changeClient=async(n,id)=>{const sel=byLabel(n,'Client hospital');sel.value=id;await sel.onchange();};
const preview=(n,name)=>byLabel(n,'Preview '+name).onclick();
const writeOps=calls=>calls.filter(x=>['approve','set','clear'].includes(x.op));
const x=backend(), r=root(), prompts=[],changed=[];
let decision=false,live=true;
const handle=await mount(r,{hospitals:hs,c:x.api,confirm:async(msg)=>{prompts.push(msg);return decision;},isCurrent:()=>live,onChanged:v=>changed.push(v)});
assert.equal(x.calls.length,1);assert.equal(writeOps(x.calls).length,0);assert.equal(traverse(r,z=>z.className.includes('kpm-design-card')&&!z.className.includes('mark')).filter(z=>z.tagName==='BUTTON').length,20);
preview(r,'Physiotherapy');assert(byButton(r,'Assign design to client').disabled,true);assert.equal(writeOps(x.calls).length,0);
await changeClient(r,A);assert(r.textContent.includes('Enterprise · Active — eligible for assignment.'));assert(byButton(r,'Assign design to client').disabled);
assert(!byButton(r,'Approve reviewed design version').disabled);await byButton(r,'Approve reviewed design version').onclick();assert.equal(writeOps(x.calls).length,0);
decision=true;await byButton(r,'Approve reviewed design version').onclick();assert.deepEqual(writeOps(x.calls),[{h:null,op:'approve',payload:{template_key:'physiotherapy',design_version:1,confirmed:true}}]);assert(!byButton(r,'Assign design to client').disabled);
decision=false;await byButton(r,'Assign design to client').onclick();assert.equal(writeOps(x.calls).length,1);
decision=true;await byButton(r,'Assign design to client').onclick();
assert.deepEqual(writeOps(x.calls)[1],{h:A,op:'set',payload:{template_key:'physiotherapy',design_version:1,expected_revision:0,expected_plan_revision:7,confirmed:true}});
assert(r.textContent.includes('Physiotherapy · version 1 · revision 1'));assert(byButton(r,'Assign design to client').disabled);assert.deepEqual(changed,[{hospitalId:A,templateKey:'physiotherapy',designVersion:1,revision:1}]);
await changeClient(r,B);assert(r.textContent.includes('No assigned plan'));assert(byButton(r,'Assign design to client').disabled);await byButton(r,'Assign design to client').onclick();assert.equal(writeOps(x.calls).length,2);
await changeClient(r,C);assert(r.textContent.includes('Basic · Expired'));assert(byButton(r,'Assign design to client').disabled);assert(!byButton(r,'Return to legacy layout').disabled);await byButton(r,'Return to legacy layout').onclick();
assert.deepEqual(writeOps(x.calls)[2],{h:C,op:'clear',payload:{expected_revision:4,confirmed:true}});
assert.equal(x.assignments[C].template_key,null);assert.equal(x.assignments[C].plan_status,'expired');
const search=byLabel(r,'Search hospital designs');search.value='cardiology';search.oninput();assert(byLabel(r,'Preview Cardiology'));assert(!traverse(r,z=>z.attrs['aria-label']==='Preview Physiotherapy').length);search.value='';search.oninput();
const filter=byLabel(r,'Filter design approval');filter.value='approved';filter.onchange();assert.equal(traverse(r,z=>z.tagName==='BUTTON'&&z.attrs['aria-label']?.startsWith('Preview ')).length,1);filter.value='all';filter.onchange();
assert(prompts.every(x=>!x.includes('undefined')));handle.destroy();assert(!r.children.length);
// Unknown/outdated server version must be preview-only, even if approved. Missing plan fields also fail closed.
const stale=backend();stale.templates.find(t=>t.template_key==='physiotherapy').approved=true;stale.templates.find(t=>t.template_key==='physiotherapy').design_version=2;
delete stale.assignments[A].plan_eligible;delete stale.assignments[A].plan_revision;
const rr=root();await mount(rr,{hospitals:hs,c:stale.api,confirm:async()=>true,selectedHospitalId:A});preview(rr,'Physiotherapy');assert(rr.textContent.includes('differs from this reviewed visual'));assert(byButton(rr,'Approve reviewed design version').disabled);assert(byButton(rr,'Assign design to client').disabled);assert(rr.textContent.includes('not verified'));await byButton(rr,'Assign design to client').onclick();assert.equal(writeOps(stale.calls).length,0);
// Plan revision changes between read and assignment. Backend rejects; UI requires verification before retry.
const race=backend();race.templates.find(t=>t.template_key==='physiotherapy').approved=true;const r3=root();await mount(r3,{hospitals:hs,c:race.api,confirm:async()=>true,selectedHospitalId:A});preview(r3,'Physiotherapy');race.assignments[A].plan_revision++;
await byButton(r3,'Assign design to client').onclick();assert.equal(race.assignments[A].template_key,null);assert(r3.textContent.includes('changed'));assert(byButton(r3,'Assign design to client').disabled);assert.equal(writeOps(race.calls)[0].payload.expected_plan_revision,7);
// Rejected get / list and unavailable authorization do not silently enable controls.
const broken=backend(),r4=root(), orig=broken.api.rpc;broken.api.rpc=async(name,args)=>args.op==='list'?{error:{code:'42501',message:'forbidden'}}:orig(name,args);
await mount(r4,{hospitals:hs,c:broken.api,confirm:async()=>{throw Error('must not confirm');},selectedHospitalId:A});preview(r4,'Physiotherapy');assert(byButton(r4,'Assign design to client').disabled);assert(byButton(r4,'Approve reviewed design version').disabled);
// Route cancellation while confirmation is pending: no write.
const route=backend(),r5=root();let current=true;route.templates[0].approved=true;await mount(r5,{hospitals:hs,c:route.api,confirm:async()=>{current=false;return true;},isCurrent:()=>current,selectedHospitalId:A});preview(r5,'General Hospital');await byButton(r5,'Assign design to client').onclick();assert.equal(writeOps(route.calls).length,0);
// Out-of-order selection load never displays a previous client's plan/assignment.
const delayed=backend(),r6=root();let releaseA;const rpcDelay=delayed.api.rpc;delayed.api.rpc=(name,args)=>args.op==='get'&&args.h===A?new Promise(resolve=>{releaseA=()=>rpcDelay(name,args).then(resolve);}):rpcDelay(name,args);
await mount(r6,{hospitals:hs,c:delayed.api,confirm:async()=>true});
const pending=changeClient(r6,A);await changeClient(r6,B);releaseA();await pending;assert(r6.textContent.includes('No assigned plan'));assert(!r6.textContent.includes('Enterprise · Active'));
console.log('PASS: exact 20 reviewed visual previews, read-only sample designs, verified plan gating, explicit separate approval/set/clear, optimistic plan revision, cancellation, stale scopes, filters, legacy rollback, no auto writes.');
