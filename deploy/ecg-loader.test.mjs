import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const html=read('auth/production-setup.html'),demo=read('auth/demo/index.html'),preview=read('deploy/ecg-loader-preview.html');
const markup=s=>s.match(/<div class="kpm-workspace-loading"[\s\S]*?<\/div><\/div>/)[0];
assert.equal(markup(html),markup(demo));assert.equal(markup(html).replace(/<noscript>[\s\S]*?<\/noscript>/,""),markup(preview));assert(!markup(preview).includes("<noscript>"));assert(markup(html).includes("<noscript><p>Unable to open your workspace. Try another browser.</p></noscript>"));
for(const str of ['role="status"','aria-live="polite"','aria-hidden="true"','focusable="false"','Opening your healthcare workspace…','pathLength="100"','kpm-ecg-trace'])assert(markup(html).includes(str));
assert(!/KPM|BPM|heartbeat reading|Connecting securely|Verifying your session|Enable JavaScript|requires JavaScript|<audio|<img|<script/.test(markup(html)));
for(const path of ['auth/dashboard.css','auth/demo/demo-assets/dashboard.css']){const css=read(path).split('/* Decorative care ECG:')[1];assert(css.includes('prefers-reduced-motion:reduce'));assert(css.includes('data-hospital-theme-error'));assert(css.includes('kpm-ecg-draw'));assert(!css.includes('url(http'));assert(!css.includes('kpm-workspace-loading{'));}
assert(html.includes('dashboard.css?v=physio-pro3'));assert(demo.includes('dashboard.css?v=physio-pro3'));
console.log('PASS same decorative ECG loader in production, generated role template and demo; neutral accessible, no external assets, motion preferences and error handling preserved.');

const production=read('auth/production-setup.js'),clinical=read('auth/clinical-workspace.js'),patient=read('auth/patient-hub.js');
assert(patient.includes("export function markWorkspaceLoading(status)"));assert(patient.includes("status.textContent='Opening your healthcare workspace…'"));assert(patient.includes("kpm-module-ecg-"));assert(patient.includes('markWorkspaceLoading(info)'));assert(patient.includes('markWorkspaceLoading(notice)'));
assert(clinical.includes("markWorkspaceLoading(state)"));assert(clinical.includes("markWorkspaceLoading(status)"));assert(clinical.includes("client.rpc('kpm_clinical_ready',{h:hospitalId})"));assert(clinical.includes("if(error||data!==true){update();return;}"));assert(production.includes("markWorkspaceLoading($('staff-status'))"));assert(production.includes('markWorkspaceLoading(releaseStatus)'));assert(!production.includes('setTimeout(()=>markWorkspaceLoading'));
assert.equal(patient,read('auth/demo/demo-assets/patient-hub.js')); // identical shared helper
console.log('PASS ECG module loaders: page-level states reuse same graphic and remove with status text; existing clinical gate preserved.');
