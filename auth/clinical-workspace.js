// Release-gated, role-aware clinical UI. Does not query or mutate clinical data.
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
      "hospital_admin"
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
export function createClinicalWorkspace(root,nav,onNavigate,onReadiness){
 let items=[],mode=null;
 function reset(){items=[];mode=null;root.hidden=true;root.replaceChildren();nav.replaceChildren();nav.hidden=true;}
 function configure(nextMode,verifiedItems){reset();mode=nextMode;items=verifiedItems.slice();const list=mode==='super'?[{id:'module-readiness',title:'Clinical modules',icon:'▤'}]:permittedModules(items);nav.hidden=!list.length;if(!list.length)return;nav.append(el('span','Clinical modules','clinical-nav-caption'));for(const m of list){const b=el('button',undefined,'nav');b.type='button';b.dataset.tab=m.id;const icon=el('span',m.icon);icon.setAttribute('aria-hidden','true');b.append(icon,document.createTextNode(m.title));nav.append(b);}}
 function allowed(){return mode==='super'?['module-readiness']:permittedModules(items).map(m=>m.id);}
 function title(id){return id==='module-readiness'?'Clinical module readiness':modules.find(m=>m.id===id)?.title;}
 function hide(){root.hidden=true;root.replaceChildren();}
 function readinessButton(){const b=el('button','View release requirements','secondary');b.type='button';b.addEventListener('click',onReadiness);return b;}
 function show(id){hide();if(!allowed().includes(id))return;root.hidden=false;
 if(id==='module-readiness'){const p=el('section',undefined,'panel');p.append(el('h2','Clinical release overview'),el('p','All modules are on hold. Platform administrators do not receive patient or clinical record access.','muted'));const cards=el('div',undefined,'release-grid');for(const m of modules){const a=el('article');a.append(el('strong',m.title),el('span','Release pending'));cards.append(a);}p.append(cards,readinessButton());root.append(p);return;}
 const m=modules.find(x=>x.id===id);const scope=items.filter(h=>m.roles.includes(h.role));const hospitals=[...new Map(scope.map(h=>[h.id,h])).values()];const wrapper=el('section',undefined,'panel clinical-context');const label=el('label','Hospital workspace');label.htmlFor='clinical-hospital';const select=el('select',undefined,'field');select.id='clinical-hospital';for(const h of hospitals){const o=el('option',h.name+' ('+h.code+')');o.value=h.id;select.append(o);}const state=el('p',undefined,'muted');state.setAttribute('role','status');function update(){const h=hospitals.find(x=>x.id===select.value);const scopedRoles=scope.filter(x=>x.id===select.value);state.textContent=(h?.hospital_active?'Hospital active':'Hospital inactive / onboarding')+' · '+(scopedRoles.some(x=>x.approved)?'Onboarding approved':'Onboarding pending')+' · Clinical access unavailable';}select.addEventListener('change',update);update();wrapper.append(label,select,state);root.append(wrapper);
 const notice=el('div',undefined,'notice');notice.append(el('strong','Clinical operations unavailable'),el('p','This screen is prepared for release. No patient records are retrieved, saved or displayed. Do not enter real patient information.'));root.append(notice);
 if(id==='patient-app'){const layout=el('div',undefined,'patient-app-layout');const phone=el('section',undefined,'patient-app-phone');phone.append(el('div','+  KPM Health Care','patient-app-brand'),el('h2','Your healthcare'),el('p','Patient access is not enabled.','muted'));for(const [label,detail] of [['Appointments','Bookings and follow-ups'],['My reports','Private medical reports'],['Medicines','Prescriptions and reminders'],['Bills & payments','Invoices and receipts'],['Notifications','Care updates']]){const tile=el('article',undefined,'patient-app-tile');tile.append(el('strong',label),el('p',detail,'muted'),el('span','Unavailable','clinical-lock'));phone.append(tile);}layout.append(phone);const overview=el('section',undefined,'panel');overview.append(el('h2','Patient account access'),el('p','This is an administrator review of the mobile layout, not a patient login. Patient invitation and record ownership verification are pending.'));layout.append(overview);root.append(layout);}
 else {const p=el('section',undefined,'panel');const heading=el('div',undefined,'panel-heading');const content=el('div');content.append(el('h2',m.heading),el('p',m.desc,'muted'));heading.append(content);p.append(heading);const actions=el('div',undefined,'clinical-actions');for(const [i,a] of m.actions.entries()){const b=el('button',a,i===0?'primary':'secondary');b.type='button';b.disabled=true;actions.append(b);}p.append(actions);const wrap=el('div',undefined,'table-wrap');wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label',m.heading);const table=el('table');const head=el('thead'),tr=el('tr');for(const name of m.cols){const th=el('th',name);th.scope='col';tr.append(th);}head.append(tr);const body=el('tbody'),row=el('tr'),cell=el('td','Records will be available after clinical release.','clinical-empty');cell.colSpan=m.cols.length;row.append(cell);body.append(row);table.append(head,body);wrap.append(table);p.append(wrap);root.append(p);}
 const checks=el('section',undefined,'panel');checks.append(el('h2','Release requirements'));const ul=el('ul',undefined,'clinical-checks');for(const c of m.checks){const li=el('li');li.append(el('span',c),el('span','Pending','clinical-lock'));ul.append(li);}checks.append(ul,readinessButton());root.append(checks);
 }
 return {reset,configure,allowed,title,hide,show};
}
