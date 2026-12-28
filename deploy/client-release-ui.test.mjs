import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const js=read('auth/production-setup.js'),html=read('auth/production-setup.html'),clinical=read('auth/clinical-workspace.js');
assert(html.includes('<title>Opening secure workspace…</title>'));
assert(html.includes('<h1>Secure workspace</h1>'));
assert(html.includes('<strong>KPM Health Care</strong>')); // public login branding remains
assert(html.includes('id="nav-readiness" data-tab="readiness" hidden'));
assert(js.includes("nav-readiness').hidden=workspaceMode!=='super'"));
const route=js.slice(js.indexOf('function setWorkspaceTab('),js.indexOf("saveWorkspaceTab(tab);",js.indexOf('function setWorkspaceTab(')));
assert(route.includes("workspaceMode==='super'?['overview','create','hospitals','plans','invite','readiness','security']"));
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
