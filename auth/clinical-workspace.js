import {renderPatientQueue} from './patient-hub.js?v=patient-hub1';
// Release-gated, role-aware clinical UI. The database authorizes all clinical reads and writes.
export const modules=[
  {
    "id": "patients",
    "title": "Patients",
    "icon": "♙",
    "roles": [
      "hospital_admin",
      "receptionist",
      "doctor",
      "nurse"
    ],
    "heading": "Patient directory",
    "desc": "Registration, tracking and authorized patient lookup.",
    "cols": [
      "Patient ID",
      "Patient name",
      "Assigned doctor",
      "Department",
      "Status"
    ],
    "actions": [
      "Register patient",
      "Search directory",
      "Assign doctor"
    ],
    "checks": [
      "Patient registration and verified identity",
      "Hospital isolation and care assignment",
      "Read/write audit trail"
    ]
  },
  {
    "id": "appointments",
    "title": "Appointments & queue",
    "icon": "▣",
    "roles": [
      "hospital_admin",
      "receptionist",
      "doctor",
      "nurse"
    ],
    "heading": "Appointment schedule",
    "desc": "Manage bookings, doctor availability and patient queue.",
    "cols": [
      "Appointment",
      "Patient",
      "Doctor",
      "Time",
      "Queue status"
    ],
    "actions": [
      "Book appointment",
      "Check in patient",
      "Update queue"
    ],
    "checks": [
      "Doctor schedule and booking rules",
      "Role-specific queue transitions",
      "Notification delivery"
    ]
  },
  {
    "id": "consultation",
    "title": "Consultations",
    "icon": "✎",
    "roles": [
      "doctor",
      "nurse",
      "hospital_admin"
    ],
    "heading": "Clinical worklist",
    "desc": "Review assigned encounters and clinical documentation.",
    "cols": [
      "Encounter",
      "Patient",
      "Doctor",
      "Visit date",
      "Status"
    ],
    "actions": [
      "Open encounter",
      "Record clinical notes",
      "Complete visit"
    ],
    "checks": [
      "Clinician assignment",
      "Clinical documentation review",
      "Protected audit history"
    ]
  },
  {
    "id": "lab",
    "title": "Laboratory",
    "icon": "▤",
    "roles": [
      "hospital_admin",
      "doctor",
      "lab_technician"
    ],
    "heading": "Laboratory worklist",
    "desc": "Manage test orders, specimen tracking and verified results.",
    "cols": [
      "Order ID",
      "Patient",
      "Test",
      "Requested by",
      "Status"
    ],
    "actions": [
      "Create test order",
      "Record result",
      "Verify report"
    ],
    "checks": [
      "Lab order and specimen data model",
      "Authorized result entry and verification",
      "Private report delivery"
    ]
  },
  {
    "id": "reports",
    "title": "Medical reports",
    "icon": "▧",
    "roles": [
      "hospital_admin",
      "doctor",
      "lab_technician",
      "nurse"
    ],
    "heading": "Report directory",
    "desc": "Review authorized reports and secure file storage.",
    "cols": [
      "Report ID",
      "Patient",
      "Report type",
      "Date",
      "Status"
    ],
    "actions": [
      "Upload report",
      "Review report",
      "Release report"
    ],
    "checks": [
      "Private storage and download authorization",
      "File validation and retention",
      "Clinical sign-off"
    ]
  },
  {
    "id": "prescriptions",
    "title": "Prescriptions",
    "icon": "✚",
    "roles": [
      "doctor",
      "pharmacist",
      "hospital_admin"
    ],
    "heading": "Prescription worklist",
    "desc": "Clinical prescriptions and medicine instructions.",
    "cols": [
      "Prescription",
      "Patient",
      "Prescriber",
      "Date",
      "Status"
    ],
    "actions": [
      "Create prescription",
      "Review prescription",
      "Record dispensing"
    ],
    "checks": [
      "Prescriber and dispensing authorization",
      "Signed clinical records",
      "Patient-specific access"
    ]
  },
  {
    "id": "pharmacy",
    "title": "Pharmacy",
    "icon": "✚",
    "roles": [
      "hospital_admin",
      "pharmacist"
    ],
    "heading": "Medicine inventory",
    "desc": "Stock batches, expiry dates and authorized dispensing.",
    "cols": [
      "Medicine",
      "Batch",
      "Stock",
      "Expiry",
      "Status"
    ],
    "actions": [
      "Receive stock",
      "Record dispensing",
      "Check expiry"
    ],
    "checks": [
      "Inventory and stock transaction model",
      "Stock reconciliation",
      "Dispensing authorization"
    ]
  },
  {
    "id": "followups",
    "title": "Follow-ups",
    "icon": "◷",
    "roles": [
      "hospital_admin",
      "doctor",
      "receptionist",
      "nurse"
    ],
    "heading": "Follow-up schedule",
    "desc": "Track care follow-ups and reminders.",
    "cols": [
      "Follow-up",
      "Patient",
      "Doctor",
      "Due date",
      "Status"
    ],
    "actions": [
      "Schedule follow-up",
      "Update status",
      "Send in-app reminder"
    ],
    "checks": [
      "Assigned patient access",
      "Follow-up workflow validation",
      "Notification access"
    ]
  },
  {
    "id": "billing",
    "title": "Billing & payments",
    "icon": "₹",
    "roles": [
      "hospital_admin",
      "accountant",
      "receptionist"
    ],
    "heading": "Invoice directory",
    "desc": "Invoices, receipts and manual UPI reconciliation.",
    "cols": [
      "Invoice",
      "Patient",
      "Amount",
      "Payment method",
      "Status"
    ],
    "actions": [
      "Create invoice",
      "Record payment",
      "Verify UPI payment"
    ],
    "checks": [
      "Invoice lifecycle and pricing validation",
      "Bank reconciliation and duplicate prevention",
      "Accounting approval and audit"
    ]
  },
  {
    "id": "notifications",
    "title": "Notifications",
    "icon": "◉",
    "roles": [
      "hospital_admin",
      "doctor",
      "nurse",
      "receptionist",
      "accountant",
      "pharmacist",
      "lab_technician"
    ],
    "heading": "Notification inbox",
    "desc": "In-app notifications for assigned users.",
    "cols": [
      "Notification",
      "From",
      "Date",
      "Status"
    ],
    "actions": [
      "Open notification",
      "Mark as read"
    ],
    "checks": [
      "Recipient-only access",
      "Notification lifecycle",
      "No external gateway required"
    ]
  },
  {
    "id": "patient-app",
    "title": "Patient app",
    "icon": "▦",
    "roles": [
      "hospital_admin", "patient"
    ],
    "heading": "Patient mobile workspace",
    "desc": "Review the patient-facing layout before patient accounts are released.",
    "cols": [],
    "actions": [],
    "checks": [
      "Verified patient identity and account ownership",
      "Private records and reports",
      "Patient payment and notification access"
    ]
  }
];
export function permittedModules(items){return modules.filter(m=>items.some(h=>m.roles.includes(h.role)));}
const el=(tag,value,cls)=>{const e=document.createElement(tag);if(value!==undefined)e.textContent=value;if(cls)e.className=cls;return e;};
export function createClinicalWorkspace(root,nav,onNavigate,onReadiness,getClient,confirmAction){
 let items=[],mode=null,generation=0;
 function reset(){generation++;items=[];mode=null;root.hidden=true;root.replaceChildren();nav.replaceChildren();nav.hidden=true;}
 function configure(nextMode,verifiedItems){reset();mode=nextMode;items=verifiedItems.slice();const list=mode==='super'?[{id:'module-readiness',title:'Clinical modules',icon:'▤'}]:permittedModules(items);nav.hidden=!list.length;if(!list.length)return;nav.append(el('span','Clinical modules','clinical-nav-caption'));for(const m of list){const b=el('button',undefined,'nav');b.type='button';b.dataset.tab=m.id;const icon=el('span',m.icon);icon.setAttribute('aria-hidden','true');b.append(icon,document.createTextNode(m.title));nav.append(b);}}
 function allowed(){return mode==='super'?['module-readiness']:permittedModules(items).map(m=>m.id);}
 function title(id){return id==='module-readiness'?'Clinical module readiness':modules.find(m=>m.id===id)?.title;}
 function hide(){generation++;root.hidden=true;root.replaceChildren();}
 function readinessButton(){const b=el('button','View release requirements','secondary');b.type='button';b.addEventListener('click',onReadiness);return b;}
 function show(id,preferred='',locked=false){hide();if(!allowed().includes(id))return;root.hidden=false;
 if(id==='module-readiness'){const p=el('section',undefined,'panel');p.append(el('h2','Clinical release overview'),el('p','All modules are on hold. Platform administrators do not receive patient or clinical record access.','muted'));const cards=el('div',undefined,'release-grid');for(const m of modules){const a=el('article');a.append(el('strong',m.title),el('span','Release pending'));cards.append(a);}p.append(cards,readinessButton());root.append(p);return;}
 const m=modules.find(x=>x.id===id);const scope=items.filter(h=>m.roles.includes(h.role)&&(!locked||h.id===preferred));const hospitals=[...new Map(scope.map(h=>[h.id,h])).values()];const wrapper=el('section',undefined,'panel clinical-context');const label=el('label','Hospital workspace');label.htmlFor='clinical-hospital';const select=el('select',undefined,'field');select.id='clinical-hospital';for(const h of hospitals){const o=el('option',h.name);o.value=h.id;select.append(o);}if(hospitals.some(h=>h.id===preferred))select.value=preferred;if(locked)select.disabled=true;const state=el('p',undefined,'muted');state.setAttribute('role','status');function update(){const h=hospitals.find(x=>x.id===select.value);const scopedRoles=scope.filter(x=>x.id===select.value);state.textContent=(h?.hospital_active?'Hospital active':'Hospital inactive / onboarding')+' · '+(scopedRoles.some(x=>x.approved)?'Onboarding approved':'Onboarding pending')+' · Clinical access unavailable';}select.addEventListener('change',()=>show(id,select.value));update();wrapper.append(label,select,state);root.append(wrapper);const gateToken=generation, hospitalId=select.value, chosen=scope.filter(x=>x.id===hospitalId);if(chosen.some(x=>x.hospital_active&&x.approved&&x.membership_active&&(id!=='patient-app'||['patient','hospital_admin'].includes(x.role)))&&getClient){const client=getClient();state.textContent='Checking clinical authorization…';void (async()=>{try{const {data,error}=await client.rpc('kpm_clinical_ready',{h:hospitalId});if(generation!==gateToken)return;if(error||data!==true){update();return;}state.textContent='Clinical access verified';while(root.children.length>1)root.lastElementChild.remove();const body=el('div');root.append(body);await renderClinicalRecords(body,id,hospitalId,chosen.map(x=>x.role),client,()=>generation===gateToken,()=>show(id,hospitalId,locked),confirmAction);}catch{if(generation===gateToken)update();}})();}
 const notice=el('div',undefined,'notice');notice.append(el('strong','Clinical operations unavailable'),el('p','This screen is prepared for release. No patient records are retrieved, saved or displayed. Do not enter real patient information.'));root.append(notice);
 if(id==='patient-app'){const layout=el('div',undefined,'patient-app-layout');const phone=el('section',undefined,'patient-app-phone');phone.append(el('div','+  '+(hospitals.find(x=>x.id===hospitalId)?.name||'Your hospital'),'patient-app-brand'),el('h2','Your healthcare'),el('p','Patient access is not enabled.','muted'));for(const [label,detail] of [['Appointments','Bookings and follow-ups'],['My reports','Private medical reports'],['Medicines','Prescriptions and reminders'],['Bills & payments','Invoices and receipts'],['Notifications','Care updates']]){const tile=el('article',undefined,'patient-app-tile');tile.append(el('strong',label),el('p',detail,'muted'),el('span','Unavailable','clinical-lock'));phone.append(tile);}layout.append(phone);const overview=el('section',undefined,'panel');overview.append(el('h2','Patient account access'),el('p','This is an administrator review of the mobile layout, not a patient login. Patient invitation and record ownership verification are pending.'));layout.append(overview);root.append(layout);}
 else {const p=el('section',undefined,'panel');const heading=el('div',undefined,'panel-heading');const content=el('div');content.append(el('h2',m.heading),el('p',m.desc,'muted'));heading.append(content);p.append(heading);const actions=el('div',undefined,'clinical-actions');for(const [i,a] of m.actions.entries()){const b=el('button',a,i===0?'primary':'secondary');b.type='button';b.disabled=true;actions.append(b);}p.append(actions);const wrap=el('div',undefined,'table-wrap');wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label',m.heading);const table=el('table');const head=el('thead'),tr=el('tr');for(const name of m.cols){const th=el('th',name);th.scope='col';tr.append(th);}head.append(tr);const body=el('tbody'),row=el('tr'),cell=el('td','Records will be available after clinical release.','clinical-empty');cell.colSpan=m.cols.length;row.append(cell);body.append(row);table.append(head,body);wrap.append(table);p.append(wrap);root.append(p);}
 const checks=el('section',undefined,'panel');checks.append(el('h2','Release requirements'));const ul=el('ul',undefined,'clinical-checks');for(const c of m.checks){const li=el('li');li.append(el('span',c),el('span','Pending','clinical-lock'));ul.append(li);}checks.append(ul,readinessButton());root.append(checks);
 }
 return {reset,configure,allowed,title,hide,show};
}


// Clinical workflows: never call this function before the server release gate returns true.
export async function renderClinicalRecords(root,id,h,roles,c,isCurrent,reload,confirmAction=async()=>false){
 const has=(...r)=>r.some(x=>roles.includes(x)), status=el('p','Loading authorized records…','muted');
 status.setAttribute('role','status'); root.append(status);
 const check=({data,error})=>{if(error)throw Error('Request rejected');return data;};
 const query=async(t,fields='*')=>check(await c.from(t).select(fields).eq('hospital_id',h).limit(250));
 const insert=(t,v)=>c.from(t).insert({hospital_id:h,...v}).then(check);
 const rpc=(name,args)=>c.rpc(name,{h,...args}).then(check);
 const update=async(t,k,v)=>{const a=check(await c.from(t).update(v).eq('hospital_id',h).eq('id',k).select('id'));if(a.length!==1)throw Error('Record unavailable');};
 const date=v=>v?new Date(v).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'—';
 const money=v=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(Number(v)/100);
 const btn=(label,fn,confirmText)=>{const b=el('button',label,'secondary');b.type='button';b.onclick=async()=>{if(!isCurrent()||(confirmText&&!await confirmAction(confirmText))||!isCurrent())return;b.disabled=true;try{await fn();if(isCurrent())reload();}catch{if(isCurrent())status.textContent='Action failed. Check the record, permissions and connection.';}finally{b.disabled=false;}};return b;};
 function panel(title,desc){const p=el('section',undefined,'panel');p.append(el('h2',title));if(desc)p.append(el('p',desc,'muted'));root.append(p);return p;}
 function table(p,headers,rows){if(!rows.length){p.append(el('p','No authorized records found.','muted'));return;}const wrap=el('div',undefined,'table-wrap'),t=el('table',undefined,'care-records'),head=el('thead'),tr=el('tr'),body=el('tbody');for(const x of headers){const th=el('th',x);th.scope='col';tr.append(th);}head.append(tr);for(const row of rows){const r=el('tr');for(const value of row){const td=el('td');td.dataset.label=headers[r.children.length];if(value instanceof Node)td.append(value);else td.textContent=value??'—';r.append(td);}body.append(r);}t.append(head,body);wrap.append(t);p.append(wrap);}
 let fi=0;
 function form(p,title,fields,label,fn,confirmText){const f=el('form');f.append(el('h3',title));const controls={};for(const [key,name,type,choices,optional] of fields){let e=el(type==='select'?'select':type==='textarea'?'textarea':'input');if(!['select','textarea'].includes(type))e.type=type;e.id='clinical-input-'+(++fi);e.required=!optional;if(type==='text'||type==='textarea')e.maxLength=type==='text'?150:5000;if(type==='file')e.accept='application/pdf,.pdf';if(type==='number'){e.min='1';e.max='1000000';e.step='1';}if(type==='amount'){e.type='number';e.min='0.01';e.max='1000000';e.step='0.01';}if(type==='select'){const o=el('option','Choose…');o.value='';e.append(o);for(const [value,name] of choices){const o=el('option',name);o.value=value;e.append(o);}}const l=el('label',name);l.htmlFor=e.id;f.append(l,e);controls[key]=e;}const b=el('button',label,'primary');b.type='submit';f.append(b);f.onsubmit=async event=>{event.preventDefault();if(!isCurrent()||(confirmText&&!await confirmAction(confirmText))||!isCurrent())return;b.disabled=true;try{const v=Object.fromEntries(Object.entries(controls).map(([k,e])=>[k,e.type==='file'?e.files[0]:e.value.trim()]));await fn(v);if(isCurrent())reload();}catch{if(isCurrent())status.textContent='Action failed. Check the details and permissions; no success was confirmed.';}finally{b.disabled=false;}};p.append(f);}
 try{
 const user=check(await c.auth.getUser()).user;if(!user||!isCurrent())return;const uid=user.id;
 // Each module requests only the necessary record types, scoped to a single hospital.
 if(id==='patient-app'&&has('hospital_admin')&&!has('patient')){
 await renderPatientQueue(root,h,async(h,op,payload)=>check(await c.rpc('kpm_patient_portal_hospital',{h,op,payload})),{isCurrent,confirm:confirmAction,reload,connections:true});if(!isCurrent())return;
 const req=async body=>{const {data:s,error}=await c.auth.getSession();if(error||!s.session)throw Error('Sign in again');const r=await fetch('https://whkiqnytlecomiucyyeg.supabase.co/functions/v1/patient-onboarding',{method:'POST',headers:{Authorization:'Bearer '+s.session.access_token,'Content-Type':'application/json'},body:JSON.stringify({hospital_id:h,...body}),cache:'no-store'});const result=await r.json();if(!r.ok)throw Error('Request rejected');return result;};
 const [patients,accounts]=await Promise.all([query('patients','id,mrn,full_name'),req({action:'list'})]);if(!isCurrent())return;
 const links=accounts.links||[],p=panel('Patient account management','Verify the patient’s identity in person and their email before inviting. Patient access stays inactive until the patient completes account setup and you approve the link.');
 const f=el('form'),select=el('select'),email=el('input'),consent=el('input'),label=el('label','Patient record'),emailLabel=el('label','Verified patient email'),identity=el('label'),submit=el('button','Create invitation','primary');select.id='patient-invite-record';select.required=true;label.htmlFor=select.id;let o=el('option','Select patient');o.value='';select.append(o);
 for(const x of patients.filter(x=>!links.some(y=>y.patient_id===x.id))){const item=el('option',x.full_name+' · '+x.mrn);item.value=x.id;select.append(item);}
 email.id='patient-invite-email';email.type='email';email.maxLength=254;email.required=true;emailLabel.htmlFor=email.id;consent.type='checkbox';consent.required=true;identity.append(consent,document.createTextNode(' I verified the patient’s identity and email ownership.'));submit.type='submit';f.append(label,select,emailLabel,email,identity,submit);p.append(f);
 const result=el('div',undefined,'notice');result.hidden=true;p.append(result);f.onsubmit=async e=>{e.preventDefault();if(!isCurrent()||!consent.checked)return;submit.disabled=true;try{const data=await req({action:'invite',patient_id:select.value,email:email.value.trim()});if(!isCurrent())return;const link=new URL(data.link);if(link.origin!==location.origin||link.pathname!=='/auth/production-setup.html'||!link.hash.startsWith('#type=invite&token_hash='))throw Error('Unexpected invitation');email.value='';consent.checked=false;const field=el('input');field.type='text';field.readOnly=true;field.value=link.href;field.setAttribute('aria-label','Private one-time patient invitation link');const copy=el('button','Copy private link','secondary');copy.type='button';copy.onclick=async()=>{try{await navigator.clipboard.writeText(field.value);status.textContent='Invitation copied. Share only with the verified patient.';}catch{field.select();status.textContent='Select and copy the private link manually.';}};result.append(el('strong','Invitation created — access remains inactive'),el('p','Share this one-time sign-in link privately with the verified patient. Do not open it yourself.'),field,copy);result.hidden=false;status.textContent='Invitation staged. Refresh after the patient completes setup.';}catch{if(isCurrent())status.textContent='Unable to create invitation. Check the record and email; existing accounts require KPM recovery.';}finally{if(isCurrent()&&result.hidden)submit.disabled=false;}};
 table(p,['Patient','Access','Action'],links.map(x=>{const patient=patients.find(y=>y.id===x.patient_id);return [patient?patient.full_name+' · '+patient.mrn:'Patient record',x.active?'Active':'Inactive / pending',btn(x.active?'Revoke access':'Approve patient',()=>rpc('kpm_review_patient_account',{p:x.patient_id,activate:!x.active}),x.active?'Revoke patient portal access?':'Confirm patient identity and that the patient completed account setup. Approve access?')];}));
 root.prepend(btn('Refresh records',async()=>{}));status.textContent='Patient accounts loaded. Access requires verified identities.';return;
 }
 if(id==='patient-app'&&has('patient')){
 const links=check(await c.from('patient_accounts').select('patient_id').eq('hospital_id',h).eq('user_id',uid).limit(100));
 if(!isCurrent())return;const ids=links.map(x=>x.patient_id);if(!ids.length){status.textContent='No verified patient link. Contact your hospital.';return;}
 const own=async(t,extra)=>{let q=c.from(t).select('*').eq('hospital_id',h).in('patient_id',ids).limit(250);if(extra)q=extra(q);return check(await q);};
 const [visits,followups,medicines,reports,invoices,notices]=await Promise.all([own('appointments'),own('followups'),own('prescriptions',q=>q.eq('released',true)),own('reports',q=>q.eq('released',true)),own('invoices',q=>q.eq('status','issued')),own('notifications',q=>q.eq('recipient_id',uid))]);if(!isCurrent())return;
 const invIds=invoices.map(x=>x.id),children=async t=>invIds.length?check(await c.from(t).select('*').eq('hospital_id',h).in('invoice_id',invIds).limit(250)):[];const [lines,pay]=await Promise.all([children('invoice_items'),children('payments')]);if(!isCurrent())return;
 const p=panel('My appointments','Visit dates and times are shown in India Standard Time.');
 table(p,['Appointment (IST)','Status'],visits.map(x=>[date(x.scheduled_at),x.status]));table(panel('Follow-ups'),['Due','Instructions','Status'],followups.map(x=>[date(x.due_at),x.instructions,x.completed?'Completed':'Open']));
 table(panel('Medicines'),['Medicine','Prescribed instructions','Start','End'],medicines.map(x=>[x.medicine,x.instructions,x.starts_on,x.ends_on]));
 table(panel('My medical reports'),['Report','Date','Download'],reports.map(x=>[x.title,date(x.created_at),btn('Download PDF',async()=>{const blob=check(await c.storage.from('kpm-medical-reports').download(x.object_path));if(!isCurrent())return;const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='medical-report.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);})]));
 const partial=[invoices,lines,pay].some(x=>x.length>=250);table(panel('Bills & payments'),['Invoice','Total','Paid'],invoices.map(x=>[x.invoice_no,partial?'—':money(lines.filter(y=>y.invoice_id===x.id).reduce((a,y)=>a+y.quantity*Number(y.unit_amount_minor),0)),partial?'—':money(pay.filter(y=>y.invoice_id===x.id&&y.status==='confirmed').reduce((a,y)=>a+Number(y.amount_minor),0))]));
 table(panel('Notifications and reminders'),['Reminder','Due'],[...visits.filter(x=>x.status==='scheduled').map(x=>['Appointment',date(x.scheduled_at)]),...followups.filter(x=>!x.completed).map(x=>['Follow-up',date(x.due_at)]),...medicines.map(x=>['Medicine plan · '+x.medicine,x.starts_on]),...notices.map(x=>[x.kind,date(x.due_at)])]);
 const sections=[...root.querySelectorAll('section.panel')];
 const home=el('div',undefined,'care-home');
 const visit=el('section',undefined,'next-visit');
 const upcoming=visits.filter(x=>x.status==='scheduled'&&Date.parse(x.scheduled_at)>Date.now()).sort((a,b)=>Date.parse(a.scheduled_at)-Date.parse(b.scheduled_at));
 visit.append(el('strong','Next visit'),el('h2',upcoming.length?date(upcoming[0].scheduled_at)+' IST':'No upcoming visit shown'),el('p',visits.length>=250?'Only the first 250 loaded visits are included.':'Check appointments for your visit history.'));
 const shortcuts=el('nav',undefined,'patient-shortcuts');shortcuts.setAttribute('aria-label','My care');
 const bottom=el('nav',undefined,'care-tabs');bottom.setAttribute('aria-label','Patient navigation');
 function choose(i){
   if(!isCurrent())return;
   home.hidden=i!==-1;
   sections.forEach((s,j)=>s.hidden=j!==i);
   [...bottom.children].forEach((b,j)=>{if([-1,0,3][j]===i)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
   const heading=(i===-1?home:sections[i]).querySelector('h2');
   if(heading){heading.tabIndex=-1;heading.focus();heading.scrollIntoView({block:'start'});}
 }
 function jump(parent,label,i){
   const b=el('button',label,'secondary');b.type='button';
   b.addEventListener('click',()=>{if(i===-2)document.getElementById('nav-security').click();else choose(i);});
   parent.append(b);
 }
 const labels=['Appointments','Follow-ups','Medicines','Medical records','Bills & payments','Notifications'];
 sections.forEach((section,i)=>{section.hidden=true;jump(shortcuts,labels[i],i);});
 ['Home','Visits','Records','Profile'].forEach((name,i)=>jump(bottom,name,[-1,0,3,-2][i]));
 bottom.children[0].setAttribute('aria-current','page');
 home.append(visit,el('h2','Your healthcare'),shortcuts);
 const reminders=el('section',undefined,'panel');
 reminders.append(el('h2','Reminders'),el('p',followups.filter(x=>!x.completed).length+' open follow-ups in your loaded records.'));
 jump(reminders,'View notifications',5);home.append(reminders);
 root.prepend(home);root.append(bottom);
 root.prepend(btn('Refresh records',async()=>{}));status.textContent='Your linked records loaded. Up to 250 per table.';return;
 }
 const needs={
 patients:['patients','staff_profiles','care_assignments'],appointments:['patients','staff_profiles','appointments'], consultation:['patients','encounters'],lab:['patients','lab_orders'],reports:['patients','reports'],prescriptions:['patients','prescriptions'],pharmacy:['patients','pharmacy_batches','prescriptions','pharmacy_dispensations'],followups:['patients','followups'],billing:['patients','invoices','invoice_items','payments'],notifications:['appointments','followups','prescriptions','notifications'],'patient-app':[]
 };
 const keys=needs[id]||[];const entries=await Promise.all(keys.map(async t=>[t,await query(t)]));if(!isCurrent())return;const d=Object.fromEntries(entries),patients=d.patients||[],staff=d.staff_profiles||[];
 const pname=x=>patients.find(p=>p.id===x)?.full_name||'Restricted patient';
 const sname=x=>staff.find(p=>p.user_id===x)?.display_name||'Assigned staff';
 const pfield=['p','Patient','select',patients.map(x=>[x.id,x.full_name+' · '+x.mrn])];
 const doctors=staff.filter(x=>x.role==='doctor');
 const time=(v)=>new Date(v).toISOString();
 if(id==='patients'){
 const p=panel('Patient directory','Register verified patient identities and assign staff according to care needs.');
 if(has('hospital_admin','receptionist'))form(p,'Register patient',[['mrn','Medical record number','text'],['name','Patient name','text'],['dob','Date of birth','date',null,true],['phone','Phone','text',null,true]],'Register patient',v=>insert('patients',{mrn:v.mrn,full_name:v.name,date_of_birth:v.dob||null,phone:v.phone||null}));
 if(has('hospital_admin')){form(p,'Assign care team',[pfield,['staff','Care team member','select',staff.filter(x=>['doctor','nurse','lab_technician','pharmacist'].includes(x.role)).map(x=>[x.user_id,x.display_name+' · '+x.role])]],'Assign staff',v=>insert('care_assignments',{patient_id:v.p,user_id:v.staff,active:true}));table(p,['Patient','Care team','Status'],(d.care_assignments||[]).map(x=>[pname(x.patient_id),sname(x.user_id),x.active?'Active':'Inactive']));}
 table(p,['MRN','Name','Date of birth','Phone'],patients.map(x=>[x.mrn,x.full_name,x.date_of_birth,x.phone]));}
 if(id==='appointments'){if(has('hospital_admin','receptionist'))await renderPatientQueue(root,h,async(h,op,payload)=>check(await c.rpc('kpm_patient_portal_hospital',{h,op,payload})),{isCurrent,confirm:confirmAction,reload,connections:false});if(!isCurrent())return;const p=panel('Appointments & queue','Scheduled visits and completed or cancelled appointments.');
 if(has('hospital_admin','receptionist'))form(p,'Book appointment',[pfield,['dr','Assigned doctor','select',doctors.map(x=>[x.user_id,x.display_name])],['at','Visit date and time (local)','datetime-local'],['reason','Visit reason','text',null,true]],'Book appointment',v=>insert('appointments',{patient_id:v.p,doctor_id:v.dr,scheduled_at:time(v.at),reason:v.reason||null}));
 table(p,['Patient','Doctor','Scheduled time (IST)','Status','Action'],d.appointments.sort((a,b)=>a.scheduled_at.localeCompare(b.scheduled_at)).map(x=>[pname(x.patient_id),sname(x.doctor_id),date(x.scheduled_at),x.status,x.status==='scheduled'&&(has('hospital_admin','receptionist')||(has('doctor')&&x.doctor_id===uid))?(()=>{const a=el('div');a.append(btn('Complete',()=>update('appointments',x.id,{status:'completed'}),'Complete this appointment?'),btn('Cancel',()=>update('appointments',x.id,{status:'cancelled'}),'Cancel this appointment?'));return a;})():'—']));}
 if(id==='consultation'){const p=panel('Consultations','Clinical notes are accessible only to authorized assigned clinicians.');if(has('doctor'))form(p,'Record consultation',[pfield,['at','Visit time (local)','datetime-local'],['note','Clinical note','textarea']],'Save consultation',v=>insert('encounters',{patient_id:v.p,clinician_id:uid,occurred_at:time(v.at),clinical_note:v.note}));table(p,['Patient','Visit time','Clinical note'],d.encounters.map(x=>[pname(x.patient_id),date(x.occurred_at),x.clinical_note]));}
 if(id==='lab'){const p=panel('Laboratory','Doctor orders, specimen registration, result entry and clinician verification.');
 if(has('doctor'))form(p,'Order laboratory test',[pfield,['test','Test name','text']],'Create order',v=>insert('lab_orders',{patient_id:v.p,ordered_by:uid,test_name:v.test}));
 if(has('lab_technician'))form(p,'Record specimen and result',[['order','Open test order','select',d.lab_orders.filter(x=>x.status==='ordered').map(x=>[x.id,pname(x.patient_id)+' · '+x.test_name])],['specimen','Specimen reference','text'],['result','Result as recorded by the laboratory','textarea']],'Record result',v=>rpc('kpm_lab_transition',{i:v.order,action:'result',specimen:v.specimen,result:v.result}));
 table(p,['Patient','Test','Specimen','Result','Status','Action'],d.lab_orders.map(x=>[pname(x.patient_id),x.test_name,x.specimen_ref,x.result_text,x.status,has('doctor')&&x.status==='result_entered'?btn('Verify',()=>rpc('kpm_lab_transition',{i:x.id,action:'verify',specimen:null,result:null}),'Verify this laboratory result?'):'—']));}
 if(id==='reports'){const p=panel('Medical reports','Private PDF storage; authorized users can release a report to its linked patient.');
 if(has('doctor','lab_technician'))form(p,'Upload report',[pfield,['title','Report title','text'],['file','PDF file (max 5 MB)','file']],'Save private draft',async v=>{if(v.file?.type!=='application/pdf'||v.file.size>5242880||await v.file.slice(0,5).text()!=='%PDF-')throw Error('Invalid PDF');const id=crypto.randomUUID(),path=h+'/'+v.p+'/'+id+'.pdf';await insert('reports',{id,patient_id:v.p,title:v.title,object_path:path,uploaded_by:uid});check(await c.storage.from('kpm-medical-reports').upload(path,v.file,{contentType:'application/pdf',upsert:false}));});
 const download=x=>btn('Download PDF',async()=>{const blob=check(await c.storage.from('kpm-medical-reports').download(x.object_path));if(!isCurrent())return;const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='medical-report.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
 table(p,['Patient','Title','Status','Download','Release'],d.reports.map(x=>[pname(x.patient_id),x.title,x.released?'Released':'Draft',download(x),!x.released&&x.uploaded_by===uid&&has('doctor','lab_technician')?btn('Release',()=>update('reports',x.id,{released:true}),'Release this report to the linked patient?'):'—']));}
 if(id==='prescriptions'){const p=panel('Prescriptions','Clinician-entered medication instructions, not automated prescribing.');if(has('doctor'))form(p,'Create prescription',[pfield,['medicine','Medicine','text'],['instructions','Prescriber instructions','textarea'],['start','Start date','date',null,true],['end','End date','date',null,true]],'Save draft',v=>{if(v.start&&v.end&&v.end<v.start)throw Error('Invalid dates');return insert('prescriptions',{patient_id:v.p,prescriber_id:uid,medicine:v.medicine,instructions:v.instructions,starts_on:v.start||null,ends_on:v.end||null});});
 table(p,['Patient','Medicine','Instructions','Start','End','Status','Action'],d.prescriptions.map(x=>[pname(x.patient_id),x.medicine,x.instructions,x.starts_on,x.ends_on,x.released?'Released':'Draft',has('doctor')&&!x.released&&x.prescriber_id===uid?btn('Release',()=>update('prescriptions',x.id,{released:true}),'Release this prescription?'):'—']));}
 if(id==='pharmacy'){const p=panel('Pharmacy','Receive inventory and dispense against authorized released prescriptions.');if(has('pharmacist')){form(p,'Receive medicine batch',[['medicine','Medicine name','text'],['batch','Batch number','text'],['expiry','Expiry date','date'],['quantity','Units received','number']],'Receive stock',v=>insert('pharmacy_batches',{medicine:v.medicine,batch_no:v.batch,expiry_date:v.expiry,quantity:Number(v.quantity),received_by:uid}));form(p,'Record dispensing',[['rx','Released prescription','select',d.prescriptions.filter(x=>x.released&&!d.pharmacy_dispensations.some(y=>y.prescription_id===x.id)).map(x=>[x.id,x.medicine+' · '+pname(x.patient_id)+' · '+x.id.slice(0,8)])],['batch','Stock batch','select',d.pharmacy_batches.filter(x=>x.quantity>0).map(x=>[x.id,x.medicine+' · '+x.batch_no+' · '+x.quantity])],['qty','Units dispensed','number']],'Confirm dispensing',v=>rpc('kpm_dispense',{b:v.batch,p:v.rx,q:Number(v.qty)}),'Confirm actual dispensing and quantity?');}
 table(p,['Medicine','Batch','Expiry','Units in stock'],d.pharmacy_batches.map(x=>[x.medicine,x.batch_no,x.expiry_date,x.quantity]));table(p,['Prescription','Batch','Units','Dispensed at'],d.pharmacy_dispensations.map(x=>[x.prescription_id,x.batch_id,x.quantity,date(x.created_at)]));}
 if(id==='followups'){const p=panel('Follow-ups','Care team tasks and scheduled return visits.');if(has('doctor','nurse'))form(p,'Schedule follow-up',[pfield,['due','Due date and time (local)','datetime-local'],['note','Instructions','textarea',null,true]],'Save follow-up',v=>insert('followups',{patient_id:v.p,due_at:time(v.due),instructions:v.note||null}));table(p,['Patient','Due (IST)','Instructions','Status','Action'],d.followups.map(x=>[pname(x.patient_id),date(x.due_at),x.instructions,x.completed?'Complete':'Open',has('doctor','nurse')&&!x.completed?btn('Complete',()=>update('followups',x.id,{completed:true})):'—']));}
 if(id==='billing'){const p=panel('Billing & payments','Record actual cash or bank-verified UPI transactions only. No external payment is initiated.');const partial=[d.invoices,d.invoice_items,d.payments].some(x=>x.length>=250);const total=i=>d.invoice_items.filter(x=>x.invoice_id===i).reduce((a,x)=>a+x.quantity*Number(x.unit_amount_minor),0),paid=i=>d.payments.filter(x=>x.invoice_id===i&&x.status==='confirmed').reduce((a,x)=>a+Number(x.amount_minor),0);
 if(has('accountant')){form(p,'Issue invoice',[pfield,['description','Service description','text'],['amount','Amount (INR)','amount']],'Issue invoice',v=>rpc('kpm_issue_invoice',{p:v.p,description:v.description,amount:Math.round(Number(v.amount)*100)}),'Issue this invoice?');if(!partial)form(p,'Record verified payment',[['invoice','Invoice','select',d.invoices.filter(x=>x.status==='issued'&&total(x.id)>paid(x.id)).map(x=>[x.id,x.invoice_no+' · '+money(total(x.id)-paid(x.id))])],['amount','Amount (INR)','amount'],['method','Method','select',[['cash','Cash'],['upi','UPI'],['bank','Bank transfer'],['card','Card'],['insurance','Insurance']]],['ref','Verified bank reference (not needed for cash)','text',null,true]],'Confirm payment',v=>rpc('kpm_confirm_payment',{i:v.invoice,amount:Math.round(Number(v.amount)*100),method_name:v.method,bank_reference:v.ref||null}),'Confirm actual receipt of funds against the bank statement or cash receipt?');}
 if(partial)p.append(el('p','List limit reached; totals are withheld because records may be incomplete.','notice'));
 table(p,['Invoice','Patient','Total','Paid','Balance','Status'],d.invoices.map(x=>[x.invoice_no,pname(x.patient_id),partial?'—':money(total(x.id)),partial?'—':money(paid(x.id)),partial?'—':money(total(x.id)-paid(x.id)),x.status]));table(p,['Method','Amount','Reference','Status'],d.payments.map(x=>[x.method,money(x.amount_minor),x.provider_reference,x.status]));}
 if(id==='notifications'){const p=panel('In-app notifications','Refresh for authorized reminders. No SMS, WhatsApp or background delivery.');table(p,['Reminder','Due','Status'],[...d.appointments.filter(x=>x.status==='scheduled').map(x=>['Appointment',date(x.scheduled_at),'Scheduled']),...d.followups.filter(x=>!x.completed).map(x=>['Follow-up',date(x.due_at),'Open']),...d.prescriptions.filter(x=>!x.released&&x.prescriber_id===uid).map(x=>['Prescription draft',x.starts_on,'Pending release']),...d.notifications.map(x=>[x.kind,date(x.due_at),x.delivered_at?'Delivered':'Pending'])]);}
 if(id==='patient-app'){const p=panel('Patient app','Patient-facing access is not enabled by administrator access. Verified patient account provisioning and identity linkage must be completed before releasing this module.');p.append(el('p','Patients will see their own appointments, released reports, medicines, invoices and reminders.'));}
 root.prepend(btn('Refresh records',async()=>{}));status.textContent='Authorized records loaded. Up to 250 per table; not a complete export.';
 }catch{if(isCurrent())status.textContent='Unable to load authorized records. Check your access and connection.';}
}
