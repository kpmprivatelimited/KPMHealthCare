import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {hospitalDesignKeys,hospitalDesignIcon} from '../auth/hospital-design-workspace.js';
const src=readFileSync(new URL('../auth/production-setup.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../auth/hospital-design-workspace.css',import.meta.url),'utf8');
const html=readFileSync(new URL('../auth/production-setup.html',import.meta.url),'utf8');
const labelFunction=src.slice(src.indexOf('function updateAssignedNavigationLabels()'),src.indexOf('function configureNavigation()'));
class Element{constructor(tag){this.tagName=tag;this.attrs={};this.dataset={};this.children=[];}setAttribute(k,v){this.attrs[k]=String(v);}append(...nodes){this.children.push(...nodes);}replaceChildren(...nodes){this.children=nodes;}}
const doc={createElementNS:(_,tag)=>new Element(tag),createTextNode:text=>text};
test('SVGs have intrinsic dimensions before any route or stylesheet resolves',()=>{
 const icon=hospitalDesignIcon(doc,'calendar');assert.equal(icon.attrs.width,'20');assert.equal(icon.attrs.height,'20');assert.equal(icon.attrs.viewBox,'0 0 24 24');assert.match(css,/#production-shell \.production-sidebar \.nav>svg\{width:21px;height:21px;max-width:21px;max-height:21px/);
});
test('assigned sidebar presentation follows verified single-tenant design only, not temporary route state',()=>{
 const shell=new Element('div'),nodes=Object.fromEntries(['nav-overview','nav-security','nav-staff'].map(id=>[id,new Element('button')]));nodes['production-shell']=shell;
 const create=new Function('env','hospitalDesignKeys','hospitalDesignIcon',`let verifiedClinicalItems=env.items,workspaceMode=env.mode;const $=id=>env.nodes[id],document=env.doc,planNode=tag=>new env.Element(tag);${labelFunction};return updateAssignedNavigationLabels;`);
 const base={id:'hospital-a',approved:true,membership_active:true,hospital_active:true,plan_unavailable:false,plan_expired:false,role:'hospital_admin',design_template:'physiotherapy'};
 const run=(items,mode='hospital')=>create({nodes,doc,Element,items,mode},hospitalDesignKeys,hospitalDesignIcon)();
 for(const key of hospitalDesignKeys){run([{...base,design_template:key}]);assert.equal(shell.dataset.assignedNavigation,'true');assert.equal(nodes['nav-overview'].children[0].attrs.width,'20');delete shell.dataset.assignedDesign;assert.equal(shell.dataset.assignedNavigation,'true');}
 for(const [items,mode] of [[[...[]],'hospital'],[[{...base,design_template:null}],'hospital'],[[{...base,plan_expired:true}],'hospital'],[[base,{...base,id:'hospital-b'}],'hospital'],[[base,{...base,design_template:'general_hospital'}],'hospital'],[[base],'super'],[[base],'patient']]){run(items,mode);assert.equal(shell.dataset.assignedNavigation,undefined);assert.equal(nodes['nav-overview'].children[0].tagName,'span');}
 assert(src.slice(src.indexOf('function clearDesignRoute()'),src.indexOf('async function showDesignLibrary(')).includes("delete $('production-shell').dataset.assignedDesign"));assert(!src.slice(src.indexOf('function clearDesignRoute()'),src.indexOf('async function showDesignLibrary(')).includes('assignedNavigation'));
 assert.match(src,/function clearAccess\(\)\{\n\s*clearDesignRoute\(\);delete \$\('production-shell'\)\.dataset\.assignedNavigation/);
});
test('clinical module preload exactly matches both versioned imports',()=>{
 const preload=html.match(/href="\.\/(clinical-workspace\.js\?v=[^"]+)"/)[1];
 for(const match of src.matchAll(/import\('\.\/(clinical-workspace\.js\?v=[^']+)'\)/g))assert.equal(match[1],preload);
});
