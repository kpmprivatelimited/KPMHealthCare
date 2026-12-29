import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const js=read('auth/production-setup.js'),html=read('auth/production-setup.html'),clinical=read('auth/clinical-workspace.js');
assert(html.includes('<title>Opening secure workspace…</title>'));
assert(html.includes('<h1>Opening your healthcare workspace…</h1>'));
assert(html.includes('<strong>KPM Health Care</strong>')); // public login branding remains
assert(html.includes('id="nav-readiness" data-tab="readiness" hidden'));
assert(js.includes("nav-readiness').hidden=workspaceMode!=='super'"));
const route=js.slice(js.indexOf('function setWorkspaceTab('),js.indexOf("saveWorkspaceTab(tab);",js.indexOf('function setWorkspaceTab(')));
assert(route.includes("workspaceMode==='super'?['overview','create','hospitals','plans','invite','readiness','security','backups','designs','offboarding']"));
assert(route.includes("canManageStaff?['overview','staff','security']:['overview','security']"));
assert(js.includes("const showRelease=workspaceMode==='super'&&['security','readiness'].includes(tab)"));
for(const f of ['refreshReadiness','prepareReleaseDocuments','refreshReleaseDocuments'])assert(new RegExp('async function '+f+"\\(\\)\\{\\s*if\\(workspaceMode!=='super'\\)return;").test(js));
assert(clinical.includes("client.rpc('kpm_clinical_ready',{h:hospitalId})"));
assert(clinical.includes("if(error||data!==true){update();return;}"));
assert(clinical.includes('await renderClinicalRecords(body'));
assert(!clinical.includes("checks.append(ul,readinessButton())"));
assert(clinical.includes("mode==='super'?['module-readiness']"));
const gate=js.slice(js.indexOf('const plannedItems=await hospitalPlanItems(own.items)'),js.indexOf("status('Secure session established.');setWorkspaceLoading(false)"));
assert(gate.indexOf('Promise.all([preloadVerifiedTheme')<gate.indexOf("show('hospital-admin',true)"));
assert(gate.includes('preloadWorkspaceProfile(assigned[0].id)'));
assert(gate.includes("profile?.display_name||assigned[0].name"));
assert(js.includes("if(allSubscriptionsExpired()&&tab!=='security')"));
assert(!read('index.html').includes('aria-label="Production status"'));
for(const role of ['administrator','staff','patient','employee']){const page=read('dist/auth/'+role+'.html');assert(page.includes('<title>Opening secure workspace…</title>'));assert(page.includes('data-role-title='));}
console.log('PASS client-only status: neutral startup, verified profile/theme gate, hidden restricted routes and release panels, clinical and expiry checks retained, generated login pages preserved.');

// Execute the actual startup helper with a fast clock: bounded failure and
// late RPC responses cannot redirect a previously selected document brand.
const profileFn=js.slice(js.indexOf('async function preloadWorkspaceProfile(h)'),js.indexOf('const brandSelect='));
let finish,timeoutMs;
const makeProfile=(rpc,ImageCtor=class {})=>new Function('profileRPC','Image','setTimeout','clearTimeout',profileFn+';return preloadWorkspaceProfile;')(rpc,ImageCtor,(fn,ms)=>{timeoutMs=ms;return setTimeout(fn,5);},clearTimeout);
const late=makeProfile(()=>new Promise(resolve=>{finish=resolve;}));
assert.equal(await late('verified-hospital'),null);assert.equal(timeoutMs,5000);finish({display_name:'LATE PROFILE'});
assert.deepEqual(await makeProfile(async()=>({display_name:'Verified Name'}))('verified-hospital'),{display_name:'Verified Name'});
assert.equal(await makeProfile(async()=>{throw Error('unavailable');})('verified-hospital'),null);
const stuckLogo=makeProfile(async()=>({display_name:'Logo hospital',logo_png:'iVBORw0KGgo='}),class {decode(){return new Promise(()=>{});}});
assert.equal(await stuckLogo('verified-hospital'),null);
console.log('PASS startup brand deadline: quick profile returned; failed, late RPC and stalled image fall back within five seconds.');
