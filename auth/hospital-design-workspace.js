// Reviewed specialty presentation metadata, without any sample/demo records.
const templates = Object.freeze({
  "general_hospital": {
    "name": "General Hospital",
    "group": "Hospital Operations",
    "base": "#205d89",
    "dark": "#123248",
    "wash": "#e7f1f8",
    "mode": "table"
  },
  "physiotherapy": {
    "name": "Physiotherapy",
    "group": "Rehabilitation",
    "base": "#087c83",
    "dark": "#16495f",
    "wash": "#e7f5f3",
    "mode": "table"
  },
  "dental": {
    "name": "Dental Care",
    "group": "Oral Care",
    "base": "#146a76",
    "dark": "#12434c",
    "wash": "#e6f5f3",
    "mode": "schedule"
  },
  "ophthalmology": {
    "name": "Eye Care",
    "group": "Vision Care",
    "base": "#335aa4",
    "dark": "#24395e",
    "wash": "#eaf0fe",
    "mode": "board"
  },
  "dermatology": {
    "name": "Dermatology",
    "group": "Skin Care",
    "base": "#975f72",
    "dark": "#563847",
    "wash": "#f8edf1",
    "mode": "table"
  },
  "ent": {
    "name": "ENT Clinic",
    "group": "Specialist Clinic",
    "base": "#2c7788",
    "dark": "#1d4955",
    "wash": "#e8f3f7",
    "mode": "resource"
  },
  "pediatrics": {
    "name": "Pediatrics",
    "group": "Family & Child Care",
    "base": "#9b6b22",
    "dark": "#604121",
    "wash": "#fcf4e7",
    "mode": "table"
  },
  "orthopedics": {
    "name": "Orthopedics",
    "group": "Musculoskeletal Care",
    "base": "#3f637b",
    "dark": "#28475d",
    "wash": "#eaf0f4",
    "mode": "board"
  },
  "gynecology": {
    "name": "Gynecology & Women’s Care",
    "group": "Women’s Health",
    "base": "#8a557d",
    "dark": "#55344e",
    "wash": "#f7edf5",
    "mode": "schedule"
  },
  "cardiology": {
    "name": "Cardiology",
    "group": "Cardiac Care",
    "base": "#a64349",
    "dark": "#662d37",
    "wash": "#fbecef",
    "mode": "resource"
  },
  "neurology": {
    "name": "Neurology",
    "group": "Neurological Care",
    "base": "#565b9d",
    "dark": "#333b63",
    "wash": "#efeffb",
    "mode": "table"
  },
  "urology": {
    "name": "Urology",
    "group": "Specialist Clinic",
    "base": "#236c95",
    "dark": "#164766",
    "wash": "#e7f3fb",
    "mode": "table"
  },
  "diagnostics": {
    "name": "Diagnostics & Laboratory",
    "group": "Diagnostic Services",
    "base": "#147e70",
    "dark": "#1c5048",
    "wash": "#e3f5ef",
    "mode": "board"
  },
  "multi_specialty": {
    "name": "Multi-specialty Hospital",
    "group": "Hospital Network",
    "base": "#2559a0",
    "dark": "#1d3656",
    "wash": "#eaf0fb",
    "mode": "resource"
  },
  "gastroenterology": {
    "name": "Gastroenterology",
    "group": "Digestive Health",
    "base": "#9a7134",
    "dark": "#5f4a31",
    "wash": "#faf2e8",
    "mode": "schedule"
  },
  "nephrology": {
    "name": "Nephrology",
    "group": "Renal Care",
    "base": "#247b83",
    "dark": "#1c4d55",
    "wash": "#e8f4f3",
    "mode": "resource"
  },
  "mental_health": {
    "name": "Mental Health",
    "group": "Behavioral Health",
    "base": "#5b6f8d",
    "dark": "#35475f",
    "wash": "#edf1f7",
    "mode": "schedule"
  },
  "oncology": {
    "name": "Oncology",
    "group": "Specialist Care",
    "base": "#6e579b",
    "dark": "#463663",
    "wash": "#f2edf9",
    "mode": "board"
  },
  "emergency_care": {
    "name": "Emergency Care",
    "group": "Acute Care Operations",
    "base": "#b34e30",
    "dark": "#683623",
    "wash": "#fdf0e9",
    "mode": "board"
  },
  "respiratory": {
    "name": "Respiratory Medicine",
    "group": "Pulmonary Care",
    "base": "#337eaa",
    "dark": "#1d4e68",
    "wash": "#e7f4fa",
    "mode": "schedule"
  }
});

/**
 * Opt-in hospital dashboard presentation only. This module neither fetches nor
 * stores clinical data or permissions, changes a subscription/theme, nor grants
 * access. Pass the server-authorized hospital, role/plan intersection and a
 * route callback from the existing workspace. Invalid or null assignments never
 * modify legacy content.
 */
const moduleDefs=Object.freeze({
 patients:{title:'Patients',hint:'Open the patient directory and authorized records.',icon:'person'},
 appointments:{title:'Appointments & queue',hint:'Open the existing booking and appointment worklist.',icon:'calendar'},
 consultation:{title:'Consultations',hint:'Open the existing doctor consultation workflow.',icon:'note'},
 lab:{title:'Laboratory',hint:'Open the existing test order and laboratory workspace.',icon:'lab'},
 'treatment-courses':{title:'Treatment courses',hint:'Open the existing physiotherapy course and session workflow.',icon:'pulse'},
 reports:{title:'Medical reports',hint:'Open authorized medical documents and reports.',icon:'document'},
 prescriptions:{title:'Prescriptions',hint:'Open authorized prescription records.',icon:'note'},
 pharmacy:{title:'Pharmacy',hint:'Open the existing pharmacy workspace.',icon:'lab'},
 followups:{title:'Follow-ups',hint:'Open the existing follow-up workspace.',icon:'clock'},
 billing:{title:'Billing & payments',hint:'Open authorized billing and payment records.',icon:'money'},
 notifications:{title:'Notifications',hint:'Open in-app notices and reminders.',icon:'bell'},
 'patient-app':{title:'Patient app',hint:'Open the existing patient access workspace.',icon:'person'}
});
const names={
 general_hospital:['Hospital operations today','OPD & appointment worklist','Existing department workspaces','Inpatient admissions, ward beds and inpatient handoff management are not available in the current platform.','patients','appointments','consultation','lab','reports','prescriptions','pharmacy','billing','followups'],
 physiotherapy:['Physiotherapy today','Patient appointment queue','Care workspaces','This layout does not create treatment rights. Treatment courses are shown only when the existing plan, specialty profile and doctor permissions enable them.','appointments','patients','consultation','treatment-courses','reports','followups','billing'],
 dental:['Dental appointment schedule','Dental appointments by day','Visit workspaces','Chair and treatment-room allocation, dental charting and dental procedure management are not available in the current platform.','appointments','patients','consultation','reports','followups','billing'],
 ophthalmology:['Eye care visit flow','Appointment status board','Existing eye-clinic workspaces','Screening station allocation, eye measurements and ophthalmic charting are not available in the current platform.','appointments','patients','consultation','lab','reports','followups','billing'],
 dermatology:['Skin clinic consultations','Dermatology appointment agenda','Visit documentation','Skin-specific charting, body mapping and specialty lesion tracking are not available in the current platform.','consultation','appointments','patients','reports','followups','billing'],
 ent:['ENT clinic worklist','Clinic access & appointments','Available ENT workspaces','Examination room allocation and ENT-specific test scheduling are not available in the current platform.','appointments','consultation','patients','lab','reports','billing','followups'],
 pediatrics:['Children’s clinic today','Pediatric appointment queue','Family visit workspaces','Guardian-specific account workflows, growth charts and vaccination management are not available in the current platform.','patients','appointments','consultation','followups','reports','billing'],
 orthopedics:['Orthopedic visit coordination','Appointment status board','Review workspaces','Imaging request routing, orthopedic charting and specialty referral management are not available in the current platform.','appointments','consultation','patients','reports','lab','followups','billing'],
 gynecology:['Women’s care visit agenda','Private appointments by day','Authorized visit workspaces','Women’s care-specific charts and specialty obstetric or procedure workflows are not available in the current platform.','appointments','consultation','patients','reports','followups','billing'],
 cardiology:['Cardiac clinic coordination','Clinic access & appointments','Available cardiac workspaces','Dedicated ECG scheduling, cardiac-specific charting and test-station management are not available in the current platform.','appointments','consultation','patients','lab','reports','followups','billing'],
 neurology:['Neurology consultation agenda','Neurology appointment worklist','Continuity of care','Neurology-specific assessments and specialty charting are not available in the current platform.','consultation','appointments','patients','reports','followups','billing'],
 urology:['Urology appointments','Specialist appointment queue','Visit coordination','Urology-specific charts and procedure or equipment scheduling are not available in the current platform.','appointments','consultation','patients','lab','reports','followups','billing'],
 diagnostics:['Diagnostics worklist','Authorized diagnostic access','Available diagnostic modules','Collection stations, sample-processing lane management and instrument scheduling are not available in the current platform.','lab','patients','reports','appointments','billing'],
 multi_specialty:['Department command center','Clinic access & appointments','Available department modules','Ward management, admissions and cross-department routing are not available in the current platform.','patients','appointments','consultation','lab','reports','prescriptions','pharmacy','billing','followups'],
 gastroenterology:['Digestive care scheduling','Consultation appointments by day','Administrative visit preparation','Procedure room allocation and endoscopy-specific workflows are not available in the current platform.','appointments','consultation','patients','lab','reports','followups','billing'],
 nephrology:['Renal care coordination','Clinic access & appointments','Renal clinic workspaces','Dialysis station allocation, renal specialty charting and device scheduling are not available in the current platform.','appointments','consultation','patients','lab','reports','followups','billing'],
 mental_health:['Private appointment agenda','Private appointments by day','Authorized visit workspaces','Private-room booking, specialty mental-health assessment forms and specialty consent workflows are not available in the current platform.','appointments','consultation','patients','reports','followups','billing'],
 oncology:['Oncology care coordination','Appointment status board','Coordination workspaces','Cancer-specific charting, infusion rooms, treatment protocols and oncology staging are not available in the current platform.','appointments','consultation','patients','lab','reports','followups','billing'],
 emergency_care:['Emergency care reception','Administrative appointment status','Reception workspaces','This is an administrative appointment layout, not emergency triage, ambulance routing, live bed management or emergency decision support. Those capabilities are not available.','patients','appointments','consultation','lab','reports','billing','followups'],
 respiratory:['Respiratory clinic schedule','Consultation appointments by day','Clinic handoffs','Test-room scheduling, pulmonary-function charting and respiratory equipment allocation are not available in the current platform.','appointments','consultation','patients','lab','reports','followups','billing']
};
const owned = new WeakMap();
const statusKeys = ['scheduled','completed','cancelled'];
const statusLabels = {scheduled:'Scheduled',completed:'Completed',cancelled:'Cancelled'};
const svgPaths={
 person:'M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0-4-4 4 4 0 0 0 4 4Z',
 calendar:'M8 3v4m8-4v4M5 9h14M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z',
 pulse:'M3 12h4l3-7 4 14 3-7h4',
 lab:'M9 3h6m-5 0v7L5 19a1 1 0 0 0 1 2h12a1 1 0 0 0 1-2l-5-9V3M8 15h8',
 note:'M9 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M8 15l4-1 7-7-3-3-7 7-1 4Z',
 document:'M6 3h8l4 4v14H6ZM14 3v5h4M9 12h6m-6 4h6',
 clock:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm0-16v6l4 2',
 money:'M5 5h14M5 9h14M5 13h6a4 4 0 1 0 0-8M5 13l8 7',
 bell:'M18 8a6 6 0 0 0-12 0c0 6-2 7-2 9h16c0-2-2-3-2-9M10 21h4',
 arrow:'M5 12h14m-6-6 6 6-6 6',
 grid:'M3 3h8v8H3Zm10 0h8v8h-8ZM3 13h8v8H3Zm10 0h8v8h-8Z',
 check:'m5 12 4 4 10-10'
};
export const hospitalDesignKeys = Object.freeze(Object.keys(templates));
const validTemplate = key => typeof key==='string' && Object.hasOwn(templates,key);
const allowedIds = ids => new Set(Array.isArray(ids)?ids.filter(id=>typeof id==='string'&&Object.hasOwn(moduleDefs,id)):[]);
export function hospitalDesignModuleOrder(templateKey, allowedModuleIds) {
 const allowed=allowedIds(allowedModuleIds);
 if(!validTemplate(templateKey)) return [...allowed];
 const preferred=names[templateKey].slice(4);
 return [...preferred.filter(id=>allowed.has(id)),...[...allowed].filter(id=>!preferred.includes(id))];
}
const text = (x,max=160) => typeof x==='string'?x.trim().slice(0,max):'';
const hex = v => typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
function readableAccent(color){
 const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
 const ratio=c=>1.05/(.05+c.map(v=>v/255).map(v=>v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4)).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0));
 let c=rgb;while(ratio(c)<4.5)c=c.map(v=>Math.floor(v*.95));
 return '#'+c.map(v=>v.toString(16).padStart(2,'0')).join('');
}
function node(doc,tag,content,cls) {
 const e=doc.createElement(tag); if(content!==undefined)e.textContent=String(content);
 if(cls)e.className=cls;return e;
}
function icon(doc,key){
 const s=doc.createElementNS('http://www.w3.org/2000/svg','svg');
 s.setAttribute('viewBox','0 0 24 24');s.setAttribute('width','20');s.setAttribute('height','20');s.setAttribute('fill','none');s.setAttribute('stroke','currentColor');s.setAttribute('stroke-width','1.7');s.setAttribute('stroke-linecap','round');s.setAttribute('stroke-linejoin','round');s.setAttribute('aria-hidden','true');s.setAttribute('focusable','false');
 const p=doc.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d',svgPaths[key]||svgPaths.grid);s.append(p);return s;
}
export {icon as hospitalDesignIcon};
function safeCurrent(fn){try{return typeof fn==='function'&&fn()===true;}catch{return false;}}
function istFormat(d,opts){return new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',...opts}).format(d);}
function dateKey(d){
 return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
}
const timeLabel = d => istFormat(d,{hour:'numeric',minute:'2-digit',hour12:true});
const dayLabel = d => istFormat(d,{weekday:'short',day:'numeric',month:'short',year:'numeric'});
const fullTimeLabel = d => dayLabel(d)+' · '+timeLabel(d)+' IST';
function appointmentRows({hospitalId,allowed,appointments,appointmentHospitalId,includeAppointmentNames}){
 if(!allowed.has('appointments')||appointmentHospitalId!==hospitalId||!Array.isArray(appointments)||appointments.length>250)return null;
 // Reject the entire response for mixed scopes, not just the mismatched row.
 // Existing loader must supply its exact RLS hospital scope and verify role.
 if(appointments.some(a=>!a||a.hospital_id!==hospitalId))return null;
 const rows=[];
 for(const a of appointments){
  const t=typeof a.scheduled_at==='string'?Date.parse(a.scheduled_at):NaN;
  if(!Number.isFinite(t)||!statusKeys.includes(a.status))return null;
  rows.push({date:new Date(t),status:a.status,patientName:includeAppointmentNames===true?text(a.patientName,120):'',doctorName:includeAppointmentNames===true?text(a.doctorName,120):''});
 }
 return rows.sort((a,b)=>a.date-b.date);
}
function choosePalette(panel,t,theme){
 // Explicitly selected hospital theme is not replaced by specialty styling.
 // Inherited live CSS vars preserve hospital theme updates within the renderer.
 let accent=t.base,dark=t.dark,wash=t.wash;
 if(theme&&theme!=='inherit'&&typeof theme==='object'){
  if(hex(theme.accent)&&hex(theme.navy)&&hex(theme.pale)){accent=theme.accent;dark=theme.navy;wash=theme.pale;}
  else theme='inherit';
 }
 if(theme==='inherit'||(theme===undefined&&panel.ownerDocument.documentElement?.dataset?.hospitalTheme)){
  accent='var(--theme-accent,'+accent+')';dark='var(--theme-navy,'+dark+')';wash='var(--theme-pale,'+wash+')';
 }
 panel.style.setProperty('--dw-accent',accent);panel.style.setProperty('--dw-button',hex(accent)?readableAccent(accent):accent);panel.style.setProperty('--dw-dark',dark);panel.style.setProperty('--dw-wash',wash);
}
/** Removes only this renderer's owned element; old detached button closures are invalidated. */
export function resetHospitalDesignWorkspace(root){
 if(!root)return;const panel=owned.get(root);owned.delete(root);if(panel)panel.remove();
}

/**
 * Dedicated host is recommended. Mount returns true only for a valid assigned
 * key and current authorized hospital. Null/unknown key clears previous layout,
 * not legacy HTML. isCurrent MUST check hospital, authenticated session and
 * current view/generation. A stale mount is ignored so it cannot clear a newer
 * tenant's view. Call reset on every scope change/exit before starting a fetch.
 *
 * appointments optional: same-hospital RLS rows (max 250) with hospital_id,
 * scheduled_at, status; optional patientName/doctorName only for authorized
 * display and includeAppointmentNames===true. No patient data fetched here.
 * navigate(id,{hospitalId}) is an existing authorized workspace route callback.
 * canNavigate(id,{hospitalId}) optional extra route check, defaults to callback
 * being guarded by host. theme defaults to inherited live theme when resolved;
 * explicit null uses the reviewed specialty palette without changing other UI.
 */
export function mountHospitalDesignWorkspace(root,options={}){
 if(!root?.ownerDocument||!safeCurrent(options.isCurrent))return false;
 resetHospitalDesignWorkspace(root);
 const {templateKey,hospitalId,navigate,canNavigate,theme}=options;
 const hospitalName=text(options.hospitalName,160),allowed=allowedIds(options.allowedModuleIds);
 if(!validTemplate(templateKey)||!text(hospitalId,160)||!hospitalName||typeof navigate!=='function')return false;
 const t=templates[templateKey],spec=names[templateKey],doc=root.ownerDocument,
 panel=node(doc,'section',undefined,'kpm-design-workspace');
 panel.dataset.templateKey=templateKey;panel.dataset.designMode=t.mode;
 panel.setAttribute('aria-label',hospitalName+' '+t.name+' workspace');
 choosePalette(panel,t,theme);
 owned.set(root,panel);
 const order=hospitalDesignModuleOrder(templateKey,options.allowedModuleIds),
 preferred=order.filter(id=>spec.slice(4).includes(id)),
 extra=order.filter(id=>!preferred.includes(id));
 const current=()=>owned.get(root)===panel&&panel.isConnected&&safeCurrent(options.isCurrent);
 const route=id=>{
  if(!allowed.has(id)||!current())return;
  try{if(typeof canNavigate==='function'&&canNavigate(id,{hospitalId})!==true)return;navigate(id,{hospitalId});}
  catch{/* route retains its existing authorization / error UI */}
 };
 function action(id,cls='dw-outline',label){
  const b=node(doc,'button',undefined,cls);b.type='button';b.dataset.designModule=id;
  b.append(icon(doc,moduleDefs[id].icon),node(doc,'span',label||moduleDefs[id].title),icon(doc,'arrow'));
  b.addEventListener('click',()=>route(id));return b;
 }
 const head=node(doc,'header',undefined,'dw-head'),
 intro=node(doc,'div',undefined,'dw-intro');
 const now=options.today instanceof Date&&Number.isFinite(+options.today)?options.today:new Date();
 intro.append(node(doc,'h1',spec[0]),node(doc,'p',hospitalName+' · '+t.group+' · '+dayLabel(now),'dw-muted'));
 head.append(intro);
 const first=preferred[0]||order[0];if(first)head.append(action(first,'dw-primary'));
 panel.append(head);
 const summary=node(doc,'div',undefined,'dw-summary');
 const rows=appointmentRows({...options,hospitalId,allowed}),hasAppt=allowed.has('appointments');
 const key=dateKey(now),loadedToday=rows?.filter(r=>dateKey(r.date)===key);
 function metric(label,value,hint,glyph){
  const a=node(doc,'article',undefined,'dw-metric'),mark=node(doc,'span',undefined,'dw-metric-icon'),
   info=node(doc,'div',undefined,'dw-metric-info');
  mark.append(icon(doc,glyph));info.append(node(doc,'span',label,'dw-metric-label'),node(doc,'strong',value),node(doc,'small',hint));
  a.append(mark,info);return a;
 }
 if(hasAppt){
  summary.append(metric('Today’s loaded visits',rows?String(loadedToday.length):'—',rows?'Loaded records only':'Not loaded','calendar'),
   metric('Today · scheduled',rows?String(loadedToday.filter(r=>r.status==='scheduled').length):'—','Loaded records only','clock'),
   metric('Today · completed',rows?String(loadedToday.filter(r=>r.status==='completed').length):'—','Loaded records only','check'));
 }else summary.append(metric('Available modules',String(order.length),'Your plan and staff permissions','grid'));
 panel.append(summary);
 const content=node(doc,'div',undefined,'dw-content'),work=node(doc,'section',undefined,'dw-card dw-work'),
 side=node(doc,'aside',undefined,'dw-card dw-side');
 const workHead=node(doc,'div',undefined,'dw-card-head'),wh=node(doc,'div');
 const resource=t.mode==='resource'||!hasAppt||templateKey==='diagnostics';
 const workTitle=resource&&templateKey!=='diagnostics'?'Available clinical & administrative modules':spec[1];
 wh.append(node(doc,'h2',workTitle),node(doc,'p',resource?'Only existing workspaces available to this account.':t.mode==='board'?'Recorded appointment status only; not clinical or triage stages.':t.mode==='schedule'?'Current authorized appointment records grouped by date (IST).':'Current authorized appointment records (IST).','dw-muted'));workHead.append(wh);
 if(hasAppt&&!resource)workHead.append(action('appointments','dw-small','Open appointments'));
 work.append(workHead);
 function status(r){const b=node(doc,'span',statusLabels[r.status],'dw-status');b.dataset.status=r.status;return b;}
 function rowInfo(r,withDate=false){
  const b=node(doc,'div',undefined,'dw-slot');
  b.append(node(doc,'strong',withDate?fullTimeLabel(r.date):timeLabel(r.date)));
  if(r.patientName)b.append(node(doc,'span',r.patientName,'dw-person'));
  if(r.doctorName)b.append(node(doc,'small',r.doctorName,'dw-muted'));
  b.append(status(r));return b;
 }
 function renderWorklist(container,items,mode){
  if(items===null){
   container.append(node(doc,'p','Appointment data has not been loaded for this overview. Open the existing appointment module for live records.','dw-empty'));return;
  }
  if(!items.length){container.append(node(doc,'p','No appointment records were returned for this overview. Open the appointment module to review the full worklist.','dw-empty'));return;}
  // Priority: today, then future, then most recent past. Never simulate visits.
  const sorted=[...items.filter(r=>dateKey(r.date)===key),...items.filter(r=>dateKey(r.date)>key),...items.filter(r=>dateKey(r.date)<key).reverse()];
  if(mode==='schedule'){
   const groups=new Map();for(const r of sorted.slice(0,12)){const k=dateKey(r.date);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);}
   const grid=node(doc,'div',undefined,'dw-schedule');
   for(const rs of groups.values()){const column=node(doc,'section',undefined,'dw-day');column.append(node(doc,'h3',dayLabel(rs[0].date)));for(const r of rs)column.append(rowInfo(r));grid.append(column);}
   container.append(grid);
  }else if(mode==='board'){
   const grid=node(doc,'div',undefined,'dw-board');
   for(const id of statusKeys){const col=node(doc,'section',undefined,'dw-day');const filtered=sorted.filter(r=>r.status===id);col.append(node(doc,'h3',statusLabels[id]+' · '+filtered.length));for(const r of filtered.slice(0,4))col.append(rowInfo(r,true));if(!filtered.length)col.append(node(doc,'p','None loaded','dw-muted'));grid.append(col);}container.append(grid);
  }else{
   const wrap=node(doc,'div',undefined,'dw-table-wrap'),table=node(doc,'table',undefined,'dw-table'),thead=node(doc,'thead'),tr=node(doc,'tr'),body=node(doc,'tbody');
   const cols=['Visit (IST)'];if(options.includeAppointmentNames===true)cols.push('Patient','Doctor');cols.push('Recorded status');
   for(const x of cols){const th=node(doc,'th',x);th.scope='col';tr.append(th);}thead.append(tr);
   for(const r of sorted.slice(0,12)){const line=node(doc,'tr');line.append(node(doc,'td',fullTimeLabel(r.date)));if(options.includeAppointmentNames===true)line.append(node(doc,'td',r.patientName||'—'),node(doc,'td',r.doctorName||'—'));const td=node(doc,'td');td.append(status(r));line.append(td);Array.from(line.children).forEach((cell,index)=>{cell.dataset.label=cols[index];});body.append(line);}table.append(thead,body);wrap.append(table);container.append(wrap);
  }
  container.append(node(doc,'small','Overview shows selected loaded records only. The existing appointment module contains the authorized worklist.','dw-muted dw-footnote'));
 }
 if(resource){
  const grid=node(doc,'div',undefined,'dw-resource-grid');
  for(const id of preferred.length?preferred:order){const cell=node(doc,'article',undefined,'dw-resource');cell.append(action(id),node(doc,'p',moduleDefs[id].hint,'dw-muted'));grid.append(cell);}
  if(!order.length)grid.append(node(doc,'p','No modules are available to this account for the selected hospital.','dw-empty'));
  work.append(grid);
  if(hasAppt&&templateKey!=='diagnostics'){const h=node(doc,'div',undefined,'dw-resource-heading');h.append(node(doc,'h3','Appointment overview'),action('appointments','dw-small','Open appointments'));work.append(h);renderWorklist(work,rows,'table');}
 }else renderWorklist(work,rows,t.mode);
 side.append(node(doc,'h2',spec[2]),node(doc,'p','Access follows your assigned subscription and staff permissions.','dw-muted'));
 if(hasAppt){const next=rows?.find(r=>r.status==='scheduled'&&r.date>=now);const card=node(doc,'div',undefined,'dw-next');card.append(node(doc,'h3','Next appointment'));if(next)card.append(rowInfo(next,true));else card.append(node(doc,'p',rows?'No upcoming appointment in loaded records.':'Appointment data not loaded.','dw-muted'));side.append(card);}
 const links=node(doc,'div',undefined,'dw-actions'),secondary=preferred.filter(id=>id!==first);for(const id of secondary.slice(0,6))links.append(action(id));if(!links.children.length&&first)links.append(action(first));if(!order.length)links.append(node(doc,'p','No enabled clinical workspaces.','dw-empty'));side.append(links);
 const more=[...secondary.slice(6),...extra];if(more.length){const detail=node(doc,'details',undefined,'dw-extra');const heading=node(doc,'summary','Other enabled modules');detail.append(heading);const list=node(doc,'div',undefined,'dw-actions');for(const id of more)list.append(action(id));detail.append(list);side.append(detail);}
 content.append(work,side);panel.append(content);
 const note=node(doc,'details',undefined,'dw-limits');note.append(node(doc,'summary','About this design'),node(doc,'p',spec[3]),node(doc,'p','This is a specialty presentation for your existing permissions and plan. It does not add clinical capabilities, change credentials, or provide treatment recommendations. Hospital branding and existing workflows remain in place.'));panel.append(note);
 // Re-check before exposing freshly constructed data.
 if(!safeCurrent(options.isCurrent)){resetHospitalDesignWorkspace(root);return false;}
 root.append(panel);return true;
}
