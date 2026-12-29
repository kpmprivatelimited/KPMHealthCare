import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {hospitalDesignKeys} from '../auth/hospital-design-workspace.js';
const source=readFileSync(new URL('../auth/production-setup.js',import.meta.url),'utf8');
const scope=source.slice(source.indexOf('function assignedDesignScopes('),source.indexOf('async function showAssignedHospitalDesign('));
const keyFn=source.slice(source.indexOf('function resolvedDesignKey('),source.indexOf('async function optionalDesignAssignment('));
class Element{
 constructor(tag,id='',cls=''){this.tagName=tag.toUpperCase();this.id=id;this.className=cls;this.children=[];this.dataset={};this.hidden=false;this.attributes={};this.textContent='';this.value='';this.classList={add:x=>{if(!this.className.split(' ').includes(x))this.className=(this.className+' '+x).trim();},remove:x=>this.className=this.className.split(' ').filter(y=>y!==x).join(' '),contains:x=>this.className.split(' ').includes(x)};}
 append(...nodes){for(const n of nodes){if(!n)continue;n.remove();n.parentNode=this;this.children.push(n);}}
 prepend(...nodes){for(const n of [...nodes].reverse()){n.remove();n.parentNode=this;this.children.unshift(n);}}
 insertBefore(n,before){n.remove();const i=this.children.indexOf(before);assert(i>=0);n.parentNode=this;this.children.splice(i,0,n);}
 before(n){this.parentNode.insertBefore(n,this);}
 replaceWith(n){this.before(n);this.remove();}
 remove(){if(this.parentNode){const p=this.parentNode;p.children.splice(p.children.indexOf(this),1);this.parentNode=null;}}
 get isConnected(){return !!this.parentNode;}
 setAttribute(k,v){this.attributes[k]=v;}
 addEventListener(){}
 querySelectorAll(selector){const direct=selector.startsWith(':scope > '),criterion=selector.replace(':scope > ','');let nodes=[...this.children];if(!direct){for(let i=0;i<nodes.length;i++)nodes.push(...nodes[i].children);}
 const matches=n=>{if(criterion==='thead th')return n.tagName==='TH'&&n.parentNode?.tagName==='THEAD';if(criterion==='tr[data-staff-user-id]')return n.tagName==='TR'&&n.dataset.staffUserId;if(criterion==='label[for="staff-hospital"]')return n.tagName==='LABEL'&&n.attributes.for==='staff-hospital';if(criterion==='p:not(#staff-status)')return n.tagName==='P'&&n.id!=='staff-status';return criterion.startsWith('.')?n.className.split(' ').includes(criterion.slice(1)):criterion.startsWith('#')?n.id===criterion.slice(1):n.tagName===criterion.toUpperCase();};
 return nodes.filter(matches);}
 querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
}
const known=(id='hospital-a',key='physiotherapy')=>({id,approved:true,membership_active:true,hospital_active:true,plan_unavailable:false,plan_expired:false,plan_key:'premium',role:'hospital_admin',design_template:key});
function staffFixture(items){
 const shell=new Element('main','production-shell'),panel=new Element('section','staff-onboarding'),head=new Element('div','','panel-heading'),heading=new Element('h2'),table=new Element('div','','table-wrap'),theader=new Element('thead'),staffTable=new Element('tbody','staff-table'),form=new Element('form','staff-invite-form'),status=new Element('p','staff-status'),result=new Element('div','staff-invite-result'),intro=new Element('p'),label=new Element('label'),hospital=new Element('select','staff-hospital'),refresh=new Element('button','staff-refresh');
 label.setAttribute('for','staff-hospital');head.append(refresh);hospital.value='hospital-a';for(let i=0;i<5;i++){const th=new Element('th');th.textContent='Original '+i;theader.append(th);}table.append(theader,staffTable);
 const nodes={'staff-onboarding':panel,'production-shell':shell,'staff-invite-form':form,'staff-status':status,'staff-invite-result':result,'staff-hospital':hospital,'staff-refresh':refresh,'staff-table':staffTable};
 panel.append(head,intro,label,hospital,table,heading,form,status,result);
 const factory=(tag,text,cls)=>new Element(tag,'',cls);
 const api=new Function('env','hospitalDesignKeys',`const $=id=>env.nodes[id],planNode=env.factory,planAction=(text,fn)=>env.factory('button',text),document={createComment:()=>env.factory('#comment')},clinical={allowed:()=>['reports']},closeStaffDetail=()=>{};let activeStaffDetail=null,verifiedClinicalItems=env.items,workspaceMode='hospital';${scope};return {applyAssignedInnerDesign,restoreAssignedStaffLayout};`)({nodes,factory,items},hospitalDesignKeys);
 return {shell,panel,head,heading,table,theader,form,status,result,intro,nodes,api};
}
test('all 20 exact assigned keys reflow the original staff controls and restore the legacy order',()=>{
 for(const key of hospitalDesignKeys){
  const f=staffFixture([known('hospital-a',key)]),original=[...f.panel.children];
  f.api.applyAssignedInnerDesign('hospital-a');
  assert.equal(f.shell.dataset.assignedDesign,key);
  const work=f.panel.querySelector(':scope > .design-staff-workbench');assert(work);
  assert.equal(work.querySelector('.design-staff-list').querySelector('.table-wrap'),f.table);assert.equal(work.querySelector('.design-staff-invite').querySelector('#staff-invite-form'),f.form);assert.equal(work.querySelector('.design-staff-tabs').children.length,4);assert.equal(work.querySelector('.design-staff-details').tagName,'ASIDE');assert.deepEqual(f.theader.children.map(x=>x.textContent),['Staff name','Role','Login','Status','Action']);
  // Staff refresh inserts the live license notice before the existing form.
  const notice=new Element('div','staff-license-notice');work.querySelector('.design-staff-invite').insertBefore(notice,f.form);
  f.api.applyAssignedInnerDesign('hospital-a');assert.equal(f.panel.children.filter(x=>x.className==='design-staff-workbench').length,1);
  f.api.applyAssignedInnerDesign('hospital-b');
  assert.equal(f.shell.dataset.assignedDesign,undefined);assert.equal(f.panel.querySelector(':scope > .design-staff-workbench'),null);
  assert.deepEqual(f.panel.children.filter(x=>x!==notice),original);assert.equal(notice.parentNode,f.panel);assert.deepEqual(f.theader.children.map(x=>x.textContent),['Original 0','Original 1','Original 2','Original 3','Original 4']);
 }
});
test('legacy, unknown design, expired plan, inactive membership and wrong tenant do not alter staff DOM',()=>{
 for(const item of [known('hospital-a',null),known('hospital-a','unknown'),{...known(),plan_expired:true},{...known(),plan_unavailable:true},{...known(),membership_active:false},{...known(),hospital_active:false},{...known(),approved:false},{...known(),role:'patient'},known('hospital-b')]){
  const f=staffFixture([item]),before=[...f.panel.children];f.api.applyAssignedInnerDesign('hospital-a');assert.equal(f.shell.dataset.assignedDesign,undefined);assert.deepEqual(f.panel.children,before);
 }
});
const start=source.indexOf('let timer;const presentation=await Promise.race');
const end=source.indexOf('  }catch(e){if(same())status(e.message);}',start);
assert(start>=0&&end>start);
const patientBody=source.slice(start,end);
const runPatient=new Function('env','hospitalDesignKeys',`return async function(){const {h,version,accessVersion,workspaceMode,same,client,overview,clinical,optionalDesignAssignment,$}=env;let verifiedClinicalItems=overview.items; ${keyFn} ${patientBody};return verifiedClinicalItems;}`); 
test('a verified selected patient link gets presentation only for its active entitled plan; never changes another hospital',async()=>{
 for(const [plan,expected] of [[{term_status:'active',plan_key:'custom',modules:['patient-app']},'physiotherapy'],[{term_status:'expired',plan_key:'custom',modules:['patient-app']},undefined],[{term_status:'active',plan_key:'basic',modules:['patients']},undefined],[null,undefined]]){
  const shell=new Element('main'),nav=new Element('nav'),calls=[],scope=[{id:'h1',role:'patient'},{id:'h2',role:'patient'}];
  const env={h:{id:'h1'},version:1,accessVersion:1,workspaceMode:'patient',same:()=>true,client:{rpc:(name,args)=>{calls.push([name,args.h]);return Promise.resolve({data:plan,error:!plan});}},overview:{items:scope},clinical:{configure:(mode,items)=>calls.push([mode,items]),show:(mode,id,locked)=>calls.push([mode,id,locked])},optionalDesignAssignment:(h)=>{calls.push(['design',h]);return Promise.resolve({data:{design_version:1,template_key:'physiotherapy'}});},$:id=>id==='production-shell'?shell:nav};
  const items=await runPatient(env,hospitalDesignKeys)();assert.equal(shell.dataset.assignedDesign,expected);assert.equal(items[0].design_template,expected??null);assert.equal(items[1],scope[1]);assert.deepEqual(calls.filter(x=>x[0]==='design'||x[0]==='kpm_plan_access').map(x=>x[1]),['h1','h1']);assert.deepEqual(calls.at(-1),['patient-app','h1',true]);
 }
});
test('a stale link response cannot reapply design or navigate after hospital switch',async()=>{
 const shell=new Element('main'),nav=new Element('nav');let called=0;
 const env={h:{id:'h1'},version:1,accessVersion:1,workspaceMode:'patient',same:()=>false,client:{rpc:()=>Promise.resolve({data:{term_status:'active',plan_key:'custom',modules:['patient-app']}})},overview:{items:[{id:'h1',role:'patient'}]},clinical:{configure:()=>called++,show:()=>called++},optionalDesignAssignment:()=>Promise.resolve({data:{design_version:1,template_key:'physiotherapy'}}),$:id=>id==='production-shell'?shell:nav};
 await runPatient(env,hospitalDesignKeys)();assert.equal(called,0);assert.equal(shell.dataset.assignedDesign,undefined);
});
