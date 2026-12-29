import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createClientOffboarding,permanentDeletionEligible} from '../auth/client-offboarding.js';
const source=readFileSync(new URL('../auth/client-offboarding.js',import.meta.url),'utf8'),html=readFileSync(new URL('../auth/production-setup.html',import.meta.url),'utf8'),setup=readFileSync(new URL('../auth/production-setup.js',import.meta.url),'utf8');
assert(html.includes('id="nav-offboarding" data-tab="offboarding" hidden'));
assert(setup.includes("if(tab==='offboarding'&&workspaceMode==='super')"));
assert(setup.includes("$('nav-offboarding').hidden=workspaceMode!=='super'"));
assert(!/\.innerHTML\b|\.outerHTML\b|insertAdjacentHTML|document\.write\(/.test(source));
class Node{
 constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.attrs={};this.className='';this.value='';this.hidden=false;this.disabled=false;this._text='';this.parentNode=null;this.root=false;this.ownerDocument=doc;}
 get isConnected(){return this.root||!!this.parentNode?.isConnected;}
 get textContent(){return this._text+this.children.map(x=>x.textContent).join('');}
 set textContent(v){this._text=String(v);this.children.forEach(x=>{x.parentNode=null;});this.children=[];}
 append(...nodes){for(const n of nodes){n.parentNode=this;this.children.push(n);}}
 replaceChildren(...nodes){this.textContent='';this.append(...nodes);}
 setAttribute(k,v){this.attrs[k]=String(v);}
}
const doc={createElement:tag=>new Node(tag)};
const root=()=>{const h=new Node('main');h.root=true;return h;};
const walk=(x,p)=>[...(p(x)?[x]:[]),...x.children.flatMap(c=>walk(c,p))];
const button=(h,name)=>{const b=walk(h,x=>x.tagName==='BUTTON'&&x.textContent===name)[0];assert(b,'missing '+name);return b;};
const fill=(container,name,value)=>{const entry=walk(container,x=>x.tagName==='LABEL'&&x._text===name)[0];assert(entry,'missing field '+name);entry.children[0].value=value;};
const tick=()=>new Promise(r=>setTimeout(r,0));
const A='00000000-0000-0000-0000-000000000001',B='00000000-0000-0000-0000-000000000002';
const hs=[{id:A,name:'Sample A'},{id:B,name:'Sample B'}];
const initial=(id,code)=>({hospital_id:id,hospital_code:code,state:'none',revision:0});
const data={[A]:initial(A,'A-1'),[B]:initial(B,'B-1')}, calls=[];
let approved=false,live=true,error=false;const changed=[];
const client={async rpc(name,{h,op,payload}){
 assert.equal(name,'kpm_client_offboarding');calls.push({h,op,payload});
 if(op==='list')return {data:{cases:Object.values(data).filter(x=>x.state!=='none')}};
 if(op==='get')return {data:{...data[h]}};
 if(error)return {error:{message:'Stale revision'}};
 assert.equal(payload.confirmed,true);assert.equal(payload.expected_revision,data[h].revision);assert.equal(payload.hospital_code,data[h].hospital_code);
 const c=data[h];c.revision++;c.case_id='synthetic-case';
 if(op==='start'){c.state='preparing';c.authorization_recorded=true;}
 if(op==='record_preliminary_export')c.preliminary_export_recorded=true;
 if(op==='suspend'){c.state='suspended';c.hospital_access_active=false;c.retention_hold=true;}
 if(op==='record_clearance'){Object.assign(c,{retention_hold:payload.retention_hold,retain_until:payload.retain_until,retention_review_recorded:true,final_export_recorded:true,backup_review_recorded:true});}
 if(op==='request_permanent_delete'){c.state='purge_requested';c.not_before='2099-01-01';c.can_cancel=true;}
 if(op==='cancel'){c.state='cancelled';c.can_cancel=false;c.hospital_access_active=payload.restore_access===true;}
 return {data:{...c}};
}};
const h=root(),ctl=createClientOffboarding({host:h,client,allowed:()=>live,confirm:async()=>approved,onChanged:(id,c)=>changed.push([id,c.state])});
const writes=()=>calls.filter(x=>!['get','list'].includes(x.op));
await ctl.show(hs,A);assert.equal(writes().length,0);
let b=button(h,'Start offboarding');fill(b.parentNode,'Client authorization reference','AUTH-1');
fill(b.parentNode,'Type hospital code to confirm','B-1');await b.onclick();assert.equal(writes().length,0);
fill(b.parentNode,'Type hospital code to confirm','A-1');await b.onclick();assert.equal(writes().length,0);
approved=true;await b.onclick();assert.equal(writes().length,1);assert.equal(writes()[0].h,A);assert(button(h,'Suspend hospital').disabled);
b=button(h,'Record export handoff');fill(b.parentNode,'Preliminary export / encrypted backup reference','EXP-001');fill(b.parentNode,'Type hospital code to confirm','A-1');await b.onclick();
b=button(h,'Suspend hospital');assert(!b.disabled);fill(b.parentNode,'Type hospital code to confirm','A-1');await b.onclick();assert(h.textContent.includes('Suspended'));assert(button(h,'Request permanent deletion').disabled);
b=button(h,'Record retention and final handoff');for(const [name,v] of [['Final export handoff reference','FINAL-1'],['Retention decision evidence reference','REV-001'],['Retain records until','2020-01-01'],['Backup disposition review reference','BACK-001'],['Type hospital code to confirm','A-1']])fill(b.parentNode,name,v);
walk(b.parentNode,x=>x.tagName==='INPUT'&&x.type==='checkbox')[0].checked=false;
await b.onclick();assert(!button(h,'Request permanent deletion').disabled);
b=button(h,'Request permanent deletion');fill(b.parentNode,'Type permanent deletion phrase','DELETE B-1');fill(b.parentNode,'Type hospital code to confirm','A-1');await b.onclick();assert.equal(writes().filter(x=>x.op==='request_permanent_delete').length,0);
fill(b.parentNode,'Type permanent deletion phrase','DELETE A-1');await b.onclick();assert.equal(data[A].state,'purge_requested');assert(h.textContent.includes('not yet erased'));assert(!walk(h,x=>x.tagName==='BUTTON'&&x.textContent==='Request permanent deletion').length);assert.equal(data[B].state,'none');
assert(button(h,'Cancel offboarding'));b=button(h,'Cancel offboarding');fill(b.parentNode,'Type hospital code to confirm','A-1');walk(b.parentNode,x=>x.tagName==='INPUT'&&x.type==='checkbox')[0].checked=true;await b.onclick();assert.equal(data[A].state,'cancelled');assert.equal(data[A].hospital_access_active,true);
ctl.hide();assert.equal(h.children.length,0);
await ctl.show(hs,B);assert(h.textContent.includes('Sample B'));b=button(h,'Start offboarding');fill(b.parentNode,'Client authorization reference','AUTH-B');fill(b.parentNode,'Type hospital code to confirm','B-1');error=true;await b.onclick();assert(h.textContent.includes('Stale revision'));assert.equal(data[B].state,'none');error=false;
let otherRoot=root(), otherCtl;
otherCtl=createClientOffboarding({host:otherRoot,client,allowed:()=>true,confirm:async()=>{otherCtl.hide();return true;}});
await otherCtl.show(hs,B);b=button(otherRoot,'Start offboarding');fill(b.parentNode,'Client authorization reference','AUTH-B');fill(b.parentNode,'Type hospital code to confirm','B-1');const before=writes().length;await b.onclick();assert.equal(writes().length,before);
data[B]={...data[B],state:'purge_requested',case_id:'locked',not_before:'2020-01-01',can_cancel:false,revision:3};await ctl.show(hs,B);assert(h.textContent.includes('not yet erased'));assert.equal(walk(h,x=>x.tagName==='BUTTON'&&x.textContent==='Cancel offboarding').length,0);
live=false;await ctl.show(hs,B);assert.equal(h.children.length,0);assert.equal(writes().length,before);
assert.equal(permanentDeletionEligible({state:'suspended',retention_hold:true}),false);
assert.equal(permanentDeletionEligible({...data[A],state:'suspended',retain_until:'2099-01-01'}),false);
console.log('PASS: Super Admin route, no writes on opening/selection, explicit code and confirmation, handoff/suspension/retention gates, deletion request not erasure, canceled/stale route, cross-hospital scope and backend error.');
