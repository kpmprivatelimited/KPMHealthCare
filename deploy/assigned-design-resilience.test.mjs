import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {hospitalDesignKeys} from '../auth/hospital-design-workspace.js';
const source=readFileSync(new URL('../auth/production-setup.js',import.meta.url),'utf8');
const scope=source.slice(source.indexOf('function assignedDesignScopes('),source.indexOf('function configureNavigation()')).replace(/import\('\.\/clinical-workspace\.js\?v=design-library1[^']*'\)/g,"Promise.resolve(env.mod)");
const retry=source.slice(source.indexOf('function resolvedDesignKey('),source.indexOf('async function hospitalPlanItems('));
class Node{
 constructor(tag,text){this.tagName=tag.toUpperCase();this.textContent=text||'';this.children=[];this.dataset={};this.hidden=false;}
 append(...nodes){for(const n of nodes){n.remove();n.parentNode=this;this.children.push(n);}}
 prepend(n){n.remove();n.parentNode=this;this.children.unshift(n);}
 replaceChildren(...nodes){for(const n of this.children)n.parentNode=null;this.children=[];this.append(...nodes)}
 remove(){if(this.parentNode){const p=this.parentNode;p.children=p.children.filter(n=>n!==this);this.parentNode=null;}}
 setAttribute(){}
}
const defer=()=>{let resolve,reject;const promise=new Promise((r,j)=>{resolve=r;reject=j});return {promise,resolve,reject};};
const tick=()=>new Promise(r=>setImmediate(r));
function fixture({response={data:{template_key:'physiotherapy',design_version:1}},appointments={data:[]},gate=true,initial=null,mode='hospital'}={}){
 const nodes=Object.fromEntries(['hospital-design-host','hospital-overview','hospital-admin','production-shell'].map(x=>[x,new Node('section')]));
 const host=nodes['hospital-design-host'],old=new Node('article','Legacy tools');host.hidden=true;nodes['hospital-overview'].append(host,old);
 let renders=[],reads=[],changed=0,nav=0;
 const item={id:'H1',name:'Fixture Physio',approved:true,membership_active:true,hospital_active:true,plan_unavailable:false,plan_expired:false,plan_key:'enterprise',role:'hospital_admin',design_template:initial};
 const client={rpc:async(name,args)=>{reads.push([name,args]);if(name==='kpm_hospital_design_template')return typeof response==='function'?response():response;if(name==='kpm_clinical_ready')return {data:gate};throw Error(name)},from(name){assert.equal(name,'appointments');const chain={select(){return chain},eq(_,id){assert.equal(id,'H1');return chain},gte(){return chain},order(){return chain},limit(){return appointments}};return chain}};
 const execute=new Function('env',`let {client,host,old,nodes,renders,hospitalDesignKeys,verifiedClinicalItems,mode,mod,configured,navigated}=env;
  let designRouteSeq=1,accessVersion=1,workspaceMode=mode,workspaceBrandName='Clinic',designLegacyDetails=null;
  const $=id=>nodes[id],idleRemaining=()=>100,planNode=(tag,text)=>new env.Node(tag,text),planAction=(text,fn)=>Object.assign(planNode('button',text),{onclick:fn}),planOptions=()=>{},clearDesignRoute=()=>{},setWorkspaceTab=()=>{},selectHospitalTheme=()=>Promise.resolve();
  const clinical={allowed:()=>['appointments','patients'],configure:()=>configured()};
  const mountHospitalDesignWorkspace=(host,opts)=>{renders.push(opts);host.append(planNode('div',opts.templateKey));return true};
  ${retry}${scope}
  return {run:()=>showAssignedHospitalDesign({}),abort:()=>{designRouteSeq++},items:()=>verifiedClinicalItems};`)({client,host,old,nodes,renders,hospitalDesignKeys,verifiedClinicalItems:[item],mode,mod:{permittedModules:()=>[{id:'appointments'},{id:'patients'}]},Node,configured:()=>changed++,navigated:()=>nav++});
 return {...execute,host,old,nodes,renders,reads,changed:()=>changed};
}
test('new assignment shown on existing session and visit data does not block layout',async()=>{
 const visits=defer(),f=fixture({initial:null,appointments:visits.promise});
 const run=f.run();await tick();assert.equal(f.renders.length,1);assert.equal(f.renders[0].appointments,null);
 assert.equal(f.renders[0].templateKey,'physiotherapy');assert.equal(f.nodes['production-shell'].dataset.assignedDesign,'physiotherapy');assert.equal(f.host.hidden,false);assert.equal(f.items()[0].design_template,'physiotherapy');assert.equal(f.changed(),1);assert.equal(f.old.parentNode.tagName,'DETAILS');
 visits.resolve({data:[]});await run;assert.deepEqual(f.renders[1].appointments,[]);
});
test('appointment query failure keeps the assigned dashboard available',async()=>{
 const visits=defer(),f=fixture({appointments:visits.promise,initial:'physiotherapy'});
 const run=f.run();await tick();visits.reject(new Error('fixture network failure'));await run;
 assert.equal(f.renders.length,1);assert.equal(f.host.hidden,false);assert.equal(f.nodes['production-shell'].dataset.assignedDesign,'physiotherapy');
});
test('assignment request retries instead of silent legacy fallback',async()=>{
 let n=0;const f=fixture({response:()=>++n===1?{error:true}:{data:{template_key:'physiotherapy',design_version:1}}});await f.run();assert.equal(n,2);assert.equal(f.renders[0].templateKey,'physiotherapy');
});
test('failed verification reports retry with existing tools intact, no clinical query',async()=>{
 const f=fixture({response:{error:true},initial:'physiotherapy'});await f.run();
 assert.equal(f.renders.length,0);assert.equal(f.old.parentNode,f.nodes['hospital-overview']);assert.match(f.host.children[0].children[0].textContent,/could not be checked/);assert.equal(f.host.children[0].children[1].textContent,'Retry design');assert.equal(f.reads.some(([name])=>name==='kpm_clinical_ready'),false);
});
test('cleared assignment restores legacy, gate failure does not grant clinical rights',async()=>{
 const f=fixture({response:{data:{template_key:null,design_version:null}},initial:'physiotherapy'});await f.run();assert.equal(f.renders.length,0);assert.equal(f.host.hidden,true);assert.equal(f.items()[0].design_template,null);
 const g=fixture({gate:false});await g.run();assert.equal(g.renders.length,0);assert.match(g.host.children[0].children[0].textContent,/clinical access could not be verified/);assert.equal(g.old.parentNode,g.nodes['hospital-overview']);
});
test('late response after route exit cannot mount a stale tenant layout',async()=>{
 const d=defer(),f=fixture({response:()=>d.promise});const run=f.run();f.abort();d.resolve({data:{template_key:'physiotherapy',design_version:1}});await run;assert.equal(f.renders.length,0);
});
