// Run: node --test deploy/physio-brand-motion.test.mjs
// Synthetic DOM only; no image data from the client, no network or hospital records.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const js=readFileSync(new URL('../auth/production-setup.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../auth/dashboard.css',import.meta.url),'utf8');
const html=readFileSync(new URL('../auth/production-setup.html',import.meta.url),'utf8');
const start=js.indexOf('// Original KPM specialty illustration.');
const end=js.indexOf('export async function normalizeHospitalLogo',start);
assert.ok(start>=0&&end>start,'actual icon implementation found');
const body=js.slice(start,end);
function node(tag,id=''){
 return {tag,id,attrs:{},dataset:{},children:[],listeners:{},hidden:false,textContent:'',className:'',
 setAttribute(k,v){this.attrs[k]=String(v);},append(...x){this.children.push(...x);},replaceChildren(...x){this.children=x;this.textContent='';},
 contains(x){return this.children.includes(x);},addEventListener(event,fn){this.listeners[event]=fn;}};
}
function fixture(storage=new Map()){
 const mark=node('span','workspace-brand-mark'),toggle=node('button','workspace-brand-motion-toggle'),names={};
 for(const id of ['workspace-brand-name','workspace-top-brand','workspace-brand-caption'])names[id]=node('span',id);
 const lookup={...names,'workspace-brand-mark':mark,'workspace-brand-motion-toggle':toggle};
 const doc={createElementNS:(ns,tag)=>node(tag),createElement:tag=>node(tag),title:''};
 const session={getItem:k=>storage.has(k)?storage.get(k):null,setItem:(k,v)=>storage.set(k,v)};
 const api=new Function('$','document','sessionStorage','workspaceMode','workspaceBrandName',body+'\nreturn {renderWorkspaceIcon,setWorkspaceBrand,renderProfileLogo,workspaceIconKind};')(id=>lookup[id],doc,session,null,'');
 return {mark,toggle,storage,...api};
}
test('original physiotherapy fallback is SVG, inherits theme, and has separate subtle motion groups',()=>{
 const f=fixture();f.renderWorkspaceIcon('Uma Physio Care');
 const svg=f.mark.children[0];assert.equal(f.mark.dataset.specialty,'physio');assert.equal(svg.tag,'svg');assert.equal(svg.attrs.stroke,'currentColor');
 assert.equal(svg.attrs['aria-hidden'],'true');assert.equal(svg.attrs.href,undefined);
 assert.deepEqual(svg.children.map(x=>x.attrs.class),['workspace-physio-trace','workspace-physio-figure']);
 assert.equal(f.toggle.hidden,false);assert.equal(f.toggle.textContent,'Pause logo motion');
});
test('visible pause control toggles aria-pressed and survives a tab refresh',()=>{
 const f=fixture();f.renderWorkspaceIcon('Physiotherapy');f.toggle.listeners.click();
 assert.equal(f.mark.dataset.motionPaused,'true');assert.equal(f.toggle.attrs['aria-pressed'],'true');assert.equal(f.toggle.textContent,'Resume logo motion');
 const restored=fixture(f.storage);restored.renderWorkspaceIcon('Physio clinic');assert.equal(restored.mark.dataset.motionPaused,'true');
 restored.toggle.listeners.click();assert.equal(restored.mark.dataset.motionPaused,'false');assert.equal(restored.toggle.textContent,'Pause logo motion');
});
test('existing verified custom logo overrides illustration, never animates; image failure uses normal fallback',()=>{
 const f=fixture();
 // A fake prefix in a synthetic DOM exercises the existing validated-image path; not a real uploaded image.
 f.setWorkspaceBrand('Physio clinic',false,{logo_png:'iVBORw0KGgoAAAA'});
 const img=f.mark.children[0];assert.equal(img.tag,'img');assert.equal(img.className,'hospital-custom-logo');
 assert.equal(f.toggle.hidden,true);f.toggle.listeners.click();assert.equal(f.toggle.hidden,true);
 img.onerror();assert.equal(f.mark.children[0].tag,'svg');assert.equal(f.toggle.hidden,false);
});
test('non-physio specialty and platform marks stay unchanged and do not expose animation control',()=>{
 const f=fixture();
 for(const [name,kind] of [['Dental Clinic','dental'],['Eye Care','eye'],['Heart Care Center','heart'],['Children Clinic','child'],['General Hospital','hospital']]){
  f.renderWorkspaceIcon(name);assert.equal(f.mark.dataset.specialty,kind);assert.equal(f.toggle.hidden,true);
  assert.notEqual(f.mark.children[0].attrs.class,'workspace-physio-mark');
 }
 f.renderWorkspaceIcon('KPM Platform',true);assert.equal(f.mark.textContent,'+');assert.equal(f.toggle.hidden,true);
});
test('motion is scoped, supports pause and reduced-motion, and is disabled for print',()=>{
 const motion=css.slice(css.indexOf('/* Original SVG physiotherapy fallback only'));
 assert.match(motion,/data-motion-paused=true/);assert.match(motion,/animation-play-state:paused/);
 assert.match(motion,/@media\(prefers-reduced-motion:reduce\)\{[^\n]*animation:none!important/);
 assert.match(motion,/@media print\{[^\n]*animation:none!important/);
 assert.match(motion,/workspace-brand-motion-toggle\[hidden\]\{display:none!important\}/);
 assert.doesNotMatch(motion,/\.hospital-custom-logo\s*\{/);
 assert.match(html,/id="workspace-brand-motion-toggle"[^>]*hidden[^>]*aria-pressed="false"/);
 assert.match(html,/dashboard\.css\?v=physio-logo-motion1/);
 assert.match(html,/production-setup\.js\?v=physio-course-motion1/);
});
