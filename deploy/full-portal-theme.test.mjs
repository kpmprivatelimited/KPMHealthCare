// Synthetic-only, no PHI/network/storage. Validates palette contrast and the
// exact tenant theme controller transitions used by production and demo routes.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const source=read('auth/hospital-theme.js');
const api=new Function(source.replace(/^export /gm,'')+';return {selectHospitalTheme,clearHospitalThemeSession,rememberHospitalTheme,currentThemeHospital,resolveHospitalTheme,themeContrast};')();
const calls=[],responses=[];
const client={rpc(n,{h}){assert.equal(n,'kpm_hospital_theme');calls.push(h);return new Promise(res=>responses.push({h,res}));}};
function fakeRoot(){const values=new Map(),writes=[],meta={content:'',setAttribute(k,v){this[k]=v;}};return {dataset:{},style:{setProperty(k,v){values.set(k,v);writes.push(['set',k,v]);},removeProperty(k){values.delete(k);writes.push(['remove',k]);}},ownerDocument:{querySelector(){return meta;}},values,writes,meta};}
const root=fakeRoot();api.clearHospitalThemeSession(root);
let a=api.selectHospitalTheme(client,'A',{root});assert.equal(root.dataset.hospitalThemePending,'true');assert(!root.dataset.hospitalTheme);
responses.shift().res({data:{theme_key:'custom',custom_color:'#ffdd00',secondary_color:'#6a2479',editable:true},error:null});await a;assert.equal(root.dataset.hospitalTheme,'custom');assert(!root.dataset.hospitalThemePending);
let before=calls.length,writes=root.writes.length;await api.selectHospitalTheme(client,'A',{root});assert.equal(calls.length,before);assert.equal(root.writes.length,writes);
const saved={key:'custom',customColor:'#ff00aa',secondaryColor:'#224466'},savedAccent=api.resolveHospitalTheme(saved).accent;
api.rememberHospitalTheme('A',saved,root);assert.equal(root.values.get('--theme-accent'),savedAccent);assert(!root.dataset.hospitalThemePending);await api.selectHospitalTheme(client,'A',{root});assert.equal(calls.length,before);assert.equal(root.values.get('--theme-accent'),savedAccent);
let b=api.selectHospitalTheme(client,'B',{root});assert.equal(root.dataset.hospitalThemePending,'true');assert(!root.dataset.hospitalTheme);assert(!root.values.has('--theme-accent'));
await api.selectHospitalTheme(client,'A',{root});assert.equal(root.values.get('--theme-accent'),savedAccent);assert(!root.dataset.hospitalThemePending);
responses.shift().res({data:{theme_key:'blue'},error:null});await b;assert.equal(api.currentThemeHospital(),'A');assert.equal(root.values.get('--theme-accent'),savedAccent);
let b2=api.selectHospitalTheme(client,'B',{root});responses.shift().res({data:{theme_key:'forest'},error:null});await b2;assert.equal(root.values.get('--theme-accent'),api.resolveHospitalTheme('forest').accent);assert.equal(api.currentThemeHospital(),'B');
let c=api.selectHospitalTheme(client,'C',{root});api.clearHospitalThemeSession(root);responses.shift().res({data:{theme_key:'plum'},error:null});await c;assert(!root.dataset.hospitalTheme);assert(!root.dataset.hospitalThemePending);assert(!root.values.has('--theme-accent'));
// Simulate a fresh authenticated reload fetching the persisted exact tenant.
let r=api.selectHospitalTheme(client,'A',{root});assert.equal(root.dataset.hospitalThemePending,'true');responses.shift().res({data:{theme_key:'custom',custom_color:'#ff00aa',secondary_color:'#224466'},error:null});await r;assert.equal(root.values.get('--theme-accent'),savedAccent);
let failed=api.selectHospitalTheme(client,'ERR',{root});responses.shift().res({data:null,error:{message:'Synthetic offline'}});await failed;assert.equal(root.dataset.hospitalThemePending,'true');assert.equal(root.dataset.hospitalThemeError,'true');assert(!root.dataset.hospitalTheme);api.clearHospitalThemeSession(root);assert(!root.dataset.hospitalThemePending);
let minText=99,minBorder=99;
for(let i=0;i<4096;i++){
 const x='#'+((i*4099)%0xffffff).toString(16).padStart(6,'0'),y='#'+((i*131071)%0xffffff).toString(16).padStart(6,'0'),t=api.resolveHospitalTheme({key:'custom',customColor:x,secondaryColor:y});
 const pairs=[[t.accent,'#ffffff'],[t.accent,t.pale],[t.accent,t.surface],[t.navy,t.pale],[t.ink,t.surface],[t.muted,t.surface],[t.hover,'#ffffff'],[t.sidebar,t.sidebarMuted],[t.sidebarActive,'#ffffff']];
 const mt=Math.min(...pairs.map(([a,b])=>api.themeContrast(a,b))),mb=Math.min(api.themeContrast(t.controlBorder,'#ffffff'),api.themeContrast(t.controlBorder,t.surface));minText=Math.min(minText,mt);minBorder=Math.min(minBorder,mb);assert(mt>=4.5);assert(mb>=3);
}
const css=read('auth/dashboard.css'),themeCSS=css.slice(css.indexOf('/* Hospital theme: all authenticated'));
for(const selector of ['.production-workspace','.production-sidebar','.primary','.secondary','input:not([type=checkbox])','input[type=checkbox]','table.care-records th','.patient-hospital-card','.care-tabs','.clinic-ops-form','.pharmacy-category-panel','.invoice-preview','.plan-term-grid','.hospital-profile-preview','.kpm-dialog-header','dialog::backdrop','#production-shell','#shell'])assert(themeCSS.includes(selector),'Missing portal theme coverage: '+selector);
for(const semantic of ['.security-state.on','.security-state.off','.clinical-status-active','.release-feedback[data-kind=error]','.plan-upgrade-badge','.kpm-dialog-danger'])assert(!themeCSS.includes(':root[data-hospital-theme] '+semantic),'Semantic status unexpectedly remapped: '+semantic);
const production=read('auth/production-setup.js'),clinical=read('auth/clinical-workspace.js'),demo=read('auth/demo/demo-assets/portal.js');
assert(production.includes('Promise.all([preloadVerifiedTheme(plannedItems,version)'));assert(production.includes('await preloadVerifiedTheme(own.items,version)'));
const route=production.slice(production.indexOf('function setWorkspaceTab('),production.indexOf("$('production-nav').addEventListener"));
assert(!route.includes('clearWorkspaceTheme()'));assert(route.includes('applyWorkspaceThemeFor'));assert(production.includes("show('done',true)"));assert(clinical.includes("if(mode==='super'||!selected||!getClient)neutralHospitalTheme()"));assert(clinical.includes('themeReady=selectHospitalTheme'));assert(clinical.includes('await selectHospitalTheme(c,h'));assert(demo.includes('await selectHospitalTheme(c,H'));assert(demo.includes('clearHospitalThemeSession()'));
assert(!/localStorage\s*\.\s*(setItem|getItem|removeItem)/.test(source));
console.log('PASS full portal theme: first paint, same-tenant navigation, save, tenant switch, stale response, logout/reload, '+4096+' contrast pairs; min text '+minText.toFixed(4)+' border '+minBorder.toFixed(4)+'.');
