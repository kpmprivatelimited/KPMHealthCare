import {hospitalDesignKeys,hospitalDesignModuleOrder,hospitalDesignIcon} from './hospital-design-workspace.js?v=design-library1-visual-reference1-nav-stability1-physio-flow1';
import {fetchPatientPhysioIds,patientCareSummary,renderPatientCareSummary} from './patient-care-summary.js?v=physio-pro2';
import {decodeSignatureMark,renderDoctorSignatureSettings} from './doctor-signature.js?v=full-theme2';
import {mountPhysioReportFields,decodeHospitalReportLogo} from './physio-report.js?v=1';
import {mountPhysioCourseWorkspace,courseReportLayout} from './physio-course.js?v=physio-pro3';
import {createReportPdf} from './report-pdf.js?v=physio-sessions1-consultation2';
import {prescriptionReferencePdf} from './prescription-pdf.js?v=physio-pro2';
import {setupAppointmentSlots,istDate} from './appointment-slots.js?v=physio-pro2-flow1';
import {labCatalog,labPicker,upiSettings,billingCounter,pharmacyWorkspace,billingServiceCharges,physioBillingHandoffCharges,serviceLabels,serviceChoices,notifyClinic,assembleInvoicePdf,localInvoicePdf} from './clinic-operations.js?v=design-library1-r4-inner-payment-gateway1-visual-reference1-physio-flow1';
import {renderPatientQueue,markWorkspaceLoading,mountAssignedPatientChrome} from './patient-hub.js?v=ecg-module1-visual-reference1';
import {clinicianDisplayName,clinicianRoleLabel,fetchDoctorCredentials} from './doctor-credentials.js?v=1';
import {invoiceBranchChoices} from './hospital-invoice-addresses.js?v=1';
import {fetchHospitalTheme,selectHospitalTheme,neutralHospitalTheme,currentThemeHospital} from './hospital-theme.js?v=physio-theme2';

// Build a local A4 PDF from clinician-entered text; no third-party document service.
// Reuse the tested binary PDF assembler used for invoices, preserving Unicode via canvas.
function typedClinicalReportPdf({title,patientName,mrn,category,reportDate,sections,hospitalName,prescriber,documentType=prescriber?'prescription':'report'}){
 const W=1240,H=1754,M=90,images=[],maxWidth=W-2*M;let canvas,ctx,y,page=0;
 const clean=v=>String(v??'').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,' ');
 const segment=v=>typeof Intl.Segmenter==='function'?Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(v),s=>s.segment):Array.from(v);
 function wrap(value,width=maxWidth){
  const lines=[];
  for(const paragraph of clean(value).split('\n')){
   let line='';
   for(const word of paragraph.split(/\s+/)){
    const next=line?line+' '+word:word;
    if(ctx.measureText(next).width<=width){line=next;continue;}
    if(line){lines.push(line);line='';}
    for(const ch of segment(word)){if(line&&ctx.measureText(line+ch).width>width){lines.push(line);line='';}line+=ch;}
   }
   lines.push(line);
  }
  return lines;
 }
 function finish(){
  if(!canvas)return;
  ctx.font='23px sans-serif';ctx.fillStyle='#476760';ctx.fillText('Check release status in the portal • Page '+page,M,H-70);
  const jpeg=canvas.toDataURL('image/jpeg',0.88);
  if(!jpeg.startsWith('data:image/jpeg;base64,'))throw Error('Local PDF image encoder unavailable');
  images.push({width:W,height:H,bytes:Uint8Array.from(atob(jpeg.split(',')[1]),c=>c.charCodeAt(0))});
  canvas.width=canvas.height=1;
 }
 function newPage(){
  finish();if(images.length>=20)throw Error('Report is too long. Save shorter reports instead.');
  canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;ctx=canvas.getContext('2d');if(!ctx)throw Error('Local PDF generation is unavailable on this device');
  page++;ctx.fillStyle='#ffffff';ctx.fillRect(0,0,W,H);ctx.fillStyle='#08746d';ctx.fillRect(0,0,W,20);
  ctx.font='bold 34px sans-serif';ctx.fillText(documentType==='consultation'?'CONSULTATION REPORT':documentType==='prescription'?'PRESCRIPTION':documentType==='invoice'?'HOSPITAL INVOICE':'CLINICAL REPORT',M,90);
  y=145;
  if(page>1){ctx.font='bold 27px sans-serif';ctx.fillStyle='#173735';for(const line of wrap(title+' · '+patientName+' · '+mrn)){ctx.fillText(line,M,y);y+=36;}y+=22;}
 }
 function text(value,font='30px sans-serif',color='#173735',lineHeight=43){
  ctx.font=font;const lines=wrap(value);
  for(const line of lines){
   if(y>H-150){newPage();ctx.font=font;}
   ctx.fillStyle=color;ctx.fillText(line,M,y);y+=lineHeight;
  }
 }

 // Label/value grid with paginated wrapped rows, rather than letter/message prose.
 const labelW=350,valueW=maxWidth-labelW,pad=20,rowLine=36,bottom=H-145;
 function gridHeader(left,right){
  if(y+58>bottom)newPage();
  ctx.fillStyle='#08746d';ctx.fillRect(M,y,maxWidth,52);ctx.font='bold 25px sans-serif';ctx.fillStyle='#ffffff';ctx.fillText(left,M+pad,y+34);ctx.fillText(right,M+labelW+pad,y+34);y+=52;
 }
 function gridRow(label,value,head){
  const raw=String(value??'').trim();if(!raw)return;
  ctx.font='bold 26px sans-serif';let labels=wrap(label,labelW-2*pad);ctx.font='27px sans-serif';let lines=wrap(raw,valueW-2*pad);
  let index=0,labelIndex=0;
  while(index<lines.length||labelIndex<labels.length){
   let capacity=Math.floor((bottom-y-2*pad)/rowLine);
   if(capacity<1){newPage();gridHeader(...head);capacity=Math.floor((bottom-y-2*pad)/rowLine);}
   const ls=labels.slice(labelIndex,labelIndex+capacity),vs=lines.slice(index,index+capacity);
   if(!ls.length&&index>0){ctx.font='bold 24px sans-serif';ls.push(...wrap(label+' (continued)',labelW-2*pad).slice(0,capacity));}
   const n=Math.max(ls.length,vs.length,1),height=2*pad+n*rowLine;
   ctx.fillStyle='#eef6f4';ctx.fillRect(M,y,labelW,height);ctx.fillStyle='#ffffff';ctx.fillRect(M+labelW,y,valueW,height);
   ctx.strokeStyle='#c4d9d5';ctx.lineWidth=2;ctx.strokeRect(M,y,labelW,height);ctx.strokeRect(M+labelW,y,valueW,height);
   ctx.font='bold 26px sans-serif';ctx.fillStyle='#173735';ls.forEach((line,i)=>ctx.fillText(line,M+pad,y+pad+27+i*rowLine));
   ctx.font='27px sans-serif';ctx.fillStyle='#173735';vs.forEach((line,i)=>ctx.fillText(line,M+labelW+pad,y+pad+27+i*rowLine));
   y+=height;labelIndex+=Math.min(capacity,labels.length-labelIndex);index+=vs.length;
  }
 }
 newPage();
 if(hospitalName)text(hospitalName,'bold 38px sans-serif','#075e57',50);
 text(title,'bold 34px sans-serif','#173735',44);y+=12;
 const metaHead=['PATIENT / RECORD','DETAILS'];gridHeader(...metaHead);
 if(prescriber){gridRow(documentType==='consultation'?'Treating doctor':'Prescribing doctor',prescriber.display_name,metaHead);if(prescriber.specialty)gridRow('Specialty',prescriber.specialty,metaHead);if(prescriber.source==='legacy_profile')gridRow('Clinician identity source',documentType==='consultation'?'Existing hospital profile (historical consultation)':'Existing hospital profile (historical prescription)',metaHead);}
 gridRow('Patient',patientName,metaHead);gridRow('MRN',mrn,metaHead);gridRow('Document type',category,metaHead);gridRow('Date',reportDate||'Not specified',metaHead);
 y+=35;const detailHead=documentType==='prescription'?['PRESCRIPTION FIELD','PRESCRIBED DETAILS']:documentType==='consultation'?['CONSULTATION FIELD','RECORDED FINDINGS']:documentType==='invoice'?['BILLING ITEM','AMOUNT / DETAILS']:['REPORT FIELD','RECORDED DETAILS'];gridHeader(...detailHead);
 for(const [label,value] of sections)gridRow(label,value,detailHead);
 finish();const blob=assembleInvoicePdf(images);if(blob.size>5242880)throw Error('Generated PDF exceeds 5 MB. Save a shorter report.');
 return new File([blob],'medical-report.pdf',{type:'application/pdf'});
}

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
  {"id":"treatment-courses","title":"Treatment courses","icon":"◉","roles":["doctor"],"heading":"Physiotherapy treatment courses","desc":"Record actual sessions and course progress for your assigned patients.","cols":[],"actions":[],"checks":[]},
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
const physioOrder=['appointments','patients','consultation','treatment-courses','reports','billing','followups','notifications','patient-app'];
function canOpenModule(h,m){const base=m.id==='treatment-courses'?'reports':m.id;if(m.id==='treatment-courses'&&h.workspace_key!=='physiotherapy')return false;return m.roles.includes(h.role)&&((h.role==='patient'&&m.id==='patient-app')||(!h.plan_unavailable&&(!Array.isArray(h.plan_modules)||h.plan_modules.includes(base))))&&(!Array.isArray(h.custom_modules)||h.custom_modules.includes(base));}
export function workspaceModuleGroups(items){const available=permittedModules(items),eligible=items.filter(h=>h.hospital_active&&h.membership_active&&h.approved&&!h.plan_unavailable),physioOnly=eligible.length>0&&eligible.every(h=>h.workspace_key==='physiotherapy');if(!physioOnly)return {primary:available,legacy:[],physioOnly:false};return {primary:physioOrder.map(id=>available.find(m=>m.id===id)).filter(Boolean),legacy:available.filter(m=>!physioOrder.includes(m.id)),physioOnly:true};}
export function permittedModules(items){return modules.filter(m=>items.some(h=>canOpenModule(h,m)));}
const el=(tag,value,cls)=>{const e=document.createElement(tag);if(value!==undefined)e.textContent=value;if(cls)e.className=cls;return e;};
// Only user-initiated WhatsApp drafts. No credentials, paid API, background sending or delivery claims.
export function prepareWhatsAppNotice(phone,kind){
 const raw=String(phone??'').trim().replace(/[\s()-]/g,'');
 const number=/^[6-9]\d{9}$/.test(raw)?'91'+raw:/^\+[1-9]\d{7,14}$/.test(raw)?raw.slice(1):null;
 const notices={appointment:'You have an appointment update.',prescription:'A prescription is available in your secure patient portal.',followup:'You have a follow-up reminder.'};
 if(!number||!Object.hasOwn(notices,kind))return null;
 const message=notices[kind]+' Please sign in to view the details: https://kpm-health-care-portal.pages.dev/auth/patient';
 return {number,message,url:'https://wa.me/'+number+'?text='+encodeURIComponent(message)};
}
export function createClinicalWorkspace(root,nav,onNavigate,onReadiness,getClient,confirmAction){
 let items=[],mode=null,generation=0,patientChrome=null;
 function clearPatientChrome(){patientChrome?.destroy();patientChrome=null;}
 function reset(){generation++;clearPatientChrome();items=[];mode=null;delete root.dataset.assignedDesign;root.hidden=true;root.replaceChildren();nav.replaceChildren();nav.hidden=true;}
 function configure(nextMode,verifiedItems){reset();mode=nextMode;items=verifiedItems.slice();const grouped=mode==='super'?{primary:[{id:'module-readiness',title:'Clinical modules',icon:'▤'}],legacy:[]}:workspaceModuleGroups(items);const active=items.filter(x=>x.approved&&x.membership_active&&x.hospital_active&&!x.plan_unavailable&&!x.plan_expired);const keys=new Set(active.map(x=>x.design_template)),styled=mode!=='super'&&new Set(active.map(x=>x.id)).size===1&&keys.size===1&&hospitalDesignKeys.includes(active[0]?.design_template);if(styled){const preferred=['patients','appointments','consultation','reports','billing','followups','treatment-courses','notifications','patient-app'];const ordered=rows=>{const ids=hospitalDesignModuleOrder(active[0].design_template,rows.map(x=>x.id));if(active[0].design_template==='physiotherapy')return [...preferred.filter(id=>ids.includes(id)),...ids.filter(id=>!preferred.includes(id))].map(id=>rows.find(x=>x.id===id));return ids.map(id=>rows.find(x=>x.id===id));};grouped.primary=ordered(grouped.primary);grouped.legacy=ordered(grouped.legacy);}nav.hidden=!grouped.primary.length&&!grouped.legacy.length;if(nav.hidden)return;nav.append(el('span',styled?(active[0].design_template==='general_hospital'?'General Hospital':active[0].design_template==='ophthalmology'?'Eye Care':active[0].design_template.replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase()))+' workspace':grouped.physioOnly?'Physiotherapy workspace':'Clinical modules','clinical-nav-caption'));const add=(parent,m)=>{const b=el('button',undefined,'nav');b.type='button';b.dataset.tab=m.id;const icons={patients:'person',appointments:'calendar',consultation:'pulse',reports:'document','treatment-courses':'note',billing:'money',followups:'clock',notifications:'bell','patient-app':'person',lab:'lab',pharmacy:'grid',prescriptions:'note'},labels={appointments:'Appointments',reports:'Reports',billing:'Billing'};const icon=styled?hospitalDesignIcon(document,icons[m.id]||'grid'):el('span',m.icon);icon.setAttribute('aria-hidden','true');b.append(icon,document.createTextNode(styled?(labels[m.id]||m.title):m.title));parent.append(b);};for(const m of grouped.primary)add(nav,m);if(grouped.legacy.length){const legacy=el('details',undefined,'clinical-legacy-modules');legacy.open=!grouped.primary.length;legacy.append(el('summary','Other included modules'));for(const m of grouped.legacy)add(legacy,m);nav.append(legacy);}}
 function allowed(){return mode==='super'?['module-readiness']:permittedModules(items).map(m=>m.id);}
 function title(id){return id==='module-readiness'?'Clinical module readiness':modules.find(m=>m.id===id)?.title;}
 function hide(){generation++;clearPatientChrome();delete root.dataset.assignedDesign;root.hidden=true;root.replaceChildren();}
 function readinessButton(){const b=el('button','View release requirements','secondary');b.type='button';b.addEventListener('click',onReadiness);return b;}
 function show(id,preferred='',locked=false,context={}){hide();if(!allowed().includes(id))return;root.hidden=false;
 if(id==='module-readiness'){const ids=[...new Set(items.filter(x=>x.approved&&x.membership_active&&x.hospital_active).map(x=>x.id))],selected=ids.includes(currentThemeHospital())?currentThemeHospital():ids.length===1?ids[0]:'';if(mode==='super'||!selected||!getClient)neutralHospitalTheme();else{const token=generation;void selectHospitalTheme(getClient(),selected,{isCurrent:()=>generation===token});}const p=el('section',undefined,'panel');p.append(el('h2','Clinical release overview'),el('p','Modules are deployed; access depends on each hospital’s release and assigned staff role. Platform administrators do not receive patient or clinical record access.','muted'));const cards=el('div',undefined,'release-grid');for(const m of modules){const a=el('article');a.append(el('strong',m.title),el('span','Deployed · hospital approval required'));cards.append(a);}p.append(cards,readinessButton());root.append(p);return;}
 const m=modules.find(x=>x.id===id);const scope=items.filter(h=>canOpenModule(h,m)&&(!locked||h.id===preferred));const hospitals=[...new Map(scope.map(h=>[h.id,h])).values()];if(preferred&&!hospitals.some(h=>h.id===preferred)){neutralHospitalTheme();root.append(el('p','The requested hospital is not authorized for this module.','notice'));return;}const wrapper=el('section',undefined,'panel clinical-context');const label=el('label','Hospital workspace');label.htmlFor='clinical-hospital';const select=el('select',undefined,'field');select.id='clinical-hospital';for(const h of hospitals){const o=el('option',h.name);o.value=h.id;select.append(o);}if(hospitals.some(h=>h.id===preferred))select.value=preferred;else if(!preferred&&hospitals.some(h=>h.id===currentThemeHospital()))select.value=currentThemeHospital();if(locked)select.disabled=true;const state=el('p',undefined,'muted');state.setAttribute('role','status');function update(){const h=hospitals.find(x=>x.id===select.value);const scopedRoles=scope.filter(x=>x.id===select.value);state.textContent='Hospital access unavailable. Contact your hospital administrator.';}select.addEventListener('change',()=>show(id,select.value));update();wrapper.append(label,select,state);root.append(wrapper);const gateToken=generation, hospitalId=select.value, chosen=scope.filter(x=>x.id===hospitalId);if(chosen.some(x=>x.hospital_active&&x.approved&&x.membership_active&&(id!=='patient-app'||['patient','hospital_admin'].includes(x.role)))&&getClient){const client=getClient();const themeReady=selectHospitalTheme(client,hospitalId,{isCurrent:()=>generation===gateToken});markWorkspaceLoading(state);void (async()=>{try{const [{data,error}]=await Promise.all([client.rpc('kpm_clinical_ready',{h:hospitalId}),themeReady]);if(generation!==gateToken)return;if(error||data!==true){update();return;}const assigned=chosen.find(x=>x.approved&&x.membership_active&&x.hospital_active&&!x.plan_unavailable&&!x.plan_expired&&hospitalDesignKeys.includes(x.design_template));if(assigned)root.dataset.assignedDesign=assigned.design_template;state.textContent='';while(root.children.length>1)root.lastElementChild.remove();const body=el('div');if(assigned){body.className='assigned-module';body.dataset.designRoute=id;}root.append(body);const incoming=typeof context==='string'?{hospitalId:preferred,invoiceId:context}:context||{};const verifiedContext=incoming.hospitalId===hospitalId?incoming:{};const canNavigate=tab=>{const target=modules.find(x=>x.id===tab);return generation===gateToken&&!!target&&items.some(x=>x.id===hospitalId&&x.hospital_active&&x.approved&&x.membership_active&&canOpenModule(x,target));};const navigate=(tab,next={})=>{if(!canNavigate(tab)||typeof onNavigate!=='function')return false;onNavigate(tab,{...next,hospitalId});return true;};await renderClinicalRecords(body,id==='treatment-courses'?'reports':id,hospitalId,chosen.filter(x=>x.hospital_active&&x.approved&&x.membership_active).map(x=>x.role),client,()=>generation===gateToken,()=>show(id,hospitalId,locked,verifiedContext),confirmAction,{context:verifiedContext,courseOnly:id==='treatment-courses',assignedDesign:assigned?.design_template||null,workspaceKey:chosen.find(x=>x.workspace_key==='physiotherapy')?'physiotherapy':'standard',hospitalName:hospitals.find(x=>x.id===hospitalId)?.name,mountPatientChrome:opts=>{if(generation!==gateToken||mode!=='patient'||!locked||id!=='patient-app'||!assigned)return null;clearPatientChrome();patientChrome=mountAssignedPatientChrome(nav,{...opts,template:assigned.design_template,isCurrent:()=>generation===gateToken,icon:key=>hospitalDesignIcon(document,key)});return patientChrome;},canNavigate,navigate,planAllows:moduleId=>chosen.some(x=>!x.plan_unavailable&&(!Array.isArray(x.plan_modules)||x.plan_modules.includes(moduleId)))});}catch{if(generation===gateToken)update();}})();}else neutralHospitalTheme();
 // The server gate above remains the sole path to clinical records.
 // Do not show internal release checklists or disabled prototype actions.
 // The status line above reports access failure without a technical checklist.

 }
 return {reset,configure,allowed,title,hide,show};
}


// Clinical workflows: never call this function before the server release gate returns true.
export async function renderClinicalRecords(root,id,h,roles,c,isCurrent,reload,confirmAction=async()=>false,workflow={}){
 const physioConsult=workflow.assignedDesign==='physiotherapy',designed=hospitalDesignKeys.includes(workflow.assignedDesign), has=(...r)=>r.some(x=>roles.includes(x)), status=el('p','Loading authorized records…','muted');
 status.setAttribute('role','status');markWorkspaceLoading(status);root.append(status);if(designed){status.classList.add('design-module-status');const header=el('header',undefined,'design-module-header');const title=workflow.courseOnly?'Treatment courses':({patients:'Patients',appointments:'Appointments',consultation:'Consultations',lab:'Laboratory',reports:'Reports',prescriptions:'Prescriptions',pharmacy:'Pharmacy',followups:'Follow-ups',billing:'Billing counter',notifications:'Notifications','patient-app':has('patient')?'My health records':'Patient access'}[id]||'Workspace');header.append(el('p',workflow.hospitalName||'Hospital workspace','design-module-hospital'),el('h1',title));root.prepend(header);}
 const check=({data,error})=>{if(error)throw Error(error.message||'Request rejected');return data;};
 const query=async(t,fields='*')=>check(await c.from(t).select(fields).eq('hospital_id',h).limit(250));
 const insert=(t,v)=>c.from(t).insert({hospital_id:h,...v}).then(check);
 const rpc=(name,args)=>c.rpc(name,{h,...args}).then(check);
 const documentTheme=()=>fetchHospitalTheme(c,h).catch(()=>{throw Error('Hospital theme could not be verified. Retry to generate this document with the correct colors.');});
 // This route is already gated to an authorized hospital. Each navigation has
 // its own generation guard, so old tenant results cannot restyle a new route.
 if(typeof document!=='undefined'&&document.documentElement)await selectHospitalTheme(c,h,{isCurrent});if(!isCurrent())return;
 const update=async(t,k,v)=>{const a=check(await c.from(t).update(v).eq('hospital_id',h).eq('id',k).select('id'));if(a.length!==1)throw Error('Record unavailable');};
 const date=v=>v?new Date(v).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'—';
 const money=v=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(Number(v)/100);
 const btn=(label,fn,confirmText)=>{const b=el('button',label,'secondary');b.type='button';b.onclick=async()=>{if(!isCurrent()||(confirmText&&!await confirmAction(confirmText))||!isCurrent())return;b.disabled=true;try{await fn();if(isCurrent()){notifyClinic(label+' completed.');reload();}}catch(e){if(isCurrent()){status.textContent='Action failed: '+(e?.message||'Check the record, permissions and connection.');notifyClinic(status.textContent,true);}}finally{b.disabled=false;}};return b;};
 function panel(title,desc){const p=el('section',undefined,'panel');p.append(el('h2',title));if(desc)p.append(el('p',desc,'muted'));if(designed)p.classList.add('design-module-panel');root.append(p);return p;}
 function table(p,headers,rows){if(!rows.length){p.append(el('p','No authorized records found.','muted'));return;}const wrap=el('div',undefined,'table-wrap'),t=el('table',undefined,'care-records'),head=el('thead'),tr=el('tr'),body=el('tbody');for(const x of headers){const th=el('th',x);th.scope='col';tr.append(th);}head.append(tr);for(const row of rows){const r=el('tr');for(const value of row){const td=el('td');td.dataset.label=headers[r.children.length];if(value instanceof Node)td.append(value);else td.textContent=value??'—';r.append(td);}body.append(r);}t.append(head,body);wrap.append(t);p.append(wrap);}
 let fi=0;
 function form(p,title,fields,label,fn,confirmText,setup){const f=el('form');if(designed)f.classList.add('design-form');f.autocomplete='off';f.append(el('h3',title));const controls={};for(const [key,name,type,choices,optional] of fields){let e=el(type==='select'?'select':type==='textarea'?'textarea':'input');if(!['select','textarea'].includes(type))e.type=type;e.id='clinical-input-'+(++fi);e.required=!optional;if(type==='text'||type==='textarea')e.maxLength=type==='text'?150:5000;if(type==='email')e.maxLength=254;if(type==='tel')e.maxLength=64;if(type==='file')e.accept='application/pdf,.pdf';if(type==='number'){e.min='1';e.max='1000000';e.step='1';}if(type==='amount'){e.type='number';e.min='0.01';e.max='1000000';e.step='0.01';}if(type==='select'){const o=el('option','Choose…');o.value='';e.append(o);for(const [value,name] of choices){const o=el('option',name);o.value=value;e.append(o);}}const l=el('label',name);l.htmlFor=e.id;f.append(l,e);controls[key]=e;}if(setup)setup(controls,f);addPatientBanner(f,controls);const b=el('button',label,'primary');b.type='submit';f.append(b);f.onsubmit=async event=>{event.preventDefault();if(!isCurrent()||!f.reportValidity()||(confirmText&&!await confirmAction(confirmText))||!isCurrent())return;b.disabled=true;try{const v=Object.fromEntries(Object.entries(controls).map(([k,e])=>[k,e.type==='file'?e.files[0]:e.composeOrder?e.composeOrder():e.value.trim()]));const outcome=await fn(v);if(outcome===false)return;if(isCurrent()){notifyClinic(label+' completed.');reload();}}catch(e){if(isCurrent()){status.textContent='Action failed: '+(e?.message||'Check the details and permissions; no success was confirmed.');notifyClinic(status.textContent,true);}}finally{b.disabled=false;}};p.append(f);}

 // Rx signer metadata is separately scoped by the prescription's SELECT policy.
 // No admin name or primary-doctor branding can substitute for the actual prescriber.
 let currentPrescriber=null,rxHospitalName='',uid=null,professionalByDoctor=new Map();
 async function rxIdentity(records,includeSelf=false){
  const ids=[...new Set(records.map(x=>x.id).filter(Boolean))],profiles=new Map();
  const jobs=[rpc('kpm_hospital_profile',{op:'get',payload:{}}).catch(()=>null)];
  if(includeSelf)jobs.push(c.from('staff_profiles').select('user_id,display_name,specialty').eq('hospital_id',h).eq('role','doctor').eq('user_id',uid).limit(1).then(check).catch(()=>[]));
  const [brand,self]=await Promise.all(jobs);
  rxHospitalName=String(brand?.display_name||brand?.registered_name||workflow.hospitalName||'').trim();
  if(includeSelf){const profile=self?.find(x=>x.user_id===uid);currentPrescriber=profile?{...profile,...professionalByDoctor.get(uid)}:null;}
  // Use bounded batches so large authorized lists do not exceed URL limits.
  for(let i=0;i<ids.length;i+=50){
   const rows=await c.from('prescription_signers').select('prescription_id,prescriber_id,display_name,specialty,source,professional_designation,professional_qualification').eq('hospital_id',h).in('prescription_id',ids.slice(i,i+50)).then(check).catch(()=>[]);
   for(const x of rows)profiles.set(x.prescription_id,x);
  }
  return record=>{const x=profiles.get(record.id);return x&&x.prescriber_id===record.prescriber_id?x:null;};
 }
 function rxHeader(identity,copy=false){
  const box=el('section',undefined,'notice');box.style.borderLeft='4px solid var(--theme-accent,var(--teal))';box.style.padding='14px';box.style.margin='10px 0';
  box.append(el('h3',rxHospitalName||'Hospital identity unavailable'),el('strong',clinicianRoleLabel('Prescribing doctor',identity)+': '+clinicianDisplayName(identity?.display_name,identity)));
  if(identity?.specialty)box.append(el('p','Specialty: '+identity.specialty,'muted'));
  if(!identity)box.append(el('p','No clinician profile is available. Contact Hospital Admin to verify the original identity; do not substitute another name.','muted'));
  else if(identity.source==='legacy_profile')box.append(el('p','Clinician identity from existing hospital profile (historical prescription).','muted'));
  if(!copy)box.append(el('p','Private draft. Review all details before release to Pharmacy.','muted'));
  return box;
 }

 // Native PDF viewer only. Close a loading popup on stale authorization and
 // never embed an external viewer or expose signed URLs / raw storage paths.
 async function documentMark(kind,ref,doctorId=null){
  try{const rows=check(await c.from('clinical_signature_attestations').select('doctor_id,signer_name,captured_at,png_base64,version_id,professional_designation,professional_qualification').eq('hospital_id',h).eq('kind',kind).eq('record_ref',String(ref)).limit(1));const row=rows?.[0];if(!isCurrent()||!row||(doctorId&&row.doctor_id!==doctorId))return null;const image=row.png_base64?await decodeSignatureMark(row.png_base64):null;return isCurrent()?{...row,image}:null;}catch{return null;}
 }
 function detachedAttestation(kind,ref,doctorId,label,record){const out=el('div',undefined,'muted');const boundMark=async()=>{if(kind==='lab'){try{const links=check(await c.from('report_lab_signature_bindings').select('report_id,lab_order_id,doctor_id').eq('hospital_id',h).eq('report_id',record.id).eq('lab_order_id',ref).limit(1));const binding=links?.[0];if(!binding||!isCurrent())return null;return documentMark(kind,ref,binding.doctor_id);}catch{return null;}}return documentMark(kind,ref,doctorId);};void boundMark().then(mark=>{if(!mark||!isCurrent())return;out.append(el('small',label+': '+mark.signer_name+' · '+date(mark.captured_at)+' (authorized electronic attestation; original PDF unchanged)'));if(mark.image){mark.image.alt='Captured doctor visual signature mark';mark.image.style.maxWidth='180px';mark.image.style.background='#fff';out.append(mark.image);}
  out.append(pdfActions(async()=>{const [fresh,rows,patients]=await Promise.all([boundMark(),c.from('reports').select('id,patient_id,title,report_category,report_date,released,cancelled_at,lab_order_id,uploaded_by').eq('hospital_id',h).eq('id',record.id).limit(1).then(check),c.from('patients').select('id,full_name,mrn').eq('hospital_id',h).eq('id',record.patient_id).limit(1).then(check)]);
  const report=rows.find(x=>x.id===record.id&&x.patient_id===record.patient_id&&x.released&&!x.cancelled_at),patient=patients.find(x=>x.id===record.patient_id);
  if(!isCurrent()||!fresh||!report||!patient|| (kind==='lab'&&report.lab_order_id!==ref) || (kind==='report'&&report.uploaded_by!==fresh.doctor_id))throw Error('Authorized signed report attestation unavailable');
  const theme=await documentTheme();if(!isCurrent())throw Error('Report workspace changed');return createReportPdf({theme,title:label+' — report attestation',patientName:patient.full_name,mrn:patient.mrn,hospitalName:rxHospitalName||workflow.hospitalName,category:'Clinical signature attestation',reportDate:date(fresh.captured_at),doctorName:fresh.signer_name,doctorDesignation:fresh.professional_designation,doctorQualification:fresh.professional_qualification,doctorLabel:kind==='lab'?'Verifying doctor':'Releasing doctor',signatureMark:fresh,signatureEvidence:'The original report PDF is unchanged. This separate attestation records the actual doctor’s explicit verification or release; it is not a cryptographic digital signature and not a substitute for the source report.',isDemo:!!workflow.demo,sections:[['Report title',report.title],['Report category',report.report_category],['Original report reference',report.id],['Clinical record reference',ref],['Attestation action',label],['Date recorded',date(fresh.captured_at)]]});},'doctor-report-attestation.pdf'));
 });return out;}
 const signAction=(op,payload)=>rpc('kpm_sign_clinical_action',{op,payload:{...payload,consent:true}});
 function pdfActions(getPdf,fileName,printable=true,shareable=printable,onlyView=false){
  const box=el('div');box.style.display='flex';box.style.flexWrap='wrap';box.style.gap='8px';const info=el('p','','muted');info.setAttribute('role','status');
  const actions=[];
  async function perform(mode){
   if(!isCurrent())return;
   // Opening the loading window synchronously avoids browser popup blockers.
   let preview=null;if(mode==='view'||mode==='print'){preview=window.open('about:blank','_blank');if(preview){try{preview.opener=null;preview.document.title='Preparing PDF';preview.document.body.textContent='Preparing the authorized PDF…';}catch{preview.close();preview=null;}}}
   actions.forEach(b=>b.disabled=true);info.textContent='Preparing PDF…';
   try{
    const file=await getPdf();if(!isCurrent()){preview?.close();return;}
    if(!file||file.size>5242880||await file.slice(0,5).text()!=='%PDF-')throw Error('A valid PDF under 5 MB is required.');
    if(!isCurrent()){preview?.close();return;}
    const blob=new Blob([file],{type:'application/pdf'}),url=URL.createObjectURL(blob);
    const expire=()=>URL.revokeObjectURL(url);
    if(mode==='download'||mode==='share'){const download=()=>{const a=el('a');a.href=url;a.download=fileName;document.body.append(a);a.click();a.remove();setTimeout(expire,1000);};
    if(mode==='download'){download();info.textContent='PDF downloaded.';}
    else{
     let shareFile=new File([blob],fileName,{type:'application/pdf'});let canShare=false;try{canShare=!!(navigator.share&&navigator.canShare?.({files:[shareFile]}));}catch{}
     if(!canShare){download();shareFile=null;info.textContent='Native file sharing is unavailable. PDF downloaded; attach it yourself only to a verified intended recipient.';}
     else{const send=el('button','Confirm recipient and share PDF','secondary');send.type='button';info.replaceChildren(document.createTextNode('Private patient document. Share only with the intended verified recipient. '),send);send.onclick=()=>{if(!isCurrent()||!shareFile)return;const prepared=shareFile;shareFile=null;send.disabled=true;expire();try{Promise.resolve(navigator.share({files:[prepared],title:'Private clinical PDF'})).then(()=>{if(isCurrent())info.textContent='Share sheet closed. Delivery is not verified.';},()=>{if(isCurrent())info.textContent='Sharing cancelled or unavailable. Use Download PDF and attach manually to the verified recipient.';});}catch{if(isCurrent())info.textContent='Sharing unavailable. Use Download PDF and attach manually to the verified recipient.';}};setTimeout(()=>{shareFile=null;expire();send.disabled=true;if(isCurrent()&&send.isConnected)info.textContent='Prepared share expired. Select Share PDF again.';},60000);}
    }
   }
    else if(preview){preview.location.replace(url);setTimeout(expire,300000);info.textContent=mode==='print'?'PDF opened. Use the viewer’s Print control.':'PDF opened in the browser viewer.';}
    else{const link=el('a','Open prepared PDF','secondary');link.href=url;link.target='_blank';link.rel='noopener noreferrer';info.replaceChildren(document.createTextNode('Popup blocked. '),link);setTimeout(()=>{expire();link.remove();},60000);}
   }catch(e){preview?.close();if(isCurrent()){info.textContent='Unable to prepare PDF: '+e.message;notifyClinic(info.textContent,true);}}
   finally{if(isCurrent())actions.forEach(b=>b.disabled=false);}
  }
  for(const [mode,label] of [['view','View PDF'],...(!onlyView?[['download','Download PDF']]:[]),...(printable?[['print','Print PDF']]:[]),...(shareable?[['share','Share PDF']]:[])]){const b=el('button',label,'secondary');b.type='button';b.onclick=()=>perform(mode);actions.push(b);box.append(b);}box.append(info);return box;
 }
 function storedPdfActions(record){
  if(!record.released&&!['doctor','lab_technician'].some(r=>has(r)))return '—';
  const actions=pdfActions(async()=>check(await c.storage.from('kpm-medical-reports').download(record.object_path)),'medical-report.pdf',record.released&&!record.cancelled_at);
  if(record.released&&!record.cancelled_at){if(record.lab_order_id)actions.append(detachedAttestation('lab',record.lab_order_id,null,'Independent doctor verification',record));actions.append(detachedAttestation('report',record.id,record.uploaded_by,'Doctor report release',record));}
  return actions;
 }
 function rxPdfButton(record,identity,patient){
  if(!record.released||record.cancelled_at)return '—';
  if(!identity||!rxHospitalName||!patient?.full_name||!patient?.mrn)return 'Prescription PDF unavailable: verify signer and patient details';
  return pdfActions(async()=>{
   // Recheck this exact released order, signer and patient under the current
   // session's existing RLS. A stale list cannot manufacture an official PDF.
   const rows=check(await c.from('prescriptions').select('*').eq('hospital_id',h).eq('id',record.id).limit(1)),fresh=rows[0];
   if(!isCurrent()||!fresh?.released||fresh.cancelled_at||fresh.prescriber_id!==record.prescriber_id||fresh.patient_id!==record.patient_id)throw Error('Released prescription is no longer available.');
   const [signers,patients]=await Promise.all([
    c.from('prescription_signers').select('prescription_id,prescriber_id,display_name,specialty,source,professional_designation,professional_qualification').eq('hospital_id',h).eq('prescription_id',fresh.id).limit(1).then(check),
    c.from('patients').select('id,full_name,mrn').eq('hospital_id',h).eq('id',fresh.patient_id).limit(1).then(check)
   ]);
   const signer=signers.find(x=>x.prescription_id===fresh.id&&x.prescriber_id===fresh.prescriber_id),actualPatient=patients.find(x=>x.id===fresh.patient_id);
   if(!isCurrent()||!signer||!actualPatient)throw Error('Verified prescription signer or patient is unavailable.');
   // Clinical notes are private: include linked notes only for this actual
   // treating doctor, never in a patient's or unrelated administrator's copy.
   let clinical=null;
   if(fresh.encounter_id&&has('doctor')&&fresh.prescriber_id===uid){
    const linked=await c.from('encounters').select('id,patient_id,clinician_id,chief_complaint,examination,assessment,clinical_note,care_plan').eq('hospital_id',h).eq('id',fresh.encounter_id).limit(1).then(check).catch(()=>[]);
    clinical=linked.find(x=>x.id===fresh.encounter_id&&x.patient_id===fresh.patient_id&&x.clinician_id===fresh.prescriber_id)||null;
   }
   if(!isCurrent())throw Error('Prescription session changed.');
   const theme=await documentTheme();const signatureMark=await documentMark('prescription',fresh.id,fresh.prescriber_id);if(!isCurrent())throw Error('Prescription session changed.');return prescriptionReferencePdf({hospitalName:rxHospitalName,identity:signer,patient:actualPatient,record:fresh,reportDate:date(fresh.created_at),clinical,theme,signatureMark,demo:workflow.demo===true||location.pathname.startsWith('/auth/demo/')});
  },'prescription.pdf');
 }

 const consultationVisitDate=value=>{const dt=new Date(value);if(!Number.isFinite(+dt))return '';const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(dt).map(p=>[p.type,p.value]));return parts.year+'-'+parts.month+'-'+parts.day;};
 const consultationAge=(patient,visit)=>{const birth=String(patient?.date_of_birth||''),day=consultationVisitDate(visit);if(!/^\d{4}-\d{2}-\d{2}$/.test(birth)||!day||birth>day)return '';const years=Number(day.slice(0,4))-Number(birth.slice(0,4))-(day.slice(5)<birth.slice(5)?1:0);return Number.isInteger(years)&&years>=0?years+' years':'';};
 const consultationSections=record=>[['Presenting concern',record.chief_complaint],['Examination',record.examination],['Assessment',record.assessment],['Care plan / follow-up',record.care_plan],['Clinical note',record.clinical_note]];
 const consultationDocument=async()=>{const [brand,theme]=await Promise.all([rpc('kpm_hospital_profile',{op:'get',payload:{}}).catch(()=>null),documentTheme()]);if(!isCurrent())throw Error('Consultation changed');const hospitalLogo=physioConsult?await decodeHospitalReportLogo(brand?.logo_png):null;if(!isCurrent())throw Error('Consultation changed');return {theme,hospitalLogo,hospitalName:brand?.display_name||brand?.registered_name||workflow.hospitalName,hospitalSubtitle:'Physiotherapy'};};
 // Every consultation PDF is derived from the actual persisted clinical note,
 // never from an unsigned administrative handoff or the visible routing doctor.
 async function savedConsultationPdf(encounterId){
  if(!encounterId||!isCurrent())throw Error('No saved consultation is selected');
  const rows=check(await c.from('encounters').select('id,clinician_id,patient_id,occurred_at,chief_complaint,examination,assessment,care_plan,clinical_note').eq('hospital_id',h).eq('id',encounterId).limit(1));
  const record=rows[0];if(!record||!record.clinician_id||!String(record.clinical_note??'').trim())throw Error('Recorded consultation is no longer available');
  const [signers,patients,brand]=await Promise.all([
   c.from('consultation_signers').select('encounter_id,clinician_id,display_name,specialty,source,professional_designation,professional_qualification').eq('hospital_id',h).eq('encounter_id',record.id).limit(1).then(check),
   c.from('patients').select(physioConsult?'id,full_name,mrn,date_of_birth':'id,full_name,mrn').eq('hospital_id',h).eq('id',record.patient_id).limit(1).then(check),
   rpc('kpm_hospital_profile',{op:'get',payload:{}}).catch(()=>null)
  ]);
  if(!isCurrent())throw Error('Consultation session changed');
  const signer=signers.find(s=>s.encounter_id===record.id&&s.clinician_id===record.clinician_id),patient=patients.find(p=>p.id===record.patient_id),hospitalName=brand?.display_name||brand?.registered_name||workflow.hospitalName;
  if(!signer||!signer.display_name||!patient?.mrn||!patient?.full_name||!hospitalName)throw Error('Original treating doctor or patient identity is unavailable. Ask Hospital Admin to verify the record.');
  const theme=await documentTheme();const signatureMark=await documentMark('consultation',record.id,record.clinician_id);const hospitalLogo=physioConsult?await decodeHospitalReportLogo(brand?.logo_png):null;if(!isCurrent())throw Error('Consultation session changed');const file=createReportPdf({layout:physioConsult?'consultation':'',theme,signatureMark,hospitalLogo,hospitalSubtitle:physioConsult?'Physiotherapy':null,patientAge:physioConsult?consultationAge(patient,record.occurred_at):null,reportId:record.id,title:'Recorded consultation report',patientName:patient.full_name,mrn:patient.mrn,category:'Consultation',reportDate:physioConsult?record.occurred_at:date(record.occurred_at),hospitalName,doctorName:signer.display_name,doctorDesignation:signer.professional_designation,doctorQualification:signer.professional_qualification,doctorSpecialty:signer.specialty,doctorLabel:'Treating doctor',signatureEvidence:signer.source==='legacy_profile'?'Historical consultation: clinician name from the existing authorized profile.':'Original clinician identity recorded with this consultation.',isDemo:!!workflow.demo,sections:physioConsult?consultationSections(record):[['Chief complaint / presenting concern',record.chief_complaint],['Examination findings',record.examination],['Clinical assessment / diagnosis',record.assessment],['Care plan / follow-up',record.care_plan],['Consultation note',record.clinical_note],['Consultation reference',record.id],['Document status','Private copy of the recorded consultation. Does not automatically release this report to the patient.']]});
  return {file,record,signer};
 }
 function consultationPdfActions(record){
  if(!record?.id||!record.clinician_id||!String(record.clinical_note??'').trim())return '—';
  const own=has('doctor')&&record.clinician_id===uid,actions=pdfActions(async()=>(await savedConsultationPdf(record.id)).file,'consultation-report.pdf',true,own);
  if(own&&(!workflow.planAllows||workflow.planAllows('patient-app'))){actions.append(btn('Release consultation to patient',async()=>{const result=await signAction('consultation_release',{encounter_id:record.id});notifyClinic(result?.already_released?'This recorded version is already released.':'Consultation snapshot released to the verified patient account.');},'Release an immutable copy of this recorded consultation to the patient portal, with your own configured visual signature mark if present? Only this patient can see it. Later corrections require explicit re-release.'));}
  return actions;
 }

 function prescriptionDraftEditor(parent,catalog=[]){
  const box=el('fieldset',undefined,'panel'),legend=el('legend','Optional private prescription drafts'),rows=el('div'),count=el('p','No medicines added.','muted'),add=el('button','Add medicine','secondary'),list=el('datalist');list.id='consultation-rx-suggest-'+(++fi);
  for(const x of catalog){const o=el('option');o.value=x.medicine;list.append(o);}add.type='button';add.disabled=!currentPrescriber;box.append(legend,rxHeader(currentPrescriber),el('p','Only clinician-entered orders. These will be saved as private drafts, not sent to pharmacy until the prescriber explicitly reviews them in Prescriptions.','muted'),list,rows,count,add);parent.append(box);
  const entries=[];
  function refreshCount(){count.textContent=entries.length?entries.length+' private draft(s) ready to save.':'No medicines added.';add.disabled=!currentPrescriber||entries.length>=20;}
  add.onclick=()=>{if(!isCurrent()||!currentPrescriber||entries.length>=20)return;const card=el('section',undefined,'panel'),row={};for(const [key,label,type,optional] of [['medicine','Medicine','text',false],['quantity','Total units prescribed','number',false],['instructions','Prescriber instructions (dose, route, frequency)','textarea',false],['starts_on','Start date','date',true],['ends_on','End date','date',true]]){const x=el(type==='textarea'?'textarea':'input');if(type!=='textarea')x.type=type;x.id='consult-rx-'+(++fi);x.required=!optional;if(key==='medicine'){x.maxLength=150;if(catalog.length)x.setAttribute('list',list.id);}if(key==='quantity'){x.min='1';x.max='1000000';x.step='1';}if(key==='instructions')x.maxLength=5000;const l=el('label',label);l.htmlFor=x.id;card.append(l,x);row[key]=x;}medicineFields(row);const remove=el('button','Remove medicine','secondary');remove.type='button';remove.onclick=()=>{const i=entries.indexOf(row);if(i>=0)entries.splice(i,1);card.remove();refreshCount();};card.append(remove);rows.append(card);entries.push(row);refreshCount();row.medicine.focus();};
  return {read(){return entries.map(row=>{const out=Object.fromEntries(Object.entries(row).map(([k,v])=>[k,v.composeOrder?v.composeOrder():v.value.trim()]));out.quantity=Number(out.quantity);if(!out.medicine||out.medicine.length>150||!out.instructions||out.instructions.length>5000||!Number.isInteger(out.quantity)||out.quantity<1||out.quantity>1000000||(out.starts_on&&out.ends_on&&out.ends_on<out.starts_on))throw Error('Every draft requires clinician-entered medicine, positive quantity and actual instructions, with valid dates.');return out;});}};
 }
 const toLocalDateTime=value=>{const d=new Date(value);if(!Number.isFinite(d.getTime()))return '';return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};
 const correctionFields={
  patients:[['full_name','Patient name','text'],['date_of_birth','Date of birth','date',null,true],['phone','Verified phone','tel',null,true],['email','Email','email',null,true]],
  encounters:[['chief_complaint','Chief complaint','textarea',null,true],['examination','Examination','textarea',null,true],['assessment','Clinical assessment','textarea',null,true],['care_plan','Care plan','textarea',null,true],['clinical_note','Amended clinical note','textarea']],
  lab_orders:[['test_category','Test category','text'],['test_name','Ordered test','text']],
  reports:[['title','Report title','text'],['report_date','Report date','date',null,true]],
  prescriptions:[['medicine','Medicine','text'],['quantity_prescribed','Quantity','number'],['instructions','Prescriber instructions','textarea'],['starts_on','Start date','date',null,true],['ends_on','End date','date',null,true]],
  followups:[['due_at','Due time (local)','datetime-local'],['instructions','Follow-up instructions','textarea',null,true]]
 };
 function correctionControls(entity,x,{fields=correctionFields[entity],amend=false,cancel=false,history=false,amendLabel='Correct',cancelLabel='Cancel',cancelMessage='Cancel this open record? It will remain in the audit history.'}={}){
  const a=el('div');const reason=['reason','Correction reason (5–500 characters)','textarea'];
  const submitCorrection=(op,v)=>{const payload={...v};for(const [key,,type] of fields||[]){if(type==='datetime-local'&&payload[key])payload[key]=new Date(payload[key]).toISOString();if(type==='number'&&payload[key])payload[key]=Number(payload[key]);}if(payload.reason.length<5||payload.reason.length>500)throw Error('Enter a correction reason (5–500 characters).');return rpc('kpm_correct_clinical_record',{entity,i:x.id,op,payload});};
  if(amend&&fields){const details=el('details');details.append(el('summary',amendLabel));form(details,amendLabel+' record',[...fields,reason],'Save audited correction',v=>submitCorrection('amend',v),'Save this amendment? Previous values and the reason will remain in the audit history.',(controls)=>{for(const [key,,type] of fields){controls[key].value=x[key]==null?'':type==='datetime-local'?toLocalDateTime(x[key]):String(x[key]);}controls.reason.maxLength=500;});a.append(details);}
  if(cancel){const details=el('details');details.append(el('summary',cancelLabel));form(details,'Record cancellation',[reason],'Confirm cancellation',v=>submitCorrection('cancel',v),cancelMessage,controls=>{controls.reason.maxLength=500;});a.append(details);}
  if(history){const details=el('details'),summary=el('summary','Correction history'),body=el('div');details.append(summary,body);let loaded=false;details.addEventListener('toggle',async()=>{if(!details.open||loaded||!isCurrent())return;loaded=true;body.textContent='Loading audit history…';try{const entries=await rpc('kpm_correct_clinical_record',{entity,i:x.id,op:'history',payload:{}});if(!isCurrent())return;body.replaceChildren();if(!entries.length){body.append(el('p','No corrections recorded.','muted'));return;}const labels=Object.fromEntries((fields||[]).map(([key,label])=>[key,label]));labels.status='Status';labels.cancelled_at='Cancelled at';labels.doctor_id='Assigned doctor';for(const entry of entries){const article=el('article');article.append(el('strong',(entry.operation==='cancel'?'Cancellation':'Amendment')+' · '+date(entry.at)),el('p','Reason: '+entry.reason));const changes=[];for(const key of Object.keys(labels)){if(JSON.stringify(entry.before?.[key])!==JSON.stringify(entry.after?.[key]))changes.push([labels[key],entry.before?.[key]??'—',entry.after?.[key]??'—']);}if(changes.length)table(article,['Field','Previous','Corrected'],changes);body.append(article);}}catch(e){if(isCurrent())body.textContent='Unable to read correction history: '+e.message;loaded=false;}});a.append(details);}
  return a;
 }
 try{
 const user=check(await c.auth.getUser()).user;if(!user||!isCurrent())return;uid=user.id;
 const credentials=await fetchDoctorCredentials(c,h).catch(()=>[]);if(!isCurrent())return;professionalByDoctor=new Map(credentials.map(x=>[x.user_id,x]));
 // Each module requests only the necessary record types, scoped to a single hospital.
 if(id==='patient-app'&&has('hospital_admin')&&!has('patient')){
 await renderPatientQueue(root,h,async(h,op,payload)=>check(await c.rpc(['doctors','slots'].includes(op)?'kpm_appointment_availability':'kpm_patient_portal_hospital',{h,op,payload})),{isCurrent,confirm:confirmAction,reload,connections:true});if(!isCurrent())return;
 const req=async body=>{const {data:s,error}=await c.auth.getSession();if(error||!s.session)throw Error('Sign in again');const r=await fetch('https://whkiqnytlecomiucyyeg.supabase.co/functions/v1/patient-onboarding',{method:'POST',headers:{Authorization:'Bearer '+s.session.access_token,'Content-Type':'application/json'},body:JSON.stringify({hospital_id:h,...body}),cache:'no-store'});const result=await r.json();if(!r.ok)throw Error('Request rejected');return result;};
 const [patients,accounts]=await Promise.all([query('patients','id,mrn,full_name'),req({action:'list'})]);if(!isCurrent())return;
 const links=accounts.links||[],p=panel('Patient account management','Verify the patient’s identity in person and their email before inviting. Patient access stays inactive until the patient completes account setup and you approve the link.');
 const f=el('form'),select=el('select'),email=el('input'),consent=el('input'),label=el('label','Patient record'),emailLabel=el('label','Verified patient email'),identity=el('label'),submit=el('button','Create invitation','primary');select.id='patient-invite-record';select.required=true;label.htmlFor=select.id;let o=el('option','Select patient');o.value='';select.append(o);
 for(const x of patients.filter(x=>!links.some(y=>y.patient_id===x.id))){const item=el('option',x.full_name+' · '+x.mrn);item.value=x.id;select.append(item);}
 email.id='patient-invite-email';email.type='email';email.maxLength=254;email.required=true;emailLabel.htmlFor=email.id;consent.type='checkbox';consent.required=true;identity.append(consent,document.createTextNode(' I verified the patient’s identity and email ownership.'));submit.type='submit';f.append(label,select,emailLabel,email,identity,submit);p.append(f);
 const result=el('div',undefined,'notice');result.hidden=true;p.append(result);f.onsubmit=async e=>{e.preventDefault();if(!isCurrent()||!consent.checked)return;submit.disabled=true;try{const data=await req({action:'invite',patient_id:select.value,email:email.value.trim()});if(!isCurrent())return;const link=new URL(data.link);if(link.origin!==location.origin||link.pathname!=='/auth/production-setup.html'||!link.hash.startsWith('#type=invite&token_hash='))throw Error('Unexpected invitation');email.value='';consent.checked=false;const field=el('input');field.type='text';field.readOnly=true;field.value=link.href;field.setAttribute('aria-label','Private one-time patient invitation link');const copy=el('button','Copy private link','secondary');copy.type='button';copy.onclick=async()=>{try{await navigator.clipboard.writeText(field.value);status.textContent='Invitation copied. Share only with the verified patient.';}catch{field.select();status.textContent='Select and copy the private link manually.';}};result.append(el('strong','Invitation created — access remains inactive'),el('p','Share this one-time sign-in link privately with the verified patient. Do not open it yourself.'),field,copy);result.hidden=false;status.textContent='Invitation staged. Refresh after the patient completes setup.';}catch{if(isCurrent())status.textContent='Unable to create invitation. Check the record and email; existing accounts require KPM recovery.';}finally{if(isCurrent()&&result.hidden)submit.disabled=false;}};
 table(p,['Patient','Access','Action'],links.map(x=>{const patient=patients.find(y=>y.id===x.patient_id);return [patient?patient.full_name+' · '+patient.mrn:'Patient record',x.active?'Active':'Inactive / pending',btn(x.active?'Revoke access':'Approve patient',()=>rpc('kpm_review_patient_account',{p:x.patient_id,activate:!x.active}),x.active?'Revoke patient portal access?':'Confirm patient identity and that the patient completed account setup. Approve access?')];}));
 if(designed){const work=el('div',undefined,'design-patient-access-workbench');const requests=root.querySelector(':scope > .patient-hub-section');work.append(p);if(requests)work.append(requests);root.append(work);}{const refresh=btn('Refresh records',async()=>{});if(designed)refresh.classList.add('design-refresh');root.prepend(refresh);}status.textContent='Patient accounts loaded. Access requires verified identities.';return;
 }
 if(id==='patient-app'&&has('patient')){
 const links=check(await c.from('patient_accounts').select('patient_id').eq('hospital_id',h).eq('user_id',uid).limit(100));
 if(!isCurrent())return;const ids=links.map(x=>x.patient_id);if(!ids.length){status.textContent='No verified patient link. Contact your hospital.';return;}
 const own=async(t,extra)=>{let q=c.from(t).select('*').eq('hospital_id',h).in('patient_id',ids).limit(250);if(extra)q=extra(q);const rows=check(await q);if(designed&&(!Array.isArray(rows)||rows.some(x=>x.hospital_id!==h||!ids.includes(x.patient_id))))throw Error('Linked record scope could not be verified');return rows;};
 const [visits,followups,medicines,reports,invoices,notices]=await Promise.all([own('appointments'),own('followups'),own('prescriptions',q=>q.eq('released',true)),own('reports',q=>q.eq('released',true)),own('invoices',q=>q.eq('status','issued')),own('notifications',q=>q.eq('recipient_id',uid))]);if(!isCurrent())return;
 const invIds=invoices.map(x=>x.id),children=async t=>invIds.length?check(await c.from(t).select('*').eq('hospital_id',h).in('invoice_id',invIds).limit(250)):[];const [lines,pay]=await Promise.all([children('invoice_items'),children('payments')]);if(!isCurrent())return;if(designed&&[lines,pay].some(rows=>!Array.isArray(rows)||rows.some(x=>x.hospital_id!==h||!invIds.includes(x.invoice_id))))throw Error('Linked invoice scope could not be verified');
 const p=panel('My appointments','Visit dates and times are shown in India Standard Time.');
 table(p,['Appointment (IST)','Status'],visits.map(x=>[date(x.scheduled_at),x.status]));table(panel('Follow-ups'),['Due','Instructions','Status'],followups.map(x=>[date(x.due_at),x.instructions,x.cancelled_at?'Cancelled':x.completed?'Completed':'Open']));
 const releasedMedicines=medicines.filter(x=>x.released===true&&!x.cancelled_at),releasedReports=reports.filter(x=>x.released===true&&!x.cancelled_at),issuedInvoices=invoices.filter(x=>x.status==='issued');
 const [patientSigner,patientDetails,physioIds]=await Promise.all([rxIdentity(releasedMedicines),c.from('patients').select('id,full_name,mrn').eq('hospital_id',h).in('id',ids).limit(250).then(check).catch(()=>[]),fetchPatientPhysioIds(c,h,releasedReports,{patientIds:ids,isCurrent})]);if(!isCurrent())return;const careSummary=patientCareSummary({hospitalId:h,patientIds:ids,followups,reports:releasedReports,physioIds});const nonPhysioReports=releasedReports.filter(x=>!careSummary.physioIds.has(x.id));
 const records=panel('Patient records','All reports, prescriptions and bills from the selected hospital. Choose All Reports or a separate record category below. Only records released to your account are shown.');
 const filters=el('nav',undefined,'patient-shortcuts'),groups=el('div');filters.setAttribute('aria-label','Record categories');records.append(filters,groups);
 const types=[['all','All Reports'],['consultation','Consultation'],['prescription','Prescriptions'],['laboratory','Lab reports'],['medical','Medical reports'],['billing','Bills & payments']];
 if(careSummary.physioReports.length)types.splice(types.findIndex(x=>x[0]==='medical'),0,['physiotherapy','Physiotherapy']);
 const groupMap=new Map(),filterButtons=new Map();
 function recordGroup(key,title){const group=el('section');group.append(el('h3',title));groupMap.set(key,group);groups.append(group);return group;}
 function selectRecords(key){if(!isCurrent())return;for(const [k,g] of groupMap)g.hidden=(key!=='all'&&key!==k)||(designed&&key==='all'&&k==='billing');for(const [k,b] of filterButtons){b.setAttribute('aria-pressed',String(key===k));b.className=key===k?'primary':'secondary';}}
 for(const [key,label] of types){const b=el('button',label,'secondary');b.type='button';b.onclick=()=>selectRecords(key);filterButtons.set(key,b);filters.append(b);}
 const reportRows=(entries)=>entries.map(x=>[x.title,x.report_date||date(x.created_at),'Released',storedPdfActions(x)]);
 const consultation=recordGroup('consultation','Consultation reports');consultation.append(el('p','Only explicitly released consultation copies appear here. Private encounter notes are not displayed.','muted'));
 let releasedConsultations=[];try{const snapshots=await rpc('kpm_my_released_consultations',{});releasedConsultations=Array.isArray(snapshots)?snapshots.filter(x=>ids.includes(x.patient_id)&&x.release_id&&x.signer_name&&x.clinical_note):[];}catch{consultation.append(el('p','Generated consultation release list is unavailable. Any previously released PDF files appear below.','muted'));}if(!isCurrent())return;
 function releasedVisitSummary(snapshot){
  const details=el('details'),summary=el('summary','View visit summary'),content=el('div',undefined,'notice');
  details.append(summary,content);let request=0;
  details.addEventListener('toggle',async()=>{const attempt=++request;content.replaceChildren();if(!details.open||!isCurrent())return;
   content.append(el('p','Loading your released summary…','muted'));
   try{const rows=await rpc('kpm_my_released_consultations',{});const fresh=Array.isArray(rows)?rows.find(y=>y.release_id===snapshot.release_id&&ids.includes(y.patient_id)&&y.signer_name&&y.clinical_note):null;
    if(attempt!==request||!details.open||!isCurrent())return;
    if(!fresh)throw Error('Released summary unavailable');
    content.replaceChildren(el('strong','Care summary · '+date(fresh.occurred_at)),el('p','Treating clinician: '+clinicianDisplayName(fresh.signer_name,fresh)),el('small','From the consultation copy explicitly released by your doctor. Not a new appointment or a replacement for the full report.','muted'));
    for(const [label,value] of [['Reason for visit',fresh.chief_complaint],['Clinical assessment',fresh.assessment],['Care plan and next steps',fresh.care_plan]]){if(typeof value==='string'&&value.trim()){const text=el('p',value);text.style.whiteSpace='pre-wrap';content.append(el('h4',label),text);}}
    if(!String(fresh.care_plan??'').trim())content.append(el('p','No next-step details are recorded in this released copy. Check with your care team.','muted'));
   }catch{if(attempt===request&&details.open&&isCurrent())content.replaceChildren(el('p','Released summary could not be loaded. Refresh or contact your care team.','muted'));}
  });return details;
 }
 const releasedConsultationPdf=async x=>{const rows=await rpc('kpm_my_released_consultations',{});const fresh=Array.isArray(rows)?rows.find(y=>y.release_id===x.release_id&&ids.includes(y.patient_id)&&y.signer_name&&y.clinical_note):null;if(!fresh||!isCurrent())throw Error('Consultation release is no longer available');x=fresh;const theme=await documentTheme();const signatureMark=await documentMark('consultation_release',x.release_id,x.clinician_id);if(!isCurrent())throw Error('Consultation session changed');return createReportPdf({layout:physioConsult?'consultation':'',theme,signatureMark,hospitalSubtitle:physioConsult?'Physiotherapy':null,reportId:x.encounter_id,releaseRef:x.release_id,releasedAt:physioConsult?date(x.released_at):null,title:'Released consultation report',patientName:x.patient_name,mrn:x.mrn,category:'Consultation',reportDate:physioConsult?x.occurred_at:date(x.occurred_at),hospitalName:x.hospital_name,doctorName:x.signer_name,doctorDesignation:x.professional_designation,doctorQualification:x.professional_qualification,doctorSpecialty:x.specialty,doctorLabel:'Treating doctor',signatureEvidence:'Original clinician identity recorded with the explicitly released consultation.',isDemo:!!workflow.demo,sections:physioConsult?consultationSections(x):[['Chief complaint / presenting concern',x.chief_complaint],['Examination findings',x.examination],['Clinical assessment / diagnosis',x.assessment],['Care plan / follow-up',x.care_plan],['Consultation note',x.clinical_note],['Consultation reference',x.encounter_id],['Release reference',x.release_id],['Released',date(x.released_at)],['Document status','Immutable copy of the consultation explicitly released by the original treating doctor.']]} );};
 const consultationRows=releasedConsultations.map(x=>[(function(){const label=el('div');label.append(el('strong','Recorded consultation · '+clinicianDisplayName(x.signer_name,x)),releasedVisitSummary(x));return label;})(),date(x.occurred_at),'Released '+date(x.released_at),pdfActions(()=>releasedConsultationPdf(x),'consultation-report.pdf')]);
 table(consultation,['Report','Date','Status','PDF actions'],[...consultationRows,...reportRows(nonPhysioReports.filter(x=>x.report_category==='consultation'||x.encounter_id))]);
 table(recordGroup('prescription','Prescriptions'),['Prescribing doctor','Medicine','Prescribed instructions','Date / plan','Status','PDF actions'],releasedMedicines.map(x=>{const signer=patientSigner(x),doctor=el('div');doctor.append(el('strong',clinicianDisplayName(signer?.display_name,signer)));if(signer?.specialty)doctor.append(el('p',signer.specialty,'muted'));return [doctor,x.medicine,x.instructions,date(x.created_at)+(x.starts_on?' · '+x.starts_on+(x.ends_on?' to '+x.ends_on:''):''),'Released',rxPdfButton(x,signer,patientDetails.find(y=>y.id===x.patient_id))];}));
 table(recordGroup('laboratory','Laboratory reports'),['Report','Date','Status','PDF actions'],reportRows(nonPhysioReports.filter(x=>(x.report_category==='laboratory'||x.lab_order_id)&&!x.encounter_id&&x.report_category!=='consultation')));
 if(careSummary.physioReports.length){const physio=recordGroup('physiotherapy','Physiotherapy treatment course PDFs');physio.append(el('p','Only released copies are shown. Saved clinical drafts and raw treatment sessions remain private.','muted'));table(physio,['Report','Date','Status','PDF actions'],reportRows(careSummary.physioReports));}
 table(recordGroup('medical','Other medical reports'),['Report','Category','Date','Status','PDF actions'],nonPhysioReports.filter(x=>!x.encounter_id&&!x.lab_order_id&&!['consultation','laboratory'].includes(x.report_category)).map(x=>[x.title,x.report_category||'general',x.report_date||date(x.created_at),'Released',storedPdfActions(x)]));
 const partial=[invoices,lines,pay].some(x=>x.length>=250);
 const exact=(v)=>{const n=Number(v);if(!Number.isSafeInteger(n)||n<0)throw Error('Invoice amount unavailable');return n;};
 function invoiceRecord(x){const patient=patientDetails.find(p=>p.id===x.patient_id),items=lines.filter(y=>y.invoice_id===x.id).map(y=>({description:y.description,quantity:exact(y.quantity),unit_minor:exact(y.unit_amount_minor),line_minor:exact(exact(y.quantity)*exact(y.unit_amount_minor))})),payments=pay.filter(y=>y.invoice_id===x.id&&y.status==='confirmed').map(y=>({method:y.method,amount_minor:exact(y.amount_minor),recorded_at:y.recorded_at})),total=exact(items.reduce((a,y)=>a+y.line_minor,0)),paid=exact(payments.reduce((a,y)=>a+y.amount_minor,0)),balance=Math.max(total-paid,0);
 return {staff_breakdown:x.staff_breakdown,invoice_id:x.id,invoice_no:x.invoice_no,hospital:rxHospitalName||workflow.hospitalName,issued_at:x.created_at||x.issued_at,service_category:x.service_category,currency:x.currency||'INR',patient_name:patient?.full_name,patient_id:patient?.id,mrn:patient?.mrn,invoice_branch_name:x.invoice_branch_name,invoice_address:x.invoice_address,items,payments,total_minor:total,paid_minor:paid,balance_minor:balance};}
 async function statementPdf(data){const theme=await documentTheme();if(!isCurrent())throw Error('Invoice session changed');return localInvoicePdf(data,{allowUnpaid:true,theme});}
 const billingGroup=recordGroup('billing','Bills & payments');if(partial)billingGroup.append(el('p','Some records exceed the display limit. Ask your hospital for complete invoice details and PDF copies.','notice'));
 table(billingGroup,['Invoice / service','Date','Total','Confirmed paid','Balance / status','PDF actions'],issuedInvoices.map(x=>{try{if(partial)return [x.invoice_no,date(x.created_at||x.issued_at),'—','—','Incomplete records','Ask hospital'];const b=invoiceRecord(x),canPdf=b.patient_name&&b.mrn&&b.hospital&&b.items.length>0;return [x.invoice_no+' · '+(serviceLabels[x.service_category]||x.service_category||'Other'),date(b.issued_at),money(b.total_minor),money(b.paid_minor),money(b.balance_minor)+' · '+(b.paid_minor===0?'Unpaid':b.balance_minor>0?'Partially paid':'Paid in full'),canPdf?pdfActions(()=>statementPdf(b),'hospital-invoice.pdf'):'Invoice details unavailable'];}catch{return [x.invoice_no,date(x.created_at||x.issued_at),'—','—','Unavailable','Ask hospital'];}}));
 selectRecords('all');
 table(panel('Notifications and reminders'),['Reminder','Due'],[...visits.filter(x=>x.status==='scheduled').map(x=>['Appointment',date(x.scheduled_at)]),...followups.filter(x=>!x.completed&&!x.cancelled_at).map(x=>['Follow-up',date(x.due_at)]),...releasedMedicines.map(x=>['Medicine plan · '+x.medicine,x.starts_on]),...notices.map(x=>[x.kind,date(x.due_at)])]);
 const sections=[...root.querySelectorAll('section.panel')];
 const home=el('div',undefined,'care-home');if(designed)home.classList.add('design-patient-home');
 if(designed){
  const nextVisits=visits.filter(x=>x.status==='scheduled'&&Number.isFinite(Date.parse(x.scheduled_at))&&Date.parse(x.scheduled_at)>Date.now()).sort((a,b)=>Date.parse(a.scheduled_at)-Date.parse(b.scheduled_at));
  const next=nextVisits[0]||null;let treating=null;
  if(next?.doctor_id){try{const people=check(await c.from('staff_profiles').select('hospital_id,user_id,display_name,specialty').eq('hospital_id',h).eq('role','doctor').eq('user_id',next.doctor_id).limit(1));treating=people.find(x=>x.hospital_id===h&&x.user_id===next.doctor_id)||null;}catch{/* Existing doctor-name RLS or connectivity may withhold this optional label. */}}
  if(!isCurrent())return;
  const patientName=ids.length===1?patientDetails.find(x=>x.id===ids[0])?.full_name:'',showDate=(v,opts)=>new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',...opts}).format(new Date(v));
  const day=v=>showDate(v,{weekday:'long',day:'numeric',month:'short',year:'numeric'}),when=v=>showDate(v,{hour:'numeric',minute:'2-digit',hour12:true}).toUpperCase()+' IST';
  const shortDate=v=>Number.isFinite(Date.parse(v))?showDate(v,{day:'numeric',month:'short',year:'numeric'}):'Date unavailable';
  const button=(label,fn,primary=false)=>{const b=el('button',label,primary?'primary':'secondary');b.type='button';b.onclick=()=>{if(isCurrent())fn();};return b;};
  const icon=key=>hospitalDesignIcon(document,key);
  const iconLabel=(tag,title,key,cls)=>{const node=el(tag,undefined,cls);node.append(icon(key),el('span',title));return node;};
  const card=(title,key,cls)=>{const section=el('section',undefined,'patient-overview-card '+cls);section.append(iconLabel('h2',title,key,'patient-overview-card-heading'));const content=el('div',undefined,'patient-overview-card-content');section.append(content);return {section,content};};
  const block=el('h1',patientName?'Welcome, '+patientName:'Welcome to your health account','patient-overview-welcome');home.append(block);
  const appointment=card(visits.length>=250?'Next appointment shown':'Next appointment','calendar','patient-overview-appointment'),bill=card('Outstanding balance','money','patient-overview-balance'),recent=card('Recent reports','document','patient-overview-reports');
  let chrome=null;const fallbackNav=el('nav',undefined,'care-tabs patient-overview-fallback-nav');fallbackNav.setAttribute('aria-label','Patient navigation');
  const fallbackButtons=new Map();
  const viewOrder=['overview','appointments','reports','bills','account','followups','notifications','hospitals'];
  const viewLabels=['Overview','Appointments','My reports','Bills','Account','Follow-ups','Notifications','Change hospital'];
  function choose(view,focus=true){
   if(!isCurrent())return;
   if(view==='account'){document.getElementById('nav-security')?.click();return;}
   home.hidden=view!=='overview';sections.forEach((s,j)=>s.hidden=j!==({appointments:0,followups:1,reports:2,bills:2,notifications:3})[view]);
   if(view==='reports'||view==='bills'){const billing=view==='bills';filters.hidden=billing;records.querySelector('h2').textContent=billing?'Bills & payments':'My reports';selectRecords(billing?'billing':'all');}
   chrome?.select(view);
   for(const [key,b] of fallbackButtons){if(view===key)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');}
   if(focus){const target=view==='overview'?block:view==='hospitals'?document.querySelector('#patient-hub-panel h2'):sections[({appointments:0,followups:1,reports:2,bills:2,notifications:3})[view]]?.querySelector('h2');if(target){target.tabIndex=-1;target.focus({preventScroll:true});target.scrollIntoView({block:'start'});}}
  }
  function openReschedule(){
   choose('appointments',false);
   const form=document.querySelector('#patient-hub-panel [data-patient-booking-form]');
   if(!form)return;
   const notice=el('p','Request a preferred time below and ask your hospital to review the existing appointment. This request does not cancel or reschedule your confirmed visit automatically.','notice patient-reschedule-notice');
   form.querySelector('.patient-reschedule-notice')?.remove();form.prepend(notice);notice.tabIndex=-1;notice.focus({preventScroll:true});notice.scrollIntoView({block:'start'});
  }
  if(next){
   appointment.content.append(iconLabel('p',day(next.scheduled_at),'calendar','patient-appointment-fact'),iconLabel('p',when(next.scheduled_at),'clock','patient-appointment-fact'));
   if(treating?.display_name){appointment.content.append(iconLabel('p',(workflow.workspaceKey==='physiotherapy'?'Physiotherapist: ':'Treating doctor: ')+treating.display_name,'person','patient-appointment-fact secondary-fact'));if(treating.specialty)appointment.content.append(iconLabel('p',treating.specialty,'pulse','patient-appointment-fact secondary-fact'));}
   else appointment.content.append(el('p','Treating clinician details are unavailable. Contact your hospital to confirm.','muted'));
   if(ids.length>1){const patient=patientDetails.find(x=>x.id===next.patient_id);if(patient?.full_name)appointment.content.append(el('p','Patient: '+patient.full_name,'muted'));}
   const actions=el('div',undefined,'patient-overview-actions');actions.append(button('View details',()=>choose('appointments'),true));
   if(document.querySelector('#patient-hub-panel [data-patient-booking-form]'))actions.append(button('Reschedule request',openReschedule));
   else appointment.content.append(el('p','Contact your hospital for appointment changes.','muted'));
   appointment.content.append(actions);
  }else{appointment.content.append(el('p','No upcoming confirmed appointment in your loaded records.','patient-overview-empty'),button('View appointments',()=>choose('appointments'),true));}
  if(visits.length>=250)appointment.content.append(el('p','Only the first 250 loaded appointments are included.','muted'));
  let balance=null;try{if(!partial){let sum=0;for(const x of issuedInvoices){const invoice=invoiceRecord(x);if(invoice.currency!=='INR'||!invoice.items.length||invoice.paid_minor>invoice.total_minor)throw Error('Invoice details unavailable');sum=exact(sum+invoice.balance_minor);}balance=sum;}}catch{/* No amount is asserted if the record set is incomplete or invalid. */}
  if(balance===null)bill.content.append(el('strong','Unavailable','patient-balance-value'),el('p','Your complete balance could not be verified. Ask your hospital for invoice details.','muted'));
  else bill.content.append(el('strong',money(balance),'patient-balance-value'));
  bill.content.append(button('View bill'+(issuedInvoices.length===1?'':'s'),()=>choose('bills'),true),iconLabel('p','Your own hospital records only.','check','patient-overview-privacy'));
  const entries=[...releasedReports.map(x=>({title:x.title||'Medical report',when:x.report_date||x.created_at,open:async()=>{const rows=check(await c.from('reports').select('id,hospital_id,patient_id,released,cancelled_at,object_path').eq('hospital_id',h).eq('id',x.id).limit(1));const fresh=rows.find(y=>y.id===x.id&&y.hospital_id===h&&ids.includes(y.patient_id)&&y.patient_id===x.patient_id&&y.released===true&&!y.cancelled_at&&y.object_path);if(!fresh||!isCurrent())throw Error('Released report unavailable');return check(await c.storage.from('kpm-medical-reports').download(fresh.object_path));}})),...releasedConsultations.map(x=>({title:'Consultation notes',when:x.occurred_at,open:()=>releasedConsultationPdf(x)}))];
  entries.sort((a,b)=>(Number.isFinite(Date.parse(b.when))?Date.parse(b.when):-Infinity)-(Number.isFinite(Date.parse(a.when))?Date.parse(a.when):-Infinity));
  if(!entries.length)recent.content.append(el('p','No released reports for your linked records.','patient-overview-empty'));
  for(const record of entries.slice(0,3)){const row=el('div',undefined,'patient-recent-report'),title=iconLabel('p',record.title+' — '+shortDate(record.when),'document','patient-recent-report-title');row.append(title,pdfActions(record.open,'medical-report.pdf',false,false,true));recent.content.append(row);}
  if(reports.length>=250)recent.content.append(el('p','Only the first 250 loaded reports are included.','muted'));
  if(entries.length>3)recent.content.append(button('View all reports',()=>choose('reports')));
  home.append(appointment.section,bill.section,recent.section);
  // Keep existing follow-up and treatment course shortcuts accessible without
  // crowding the reference's three main overview cards.
  const more=el('details',undefined,'patient-overview-more');more.append(el('summary','Follow-ups and care updates'));
  renderPatientCareSummary(more,careSummary,{isCurrent,dateLabel:v=>date(v)+' IST',patientDetails,onFollowups:()=>choose('followups'),onPhysioReports:()=>{choose('reports');selectRecords('physiotherapy');}});home.append(more);
  for(const sec of sections)sec.hidden=true;filterButtons.get('billing')?.setAttribute('hidden','');
  root.prepend(home);
  chrome=workflow.mountPatientChrome?.({patientName,onChoose:choose})||null;
  if(!chrome){viewOrder.filter(k=>k!=='hospitals').forEach(key=>{const b=button(viewLabels[viewOrder.indexOf(key)],()=>choose(key));fallbackButtons.set(key,b);fallbackNav.append(b);});root.append(fallbackNav);}
  const refresh=btn('Refresh records',async()=>{});refresh.classList.add('design-refresh','patient-overview-refresh');root.append(refresh);
  choose('overview',false);status.textContent='Your linked records loaded. Up to 250 per table.';return;
 }
 const visit=el('section',undefined,'next-visit');
 const upcoming=visits.filter(x=>x.status==='scheduled'&&Date.parse(x.scheduled_at)>Date.now()).sort((a,b)=>Date.parse(a.scheduled_at)-Date.parse(b.scheduled_at));
 visit.append(el('strong','Next visit'),el('h2',upcoming.length?date(upcoming[0].scheduled_at)+' IST':'No upcoming visit shown'),el('p',visits.length>=250?'Only the first 250 loaded visits are included.':'Check appointments for your visit history.'));
 const shortcuts=el('nav',undefined,'patient-shortcuts');shortcuts.setAttribute('aria-label','My care');
 const bottom=el('nav',undefined,'care-tabs');bottom.setAttribute('aria-label','Patient navigation');
 function choose(i){
   if(!isCurrent())return;
   home.hidden=i!==-1;
   sections.forEach((s,j)=>s.hidden=j!==i);
   [...bottom.children].forEach((b,j)=>{if([-1,0,2][j]===i)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
   const heading=(i===-1?home:sections[i]).querySelector('h2');
   if(heading){heading.tabIndex=-1;heading.focus();heading.scrollIntoView({block:'start'});}
 }
 function jump(parent,label,i){
   const b=el('button',label,'secondary');b.type='button';
   b.addEventListener('click',()=>{if(i===-2)document.getElementById('nav-security').click();else choose(i);});
   parent.append(b);
 }
 const labels=['Appointments','Follow-ups','Patient records','Notifications'];
 sections.forEach((section,i)=>{section.hidden=true;jump(shortcuts,labels[i],i);});
 ['Home','Visits','Records','Profile'].forEach((name,i)=>jump(bottom,name,[-1,0,2,-2][i]));
 bottom.children[0].setAttribute('aria-current','page');
 home.append(visit,el('h2','Your healthcare'),shortcuts);
 renderPatientCareSummary(home,careSummary,{isCurrent,dateLabel:v=>date(v)+' IST',patientDetails,onFollowups:()=>choose(1),onPhysioReports:()=>{choose(2);selectRecords('physiotherapy');}});
 root.prepend(home);root.append(bottom);
 {const refresh=btn('Refresh records',async()=>{});if(designed)refresh.classList.add('design-refresh');root.prepend(refresh);}status.textContent='Your linked records loaded. Up to 250 per table.';return;
 }
 const needs={
 patients:['patients','staff_profiles','care_assignments'],appointments:['patients','staff_profiles','appointments','care_assignments'], consultation:['patients','encounters','reports'],lab:['patients','lab_orders','reports'],reports:['patients','reports','lab_orders'],prescriptions:['patients','prescriptions'],pharmacy:['patients','pharmacy_batches','prescriptions','pharmacy_dispensations'],followups:['patients','followups'],billing:['patients','invoices','invoice_items','payments'],notifications:['patients','appointments','followups','prescriptions','notifications'],'patient-app':[]
 };
 const showPhysioConsultations=id==='reports'&&physioConsult&&!workflow.courseOnly&&has('hospital_admin','doctor')&&workflow.canNavigate?.('consultation');const keys=needs[id]||[];const entries=await Promise.all(keys.map(async t=>[t,await query(t)]));if(showPhysioConsultations){try{const rows=await query('encounters');let exact=[];const target=workflow.context;if(target?.encounterId&&target?.patientId&&!rows.some(x=>x.id===target.encounterId)){exact=await c.from('encounters').select('*').eq('hospital_id',h).eq('id',target.encounterId).eq('patient_id',target.patientId).limit(1).then(check).catch(()=>[]);}entries.push(['encounters',[...rows,...exact]]);}catch{if(isCurrent())root.append(el('p','Recorded consultation reports are unavailable. Other medical reports remain accessible.','notice'));}}if(!isCurrent())return;const d=Object.fromEntries(entries),patients=d.patients||[],staff=d.staff_profiles||[];
 const signerFor=(id==='prescriptions'||(id==='consultation'&&has('doctor')))?await rxIdentity(d.prescriptions||[],has('doctor')):()=>null;if(!isCurrent())return;
 const pname=x=>patients.find(p=>p.id===x)?.full_name||'Restricted patient';
 const dname=(id,name)=>clinicianDisplayName(name,professionalByDoctor.get(id));
 const sname=x=>{const st=staff.find(p=>p.user_id===x);return st?dname(x,st.display_name):'Assigned staff';};
 const pfield=['p','Patient','select',patients.map(x=>[x.id,x.full_name+' · '+x.mrn])];
 const doctors=staff.filter(x=>x.role==='doctor');
 const time=(v)=>new Date(v).toISOString();
 const patientFor=id=>patients.find(x=>x.id===id)||{};
 function whatsappButton(patientId,kind){
  const allowed=kind==='appointment'?has('hospital_admin','receptionist','doctor','nurse'):kind==='prescription'?has('hospital_admin','doctor','pharmacist'):kind==='followup'?has('doctor','nurse','hospital_admin','receptionist'):false;
  if(!allowed)return '—';
  const patient=patientFor(patientId),draft=prepareWhatsAppNotice(patient.phone,kind);
  if(!draft)return 'Valid phone required';
  const group=el('div'),button=el('button','WhatsApp','secondary'),review=el('div',undefined,'notice');button.type='button';review.hidden=true;group.append(button,review);
  button.onclick=()=>{if(!isCurrent())return;review.replaceChildren();review.hidden=false;
   const detail=el('p','To: +'+draft.number+' · '+patient.full_name),preview=el('p',draft.message),label=el('label'),consent=el('input'),link=el('a','Open WhatsApp to send','secondary'),cancel=el('button','Cancel','secondary');
   consent.type='checkbox';label.append(consent,document.createTextNode(' I verified this is the patient’s WhatsApp number and they agreed to receive this type of notice.'));
   link.target='_blank';link.rel='noopener noreferrer';link.setAttribute('aria-disabled','true');link.tabIndex=-1;
   consent.onchange=()=>{if(consent.checked&&isCurrent()){link.href=draft.url;link.removeAttribute('aria-disabled');link.tabIndex=0;}else{link.removeAttribute('href');link.setAttribute('aria-disabled','true');link.tabIndex=-1;}};
   link.onclick=e=>{if(!consent.checked||!isCurrent()){e.preventDefault();return;}review.hidden=true;consent.checked=false;setTimeout(()=>{link.removeAttribute('href');review.replaceChildren();},0);};
   cancel.type='button';cancel.onclick=()=>{review.hidden=true;review.replaceChildren();};
   review.append(detail,preview,label,el('small','No message is sent until you confirm it in WhatsApp. KPM does not track delivery.'),link,cancel);consent.focus();
  };return group;
 }
 const contactFields=[['phone','Patient phone number','tel',null,true],['email','Patient email ID','email',null,true]];
 const prefillContact=(controls,f)=>{const fill=()=>{const x=patientFor(controls.p.value);controls.phone.value=x.phone||'';controls.email.value=x.email||'';};controls.p.addEventListener('change',fill);f.append(el('p','Contact changes are saved to this hospital’s patient record only; they do not link accounts or grant access.','muted'));fill();};
 const categoryNames={general:'General',consultation:'Consultation',laboratory:'Laboratory',radiology:'Radiology',discharge:'Discharge',referral:'Referral',other:'Other'};
 const uploadReport=async({patient_id,title,file,report_date,report_category,encounter_id=null,lab_order_id=null,report_id=null})=>{
  if(!patient_id||file?.type!=='application/pdf'||file.size>5242880||await file.slice(0,5).text()!=='%PDF-')throw Error('Select a patient and valid PDF under 5 MB.');
  const id=report_id||crypto.randomUUID(),path=h+'/'+patient_id+'/'+id+'.pdf';
  await insert('reports',{id,patient_id,title,object_path:path,uploaded_by:uid,report_date:report_date||null,report_category,encounter_id,lab_order_id});
  try{check(await c.storage.from('kpm-medical-reports').upload(path,file,{contentType:'application/pdf',upsert:false}));}catch{throw Error('Report draft saved; PDF upload failed. Retry the PDF in Medical reports before releasing.');}
 };
 const downloadReport=x=>storedPdfActions(x);
 const releaseReport=x=>!x.cancelled_at&&!x.released&&x.uploaded_by===uid&&has('doctor','lab_technician')?x.lab_order_id&&!d.lab_orders?.some(l=>l.id===x.lab_order_id&&l.status==='verified')?'Awaiting doctor verification':btn('Release',()=>has('doctor')?signAction('report_release',{id:x.id}):update('reports',x.id,{released:true}),has('doctor')?'Release this report to the verified linked patient with your own configured visual signature as a separate attestation if present? Original report PDF is unchanged.':'Release this report to the verified linked patient?'):'—';
 const reportState=x=>x.cancelled_at?'Cancelled':x.released?'Released':'Draft';
 const reportCorrections=x=>x.uploaded_by===uid&&has('doctor','lab_technician')?correctionControls('reports',x,{amend:!x.released&&!x.cancelled_at,cancel:!x.released&&!x.cancelled_at,history:true,amendLabel:'Edit draft report',cancelLabel:'Cancel draft report'}):'—';
 const reportFields=[['title','Report title','text'],['report_date','Report date','date',null,true],['file','PDF file (max 5 MB)','file']];
 const reportMetadata=async(v,patientId,category,lab=null)=>{const patient=patientFor(patientId);if(!patient.id)throw Error('Select an authorized patient');
 const verified=category==='laboratory'&&lab?.status==='verified'&&!!lab.verified_by,doctorId=category==='laboratory'?(verified?lab.verified_by:lab?.ordered_by):(has('doctor')?uid:null),doctorLabel=category==='laboratory'?(verified?'Verifying doctor':'Ordering doctor'):'Reporting doctor';
 const [hospital,profiles,theme]=await Promise.all([rpc('kpm_hospital_profile',{op:'get',payload:{}}).catch(()=>null),doctorId?c.from('staff_profiles').select('user_id,display_name,specialty').eq('hospital_id',h).eq('role','doctor').eq('user_id',doctorId).limit(1).then(check).catch(()=>[]):Promise.resolve([]),documentTheme()]);
 if(!isCurrent())throw Error('Report workspace changed');
 let doctor=profiles.find(x=>x.user_id===doctorId),professional=category==='laboratory'?null:professionalByDoctor.get(doctorId);
 if(category==='laboratory'&&lab&&doctorId){if(verified){const mark=await documentMark('lab',lab.id,doctorId);if(mark){doctor={display_name:mark.signer_name,specialty:doctor?.specialty};professional=mark;}}else{const saved=await c.from('lab_order_professional_signers').select('doctor_id,display_name,specialty,professional_designation,professional_qualification').eq('hospital_id',h).eq('lab_order_id',lab.id).limit(1).then(check).catch(()=>[]);const signer=saved.find(x=>x.doctor_id===doctorId);if(signer){doctor=signer;professional=signer;}}}if(!isCurrent())throw Error('Report workspace changed');
 const hospitalLogo=v.layout==='physio'?await decodeHospitalReportLogo(hospital?.logo_png):null;if(!isCurrent())throw Error('Report workspace changed');
 return {theme,title:v.title,patientName:patient.full_name,mrn:patient.mrn,category:categoryNames[category]||category,reportDate:v.report_date||null,hospitalLogo,hospitalName:hospital?.display_name||hospital?.registered_name||workflow.hospitalName,doctorName:doctor?.display_name,doctorDesignation:professional?.professional_designation,doctorQualification:professional?.professional_qualification,doctorSpecialty:doctor?.specialty,doctorLabel,signatureEvidence:category==='laboratory'?(verified?'Laboratory result verified in the recorded workflow. Report release is separate.':'Recorded result. Verification and report release are separate.'):'Clinician-entered report. Report release is separate.',isDemo:!!workflow.demo};};
 const reportOptions=(parent)=>{const g=el('div');g.style.display='grid';g.style.gridTemplateColumns='repeat(auto-fit,minmax(min(100%,300px),1fr))';g.style.gap='16px';g.style.alignItems='start';parent.append(g);return g;};

 if(id==='patients'){
 const p=panel('Patient directory','Register patients with automatic record numbers, then assign an eligible treating doctor directly in the registered patient’s row. Registration does not link a portal account.');
 const canRegister=has('hospital_admin','receptionist'),admin=has('hospital_admin');
 const eligibleDoctors=admin?await rpc('kpm_patient_directory',{op:'doctors',payload:{}}):[];if(!isCurrent())return;
 const requested=workflow.context?.patientId||'';
 if(requested&&!patients.some(x=>x.id===requested)){const matches=check(await c.from('patients').select('*').eq('hospital_id',h).eq('id',requested).limit(1));if(!isCurrent())return;patients.push(...matches);}
 const details=el('div'),directory=el('div'),search=el('input'),searchLabel=el('label','Search registered patients');if(designed){p.classList.add('design-patient-directory');details.classList.add('design-patient-record');directory.classList.add('design-patient-list');}search.id='patient-directory-search';search.type='search';search.placeholder='Patient name, MRN, phone or email';searchLabel.htmlFor=search.id;
 let selectedId=patients.some(x=>x.id===requested)?requested:'',recordViewToken=0,recordList=null,registrationPanel=null;
 const ordered=[...patients].sort((a,b)=>a.full_name.localeCompare(b.full_name)||a.mrn.localeCompare(b.mrn));
 const activeAssignments=x=>(d.care_assignments||[]).filter(a=>a.patient_id===x.id&&a.active);
 const assignedDoctors=x=>activeAssignments(x).map(a=>eligibleDoctors.find(z=>z.user_id===a.user_id)||staff.find(z=>z.user_id===a.user_id&&z.role==='doctor')) .filter(Boolean).map(z=>dname(z.user_id,z.display_name)).join(', ')||'Not assigned';
 function directAssign(x){const box=el('div',undefined,'patient-row-assignment');const existing=activeAssignments(x),available=eligibleDoctors.filter(z=>!existing.some(a=>a.user_id===z.user_id));if(!admin)return '—';if(!available.length){box.append(el('small','No additional eligible doctor','muted'));return box;}
  const pick=el('select'),empty=el('option','Select doctor');empty.value='';pick.append(empty);pick.setAttribute('aria-label','Assign doctor for '+x.full_name+' · '+x.mrn);for(const z of available){const option=el('option',dname(z.user_id,z.display_name));option.value=z.user_id;pick.append(option);}const assign=el('button','Assign Staff','secondary');assign.type='button';assign.disabled=true;pick.onchange=()=>{assign.disabled=!pick.value;};
  assign.onclick=async()=>{const id=pick.value,doctor=available.find(z=>z.user_id===id);if(!doctor||!isCurrent())return;if(!await confirmAction('Assign '+doctor.display_name+' to '+x.full_name+'? This authorizes access to this hospital’s patient record.')||!isCurrent())return;assign.disabled=true;pick.disabled=true;try{await rpc('kpm_patient_directory',{op:'assign',payload:{patient_id:x.id,doctor_id:id}});if(isCurrent()){notifyClinic('Doctor assigned to '+x.full_name+'.');workflow.navigate?.('patients',{patientId:x.id});}}catch(e){if(isCurrent()){notifyClinic('Assignment failed: '+(e?.message||'Check the details and permissions.'),true);assign.disabled=false;pick.disabled=false;}}};box.append(pick,assign);return box;
 }
 function drawDirectory(){directory.replaceChildren();const q=search.value.trim().toLowerCase();const visible=ordered.filter(x=>!q||[x.full_name,x.mrn,x.phone,x.email].some(v=>String(v||'').toLowerCase().includes(q)));directory.append(el('p',visible.length+' registered patient(s) in loaded records.','muted'));const headers=['Medical record number','Patient name','Phone','Email',...(admin?['Assigned doctor(s)','Assign Staff']:[]),'Details'];table(directory,headers,visible.map(x=>{const open=el('button','View details','secondary');open.type='button';open.onclick=()=>{selectedId=x.id;drawPatient();details.scrollIntoView({block:'start'});};return [x.mrn,x.full_name,x.phone,x.email,...(admin?[assignedDoctors(x),directAssign(x)]:[]),open];}));}
 if(canRegister){const registration=el('details');registrationPanel=registration;registration.append(el('summary','Register new patient'));registration.open=patients.length===0;p.append(registration);let bookAfterRegistration=false;
 form(registration,'New patient',[['name','Patient name','text'],['dob','Date of birth','date',null,true],...contactFields],'Register patient',async v=>{const book=bookAfterRegistration;bookAfterRegistration=false;const r=await rpc('kpm_patient_directory',{op:'register',payload:{full_name:v.name,date_of_birth:v.dob||null,phone:v.phone||null,email:v.email||null}});if(!isCurrent())return;notifyClinic('Patient registered. Medical record number: '+r.mrn);if(book&&workflow.canNavigate?.('appointments'))workflow.navigate?.('appointments',{patientId:r.id});else workflow.navigate?.('patients',{patientId:r.id});},'Confirm this is a new patient, not an existing record. KPM will generate the hospital record number; no patient portal account will be linked.',(controls,f)=>{if(!designed)return;const mrnRow=el('div',undefined,'design-register-mrn'),mrnLabel=el('label','MRN (Medical Record Number)'),mrn=el('input');mrn.type='text';mrn.readOnly=true;mrn.value='Auto-generated';mrn.id='register-mrn-preview';mrnLabel.htmlFor=mrn.id;mrnRow.append(mrnLabel,mrn);f.insertBefore(mrnRow,controls.name.previousElementSibling);const age=el('small','Age calculated from date of birth.','muted');f.insertBefore(age,controls.dob.nextSibling);controls.dob.oninput=()=>{const v=controls.dob.value,today=istDate();if(!v||v>today){age.textContent='Age calculated from date of birth.';return;}const years=Number(today.slice(0,4))-Number(v.slice(0,4))-(today.slice(5)<v.slice(5)?1:0);age.textContent='Age: '+years+' years';};});
 if(designed){const f=registration.querySelector('form'),row=el('div',undefined,'design-register-layout'),duplicate=el('aside',undefined,'design-existing-records'),searchExisting=el('input'),matches=el('div');searchExisting.type='search';searchExisting.placeholder='Search name, mobile or MRN';searchExisting.setAttribute('aria-label','Check existing patient records');duplicate.append(el('h3','Check existing records'),el('p','Search the loaded authorized directory before creating a patient.','muted'),searchExisting,matches);searchExisting.oninput=()=>{matches.replaceChildren();const q=searchExisting.value.trim().toLowerCase();if(!q)return;const rows=ordered.filter(x=>[x.full_name,x.mrn,x.phone,x.email].some(v=>String(v||'').toLowerCase().includes(q))).slice(0,12);if(!rows.length){matches.append(el('p','No matches in loaded records. Verify patient identity.','muted'));return;}for(const pt of rows){const b=el('button',pt.full_name+' · '+pt.mrn,'secondary');b.type='button';b.onclick=()=>{if(!isCurrent())return;selectedId=pt.id;drawPatient();};matches.append(b);}};if(f){const submit=f.querySelector('button[type="submit"]');submit?.addEventListener('click',()=>{bookAfterRegistration=false;});if(workflow.canNavigate?.('appointments')){const saveBooking=el('button','Save & book appointment','secondary');saveBooking.type='button';saveBooking.onclick=()=>{if(!isCurrent()||!f.reportValidity())return;bookAfterRegistration=true;f.requestSubmit();};f.append(saveBooking);}row.append(f,duplicate);registration.append(row);}}
 }
 if(designed){const work=el('div',undefined,'design-record-workbench'),list=el('section',undefined,'design-record-list');recordList=list;list.append(searchLabel,search,directory);work.append(list,details);p.append(work);}else p.append(searchLabel,search,directory,details);
 function drawPatient(){const token=++recordViewToken;details.replaceChildren();const x=patients.find(y=>y.id===selectedId);if(designed){recordList.hidden=!!x;details.hidden=!x;if(registrationPanel)registrationPanel.hidden=!!x;p.classList.toggle('design-record-focused',!!x);}if(!x){if(!designed)details.append(el('p','Open a patient row to view details and additional care team members.','muted'));return;}
 const selected=el('section',undefined,'panel');if(designed){const identity=el('header',undefined,'design-patient-identity'),name=el('div'),badge=el('span',x.mrn,'design-mrn'),demographics=el('dl',undefined,'design-demographics');name.append(el('p','Patients / Patient record','muted'),el('h3',x.full_name),badge);const back=el('button','Back to patients','secondary');back.type='button';back.onclick=()=>{if(!isCurrent())return;selectedId='';drawPatient();search.focus();search.scrollIntoView({block:'nearest'});};const actions=el('div',undefined,'design-record-actions');actions.append(back);if(canRegister&&workflow.canNavigate?.('appointments')){const appointment=el('button','New appointment','primary');appointment.type='button';appointment.onclick=()=>{if(isCurrent())workflow.navigate?.('appointments',{patientId:x.id});};actions.append(appointment);}identity.append(name,actions);selected.append(identity);const todayParts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value])),today=todayParts.year+'-'+todayParts.month+'-'+todayParts.day,birth=String(x.date_of_birth||''),age=/^\d{4}-\d{2}-\d{2}$/.test(birth)&&birth<=today?Number(today.slice(0,4))-Number(birth.slice(0,4))-(today.slice(5)<birth.slice(5)?1:0):null;for(const [label,value] of [['Date of birth',x.date_of_birth],['Age',age!==null?age+' years':null],['Phone',x.phone],['Email',x.email]])demographics.append(el('dt',label),el('dd',value||'—'));selected.append(demographics);}else{selected.append(el('h3',x.full_name+' · '+x.mrn));table(selected,['Medical record number','Name','Date of birth','Phone','Email'],[[x.mrn,x.full_name,x.date_of_birth,x.phone,x.email]]);}
 const management=designed?el('details',undefined,'design-record-management'):selected;if(designed){management.append(el('summary','Patient details & care team'));selected.append(management);}if(canRegister)management.append(correctionControls('patients',x,{amend:true,history:true,amendLabel:'Edit demographics'}));
 if(admin){const assignments=(d.care_assignments||[]).filter(a=>a.patient_id===x.id);
  const current=assignments.filter(a=>a.active);management.append(el('h3','Assigned care team'));table(management,['Team member','Status'],assignments.map(a=>[eligibleDoctors.find(z=>z.user_id===a.user_id)?dname(a.user_id,eligibleDoctors.find(z=>z.user_id===a.user_id).display_name):sname(a.user_id),a.active?'Active':'Inactive']));
  const others=staff.filter(z=>['nurse','lab_technician','pharmacist'].includes(z.role)&&!current.some(a=>a.user_id===z.user_id));
  if(others.length){const extra=el('details');extra.append(el('summary','Additional care team (optional)'));form(extra,'Assign other care team member',[['staff','Care team member','select',others.map(z=>[z.user_id,z.display_name+' · '+z.role])]],'Assign staff',v=>insert('care_assignments',{patient_id:x.id,user_id:v.staff,active:true}),'Authorize this care team member for '+x.full_name+'?');management.append(extra);}
 }
 details.append(selected);
 // Record tabs use only same-hospital, same-patient authorized records.
 if(designed){
  const tabs=el('nav',undefined,'design-record-tabs');tabs.setAttribute('aria-label','Patient record sections');const content=el('div',undefined,'design-record-tab-content');selected.append(tabs,content);
  const overview=el('div',undefined,'design-record-overview'),history=el('section',undefined,'design-visit-history'),message=el('p','Loading visit history…','muted'),side=el('aside',undefined,'design-record-side'),nextCard=el('section',undefined,'design-next-visit');history.append(el('h3','Visit history'),el('p','Chronological list of authorized patient visits.','muted'),message);nextCard.append(el('strong','Next appointment'),el('p','Checking…'));side.append(nextCard);overview.append(history,side);
  const stillSelected=()=>isCurrent()&&token===recordViewToken&&selectedId===x.id&&selected.isConnected;
  const options=['Overview',...(workflow.canNavigate?.('appointments')?['Visits']:[]),...(workflow.canNavigate?.('reports')?['Reports']:[]),...(workflow.canNavigate?.('billing')?['Billing']:[])];let viewSeq=0;
  const tabButtons=new Map();
  function openTab(tab){if(!stillSelected())return;const seq=++viewSeq;for(const [key,button] of tabButtons){button.classList.toggle('active',key===tab);button.setAttribute('aria-current',key===tab?'page':'false');}content.replaceChildren();
   if(tab==='Overview'){overview.prepend(history);content.append(overview);return;}
   if(tab==='Visits'){content.append(history);return;}
   const listing=el('section',undefined,'design-record-tab-list'),state=el('p','Loading authorized '+tab.toLowerCase()+'…','muted');listing.append(el('h3',tab),state);content.append(listing);const current=()=>stillSelected()&&seq===viewSeq;
   if(tab==='Reports'&&workflow.canNavigate?.('reports'))void c.from('reports').select('id,hospital_id,patient_id,title,report_date,created_at,report_category,released,cancelled_at,object_path,lab_order_id,uploaded_by').eq('hospital_id',h).eq('patient_id',x.id).order('created_at',{ascending:false}).limit(250).then(check).then(rows=>{if(!current()||!workflow.canNavigate?.('reports'))return;const list=(rows||[]).filter(r=>r.hospital_id===h&&r.patient_id===x.id);state.textContent=list.length?'Showing '+list.length+' authorized reports.':'No authorized reports found.';if(list.length)table(listing,['Report','Date','Status','PDF'],list.map(r=>[r.title,r.report_date||date(r.created_at),reportState(r),downloadReport(r)]));}).catch(()=>{if(current())state.textContent='Reports unavailable. Open Medical reports to retry.';});
   if(tab==='Billing'&&workflow.canNavigate?.('billing'))void c.from('invoices').select('id,hospital_id,patient_id,invoice_no,status,created_at,service_category').eq('hospital_id',h).eq('patient_id',x.id).order('created_at',{ascending:false}).limit(250).then(check).then(rows=>{if(!current()||!workflow.canNavigate?.('billing'))return;const list=(rows||[]).filter(r=>r.hospital_id===h&&r.patient_id===x.id);state.textContent=list.length?'Showing '+list.length+' authorized invoices.':'No authorized invoices found.';if(list.length)table(listing,['Invoice','Date','Status','Action'],list.map(r=>{const b=el('button','View bill','secondary');b.type='button';b.onclick=()=>{if(current())workflow.navigate?.('billing',{invoiceId:r.id});};return [r.invoice_no,date(r.created_at),r.status,b];}));}).catch(()=>{if(current())state.textContent='Billing unavailable. Open Billing & payments to retry.';});
  }
  for(const label of options){const b=el('button',label,'secondary');b.type='button';b.onclick=()=>openTab(label);tabs.append(b);tabButtons.set(label,b);}openTab('Overview');
  if(workflow.canNavigate?.('appointments'))void c.from('appointments').select('id,hospital_id,patient_id,doctor_id,scheduled_at,status').eq('hospital_id',h).eq('patient_id',x.id).order('scheduled_at',{ascending:false}).limit(250).then(check).then(result=>{
   if(!stillSelected()||!workflow.canNavigate?.('appointments'))return;
   const visits=(Array.isArray(result)?result:[]).filter(v=>v.hospital_id===h&&v.patient_id===x.id).sort((a,b)=>String(b.scheduled_at||'').localeCompare(String(a.scheduled_at||'')));
   message.textContent=visits.length?'Showing '+visits.length+' authorized visit(s).':'No authorized visits found.';
   const next=visits.filter(v=>v.status==='scheduled'&&Date.parse(v.scheduled_at)>Date.now()).sort((a,b)=>Date.parse(a.scheduled_at)-Date.parse(b.scheduled_at))[0];
   nextCard.replaceChildren(el('strong','Next appointment'),el('p',next?date(next.scheduled_at)+' IST':'No upcoming appointment found'));if(next)nextCard.append(el('p',sname(next.doctor_id),'muted'));
   if(visits.length)table(history,['Date & time (IST)','Doctor','Status'],visits.map(v=>{const state=el('span',v.status==='completed'?'Completed':v.status==='scheduled'?'Scheduled':v.status==='cancelled'?'Cancelled':v.status,'design-record-status');state.dataset.status=v.status;return [date(v.scheduled_at),sname(v.doctor_id),state];}));
  }).catch(()=>{if(stillSelected()){message.textContent='Visit history unavailable. Refresh or open Appointments to try again.';nextCard.replaceChildren(el('strong','Next appointment'),el('p','Unavailable'));}});else{message.textContent='Visit history is not available for this role.';side.hidden=true;}
 }
 }
 search.oninput=drawDirectory;drawDirectory();drawPatient();
 }

 if(id==='appointments'){const scheduler=has('hospital_admin','receptionist');const unifiedBooking=designed&&workflow.assignedDesign==='physiotherapy',repeatBooking=workflow.workspaceKey==='physiotherapy';if(scheduler&&(!workflow.planAllows||workflow.planAllows('patient-app')))await renderPatientQueue(root,h,async(h,op,payload)=>check(await c.rpc(['doctors','slots'].includes(op)?'kpm_appointment_availability':'kpm_patient_portal_hospital',{h,op,payload})),{isCurrent,confirm:confirmAction,reload,connections:false});if(!isCurrent())return;const p=panel('Appointments & queue','Register the patient in Patients first, then choose their preferred available doctor and book the appointment. Existing patients keep the same medical record number.');
 const activeDoctors=scheduler?await rpc('kpm_appointment_doctors',{}):doctors;if(!isCurrent())return;
 const bookingHistory=async pid=>check(await c.from('appointments').select('id,patient_id,doctor_id,scheduled_at,status').eq('hospital_id',h).eq('patient_id',pid).order('scheduled_at',{ascending:false}).limit(250));
 const bookingLabels=pid=>{const rows=(d.appointments||[]).filter(a=>a.patient_id===pid);return rows.some(a=>a.status==='scheduled')?'Already booked':rows.some(a=>a.status==='completed')?'Returning patient':rows.length?'Previous booking':'No booking in loaded queue';};
 const bookingPatientField=['p','Select a registered patient','select',patients.map(x=>[x.id,x.full_name+' · '+x.mrn+' · '+bookingLabels(x.id)])];

 const doctorField=['dr','Patient’s preferred doctor','select',activeDoctors.map(x=>[x.user_id,dname(x.user_id,x.display_name)])],visitFields=[doctorField,['day','Visit date (IST)','date'],['at','Available time (IST)','select',[]],['reason','Visit reason','text',null,true]];
 function conciseTiming(value){const parts=String(value||'').split(' · ');if(parts.length!==2)return String(value||'');const days=parts[0].split(', '),week=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'],idx=days.map(d=>week.indexOf(d));let label=parts[0];if(idx.length===7&&idx.every((v,i)=>v===i))label='Daily';else if(idx.length>1&&idx.every((v,i)=>v>=0&&v===idx[0]+i))label=days[0]+'–'+days.at(-1);return label+' · '+parts[1];}
 function attachDoctorTiming(controls,f){const hint=el('small',undefined,'muted');hint.setAttribute('aria-live','polite');f.insertBefore(hint,controls.dr.nextSibling);const show=()=>{const hours=staff.find(s=>s.user_id===controls.dr.value&&s.role==='doctor')?.consultation_hours;hint.hidden=!hours;hint.textContent=hours?'Consultation hours: '+conciseTiming(hours)+' IST':'';};controls.dr.addEventListener('change',show);show();}
 function attachSlotPicker(controls,f){const notice=el('small',undefined,'muted');notice.setAttribute('role','status');f.insertBefore(notice,controls.at.nextSibling);if(controls.mode){controls.mode.value='normal';if(controls.emergency_reason){const showEmergency=()=>{const on=controls.mode.value==='emergency';controls.emergency_reason.hidden=!on;controls.emergency_reason.previousElementSibling.hidden=!on;controls.emergency_reason.required=on;controls.emergency_reason.maxLength=500;};controls.mode.addEventListener('change',showEmergency);showEmergency();}}setupAppointmentSlots({doctor:controls.dr,day:controls.day,time:controls.at,notice,fetchSlots:(op,payload)=>rpc('kpm_appointment_availability',{op,payload}),isCurrent,emergency:()=>controls.mode?.value==='emergency',mode:controls.mode,series:workflow.workspaceKey==='physiotherapy'&&controls.p?{patient:controls.p}:workflow.workspaceKey==='physiotherapy'&&unifiedBooking&&controls.full_name?{patient:controls.full_name,newPatient:true}:undefined});}
 function attachAssignment(controls){if(!controls.assign)return;const update=()=>{const assigned=(d.care_assignments||[]).some(a=>a.patient_id===controls.p.value&&a.user_id===controls.dr.value&&a.active),needed=!!controls.p.value&&!!controls.dr.value&&!assigned;controls.assign.hidden=!needed;controls.assign.previousElementSibling.hidden=!needed;controls.assign.required=needed;controls.assign.value=needed?'':'existing';};controls.p.addEventListener('change',update);controls.dr.addEventListener('change',update);update();}
 function routeBooked(id){if(isCurrent())notifyClinic('Appointment saved. Open View in Scheduled appointments to continue.');}
 if(scheduler){
  const assign=has('hospital_admin')?[['assign','Authorize this doctor if not already assigned','select',[['existing','Use existing assignment'],['assign','Assign selected doctor']]]]:[];const bookingTypes=[['normal','Normal'],...(unifiedBooking&&repeatBooking?[['repeat','Repeat treatment']]:[]),...(has('hospital_admin')?[['emergency','Emergency override (Admin only)']]:[])];const emergencyFields=has('hospital_admin')||unifiedBooking?[['mode','Booking type','select',bookingTypes],...(has('hospital_admin')?[['emergency_reason','Emergency reason','textarea',null,true]]:[])]:[];
  const existing=el('details');existing.open=true;existing.append(el('summary','Existing / returning patient — verify booking history'));p.append(existing);let selectExisting=null,registeredSelect=null,registeredForm=null,registeredMode=null,registeredEmergency=null,showRegistration=null;
  form(existing,'Book existing patient',[bookingPatientField,...contactFields,...emergencyFields,...visitFields,...assign],'Book appointment',async v=>{const prior=await bookingHistory(v.p);if(!isCurrent())return;if(prior.some(a=>a.status==='scheduled')&&!await confirmAction('This patient already has a scheduled appointment. Confirm that this is an intentional additional visit, not a duplicate booking?'))return false;if(!isCurrent())return;if(!v.at)throw Error('Select an available appointment time.');let id;if(v.mode==='emergency'){if(!v.emergency_reason||v.emergency_reason.length<5||v.emergency_reason.length>500)throw Error('Enter the emergency scheduling reason (5–500 characters).');if(!await confirmAction('Emergency override: a doctor may already have an appointment at this time. Confirm this exceptional booking will be audited?')||!isCurrent())return false;id=await rpc('kpm_book_emergency_appointment',{payload:{patient_id:v.p,doctor_id:v.dr,scheduled_at:v.at,emergency_reason:v.emergency_reason,assign_doctor:v.assign==='assign'}});}else{id=await rpc('kpm_book_routed_appointment',{op:'existing',payload:{patient_id:v.p,doctor_id:v.dr,scheduled_at:v.at,phone:v.phone||null,email:v.email||null,reason:v.reason||null,assign_doctor:v.assign==='assign'}});}routeBooked(id);},'Book this appointment, save patient contact details and apply any explicitly authorized doctor assignment?',(controls,f)=>{prefillContact(controls,f);attachDoctorTiming(controls,f);attachAssignment(controls);attachSlotPicker(controls,f);const history=el('div',undefined,'notice');f.insertBefore(history,controls.p.nextSibling);let version=0;const inspect=async()=>{const id=controls.p.value,n=++version;history.replaceChildren();if(!id){history.append(el('p','Select an existing patient to check previous and scheduled appointments.'));return;}history.append(el('p','Checking this patient’s booking history…'));try{const rows=await bookingHistory(id);if(!isCurrent()||n!==version)return;history.replaceChildren();const scheduled=rows.filter(a=>a.status==='scheduled'),completed=rows.filter(a=>a.status==='completed');history.append(el('strong',scheduled.length?'Already booked · '+scheduled.length+' scheduled':completed.length?'Returning patient · '+completed.length+' completed':'Fresh appointment · no completed or scheduled visit'));if(rows.length)table(history,['Doctor','Date (IST)','Status'],rows.slice(0,10).map(a=>[activeDoctors.find(d=>d.user_id===a.doctor_id)?.display_name||sname(a.doctor_id),date(a.scheduled_at),a.status]));if(rows.length>=250)history.append(el('small','Showing up to 250 prior appointments.'));}catch(e){if(isCurrent()&&n===version){history.replaceChildren(el('p','Unable to verify booking history. Try again before booking.'));}}};controls.p.addEventListener('change',inspect);registeredSelect=controls.p;registeredForm=f;registeredMode=controls.mode;registeredEmergency=controls.emergency_reason;selectExisting=id=>{showRegistration?.(false);controls.p.value=id;controls.p.dispatchEvent(new Event('change'));existing.open=true;controls.p.focus();};inspect();if(designed&&patients.some(pt=>pt.id===workflow.context?.patientId))selectExisting(workflow.context.patientId);});

  if(!workflow.canNavigate||workflow.canNavigate('patients')){const registration=el(unifiedBooking?'section':'details',undefined,unifiedBooking?'design-inline-patient-registration':undefined);if(!unifiedBooking)registration.append(el('summary','Walk-in patient — register & book'));registration.append(el('p','Enter the patient’s details and preferred doctor. On booking, KPM creates the patient and medical record number automatically, then assigns the chosen doctor.','notice'));if(unifiedBooking){registration.hidden=true;existing.append(registration);}else{p.append(registration);registration.open=false;}existing.open=true;const normalize=v=>String(v||'').trim().toLowerCase();const normPhone=v=>String(v||'').replace(/\D/g,'');const possible=(v)=>patients.filter(x=>(normalize(v.full_name)&&normalize(x.full_name)===normalize(v.full_name))||(normPhone(v.phone)&&normPhone(x.phone)===normPhone(v.phone))||(normalize(v.email)&&normalize(x.email)===normalize(v.email)));form(registration,unifiedBooking?'Create patient & book appointment':'New patient appointment',[['full_name','Patient name','text'],['date_of_birth','Date of birth','date',null,true],...contactFields,...(unifiedBooking?[['mode','Booking type','select',[['normal','Normal'],...(repeatBooking?[['repeat','Repeat treatment']]:[])]]]:[]),...visitFields],unifiedBooking?'Book appointment':'Book appointment & register patient',async v=>{if(!v.at)throw Error('Select an available appointment time.');const candidates=possible(v);if(candidates.length&&!await confirmAction('A possible existing patient was found. Only continue if this is a different person. Otherwise select the registered patient and book an existing visit.'))return false;if(!isCurrent())return;const id=await rpc('kpm_book_routed_appointment',{op:'new',payload:{mrn:null,full_name:v.full_name,date_of_birth:v.date_of_birth||null,phone:v.phone||null,email:v.email||null,doctor_id:v.dr,scheduled_at:v.at,reason:v.reason||null}});routeBooked(id);},'Confirm this is a new patient, not an existing hospital record. Create the patient and automatic MRN, assign their preferred doctor and book one appointment? The patient portal account will not be linked automatically.',(controls,f)=>{attachDoctorTiming(controls,f);attachSlotPicker(controls,f);const alert=el('div',undefined,'notice');f.append(alert);const inspect=()=>{alert.replaceChildren();const v=Object.fromEntries(['full_name','phone','email'].map(k=>[k,controls[k].value]));const matches=possible(v);if(!matches.length){alert.append(el('p','No matching patient in the loaded directory. Verify the identity before creating a new record.','muted'));return;}alert.append(el('strong','Possible existing patient — check before registering'));for(const x of matches){const b=el('button',x.full_name+' · '+x.mrn+' · '+bookingLabels(x.id),'secondary');b.type='button';b.onclick=()=>{selectExisting?.(x.id);if(!unifiedBooking)registration.open=false;};alert.append(b);}};for(const k of ['full_name','phone','email'])controls[k].addEventListener('input',inspect);inspect();});
   if(unifiedBooking&&registeredSelect&&registeredForm){registeredForm.classList.add('design-existing-appointment-form');const fieldLabel=registeredSelect.previousElementSibling;fieldLabel.classList.add('design-patient-select-label');const selector=el('div',undefined,'design-patient-selector'),create=el('button','Create Patient','secondary');create.type='button';create.setAttribute('aria-expanded','false');registration.id='inline-registration-'+(++fi);create.setAttribute('aria-controls',registration.id);registeredForm.insertBefore(selector,registeredSelect);selector.append(registeredSelect,create);
    showRegistration=open=>{registration.hidden=!open;registeredForm.classList.toggle('creating-patient',open);registeredSelect.disabled=open;registeredForm.querySelector('h3').textContent=open?'Choose patient':'Book existing patient';create.textContent=open?'Back to existing patient':'Create Patient';create.setAttribute('aria-expanded',String(open));};
    create.onclick=()=>{const open=registration.hidden;showRegistration(open);if(open)registration.querySelector('input')?.focus();else registeredSelect.focus();};
    if(has('hospital_admin')&&registeredMode&&registeredEmergency){const emergency=el('section',undefined,'design-emergency-appointment-action'),trigger=el('button','Emergency Appointment','secondary');trigger.type='button';trigger.onclick=()=>{if(!isCurrent())return;showRegistration(false);existing.open=true;registeredMode.value='emergency';registeredMode.dispatchEvent(new Event('change'));registeredEmergency.focus();};emergency.append(trigger,el('p','Admin-only override for a registered patient. Existing emergency verification still applies.','muted'));p.append(emergency);}

   }
  }
 }
 function appointmentPopup(title){const dialog=el('dialog',undefined,'panel');if(designed)dialog.classList.add('assigned-design-dialog');dialog.setAttribute('aria-label',title);dialog.style.cssText='width:min(760px,94vw);max-height:88vh;overflow:auto;margin:auto;padding:1.2rem';const heading=el('div',undefined,'panel-heading'),close=el('button','Close','secondary');close.type='button';close.onclick=()=>dialog.close();heading.append(el('h2',title),close);dialog.append(heading);p.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();return dialog;}
 function viewAppointment(x){if(!isCurrent())return;const view=appointmentPopup('Appointment details'),patient=patientFor(x.patient_id);view.append(el('h3',pname(x.patient_id)),el('p','MRN: '+(patient.mrn||'—')),el('p','Doctor: '+sname(x.doctor_id)),el('p','Visit: '+date(x.scheduled_at)+' · '+x.status),el('p',patient.phone||''),el('p',patient.email||''));const actions=el('div',undefined,'clinical-actions'),can=scheduler||(has('doctor')&&x.doctor_id===uid);view.append(actions);
  if(x.status!=='cancelled'&&patient.id&&patient.mrn){
   const slip=pdfActions(async()=>{
    const [appts,pt,theme,brand]=await Promise.all([
     c.from('appointments').select('id,patient_id,doctor_id,scheduled_at,status').eq('hospital_id',h).eq('id',x.id).limit(1).then(check),
     c.from('patients').select('id,full_name,mrn').eq('hospital_id',h).eq('id',x.patient_id).limit(1).then(check),
     documentTheme(),rpc('kpm_hospital_profile',{op:'get',payload:{}}).catch(()=>null)
    ]);
    const a=appts[0],who=pt[0];
    if(!isCurrent()||a?.id!==x.id||a.patient_id!==x.patient_id||who?.id!==a.patient_id||a.status==='cancelled')throw Error('Appointment unavailable. Refresh the list.');
    return createReportPdf({layout:'visit',theme,title:'Visit & appointment slip',hospitalName:brand?.display_name||brand?.registered_name||workflow.hospitalName,
      patientName:who.full_name,mrn:who.mrn,reportDate:date(a.scheduled_at),category:'Appointment',isDemo:!!workflow.demo,
      sections:[['Appointment status',a.status],['Assigned clinician',sname(a.doctor_id)],['Booking reference',a.id]]});
   },'appointment-slip.pdf',true,false);
   const slipBox=el('section');slipBox.append(el('h4','Visit & appointment slip'),slip);view.append(slipBox);
  }
  if(x.status!=='cancelled'&&workflow.canNavigate?.('consultation')){const open=el('button','Open Consultation','primary');open.type='button';open.onclick=()=>{view.close();workflow.navigate?.('consultation',{appointmentId:x.id});};actions.append(open);}
  if(can&&x.status==='scheduled'){
   const reschedule=el('button','Reschedule / Change Doctor','secondary'),cancel=el('button','Cancel appointment','secondary');reschedule.type=cancel.type='button';actions.append(reschedule,cancel);
   reschedule.onclick=()=>{if(!isCurrent())return;const popup=appointmentPopup('Reschedule appointment');popup.append(el('p',pname(x.patient_id)+' · '+sname(x.doctor_id)+' · '+date(x.scheduled_at)));const choices=scheduler?activeDoctors.map(d=>[d.user_id,dname(d.user_id,d.display_name)]):[[x.doctor_id,sname(x.doctor_id)]];
    const fields=[['dr','Doctor','select',choices],['day','New date (IST)','date'],['at','Available time (IST)','select',[]],...(has('hospital_admin')?[['assign','Doctor assignment','select',[['existing','Use existing assignment'],['assign','Assign the selected doctor']]]]:[]),['reason','Reason for rescheduling (5–500 characters)','textarea']];
    form(popup,'Select new schedule',fields,'Save reschedule',async v=>{if(!v.at||v.reason.length<5||v.reason.length>500)throw Error('Choose an available time and enter the reason (5–500 characters).');await rpc('kpm_correct_clinical_record',{entity:'appointments',i:x.id,op:'amend',payload:{doctor_id:v.dr,scheduled_at:v.at,reason:v.reason,assign_doctor:v.assign==='assign'}});popup.close();view.close();},'Confirm the appointment changes? The previous appointment details and reason stay in the audit history.',(controls,f)=>{controls.dr.value=x.doctor_id;controls.reason.maxLength=500;const note=el('small',undefined,'muted');note.setAttribute('role','status');f.insertBefore(note,controls.at.nextSibling);setupAppointmentSlots({doctor:controls.dr,day:controls.day,time:controls.at,notice:note,fetchSlots:(op,payload)=>rpc('kpm_appointment_availability',{op,payload}),isCurrent,preferredAt:x.scheduled_at,preferredDoctor:x.doctor_id});if(controls.assign){const change=()=>{const assigned=(d.care_assignments||[]).some(a=>a.patient_id===x.patient_id&&a.user_id===controls.dr.value&&a.active)||controls.dr.value===x.doctor_id;controls.assign.hidden=assigned;controls.assign.previousElementSibling.hidden=assigned;controls.assign.required=!assigned;controls.assign.value=assigned?'existing':'';};controls.dr.addEventListener('change',change);change();}});
   };
   cancel.onclick=()=>{const popup=appointmentPopup('Cancel appointment');popup.append(el('p',pname(x.patient_id)+' · '+date(x.scheduled_at)));form(popup,'Cancellation reason',[['reason','Reason (5–500 characters)','textarea']],'Confirm cancellation',async v=>{if(v.reason.length<5||v.reason.length>500)throw Error('Enter a valid cancellation reason.');await rpc('kpm_correct_clinical_record',{entity:'appointments',i:x.id,op:'cancel',payload:{reason:v.reason}});popup.close();view.close();},'Cancel this scheduled appointment? (The record remains in history.)',controls=>{controls.reason.maxLength=500;});};
   const reminder=whatsappButton(x.patient_id,'appointment');if(typeof reminder==='string'){const b=el('button','WhatsApp','secondary');b.type='button';b.disabled=true;b.title='Add a valid, consented phone number before messaging';actions.append(b);}else actions.append(reminder);
  }
  if(can)view.append(correctionControls('appointments',x,{fields:[['scheduled_at','Visit time','datetime-local'],['doctor_id','Assigned doctor','select',[]]],history:true}));
 }
 const appointmentRows=rows=>rows.sort((a,b)=>a.scheduled_at.localeCompare(b.scheduled_at)).map(x=>{const view=el('button','View','secondary');view.type='button';view.setAttribute('aria-label','View appointment for '+pname(x.patient_id));view.onclick=()=>viewAppointment(x);return [pname(x.patient_id),sname(x.doctor_id),date(x.scheduled_at),x.status,view];});
 const cols=['Patient','Doctor','Scheduled time (IST)','Status','Action'];const queue=designed?el('section',undefined,'design-appointment-list'):p;
 if(designed){const bar=el('div',undefined,'design-schedule-toolbar'),left=el('div',undefined,'design-schedule-date'),prev=el('button','‹','secondary'),selectedDay=el('input'),next=el('button','›','secondary'),views=el('div',undefined,'design-schedule-mode'),dayMode=el('button','Day','secondary'),weekMode=el('button','Week','secondary'),calendar=el('div',undefined,'design-schedule-calendar');
  const dayKey=value=>{const dt=new Date(value);if(!Number.isFinite(dt.getTime()))return '';const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(dt).map(p=>[p.type,p.value]));return parts.year+'-'+parts.month+'-'+parts.day;};const addDays=(key,n)=>{const d=new Date(key+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
  selectedDay.type='date';selectedDay.value=dayKey(new Date());selectedDay.setAttribute('aria-label','Schedule date (IST)');for(const b of [prev,next,dayMode,weekMode])b.type='button';prev.setAttribute('aria-label','Previous schedule day or week');next.setAttribute('aria-label','Next schedule day or week');left.append(prev,selectedDay,next);views.append(dayMode,weekMode);bar.append(left,views);let weekly=false;
  function drawCalendar(){if(!isCurrent()||!selectedDay.value)return;calendar.replaceChildren();dayMode.classList.toggle('active',!weekly);weekMode.classList.toggle('active',weekly);dayMode.setAttribute('aria-pressed',String(!weekly));weekMode.setAttribute('aria-pressed',String(weekly));calendar.classList.toggle('weekly',weekly);const tableWeek=weekly&&workflow.assignedDesign==='physiotherapy';calendar.classList.toggle('week-table',tableWeek);
   const weekday=new Date(selectedDay.value+'T12:00:00Z').getUTCDay(),weekStart=addDays(selectedDay.value,-((weekday+6)%7));
   const days=Array.from({length:weekly?7:1},(_,i)=>addDays(tableWeek?weekStart:selectedDay.value,i));
   const dateLabel=key=>new Date(key+'T12:00:00Z').toLocaleDateString('en-IN',{weekday:'long',day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'});
   const appointmentsFor=key=>d.appointments.filter(a=>dayKey(a.scheduled_at)===key).sort((a,b)=>String(a.scheduled_at).localeCompare(String(b.scheduled_at)));
   function appendVisits(group,rows){if(!rows.length)group.append(el('p',tableWeek?'No appointments':'No appointments in the loaded records.','muted'));for(const a of rows){const row=el('div',undefined,'design-schedule-row'),time=el('span',new Date(a.scheduled_at).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'}),'design-schedule-time'),card=el('button',undefined,'design-schedule-visit');card.type='button';card.dataset.status=a.status;card.setAttribute('aria-label','View schedule appointment for '+pname(a.patient_id));card.onclick=()=>viewAppointment(a);const who=el('span'),state=el('span',a.status==='scheduled'?'Scheduled':a.status==='completed'?'Completed':a.status==='cancelled'?'Cancelled':a.status,'design-record-status');state.dataset.status=a.status;who.append(el('strong',pname(a.patient_id)),el('small',sname(a.doctor_id)));if(a.reason)who.append(el('small',String(a.reason)));card.append(who,state);row.append(time,card);group.append(row);}}
   if(!tableWeek){for(const key of days){const group=el('section',undefined,'design-schedule-day');group.append(el('h4',dateLabel(key)));appendVisits(group,appointmentsFor(key));calendar.append(group);}return;}
   const scroll=el('div',undefined,'design-schedule-week-scroll'),scheduleTable=el('table',undefined,'design-schedule-week-table'),caption=el('caption','Weekly appointment calendar · IST · Loaded authorized records'),head=el('thead'),headers=el('tr'),body=el('tbody'),row=el('tr');scroll.tabIndex=0;scroll.setAttribute('role','region');scroll.setAttribute('aria-label','Weekly appointment calendar; scroll horizontally to see all days');
   for(const key of days){const rows=appointmentsFor(key),th=el('th'),date=el('time',dateLabel(key)),count=el('span',rows.length+' '+(rows.length===1?'appointment':'appointments'),'design-schedule-count'),cell=el('td',undefined,'design-schedule-day');th.scope='col';date.dateTime=key;th.append(date,count);headers.append(th);cell.dataset.date=key;appendVisits(cell,rows);row.append(cell);}
   head.append(headers);body.append(row);scheduleTable.append(caption,head,body);scroll.append(scheduleTable);calendar.append(scroll);
  }
  prev.onclick=()=>{selectedDay.value=addDays(selectedDay.value,weekly?-7:-1);drawCalendar();};next.onclick=()=>{selectedDay.value=addDays(selectedDay.value,weekly?7:1);drawCalendar();};selectedDay.onchange=drawCalendar;dayMode.onclick=()=>{weekly=false;drawCalendar();};weekMode.onclick=()=>{weekly=true;drawCalendar();};queue.append(bar,calendar);drawCalendar();
  if(d.appointments.length>=250)queue.append(el('p','Loaded records limit reached; this calendar is not the complete facility schedule.','notice'));
 }
 const allList=designed?el('details',undefined,'design-all-appointments'):queue;if(designed){allList.append(el('summary','Full appointment list'));allList.open=true;queue.append(allList);}allList.append(el('h3','Scheduled appointments'));table(allList,cols,appointmentRows(d.appointments.filter(a=>a.status==='scheduled')));allList.append(el('h3','Previous appointments'));table(allList,cols,appointmentRows(d.appointments.filter(a=>a.status!=='scheduled')));if(designed){const work=el('div',undefined,'design-appointment-workbench');const booking=el('aside',undefined,'design-action-column');for(const node of [...p.children])if(node.tagName==='DETAILS'||node.classList.contains('design-emergency-appointment-action'))booking.append(node);work.append(queue);if(booking.children.length)work.append(booking);p.append(work);const requests=root.querySelector(':scope > .patient-hub-section');if(requests){const disclosure=el('details',undefined,'design-appointment-requests'),summary=el('summary','Patient portal requests');const count=requests.querySelector('[role=status]')?.textContent||'';if(/\d+ connection requests.*\d+ pending appointment requests/.test(count))summary.textContent+=' · '+count;disclosure.append(summary,requests);root.append(disclosure);}} }


 if(id==='consultation'){const p=panel('Consultations','Select the assigned doctor, then a patient appointment. Clinical comments and medicines are saved only under the actual signed-in treating doctor; a routing selection never changes signer identity.');
 const worklist=await rpc('kpm_consultation_worklist',{preferred:workflow.context?.appointmentId||null});if(!isCurrent())return;
 const historicalClinicians=new Map();for(let offset=0;offset<d.encounters.length;offset+=50){const ids=d.encounters.slice(offset,offset+50).map(x=>x.id);const rows=await c.from('consultation_signers').select('encounter_id,clinician_id,display_name,specialty,professional_designation,professional_qualification').eq('hospital_id',h).in('encounter_id',ids).then(check).catch(()=>[]);for(const row of rows)historicalClinicians.set(row.encounter_id,row);}if(!isCurrent())return;
 const focus=worklist.find(x=>x.id===workflow.context?.appointmentId),filter=el('select'),filterLabel=el('label','1. Assigned doctor'),picker=el('select'),pickerLabel=el('label','2. Patient appointment'),routing=el('div'),selection=el('div'),editor=el('div'),history=el('div'),notePreview=el('div',undefined,'design-consult-note-preview');
 filter.id='consultation-doctor-filter';filterLabel.htmlFor=filter.id;picker.id='consultation-patient-filter';pickerLabel.htmlFor=picker.id;const all=el('option','All authorized doctors');all.value='';filter.append(all);
 const doctorNames=new Map();if(has('hospital_admin')){const eligibleDoctors=await rpc('kpm_appointment_doctors',{}).catch(()=>[]);if(!isCurrent())return;for(const x of eligibleDoctors)doctorNames.set(x.user_id,x.display_name);}for(const w of worklist)if(w.doctor_id)doctorNames.set(w.doctor_id,w.doctor_name);for(const [doctorId,name] of [...doctorNames].sort((a,b)=>a[1].localeCompare(b[1]))){const o=el('option',dname(doctorId,name));o.value=doctorId;filter.append(o);}
 let selectedDoctor=focus?.doctor_id||(physioConsult&&has('doctor')?uid:''),selectedId=focus?.id||'',walkIn=false,dirty=false,editorVersion=0,changing=false,disposeDraftPreview=()=>{};filter.value=selectedDoctor;
 if(designed){const pickers=el('div',undefined,'design-consult-pickers'),doctorField=el('div'),patientField=el('div');doctorField.append(filterLabel,filter);patientField.append(pickerLabel,picker);pickers.append(doctorField,patientField);p.append(pickers);}else p.append(filterLabel,filter,pickerLabel,picker);if(workflow.context?.appointmentId&&!focus)p.append(el('p','That appointment is unavailable to this session. Select an authorized appointment below.','notice'));
 const walkButton=el('button','New walk-in consultation (under my identity)','secondary');walkButton.type='button';if(has('doctor'))p.append(walkButton);
 if(designed){const work=el('div',undefined,'design-consult-workbench'),main=el('div',undefined,'design-editor-column'),aside=el('aside',undefined,'design-history-column');selection.classList.add('design-selected-context');routing.classList.add('design-consult-routing');main.append(editor);const routes=el('details',undefined,'design-consult-queue');routes.append(el('summary',physioConsult&&has('doctor')?'Assigned patient consultations':'Authorized appointment worklist'),routing);if(physioConsult&&has('doctor')){routes.open=!selectedId;p.append(routes);aside.append(notePreview,history);}else aside.append(notePreview,history,routes);work.append(main,aside);p.append(selection,work);}else p.append(selection,routing,editor,history);
 const canPrescribe=has('doctor')&&(!workflow.canNavigate||workflow.canNavigate('prescriptions'));
 const catalog=canPrescribe?await rpc('kpm_pharmacy_inventory',{op:'catalog',payload:{}}).catch(()=>[]):[];if(!isCurrent())return;
 const current=()=>worklist.find(x=>x.id===selectedId);
 const assignedClinician=w=>dname(w.doctor_id,w.doctor_name||'Assigned clinician');
 const currentIdentity=String((user.app_metadata?.kpm_employee===true&&user.app_metadata.kpm_username)||user.email||doctorNames.get(uid)||'Your authorized account');
 const canSignSelected=w=>!!(w&&w.doctor_id===uid&&has('doctor')&&w.can_record&&!w.recorded&&w.status!=='cancelled');
 const handoffSuccess=w=>'Intake saved successfully for '+assignedClinician(w)+'. Clinical consultation can only be signed by the assigned verified treating doctor.';
 function reviewLinked(encounterId){if(workflow.canNavigate?.('prescriptions')){notifyClinic('Consultation saved; linked prescriptions are private drafts pending your review.');workflow.navigate?.('prescriptions',{encounterId});}}
 function drawPicker(){picker.replaceChildren();const blank=el('option','Choose a patient appointment');blank.value='';picker.append(blank);for(const w of worklist.filter(w=>!selectedDoctor||w.doctor_id===selectedDoctor)){const o=el('option',w.full_name+' · '+w.mrn+' · '+date(w.scheduled_at)+(w.recorded?' · Recorded':w.status==='cancelled'?' · Cancelled':''));o.value=w.id;picker.append(o);}picker.value=selectedId;}
 function drawRouting(){routing.replaceChildren();table(routing,['Patient','MRN','Assigned doctor','Visit time','Appointment status','Consultation status','Action'],worklist.filter(w=>!selectedDoctor||w.doctor_id===selectedDoctor).map(w=>{const b=el('button',w.id===selectedId?'Selected':canSignSelected(w)?(physioConsult?'View':'Start consultation'):w.status==='scheduled'&&!w.recorded&&has('hospital_admin')?'Prepare intake':'View routing','secondary');b.type='button';if(physioConsult&&canSignSelected(w))b.setAttribute('aria-label','View consultation for '+w.full_name);b.disabled=w.id===selectedId;b.onclick=()=>void changeSelection(w.doctor_id||'',w.id,false);return [w.full_name,w.mrn,dname(w.doctor_id,w.doctor_name),date(w.scheduled_at),w.status,w.recorded?'Recorded':w.status==='cancelled'?'Cancelled':canSignSelected(w)?'Ready for your consultation':'Routed to assigned doctor',b];}));}
 function drawEditor(){disposeDraftPreview();disposeDraftPreview=()=>{};editor.replaceChildren();selection.replaceChildren();notePreview.replaceChildren();dirty=false;const token=++editorVersion,w=current();if(designed){notePreview.append(el('h3','Patient history / last visit'));const previous=w?d.encounters.filter(e=>e.patient_id===w.patient_id&&e.appointment_id!==w.id).sort((a,b)=>String(b.occurred_at||'').localeCompare(String(a.occurred_at||'')))[0]:null;if(previous){notePreview.append(el('p','Last recorded visit: '+date(previous.occurred_at)),el('p',previous.chief_complaint||'No recorded concern.','muted'));}else notePreview.append(el('p','No prior visit visible in your authorized records.','muted'));}
  if(w){
   selection.append(el('h3',w.full_name+' · '+w.mrn),el('p','Assigned clinician: '+assignedClinician(w)+' · Appointment: '+date(w.scheduled_at)),el('p','Current signed-in account: '+currentIdentity+' · '+(has('hospital_admin')&&has('doctor')?'Hospital Admin + Doctor':has('hospital_admin')?'Hospital Admin':has('doctor')?'Doctor':'Authorized staff')));
   if(w.recorded)selection.append(el('p','Consultation already recorded. Review the authorized record below.','notice'));
   else if(w.status==='cancelled')selection.append(el('p','This appointment was cancelled; no consultation can be entered.','notice'));
   else if(canSignSelected(w))selection.append(el('p','Ready: you are signed in as the assigned verified treating doctor. Review the intake and complete the clinical consultation below.','notice'));
   else if(w.doctor_id===uid)selection.append(el('p','The appointment is assigned to this account, but clinical signing access is not currently verified. Contact your hospital administrator.','notice'));
   else selection.append(el('p',has('hospital_admin')?'This account can prepare unsigned patient intake only. '+assignedClinician(w)+' must sign the clinical consultation.':'This consultation is routed to '+assignedClinician(w)+'. Only the assigned verified doctor can sign it.','notice'),el('p',workflow.demo?'DEMO: Choose the assigned doctor in the Demo user selector to open that doctor’s own consultation.':'The assigned doctor must use their own existing sign-in. If Doctor + Hospital Admin access was granted to that account, both functions work in the same Hospital Admin workspace. Sign out of the current account before switching identities.','muted'));
  }
  else if(walkIn)selection.append(el('p','Walk-in consultation: this is separate from scheduled appointments and must be recorded under your own verified doctor identity.','notice'));
  else selection.append(el('p',selectedDoctor&&!worklist.some(w=>w.doctor_id===selectedDoctor)?'No patient appointments are assigned to this doctor. Book an appointment in Appointments & Queue.':'Choose a patient appointment to open their consultation. Doctors may also explicitly start a walk-in consultation.','muted'));
  if(w&&w.status==='scheduled'&&w.recorded&&(has('hospital_admin')||(has('doctor')&&w.doctor_id===uid))&&(!workflow.canNavigate||workflow.canNavigate('appointments')))selection.append(btn('Complete Visit',async()=>{await rpc('kpm_complete_consultation_visit',{a:w.id});const record=d.encounters.find(e=>e.appointment_id===w.id&&e.patient_id===w.patient_id);if(physioConsult&&record&&workflow.canNavigate?.('reports'))workflow.navigate?.('reports',{encounterId:record.id,patientId:record.patient_id});},'Complete this recorded consultation visit? Pharmacy and billing records remain separate.'));
  if(w&&(has('hospital_admin')||w.can_record)){
   const intake=el(physioConsult&&canSignSelected(w)&&!has('hospital_admin')?'details':'section',undefined,'panel');if(intake.tagName==='DETAILS')intake.append(el('summary','Administrative patient intake / doctor handoff'));else intake.append(el('h3','Administrative patient intake / doctor handoff'));intake.append(el('p','Unsigned administrative information only: record patient-reported concerns or logistics. This is not a diagnosis, medical order or prescription. The treating doctor independently reviews and records clinical findings.','muted'));editor.append(intake);
   const loading=el('p','Loading intake…','muted'),savedFeedback=el('p',undefined,'notice');savedFeedback.hidden=true;savedFeedback.setAttribute('role','status');savedFeedback.setAttribute('aria-live','polite');intake.append(savedFeedback,loading);
   function showSavedIntake(note){if(intake.tagName==='DETAILS')intake.open=true;savedFeedback.textContent=handoffSuccess(w);savedFeedback.hidden=false;loading.textContent='Latest unsigned intake: '+note;}
   void rpc('kpm_consultation_handoff',{a:w.id,op:'read',note:null}).then(r=>{
    if(token!==editorVersion||!isCurrent())return;if(r.note)showSavedIntake(r.note);else loading.textContent='No administrative intake recorded.';
    if(has('hospital_admin')&&w.status==='scheduled'&&!w.recorded){form(intake,'Prepare intake for '+assignedClinician(w),[['note','Patient-reported information / logistics','textarea']],'Save intake for doctor',async v=>{if(token!==editorVersion||!isCurrent())throw Error('Patient selection changed; reopen this appointment.');await rpc('kpm_consultation_handoff',{a:w.id,op:'save',note:v.note});if(token!==editorVersion||!isCurrent())return false;dirty=false;showSavedIntake(v.note);notifyClinic(handoffSuccess(w));return false;},'Save this unsigned patient intake for the assigned treating doctor?', (controls,f)=>{controls.note.maxLength=2000;controls.note.value=r.note||'';f.addEventListener('input',()=>{dirty=true;});});}
   }).catch(e=>{if(token===editorVersion&&isCurrent())loading.textContent='Intake could not be loaded. Refresh and try again.';});
  }
  const eligible=canSignSelected(w),standalone=walkIn&&has('doctor');if(!eligible&&!standalone)return;
  let drafts;const fields=[...(standalone?[pfield]:[]),['at','Actual visit time (local)','datetime-local'],['complaint','Chief complaint / presenting concern','textarea',null,true],['exam','Examination findings','textarea',null,true],['assessment','Clinical assessment / diagnosis','textarea',null,true],['plan','Care plan / follow-up instructions','textarea',null,true],['note','Consultation comments / clinical note','textarea']];
  form(editor,'3. '+(w?'Consultation for '+w.full_name:'Record walk-in consultation'),fields,physioConsult?'Sign & complete consultation':'Submit consultation',async v=>{if(token!==editorVersion||!isCurrent())throw Error('Patient selection changed; reopen the current consultation before submitting.');const medicines=drafts?drafts.read():[];const r=await signAction('consultation',{appointment_id:w?.id||null,patient_id:w?.patient_id||v.p,occurred_at:time(v.at),chief_complaint:v.complaint||null,examination:v.exam||null,assessment:v.assessment||null,care_plan:v.plan||null,clinical_note:v.note,drafts:medicines});dirty=false;
  // Save is already committed. A PDF failure never reports the medical write as failed or permits a duplicate submission.
  if(w)w.recorded=true;walkIn=false;let prepared=null,problem='',visitCompletionFailed=false;
  if(physioConsult&&w?.status==='scheduled'&&w.doctor_id===uid&&workflow.canNavigate?.('appointments')&&isCurrent()){try{const completed=await rpc('kpm_complete_consultation_visit',{a:w.id});if(completed!==true)throw Error('Visit completion not confirmed');w.status='completed';}catch{visitCompletionFailed=true;}}
  try{prepared=await savedConsultationPdf(r.encounter_id);}catch(e){problem=e.message||'PDF could not be prepared';}
  if(!isCurrent())return false;
  if(prepared){historicalClinicians.set(prepared.record.id,prepared.signer);const saved={...prepared.record,appointment_id:w?.id||null};const pos=d.encounters.findIndex(x=>x.id===saved.id);if(pos>=0)d.encounters[pos]=saved;else d.encounters.push(saved);}
  redraw();const success=el('section',undefined,'notice');success.append(el('h3','Consultation saved'));
  if(prepared){success.append(el('p','Consultation PDF generated automatically from the saved clinical record.'),consultationPdfActions(prepared.record));}
  else{success.append(el('p','The consultation was saved. PDF cannot be prepared now: '+problem,'muted'),btn('Refresh saved consultation',async()=>{}));}
  if(r.prescription_ids?.length&&workflow.canNavigate?.('prescriptions')){const review=el('button','Review linked private prescriptions','secondary');review.type='button';review.onclick=()=>reviewLinked(r.encounter_id);success.append(review);}
  if(visitCompletionFailed)success.append(el('p','The consultation was saved and signed; appointment completion was not confirmed. Do not sign again. Complete the recorded visit separately.','notice'));selection.append(success);notifyClinic(visitCompletionFailed?'Consultation saved; appointment completion not confirmed.':'Consultation saved'+(prepared?'; PDF ready.':'.'),visitCompletionFailed);if(physioConsult&&r.encounter_id&&workflow.canNavigate?.('reports')){const targetPatient=w?.patient_id||v.p;workflow.navigate?.('reports',{encounterId:r.encounter_id,patientId:targetPatient,visitCompletionFailed});}return false;},'Confirm the selected patient and authentic clinician signing identity. Submit these clinical comments, including any entered allergy review, observed vitals and relevant history, with your own configured visual mark if present? Medicines remain private drafts for review.'+(physioConsult&&w?.status==='scheduled'&&w.doctor_id===uid&&workflow.canNavigate?.('appointments')?' The recorded scheduled visit will also be marked complete if this is confirmed. The report remains private until explicitly released.':''),(controls,f)=>{controls.at.value=toLocalDateTime(new Date());consultationExtras(controls);if(physioConsult){const optional=controls.at.nextElementSibling;if(optional?.classList.contains('kpm-staff-row')){const group=el('details',undefined,'design-consult-optional');group.append(el('summary','Additional notes / observations (optional)'),optional);f.append(group);}}f.addEventListener('input',()=>{dirty=true;});if(canPrescribe)drafts=prescriptionDraftEditor(f,catalog);if(physioConsult){
   const live=el('section',undefined,'design-consult-live-pdf'),feedback=el('p','Preparing unsigned draft…','muted'),view=el('div',undefined,'design-pdf-canvas-view'),tools=el('div',undefined,'design-pdf-controls'),prev=el('button','Previous page','secondary'),next=el('button','Next page','secondary'),count=el('span'),canvas=el('canvas');feedback.setAttribute('role','status');prev.type=next.type='button';prev.disabled=next.disabled=true;canvas.setAttribute('aria-label','Live unsigned consultation PDF page');tools.append(prev,count,next);view.append(tools,canvas);live.append(el('h3','Live PDF preview'),feedback,view);notePreview.prepend(live);
   let timer=0,sequence=0,loading=null,render=null,doc=null,pageNo=1,destroyed=false;const visible=()=>!destroyed&&token===editorVersion&&isCurrent()&&live.isConnected;
   let metaPromise=null;const meta=()=>metaPromise||(metaPromise=consultationDocument().catch(e=>{metaPromise=null;throw e;}));
   const clearTask=()=>{if(render){render.cancel();render=null;}if(loading){void loading.destroy().catch(()=>{});loading=null;}doc=null;};
   const cancel=()=>{sequence++;clearTimeout(timer);clearTask();};const observer=new MutationObserver(()=>{if(!visible()){destroyed=true;cancel();observer.disconnect();}});observer.observe(document.body,{childList:true,subtree:true});disposeDraftPreview=()=>{destroyed=true;cancel();observer.disconnect();};
   const active=seq=>visible()&&seq===sequence;const clearCanvas=()=>{canvas.removeAttribute('data-rendered');canvas.style.visibility='hidden';canvas.width=canvas.height=1;count.textContent='';prev.disabled=next.disabled=true;};
   async function renderPage(seq){if(!active(seq)||!doc)return;const ownDoc=doc,pn=pageNo;prev.disabled=next.disabled=true;try{const pg=await ownDoc.getPage(pn);if(!active(seq)||doc!==ownDoc)return;const original=pg.getViewport({scale:1}),scale=Math.min(2,1300/Math.max(original.width,original.height)),viewport=pg.getViewport({scale});const buffer=el('canvas');buffer.width=Math.ceil(viewport.width);buffer.height=Math.ceil(viewport.height);const painting=pg.render({canvas:buffer,canvasContext:buffer.getContext('2d'),viewport});render=painting;await painting.promise;if(!active(seq)||doc!==ownDoc)return;canvas.width=buffer.width;canvas.height=buffer.height;canvas.getContext('2d').drawImage(buffer,0,0);canvas.style.visibility='visible';canvas.dataset.rendered='true';canvas.dataset.previewVersion=String(seq);count.textContent='Page '+pn+' of '+doc.numPages;feedback.textContent='Unsigned draft · live preview only; no record is saved.';}catch(e){if(active(seq)){clearCanvas();feedback.textContent='Unable to render draft PDF: '+(e.message||'Retry');}}finally{if(active(seq)&&doc===ownDoc){render=null;prev.disabled=pn<=1;next.disabled=pn>=doc.numPages;}}}
   async function draw(seq){if(!active(seq))return;try{
    const patient=patientFor(w?.patient_id||controls.p?.value);if(!patient.id||!patient.mrn){clearCanvas();feedback.textContent='Select an authorized patient to preview.';return;}
    const raw=Object.fromEntries(Object.entries(controls).map(([k,x])=>[k,x.composeOrder?x.composeOrder():x.value.trim()]));
    const at=raw.at?new Date(raw.at).toISOString():new Date().toISOString(),brand=await meta();if(!active(seq))return;
    const identity=professionalByDoctor.get(uid)||{},file=createReportPdf({...brand,layout:'consultation',title:'Consultation draft preview',category:'Consultation',patientName:patient.full_name,mrn:patient.mrn,patientAge:consultationAge(patient,at),reportDate:at,doctorName:w?.doctor_name||doctorNames.get(uid)||currentPrescriber?.display_name||'Treating clinician',doctorDesignation:identity.professional_designation,doctorQualification:identity.professional_qualification,sections:consultationSections({chief_complaint:raw.complaint,examination:raw.exam,assessment:raw.assessment,care_plan:raw.plan,clinical_note:raw.note}),signatureEvidence:'Unsigned draft — no consultation saved or signed.',preview:true,isDemo:!!workflow.demo});
    if(!active(seq))return;const pdfjs=await import('./vendor/pdf.min.mjs');if(!active(seq))return;pdfjs.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdf.worker.min.mjs',import.meta.url).href;
    const bytes=new Uint8Array(await file.arrayBuffer());if(!active(seq))return;const task=pdfjs.getDocument({data:bytes,isEvalSupported:false,enableXfa:false,useWasm:false,disableFontFace:true,useSystemFonts:true,stopAtErrors:true});loading=task;const opened=await task.promise;if(!active(seq)||task!==loading){void task.destroy().catch(()=>{});return;}doc=opened;pageNo=Math.min(pageNo,doc.numPages);await renderPage(seq);
   }catch(e){if(active(seq)){clearTask();clearCanvas();feedback.textContent='Draft preview: '+(e.message||'Complete the entered fields and retry.');}}}
   function schedule(){cancel();const seq=sequence;canvas.removeAttribute('data-rendered');canvas.style.visibility='hidden';feedback.textContent='Updating unsigned draft…';prev.disabled=next.disabled=true;timer=setTimeout(()=>void draw(seq),220);}
   prev.onclick=()=>{if(visible()&&doc&&pageNo>1){pageNo--;void renderPage(sequence);}};next.onclick=()=>{if(visible()&&doc&&pageNo<doc.numPages){pageNo++;void renderPage(sequence);}};
   f.addEventListener('input',schedule);f.addEventListener('change',schedule);schedule();
  }else if(designed){const liveNote=el('div',undefined,'design-consult-draft-note');notePreview.append(el('h3','Note preview'),liveNote);const labels=[['complaint','Presenting concern'],['exam','Examination'],['assessment','Assessment'],['plan','Care plan / follow-up'],['note','Clinical note']];const currentSections=()=>labels.map(([key,label])=>[label,controls[key]?.value?.trim()||'']).filter(([,value])=>value);const show=()=>{liveNote.replaceChildren();const sections=currentSections();if(!sections.length)liveNote.append(el('p','Your entered clinical comments will appear here. No record has been saved.','muted'));else for(const [key,value] of sections){liveNote.append(el('strong',key),el('p',value));}};f.addEventListener('input',show);show();const preview=pdfActions(async()=>{if(!isCurrent()||token!==editorVersion||!f.reportValidity())throw Error('Complete the required fields first.');const patient=patientFor(w?.patient_id||controls.p?.value);if(!patient.id||!patient.mrn)throw Error('Select an authorized patient.');const brand=await rpc('kpm_hospital_profile',{op:'get',payload:{}}).catch(()=>null),theme=await documentTheme();if(!isCurrent()||token!==editorVersion)throw Error('Consultation changed');return createReportPdf({layout:'consultation',theme,title:'Consultation draft preview',patientName:patient.full_name,mrn:patient.mrn,hospitalName:brand?.display_name||brand?.registered_name||workflow.hospitalName,reportDate:controls.at.value,doctorName:w?.doctor_name||doctorNames.get(uid)||'Treating clinician',doctorLabel:'Doctor',category:'Consultation',sections:currentSections(),signatureEvidence:'Unsigned draft preview — no consultation saved or signed.',preview:true,isDemo:!!workflow.demo});},'consultation-draft-preview.pdf',false,false);preview.querySelector('button').textContent='Preview PDF';preview.querySelectorAll('button')[1]?.remove();f.append(preview);}});
 }
 function linkedFollowupControls(record){
  const group=el('details');group.append(el('summary','Plan linked follow-up'),el('p','Create a follow-up task for this recorded visit. The due date and instructions will be visible to its verified patient. This does not book an appointment or release clinical notes. Use Follow-ups to reschedule, complete or cancel an existing task.','muted'));
  const feedback=el('p','Open to check existing task.','notice');group.append(feedback);
  let request=0;
  const show=r=>{feedback.textContent=r?.linked?'Linked task: '+date(r.due_at)+' · '+(r.cancelled?'Cancelled':r.completed?'Complete':'Open')+' · '+(r.instructions||'No instructions'):'No linked follow-up task. You can plan one below.';};
  group.addEventListener('toggle',async()=>{const attempt=++request;if(!group.open||!isCurrent())return;feedback.textContent='Checking link…';try{const r=await rpc('kpm_consultation_followup',{e:record.id,op:'get',payload:{}});if(attempt===request&&group.open&&isCurrent())show(r);}catch{if(attempt===request&&group.open&&isCurrent())feedback.textContent='The follow-up link is unavailable. Check access before trying again.';}});
  form(group,'Patient-facing follow-up',[['due','Review due date and time (local)','datetime-local'],['note','Instructions to the patient','textarea']],'Save linked follow-up',async v=>{
   if(!isCurrent())return false;const due=time(v.due);if(Date.parse(due)<=Date.now()||Date.parse(due)<=Date.parse(record.occurred_at))throw Error('Choose a future review time after this consultation.');
   if(!v.note||v.note.length>1000)throw Error('Enter patient-facing instructions of 1–1000 characters.');
   const r=await rpc('kpm_consultation_followup',{e:record.id,op:'create',payload:{due_at:due,instructions:v.note,confirmed:true}});
   if(!isCurrent())return false;show(r);notifyClinic(r.already_linked?'Existing linked task unchanged. Reschedule in Follow-ups.':'Linked follow-up task saved; no appointment was booked.');return false;
  },'Confirm the selected consultation, due date and exact patient-facing instructions. The verified patient can read this task. This does not release the consultation report or create an appointment.',(controls)=>{controls.note.maxLength=1000;});
  return group;
 }
 function drawHistory(){history.replaceChildren();const w=current(),visible=d.encounters.filter(x=>w?x.appointment_id===w.id:!selectedDoctor||x.clinician_id===selectedDoctor),visibleIds=new Set(visible.map(x=>x.id));

  history.append(el('h3',w?'Authorized consultation for selected appointment':'Authorized consultations'),el('p','Recorded doctor notes produce the structured PDF directly. No manual consultation report upload is needed.','muted'));
  table(history,['Patient','Original clinician','Linked appointment','Visit time','Concern','Examination','Assessment','Plan','Clinical note','PDF','Action'],visible.map(x=>{const a=el('div');if(has('doctor')&&x.clinician_id===uid){a.append(correctionControls('encounters',x,{amend:true,history:true,amendLabel:'Amend consultation'}));if((!workflow.planAllows||workflow.planAllows('followups'))&&x.id&&String(x.clinical_note??'').trim())a.append(linkedFollowupControls(x));if(canPrescribe){const group=el('details');group.append(el('summary','Add linked prescription drafts'));let drafts;form(group,'Add private prescriptions',[],'Save linked drafts',async()=>{const batch=drafts.read();if(!batch.length)throw Error('Add at least one clinician-entered medicine.');const r=await rpc('kpm_consultation_workflow',{op:'add_prescriptions',payload:{encounter_id:x.id,drafts:batch}});dirty=false;reviewLinked(r.encounter_id);},'Save these as private drafts for the original treating doctor to review?',(_controls,f)=>{f.addEventListener('input',()=>{dirty=true;});drafts=prescriptionDraftEditor(f,catalog);});a.append(group);if(workflow.canNavigate?.('prescriptions')){const b=el('button','Review linked prescriptions','secondary');b.type='button';b.onclick=()=>workflow.navigate?.('prescriptions',{encounterId:x.id});a.append(b);}}}const booking=worklist.find(w=>w.id===x.appointment_id),historical=historicalClinicians.get(x.id),signer=historical?.clinician_id===x.clinician_id?historical:null;return [pname(x.patient_id),clinicianDisplayName(signer?.display_name,signer),x.appointment_id?(booking?date(booking.scheduled_at):'Linked appointment'):'Walk-in',date(x.occurred_at),x.chief_complaint,x.examination,x.assessment,x.care_plan,x.clinical_note,consultationPdfActions(x),a];}));
  table(history,['Patient','Existing attached report','Visit','Status','PDF','Release','Correction'],d.reports.filter(x=>x.encounter_id&&visibleIds.has(x.encounter_id)).map(x=>[pname(x.patient_id),x.title,date(visible.find(e=>e.id===x.encounter_id)?.occurred_at),reportState(x),downloadReport(x),releaseReport(x),reportCorrections(x)]));}
 function redraw(){filter.value=selectedDoctor;drawPicker();drawRouting();if(physioConsult&&has('doctor')){const queue=routing.closest('details');if(queue)queue.open=!selectedId&&!walkIn;}drawEditor();drawHistory();}
 async function changeSelection(doctorId,appointmentId,nextWalkIn){if(changing||!isCurrent())return;const next=worklist.find(x=>x.id===appointmentId);if(appointmentId&&!next)return;if(next&&doctorId&&next.doctor_id!==doctorId)return;if(doctorId===selectedDoctor&&appointmentId===selectedId&&nextWalkIn===walkIn)return;changing=true;filter.disabled=true;picker.disabled=true;try{if(dirty&&!(await confirmAction('Discard the unsaved consultation comments and prescription drafts before switching patients?'))){filter.value=selectedDoctor;picker.value=selectedId;return;}if(!isCurrent())return;selectedDoctor=doctorId;selectedId=appointmentId;walkIn=nextWalkIn;redraw();}finally{changing=false;filter.disabled=false;picker.disabled=false;}}
 filter.onchange=()=>{const doctorId=filter.value,w=current();void changeSelection(doctorId,w&&(!doctorId||w.doctor_id===doctorId)?selectedId:'',false);};
 picker.onchange=()=>{const w=worklist.find(x=>x.id===picker.value);void changeSelection(w?.doctor_id||selectedDoctor,w?.id||'',false);};
 walkButton.onclick=()=>void changeSelection('','',true);
 redraw();}

 if(id==='lab'){
 const p=panel('Laboratory','Select a laboratory category and test. Only Hospital Admin manages saved local tests. The technician records actual results; a clinician verifies them.');
 const labAuthors=new Map(),labVerifiers=new Map();for(let i=0;i<d.lab_orders.length;i+=50){const ids=d.lab_orders.slice(i,i+50).map(x=>x.id);const [authors,verifiers]=await Promise.all([c.from('lab_order_professional_signers').select('lab_order_id,doctor_id,display_name,professional_designation,professional_qualification').eq('hospital_id',h).in('lab_order_id',ids).then(check).catch(()=>[]),c.from('clinical_signature_attestations').select('record_ref,doctor_id,signer_name,professional_designation,professional_qualification').eq('hospital_id',h).eq('kind','lab').in('record_ref',ids).then(check).catch(()=>[])]);for(const a of authors)labAuthors.set(a.lab_order_id,a);for(const a of verifiers)labVerifiers.set(a.record_ref,a);}if(!isCurrent())return;
 const catalog=await labCatalog(root,h,c,{admin:has('hospital_admin'),isCurrent,reload,confirm:confirmAction});if(!isCurrent())return;
 if(has('doctor')){let picker;form(p,'Order laboratory test',[pfield],'Create order',v=>{const t=picker.get();return insert('lab_orders',{patient_id:v.p,ordered_by:uid,test_name:t.name,test_category:t.category});},undefined,(_controls,f)=>{picker=labPicker(f,catalog,'Ordered test');});}
 if(has('lab_technician')){let picker;form(p,'Record specimen and laboratory result',[['order','Open test order','select',d.lab_orders.filter(x=>x.status==='ordered').map(x=>[x.id,pname(x.patient_id)+' · '+x.test_name])],['specimen','Specimen reference','text'],['kind','Specimen type','text',null,true],['result','Actual laboratory result','textarea'],['unit','Result units (as reported)','text',null,true],['range','Laboratory reference range (as reported)','text',null,true],['remark','Lab remarks','textarea',null,true]],'Save laboratory result',v=>{const t=picker.get();return rpc('kpm_lab_result_details',{i:v.order,specimen:v.specimen,result:v.result,performed_name:t.name,performed_category:t.category,specimen_kind:v.kind||null,unit_value:v.unit||null,range_value:v.range||null,remarks:v.remark||null});},'Record these actual results against the existing clinician order?',(controls,f)=>{picker=labPicker(f,catalog,'Actual performed test');labPanel(controls,f);const match=()=>{const x=d.lab_orders.find(l=>l.id===controls.order.value);if(x)picker.set(x.test_category,x.test_name);};controls.order.addEventListener('change',match);});}

 if(has('doctor','lab_technician')){
 const methods=reportOptions(p);
 form(methods,'Upload laboratory report (PDF)',[['order','Test order with recorded result','select',d.lab_orders.filter(x=>['result_entered','verified'].includes(x.status)).map(x=>[x.id,pname(x.patient_id)+' · '+x.test_name])],...reportFields],'Save private lab report',v=>{const x=d.lab_orders.find(l=>l.id===v.order);if(!x)throw Error('Choose a test order');return uploadReport({patient_id:x.patient_id,title:v.title,file:v.file,report_date:v.report_date,report_category:'laboratory',lab_order_id:x.id});});
 form(methods,'Generate PDF from recorded result',[['order','Test order with recorded result','select',d.lab_orders.filter(x=>['result_entered','verified'].includes(x.status)).map(x=>[x.id,pname(x.patient_id)+' · '+x.test_name])],...reportFields.slice(0,2)],'Generate private lab PDF',async v=>{
 const x=d.lab_orders.find(l=>l.id===v.order&&['result_entered','verified'].includes(l.status));
 if(!x||!String(x.result_text??'').trim())throw Error('Choose an order with a recorded result');
 const file=createReportPdf({...await reportMetadata(v,x.patient_id,'laboratory',x),sections:[['Ordered test',(x.test_category||'General')+' · '+x.test_name],['Performed test',x.performed_test_name||x.test_name],['Specimen reference',x.specimen_ref],['Specimen type',x.specimen_type],['Result recorded (IST)',x.result_at?date(x.result_at):''],['Actual recorded result',x.result_text],['Reported units',x.result_unit],['Reference range',x.reference_range],['Laboratory remarks',x.result_remarks]]});
 return uploadReport({patient_id:x.patient_id,title:v.title,file,report_date:v.report_date,report_category:'laboratory',lab_order_id:x.id});
 },'Generate a private PDF using the selected order’s actual recorded results?',controls=>{
  controls.report_date.value=istDate();
  let previous='';
  controls.order.addEventListener('change',()=>{
   const order=d.lab_orders.find(x=>x.id===controls.order.value);
   if(!controls.title.value||controls.title.value===previous)controls.title.value=(order?.performed_test_name||order?.test_name||'').slice(0,150);
   previous=(order?.performed_test_name||order?.test_name||'').slice(0,150);
  });
 });
 }

 table(p,['Patient','Ordering clinician','Verifying clinician','Ordered category / test','Performed test','Specimen','Result','Units','Reference range','Remarks','Status','Action'],d.lab_orders.map(x=>{const actions=el('div');if(has('doctor')&&x.status==='result_entered'&&(!x.result_by||x.result_by===uid))actions.append(el('p','Independent doctor required','muted'));else if(has('doctor')&&x.status==='result_entered')actions.append(btn('Verify',()=>signAction('lab_verify',{id:x.id}),'Independently verify the actual performed test and result against the clinician order, attaching your configured visual mark if present as a separate attestation?'));if(has('doctor')&&x.ordered_by===uid)actions.append(correctionControls('lab_orders',x,{amend:x.status==='ordered',cancel:x.status==='ordered',history:true,amendLabel:'Correct ordered test',cancelLabel:'Cancel unperformed order'}));const author=labAuthors.get(x.id),verifier=labVerifiers.get(x.id);return [pname(x.patient_id),author?.doctor_id===x.ordered_by?clinicianDisplayName(author.display_name,author):'Not captured on this record',verifier?.doctor_id===x.verified_by?clinicianDisplayName(verifier.signer_name,verifier):'—',(x.test_category||'General')+' · '+x.test_name,x.performed_test_name||'—',x.specimen_ref,x.result_text,x.result_unit,x.reference_range,x.result_remarks,x.status,actions];}));
 table(p,['Patient','Test report','Status','PDF','Release','Correction'],d.reports.filter(x=>x.lab_order_id).map(x=>[pname(x.patient_id),x.title,reportState(x),downloadReport(x),releaseReport(x),reportCorrections(x)]));}

 if(id==='reports'){const courseOnly=workflow.courseOnly===true,physio=workflow.workspaceKey==='physiotherapy';const p=panel(courseOnly?'Treatment courses':'Medical reports',courseOnly?'Patient > Active course > Add session. Record only completed, actual treatment sessions.':physio?'Review private drafts and released clinical reports. Manage saved treatment courses in the dedicated Treatment courses workspace.':'Use saved physiotherapy treatment courses for continuing care. Choose another document format or one-off report under Write medical report. You can also upload an existing PDF. Consultation and laboratory attachments are linked in their source module. Released reports become visible only to the authorized linked patient.');
 const reportAuthors=new Map();for(let i=0;i<d.reports.length;i+=50){const ids=d.reports.slice(i,i+50).map(x=>x.id),rows=await c.from('report_professional_signers').select('report_id,doctor_id,display_name,professional_designation,professional_qualification').eq('hospital_id',h).in('report_id',ids).then(check).catch(()=>[]);for(const row of rows)reportAuthors.set(row.report_id,row);}if(!isCurrent())return;


 if(has('doctor')){
 const generateCourseReport=async(snapshot,patient,preview=false)=>{
  const layout=courseReportLayout(snapshot,patient);if(!isCurrent())throw Error('Course workspace changed');
  const meta=await reportMetadata({title:'Physiotherapy course report',layout:'physio',report_date:layout.reportDate},patient.id,'general');if(!isCurrent())throw Error('Course workspace changed');
  const candidate=preview?null:crypto.randomUUID();let file=createReportPdf({...meta,...layout,reportId:candidate,preview});
  if(preview)return file;
  if(!isCurrent())throw Error('Course workspace changed');
  const result=await rpc('kpm_physio_course_workflow',{op:'create_report',payload:{course_id:snapshot.course.id,report_id:candidate,expected_fingerprint:snapshot.fingerprint,confirmed:true}});
  if(!isCurrent())throw Error('Course workspace changed');
  const expected=h+'/'+patient.id+'/'+result?.report_id+'.pdf';
  if(!result?.report_id||result.object_path!==expected)throw Error('Saved private report reference could not be confirmed.');
  const storage=c.storage.from('kpm-medical-reports');
  if(result.already_saved){
   if(result.released||result.cancelled){notifyClinic('A released or cancelled report already exists for this exact saved course snapshot; it was not changed.');return {existingFinal:true};}
   const existing=await storage.download(expected).catch(()=>null);if(!isCurrent())throw Error('Course workspace changed');
   if(existing?.data&&!existing.error){notifyClinic('This exact course snapshot already has a private PDF; no duplicate report was created.');}
   else{file=createReportPdf({...meta,...layout,reportId:result.report_id,preview:false});try{check(await storage.upload(expected,file,{contentType:'application/pdf',upsert:false}));}catch{throw Error('The existing private report was not overwritten. Check Medical reports before retrying.');}}
  }else{try{check(await storage.upload(expected,file,{contentType:'application/pdf',upsert:false}));}catch{throw Error('Private course report reserved; PDF upload failed. Generate again from this exact saved course to retry the same report reference, not a new record.');}}
  if(!isCurrent())return;
  const rows=await c.from('reports').select('*').eq('hospital_id',h).eq('id',result.report_id).limit(1).then(check).catch(()=>[]);
  if(isCurrent()&&rows.length){d.reports=[...d.reports.filter(x=>x.id!==rows[0].id),rows[0]];if(!courseOnly)draw();}
  notifyClinic('Private course PDF saved. Explicit release and electronic attestation remain separate.');return {saved:true,already_saved:!!result.already_saved};
 };
 const ownCourseClinician=(courseOnly||!physio)?await c.from('staff_profiles').select('user_id,display_name').eq('hospital_id',h).eq('role','doctor').eq('user_id',uid).limit(1).then(check).catch(()=>[]):[];if(!isCurrent())return;
 const ownCourseName=ownCourseClinician.find(x=>x.user_id===uid)?.display_name;
 if(courseOnly||!physio)void mountPhysioCourseWorkspace(p,{patients,verifiedClinicianName:ownCourseName?dname(uid,ownCourseName):'',today:istDate,api:(op,payload)=>rpc('kpm_physio_course_workflow',{op,payload}),loadCatalog:()=>rpc('kpm_physio_treatment_catalog',{op:'list',payload:{}}),saveTreatment:name=>rpc('kpm_physio_treatment_catalog',{op:'add',payload:{name,confirmed:true}}),isCurrent,confirm:confirmAction,generateReport:generateCourseReport,demo:!!workflow.demo,previewActions:get=>{const actions=pdfActions(get,'physiotherapy-course-preview.pdf',false,false);const buttons=actions.querySelectorAll('button');if(buttons[0])buttons[0].textContent='Preview saved course PDF';if(buttons[1])buttons[1].remove();return actions;}});
 if(courseOnly){const review=el('button','Open Medical reports to review and release a saved private PDF','secondary');review.type='button';review.onclick=()=>workflow.navigate?.('reports');p.append(review,el('p','Course history is retained. Report review and release remain in Medical reports.','muted'));status.textContent='Treatment course workspace ready.';return;}
 if(physio&&workflow.canNavigate?.('treatment-courses')){const go=el('button','Open Treatment courses','secondary');go.type='button';go.onclick=()=>workflow.navigate?.('treatment-courses');p.append(go);}
 const signature=el('details',undefined,'panel'),signatureSummary=el('summary','My clinical e-signature settings');signature.append(signatureSummary);p.append(signature);signature.append(el('p','Your own visual mark is captured only when you explicitly release a report. The original private PDF remains unchanged; the released report carries its separate bound electronic attestation.','muted'));if(workflow.demo){const open=el('button','Open fictional signature settings','secondary');open.type='button';open.onclick=()=>workflow.openSignatureSettings?.();signature.append(open);}else{let mounted=false;signature.addEventListener('toggle',()=>{if(!signature.open||mounted||!isCurrent())return;mounted=true;void renderDoctorSignatureSettings(signature,[{id:h,name:workflow.hospitalName||'Current hospital',role:'doctor',hospital_active:true,membership_active:true,approved:true}],c,isCurrent,confirmAction);});}
 const methods=reportOptions(p),categories=['category','Report type','select',Object.entries(categoryNames).filter(([k])=>!['consultation','laboratory'].includes(k))];
 form(methods,'Upload medical report (PDF)',[pfield,categories,...reportFields],'Save private report',v=>uploadReport({patient_id:v.p,title:v.title,file:v.file,report_date:v.report_date,report_category:v.category}));
 let readLayout;methods.classList.add('kpm-report-layouts');
 const draftPdf=async(v,preview=false)=>{
  const layout=readLayout(v);
  const meta=await reportMetadata({...v,layout:layout.layout},v.p,v.category);
  if(!isCurrent())throw Error('Report workspace changed');
  return createReportPdf({...meta,...layout,reportId:v.report_id||null,preview});
 };
 form(methods,'Write medical report',[pfield,categories,...reportFields.slice(0,2),['findings','Report findings / clinical observations','textarea'],['impression','Impression / conclusion (optional)','textarea',null,true]],'Generate private report PDF',async v=>{
 const report_id=crypto.randomUUID(),file=await draftPdf({...v,report_id});
 return uploadReport({patient_id:v.p,title:v.title,file,report_date:v.report_date,report_category:v.category,report_id});
 },'Check the selected patient and report details. Save this PDF as a private draft?',(controls,f)=>{
  readLayout=reportLayouts(controls,f,{today:istDate,loadCatalog:()=>rpc('kpm_physio_treatment_catalog',{op:'list',payload:{}}),saveTreatment:name=>rpc('kpm_physio_treatment_catalog',{op:'add',payload:{name,confirmed:true}}),isCurrent,confirm:confirmAction,patient:()=>patientFor(controls.p.value),reportDate:()=>controls.report_date.value,demo:!!workflow.demo});f.classList.add('kpm-writer');
  const preview=pdfActions(async()=>{
   if(!f.reportValidity())throw Error('Complete required fields to preview.');
   return draftPdf(Object.fromEntries(Object.entries(controls).map(([k,x])=>[k,x.value.trim()])),true);
  },'unreleased-draft.pdf',false,false);
  preview.querySelector('button').textContent='Preview draft PDF';
  preview.querySelectorAll('button')[1].remove();
  f.append(preview);
 });
 }

 if(has('doctor','lab_technician'))form(p,'Retry failed PDF upload',[['report','Your private draft','select',d.reports.filter(x=>!x.released&&!x.cancelled_at&&x.uploaded_by===uid&&!x.encounter_id&&x.report_category!=='consultation').map(x=>[x.id,x.title+' · '+pname(x.patient_id)])],['file','PDF file (max 5 MB)','file']],'Retry PDF upload',async v=>{const x=d.reports.find(r=>r.id===v.report&&!r.released&&!r.cancelled_at&&r.uploaded_by===uid&&!r.encounter_id&&r.report_category!=='consultation');if(!x||v.file?.type!=='application/pdf'||v.file.size>5242880||await v.file.slice(0,5).text()!=='%PDF-')throw Error('Choose your unreleased draft and valid PDF');check(await c.storage.from('kpm-medical-reports').upload(x.object_path,v.file,{contentType:'application/pdf',upsert:false}));});
 const filter=el('select'),q=el('input'),state=el('select'),list=el('div');if(designed){p.classList.add('design-report-workbench');list.classList.add('design-report-list');}filter.setAttribute('aria-label','Filter report category');for(const [k,v] of [['','All report categories'],...Object.entries(categoryNames)]){const o=el('option',v);o.value=k;filter.append(o);}q.placeholder='Search patient, report title or MRN';q.setAttribute('aria-label','Search medical reports');state.setAttribute('aria-label','Filter release status');for(const [k,v] of [['','All states'],['draft','Draft'],['released','Released'],['cancelled','Cancelled'],...(showPhysioConsultations?[['recorded','Recorded consultation']]:[])]){const o=el('option',v);o.value=k;state.append(o);}const toolbar=el('div');toolbar.style.display='grid';toolbar.style.gridTemplateColumns='repeat(auto-fit,minmax(min(100%,180px),1fr))';toolbar.style.gap='12px';toolbar.style.alignItems='end';for(const [control,labelText] of [[q,'Search reports'],[filter,'Report category'],[state,'Release status']]){const field=el('div');control.id='report-filter-'+(++fi);control.style.width='100%';const label=el('label',labelText);label.htmlFor=control.id;field.append(label,control);toolbar.append(field);}
 const recordedConsultations=showPhysioConsultations?(d.encounters||[]).filter(x=>x.hospital_id===h&&patients.some(p=>p.id===x.patient_id)&&x.id&&x.clinician_id&&String(x.clinical_note||'').trim()).map(x=>({...x,id:'encounter:'+x.id,encounter_id:x.id,report_category:'consultation',title:'Consultation notes',report_date:consultationVisitDate(x.occurred_at),recorded_consultation:true,uploaded_by:x.clinician_id})):[];const reportRecords=()=>[...recordedConsultations,...d.reports];
 const reportStatus=x=>x.recorded_consultation?'Recorded · internal':reportState(x);
 const reportDetail=el('section',undefined,'design-report-detail');let activeReport=recordedConsultations.find(x=>x.encounter_id===workflow.context?.encounterId&&x.patient_id===workflow.context?.patientId)?.id||'', previewTask=null,previewRender=null,previewSeq=0,observer=null;
 const cleanupPreview=()=>{previewSeq++;previewRender?.cancel();previewRender=null;if(previewTask)void previewTask.destroy().catch(()=>{});previewTask=null;observer?.disconnect();observer=null;};
 function showReport(x){cleanupPreview();reportDetail.replaceChildren();if(!x){reportDetail.append(el('h3','PDF preview'),el('p','Select an authorized report from the list.','muted'));return;}const title=el('div',undefined,'design-report-detail-title');title.append(el('h3',x.title),el('p',pname(x.patient_id)+' · '+(x.report_date||date(x.created_at))+' · '+reportStatus(x),'muted'));const author=reportAuthors.get(x.id);title.append(el('p',x.recorded_consultation?'Recorded clinical note · Original treating clinician verified when opening PDF':(categoryNames[x.report_category]||'General')+' · '+(author?.doctor_id===x.uploaded_by?clinicianDisplayName(author.display_name,author):'Recorded clinician not captured')+' · '+(x.encounter_id?'Consultation':x.lab_order_id?'Lab order':'Standalone'),'muted'));reportDetail.append(title);const actions=el('div',undefined,'design-report-detail-actions');const original=x.recorded_consultation?{...x,id:x.encounter_id}:null,own=original&&has('doctor')&&original.clinician_id===uid;const downloads=original?consultationPdfActions(original):downloadReport(x),release=original?'':releaseReport(x),edit=original?(own?correctionControls('encounters',original,{amend:true,history:true,amendLabel:'Amend recorded consultation'}):''):reportCorrections(x);for(const n of [downloads,release,edit])if(n instanceof Node)actions.append(n);else if(n&&n!=='—')actions.append(el('span',n,'muted'));if(original){const onward=el('div',undefined,'design-consult-report-next');onward.append(el('p','Recorded consultation. The patient cannot see it until the original treating doctor explicitly releases it.','muted'));if(workflow.context?.visitCompletionFailed===true&&original.id===workflow.context?.encounterId&&original.patient_id===workflow.context?.patientId)onward.append(el('p','The consultation is signed and saved, but appointment completion was not confirmed. Do not sign again. Complete the recorded visit separately.','notice'));if(own&&workflow.canNavigate?.('prescriptions')){const prescriptions=el('button','Review linked prescriptions','secondary');prescriptions.type='button';prescriptions.onclick=()=>{if(isCurrent())workflow.navigate?.('prescriptions',{encounterId:original.id});};onward.append(prescriptions);}if(own&&workflow.canNavigate?.('followups')){const follow=el('button','Next: Follow-up','secondary');follow.type='button';follow.onclick=()=>{if(isCurrent())workflow.navigate?.('followups',{patientId:original.patient_id,encounterId:original.id});};onward.append(follow);}if(workflow.canNavigate?.('billing')){const bill=el('button','Next: Billing','primary');bill.type='button';bill.onclick=()=>{if(isCurrent())workflow.navigate?.('billing',{patientId:original.patient_id,encounterId:original.id});};onward.append(bill);}else onward.append(el('p','Billing is handled by authorized clinic billing staff.','muted'));if(original.appointment_id&&workflow.canNavigate?.('appointments')&&(has('hospital_admin')||own)){void c.from('appointments').select('id,hospital_id,patient_id,doctor_id,status').eq('hospital_id',h).eq('id',original.appointment_id).eq('patient_id',original.patient_id).limit(1).then(check).then(rows=>{if(!isCurrent()||!onward.isConnected||!rows.some(a=>a.id===original.appointment_id&&a.hospital_id===h&&a.patient_id===original.patient_id&&a.doctor_id===original.clinician_id&&a.status==='scheduled'))return;const complete=btn('Complete recorded visit',()=>rpc('kpm_complete_consultation_visit',{a:original.appointment_id}),'Complete this recorded consultation visit? Billing remains separate.');onward.append(complete);}).catch(()=>{});}reportDetail.append(onward);}reportDetail.append(actions);const area=el('section',undefined,'design-report-preview'),feedback=el('p','Select Preview PDF to open the authorized document here.','muted'),b=el('button','Preview PDF','secondary');b.type='button';area.append(feedback);
  if(x.recorded_consultation||x.released||has('doctor','lab_technician')){area.append(b);b.onclick=async()=>{
   cleanupPreview();const seq=previewSeq;
   const current=()=>isCurrent()&&activeReport===x.id&&seq===previewSeq&&reportDetail.isConnected;
   if(!current())return;area.querySelector('.design-pdf-canvas-view')?.remove();b.disabled=true;feedback.textContent='Loading private PDF…';
   try{
    const file=x.recorded_consultation?(await savedConsultationPdf(x.encounter_id)).file:check(await c.storage.from('kpm-medical-reports').download(x.object_path));
    if(!current())return;if(!file||file.size>5242880||await file.slice(0,5).text()!=='%PDF-')throw Error('Valid private PDF unavailable');
    const pdfjs=await import('./vendor/pdf.min.mjs');if(!current())return;
    pdfjs.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdf.worker.min.mjs',import.meta.url).href;
    const bytes=new Uint8Array(await file.arrayBuffer());if(!current())return;
    previewTask=pdfjs.getDocument({data:bytes,isEvalSupported:false,enableXfa:false,useWasm:false,disableFontFace:true,useSystemFonts:true,stopAtErrors:true});
    const doc=await previewTask.promise;if(!current())return;
    const view=el('div',undefined,'design-pdf-canvas-view'),toolbar=el('div',undefined,'design-pdf-controls'),prev=el('button','Previous page','secondary'),next=el('button','Next page','secondary'),count=el('span'),canvas=el('canvas');
    prev.type=next.type='button';canvas.setAttribute('aria-label','Authorized report PDF page');toolbar.append(prev,count,next);view.append(toolbar,canvas);area.append(view);
    let pageNo=1,rendering=false;
    const drawPage=async()=>{if(!current()||rendering)return;rendering=true;prev.disabled=next.disabled=true;try{
     const pg=await doc.getPage(pageNo);if(!current())return;
     const original=pg.getViewport({scale:1}),scale=Math.min(2,1400/Math.max(original.width,original.height)),viewport=pg.getViewport({scale});
     if(!Number.isFinite(viewport.width+viewport.height)||viewport.width<1||viewport.height<1)throw Error('Invalid PDF page size');
     canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
     previewRender=pg.render({canvas,canvasContext:canvas.getContext('2d'),viewport});await previewRender.promise;
     if(!current())return;canvas.dataset.rendered='true';count.textContent='Page '+pageNo+' of '+doc.numPages;
     feedback.textContent='Private PDF preview · View or download the original document above.';
    }catch(e){if(current()){canvas.removeAttribute('data-rendered');feedback.textContent='Unable to render this page. Use View PDF or Download PDF.';}}finally{rendering=false;if(current()){prev.disabled=pageNo<=1;next.disabled=pageNo>=doc.numPages;}}};
    prev.onclick=()=>{if(pageNo>1&&!rendering){pageNo--;void drawPage();}};next.onclick=()=>{if(pageNo<doc.numPages&&!rendering){pageNo++;void drawPage();}};
    observer=new MutationObserver(()=>{if(!current())cleanupPreview();});observer.observe(root,{childList:true,subtree:true});await drawPage();
   }catch(e){if(current())feedback.textContent='Unable to preview PDF here. Use the existing View PDF action.';}finally{if(current())b.disabled=false;}
  };}else feedback.textContent='This report is private and preview access is restricted.';reportDetail.append(area);if(x.recorded_consultation&&x.encounter_id===workflow.context?.encounterId&&x.patient_id===workflow.context?.patientId)b.click();
 }
 if(designed){const work=el('div',undefined,'design-report-preview-workbench');work.append(list,reportDetail);p.append(el('h3','Report registry'),toolbar,work);}
 else p.append(el('h3','Report registry'),toolbar,list);
 function draw(){const query=q.value.trim().toLowerCase();const rows=reportRecords().filter(x=>(!filter.value||(x.report_category||'general')===filter.value)&&(!state.value||(x.recorded_consultation?'recorded':x.cancelled_at?'cancelled':x.released?'released':'draft')===state.value)&&(!query||(x.title+' '+pname(x.patient_id)+' '+(patientFor(x.patient_id).mrn||'')).toLowerCase().includes(query)));list.replaceChildren();if(designed){if(!rows.some(x=>x.id===activeReport))activeReport=rows[0]?.id||'';for(const x of rows){const b=el('button',undefined,'design-report-row');b.type='button';b.classList.toggle('active',x.id===activeReport);b.setAttribute('aria-current',x.id===activeReport?'true':'false');b.append(el('strong',x.title),el('small',pname(x.patient_id)+' · '+(x.report_date||date(x.created_at))),el('span',reportStatus(x),'design-record-status'));b.onclick=()=>{if(isCurrent()){activeReport=x.id;draw();}};list.append(b);}if(!rows.length)list.append(el('p','No authorized records found.','muted'));showReport(rows.find(x=>x.id===activeReport));}else table(list,['Patient','Report','Clinician who recorded/uploaded','Category','Date','Linked source','Status','PDF','Release','Correction'],rows.map(x=>[pname(x.patient_id),x.title,reportAuthors.get(x.id)?.doctor_id===x.uploaded_by?clinicianDisplayName(reportAuthors.get(x.id).display_name,reportAuthors.get(x.id)):'Not captured on this record',categoryNames[x.report_category]||'General',x.report_date||date(x.created_at),x.encounter_id?'Consultation':x.lab_order_id?'Lab order':'Standalone',reportState(x),downloadReport(x),releaseReport(x),reportCorrections(x)]));}
 filter.onchange=state.onchange=q.oninput=draw;draw();}
 if(id==='prescriptions'){const p=panel('Prescriptions','Only the original doctor can edit their own draft. Released prescriptions are immutable and are read-only for authorized pharmacy staff, Hospital Admin and the patient.');
 if(has('doctor')){
 p.append(rxHeader(currentPrescriber));
 const catalog=await rpc('kpm_pharmacy_inventory',{op:'catalog',payload:{}}).catch(()=>[]);const suggest=(controls,f)=>{medicineFields(controls);if(!catalog.length)return;const dl=el('datalist');dl.id='medicine-stock-suggestions-'+(++fi);for(const x of catalog){const opt=el('option');opt.value=x.medicine;dl.append(opt);}controls.medicine.setAttribute('list',dl.id);f.append(dl);};
 const rxFields=[['medicine','Medicine (type or select stocked item)','text'],['quantity','Total units prescribed','number'],['instructions','Prescriber instructions (dose, route, frequency)','textarea'],['start','Start date','date',null,true],['end','End date','date',null,true]];
 form(p,'Add prescription',[pfield,...rxFields],'Save private draft',v=>{if(!currentPrescriber)throw Error('Verified prescriber profile unavailable. Contact Hospital Admin.');if(v.start&&v.end&&v.end<v.start)throw Error('End date must follow start date');return insert('prescriptions',{patient_id:v.p,prescriber_id:uid,medicine:v.medicine,quantity_prescribed:Number(v.quantity),instructions:v.instructions,starts_on:v.start||null,ends_on:v.end||null});},undefined,suggest);

 }
 const list=el('div'),focused=workflow.context?.encounterId;let onlyLinked=!!focused;const draw=()=>{list.replaceChildren();const rows=d.prescriptions.filter(x=>!onlyLinked||x.encounter_id===focused);if(has('doctor')){const groups=new Map();for(const x of rows)if(x.encounter_id&&x.prescriber_id===uid&&!x.released&&!x.cancelled_at){if(!groups.has(x.encounter_id))groups.set(x.encounter_id,[]);groups.get(x.encounter_id).push(x);}for(const [encounterId,drafts] of groups){const group=el('div',undefined,'notice');group.append(el('strong',pname(drafts[0].patient_id)+' · '+drafts.length+' linked private prescription draft(s)'),btn('Move prescription to Pharmacy ('+drafts.length+')',()=>signAction('prescription_group',{encounter_id:encounterId,expected:drafts.map(x=>x.id)}),'Confirm you have independently reviewed ALL '+drafts.length+' active draft medicines, instructions and quantities for this consultation, and confirm releasing them with your own configured visual signature mark (if present) to Pharmacy?'));list.append(group);}}table(list,['Prescribing doctor','Patient','Source','Medicine','Quantity','Instructions','Start','End','Status','Action','PDF / print','WhatsApp'],rows.map(x=>{const actions=el('div');if(has('doctor')&&x.prescriber_id===uid){if(!x.released&&!x.cancelled_at)actions.append(btn('Send to Pharmacy',()=>signAction('prescription',{id:x.id}),'Confirm you reviewed the actual medicine, instructions and total quantity as the prescriber. Release this draft with your configured visual signature mark if present to the pharmacy?'));actions.append(correctionControls('prescriptions',x,{amend:!x.released&&!x.cancelled_at,cancel:!x.released&&!x.cancelled_at,history:true,amendLabel:'Edit draft',cancelLabel:'Cancel draft'}));}const identity=signerFor(x),signer=el('div');signer.append(el('strong',clinicianDisplayName(identity?.display_name,identity)));if(identity?.specialty)signer.append(el('p',identity.specialty,'muted'));if(identity?.source==='legacy_profile')signer.append(el('small','Existing profile record'));return [signer,pname(x.patient_id),x.encounter_id?'Linked consultation':'Standalone prescription',x.medicine,x.quantity_prescribed??'Legacy entry',x.instructions,x.starts_on,x.ends_on,x.cancelled_at?'Cancelled':x.released?'Sent to Pharmacy':'Private draft – pending review',actions,rxPdfButton(x,identity,patientFor(x.patient_id)),x.released&&!x.cancelled_at?whatsappButton(x.patient_id,'prescription'):'—'];}));};
 if(focused){const b=el('button','Show all prescriptions','secondary');b.type='button';b.onclick=()=>{onlyLinked=!onlyLinked;b.textContent=onlyLinked?'Show all prescriptions':'Show linked consultation drafts';draw();};p.append(el('p','Review the prescription drafts linked to the selected consultation. Only your own active drafts can be sent to Pharmacy.','notice'),b);}p.append(list);draw();}

 if(id==='pharmacy'){await pharmacyWorkspace(root,h,c,{isCurrent,confirm:confirmAction,reload,prescriptions:d.prescriptions.filter(x=>!d.pharmacy_dispensations.some(y=>y.prescription_id===x.id)),patients,admin:has('hospital_admin'),navigate:workflow.navigate,selectedInvoiceId:workflow.context?.invoiceId});}
 if(id==='followups'){const p=panel('Follow-ups','Care team tasks and scheduled return visits.');if(designed)p.classList.add('design-task-workbench');let composeHost=p;if(designed){composeHost=el('details',undefined,'design-followup-compose');composeHost.append(el('summary','New follow-up'));if(has('doctor','nurse'))p.append(composeHost);}if(physioConsult&&workflow.context?.encounterId&&workflow.context?.patientId&&has('doctor')&&workflow.canNavigate?.('consultation')){
 const wanted=workflow.context,linkedRows=await c.from('encounters').select('id,hospital_id,patient_id,clinician_id,occurred_at,clinical_note').eq('hospital_id',h).eq('id',wanted.encounterId).eq('patient_id',wanted.patientId).limit(1).then(check).catch(()=>[]);if(!isCurrent())return;const linked=(linkedRows||[]).find(x=>x.id===wanted.encounterId&&x.hospital_id===h&&x.patient_id===wanted.patientId&&x.clinician_id===uid&&String(x.clinical_note||'').trim()&&patientFor(x.patient_id).id);
 if(linked){composeHost.open=true;composeHost.append(el('h3','Linked consultation follow-up'),el('p',pname(linked.patient_id)+' · Visit '+date(linked.occurred_at),'muted'));const feedback=el('p','Checking linked follow-up…','notice');feedback.setAttribute('role','status');composeHost.append(feedback);const next=el('button','Next: Billing','primary');next.type='button';next.hidden=true;next.onclick=()=>{if(isCurrent()&&workflow.canNavigate?.('billing'))workflow.navigate?.('billing',{patientId:linked.patient_id,encounterId:linked.id});};composeHost.append(next);
 const show=r=>{feedback.textContent=r?.linked?'Linked task: '+date(r.due_at)+' · '+(r.cancelled?'Cancelled':r.completed?'Complete':'Open')+' · '+(r.instructions||'No instructions'):'No linked follow-up saved yet.';next.hidden=!(r?.linked&&!r.cancelled&&workflow.canNavigate?.('billing'));if(r?.linked&&!r.cancelled&&!workflow.canNavigate?.('billing'))feedback.textContent+=' · Ready for authorized clinic billing staff.';};
 try{const current=await rpc('kpm_consultation_followup',{e:linked.id,op:'get',payload:{}});if(!isCurrent())return;show(current);if(!current?.linked){const formHost=el('div');composeHost.insertBefore(formHost,next);form(formHost,'Schedule linked follow-up',[['due','Due date and time (local)','datetime-local'],['note','Instructions','textarea']],'Save follow-up',async v=>{const due=time(v.due);if(Date.parse(due)<=Date.now()||Date.parse(due)<=Date.parse(linked.occurred_at))throw Error('Choose a future review time after this consultation.');if(!v.note||v.note.length>1000)throw Error('Enter patient-facing instructions of 1–1000 characters.');const r=await rpc('kpm_consultation_followup',{e:linked.id,op:'create',payload:{due_at:due,instructions:v.note,confirmed:true}});if(!isCurrent())return false;show(r);formHost.hidden=true;notifyClinic(r.already_linked?'Existing linked task unchanged.':'Linked follow-up saved.');return false;},'Confirm the patient, due time and instructions. This does not book a visit or release the consultation.',controls=>{controls.note.maxLength=1000;});}}catch{if(isCurrent())feedback.textContent='Linked follow-up could not be checked. Refresh before saving.';}
 }else{composeHost.open=true;composeHost.append(el('p','This consultation context is no longer authorized. Return to Reports to select the correct consultation.','notice'));}
 }else if(has('doctor','nurse'))form(composeHost,'Schedule follow-up',[pfield,['due','Due date and time (local)','datetime-local'],['note','Instructions','textarea',null,true]],'Save follow-up',v=>insert('followups',{patient_id:v.p,due_at:time(v.due),instructions:v.note||null}));
 const followActions=x=>{const actions=el('div'),open=!x.completed&&!x.cancelled_at;if(has('doctor','nurse')){if(open)actions.append(btn('Complete',()=>update('followups',x.id,{completed:true})));actions.append(correctionControls('followups',x,{amend:open,cancel:open,history:true,amendLabel:'Reschedule follow-up',cancelLabel:'Cancel follow-up'}));}return actions;};
 if(!designed)table(p,['Patient','Due (IST)','Instructions','Status','Action','WhatsApp'],d.followups.map(x=>[pname(x.patient_id),date(x.due_at),x.instructions,x.cancelled_at?'Cancelled':x.completed?'Complete':'Open',followActions(x),!x.completed&&!x.cancelled_at?whatsappButton(x.patient_id,'followup'):'—']));
 else {const work=el('div',undefined,'design-followup-workbench'),list=el('section'),toolbar=el('div',undefined,'design-followup-toolbar'),tabs=el('div',undefined,'design-filter-tabs'),find=el('input'),tableHost=el('div'),side=el('aside',undefined,'design-followup-detail');find.type='search';find.placeholder='Search follow-ups';find.setAttribute('aria-label','Search follow-ups');toolbar.append(tabs,find);list.append(toolbar,tableHost);work.append(list,side);p.append(work);const today=istDate();const dueDay=x=>{const dt=new Date(x.due_at);if(!Number.isFinite(dt.getTime()))return '';const t=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(dt).map(p=>[p.type,p.value]));return t.year+'-'+t.month+'-'+t.day;};const statusFor=x=>x.cancelled_at?'Cancelled':x.completed?'Completed':dueDay(x)<today?'Overdue':dueDay(x)===today?'Due today':'Upcoming';const options=[['all','All'],['due','Due / overdue'],['upcoming','Upcoming'],['completed','Completed']];let mode='all',active='';const buttons=new Map();const inMode=(x,key)=>key==='all'||key==='due'&&['Overdue','Due today'].includes(statusFor(x))||key==='upcoming'&&statusFor(x)==='Upcoming'||key==='completed'&&x.completed&&!x.cancelled_at;
  const detail=x=>{side.replaceChildren();if(!x){side.append(el('h3','Follow-up details'),el('p','Select a follow-up to view the recorded instructions.','muted'));return;}side.append(el('h3',pname(x.patient_id)),el('strong','Next planned follow-up'),el('p',date(x.due_at)+' IST'),el('strong','Follow-up note'),el('p',x.instructions||'Not recorded.'),el('p','Status: '+statusFor(x)));if(workflow.canNavigate?.('appointments')&&has('hospital_admin','receptionist')){const b=el('button','Book appointment','primary');b.type='button';b.onclick=()=>{if(isCurrent())workflow.navigate?.('appointments',{patientId:x.patient_id});};side.append(b);}side.append(followActions(x));if(!x.completed&&!x.cancelled_at){const w=whatsappButton(x.patient_id,'followup');if(w instanceof Node)side.append(w);}};
  function draw(){if(!isCurrent())return;for(const [key,b] of buttons){b.classList.toggle('active',mode===key);b.setAttribute('aria-pressed',String(mode===key));}const q=find.value.trim().toLowerCase(),rows=d.followups.filter(x=>inMode(x,mode)&&(!q||(pname(x.patient_id)+' '+(x.instructions||'')).toLowerCase().includes(q))).sort((a,b)=>String(a.due_at).localeCompare(String(b.due_at)));if(!rows.some(x=>x.id===active))active=rows[0]?.id||'';tableHost.replaceChildren();if(rows.length)table(tableHost,['Patient','Next visit','Status','Action'],rows.map(x=>{const b=el('button','View','secondary');b.type='button';b.onclick=()=>{active=x.id;draw();};if(x.id===active)b.classList.add('design-selected-followup');const tag=el('span',statusFor(x),'design-record-status');tag.dataset.status=x.completed?'completed':x.cancelled_at?'cancelled':'scheduled';return [pname(x.patient_id),date(x.due_at),tag,b];}));else tableHost.append(el('p','No authorized follow-ups in this view.','muted'));detail(rows.find(x=>x.id===active));}
  for(const [key,label] of options){const b=el('button',label+' ('+d.followups.filter(x=>inMode(x,key)).length+')','secondary');b.type='button';b.onclick=()=>{mode=key;draw();};buttons.set(key,b);tabs.append(b);}find.oninput=draw;draw();
 }}

 if(id==='billing'){
 const physioFlow=workflow.assignedDesign==='physiotherapy',context=physioFlow?workflow.context||{}:{};
 const focusPatient=patients.find(p=>p.id===context.patientId&&p.hospital_id===h)||null;
 const guardedPatientId=physioFlow&&context.patientId?String(context.patientId):'';
 const encounterId=physioFlow&&context.encounterId?String(context.encounterId):'';
 const pendingHandoff=!!encounterId&&!context.invoiceId;
 function openIssued(invoiceId,row){
  if(!isCurrent())return;const matched=row?patients.find(x=>x.hospital_id===h&&x.mrn===row.mrn):null;
  // The actual invoice ID comes only from a successful issue RPC; no local
  // draft or QR scan records a payment. Navigation preserves hospital scope.
  const patientId=matched?.id||'';
  if(!workflow.navigate?.('billing',{invoiceId,patientId,prepareUpi:true}))reload();
 }
 const closeBilling=()=>{if(isCurrent())workflow.navigate?.('billing',{});};
 if(has('hospital_admin'))await upiSettings(root,h,c,{isCurrent,confirm:confirmAction,reload});
 if(has('hospital_admin','accountant')){if(physioFlow)await physioBillingHandoffCharges(root,h,c,{isCurrent,confirm:confirmAction,reload,canIssue:has('accountant'),physio:workflow.workspaceKey==='physiotherapy',focusPatient,encounterId:pendingHandoff?encounterId:'',onIssued:openIssued});else await billingServiceCharges(root,h,c,{isCurrent,confirm:confirmAction,reload,canIssue:has('accountant'),physio:workflow.workspaceKey==='physiotherapy'});}if(!isCurrent())return;
 if(has('hospital_admin','accountant'))await billingCounter(root,h,c,{isCurrent,confirm:confirmAction,reload,accounts:has('accountant'),selectedInvoiceId:workflow.context?.invoiceId,physioFlow,selectedPatientId:guardedPatientId,prepareUpi:context.prepareUpi===true,onClose:physioFlow?closeBilling:null});if(!isCurrent())return;if(designed){const counter=root.querySelector('.design-billing-workbench')?.closest('.clinic-ops-panel');if(counter){counter.classList.add('design-billing-primary');const firstPanel=root.querySelector(':scope > .panel');if(firstPanel&&firstPanel!==counter)root.insertBefore(counter,firstPanel);const linked=root.querySelector('.design-billing-handoff');if(linked)root.insertBefore(linked,counter);}}
 const p=panel('Billing & payments','Record actual cash or bank-verified UPI transactions only. No external payment is initiated.');const partial=[d.invoices,d.invoice_items,d.payments].some(x=>x.length>=250);const total=i=>d.invoice_items.filter(x=>x.invoice_id===i).reduce((a,x)=>a+x.quantity*Number(x.unit_amount_minor),0),paid=i=>d.payments.filter(x=>x.invoice_id===i&&x.status==='confirmed').reduce((a,x)=>a+Number(x.amount_minor),0);
 if(has('accountant')){
  try{
   const branches=await invoiceBranchChoices(c,h);if(!isCurrent())return;
   let readCharges,manualAttest,submitting=false,issued=false,manualHost=p;
   // Report-less/reference visits remain a separate, explicitly manual bill.
   // Do not offer an unlinked duplicate invoice inside a linked encounter.
   if(physioFlow&&!encounterId&&!context.invoiceId){
    manualHost=el('details',undefined,'design-billing-manual design-billing-extra');manualHost.append(el('summary','Create manual invoice (no report needed)'),el('p','Use only for a separate service or reference-only visit without an existing consultation charge. Verify the actual agreed fee and that this service has not already been billed.','muted'));manualHost.open=!!focusPatient&&!context.invoiceId;
    const counter=root.querySelector('.design-billing-primary');if(counter)counter.after(manualHost);else root.append(manualHost);
   }
   if(!physioFlow||(!encounterId&&!context.invoiceId))form(manualHost,'Issue manual service invoice',[pfield,['category','Service category','select',serviceChoices],['invoice_branch','Invoice branch / address','select',branches.options]],
    'Issue itemized invoice',async v=>{
     if(submitting||issued)return false;if(physioFlow&&!manualAttest?.checked)throw Error('Verify this manual service has not already been charged.');
     const bill={p:v.p,category:v.category,...branches.branch(v.invoice_branch),...readCharges()};
     submitting=true;
     try{const ref=await rpc('kpm_issue_itemized_invoice',bill);if(!ref)throw Error('Check the invoice list before retrying.');issued=true;
      if(physioFlow&&isCurrent()){notifyClinic('Invoice issued. No payment recorded.');if(!workflow.navigate?.('billing',{invoiceId:ref,patientId:bill.p,prepareUpi:true}))reload();return false;}
     }
     finally{submitting=false;}
    },'Confirm the patient, branch, service charges and approved discount before issuing this invoice.',(controls,f)=>{
     controls.invoice_branch.value=branches.defaultValue;
     if(physioFlow){controls.category.value='consultation';if(focusPatient)controls.p.value=focusPatient.id;}
     readCharges=staffCharges(controls,f,money);
     if(physioFlow){manualAttest=staffField(f,'I verified the patient, actual approved charges, and that this manual service has not already been billed','checkbox',{required:true});}
    });
  }catch(e){if(isCurrent())p.append(el('p','Invoice branch options unavailable: '+e.message,'notice'));}
 }
 if(partial)p.append(el('p','List limit reached; totals are withheld because records may be incomplete.','notice'));
 table(p,['Invoice','Patient','Service','Total','Paid','Balance','Status'],d.invoices.map(x=>[x.invoice_no,pname(x.patient_id),serviceLabels[x.service_category]||'General',partial?'—':money(total(x.id)),partial?'—':money(paid(x.id)),partial?'—':money(total(x.id)-paid(x.id)),x.status]));table(p,['Method','Amount','Reference','Status'],d.payments.map(x=>[x.method,money(x.amount_minor),x.provider_reference,x.status]));table(p,['Payment date','Invoice','Method','Confirmed amount','Reference'],d.payments.filter(x=>x.status==='confirmed').map(x=>[date(x.recorded_at),d.invoices.find(i=>i.id===x.invoice_id)?.invoice_no||'Invoice',x.method.toUpperCase(),money(x.amount_minor),x.provider_reference]));if(designed){const counter=root.querySelector('.design-billing-primary');if(counter){const extra=el('details',undefined,'design-billing-extra');extra.append(el('summary','Billing settings & other services'));for(const node of [...root.querySelectorAll(':scope > .panel')])if(node!==counter&&!node.classList.contains('design-billing-handoff'))extra.append(node);if(extra.children.length>1)root.append(extra);}}}
 if(id==='notifications'){const p=panel('In-app notifications','Refresh for authorized reminders. WhatsApp notices are optional, staff-reviewed and manually sent. No paid API or background delivery.');table(p,['Reminder','Due','Status'],[...d.appointments.filter(x=>x.status==='scheduled').map(x=>['Appointment',date(x.scheduled_at),'Scheduled']),...d.followups.filter(x=>!x.completed&&!x.cancelled_at).map(x=>['Follow-up',date(x.due_at),'Open']),...d.prescriptions.filter(x=>!x.released&&!x.cancelled_at&&x.prescriber_id===uid).map(x=>['Prescription draft',x.starts_on,'Pending release']),...d.notifications.map(x=>[x.kind,date(x.due_at),x.delivered_at?'Delivered':'Pending'])]);const w=panel('WhatsApp notices','Only appointment, released prescription and open follow-up notices. Verify patient consent and phone before opening WhatsApp. No medical details are included.');table(w,['Patient','Notice','Due','Action'],[...d.appointments.filter(x=>x.status==='scheduled').map(x=>[pname(x.patient_id),'Appointment',date(x.scheduled_at),whatsappButton(x.patient_id,'appointment')]),...d.prescriptions.filter(x=>x.released).map(x=>[pname(x.patient_id),'Prescription available','—',whatsappButton(x.patient_id,'prescription')]),...d.followups.filter(x=>!x.completed&&!x.cancelled_at).map(x=>[pname(x.patient_id),'Follow-up',date(x.due_at),whatsappButton(x.patient_id,'followup')])]);}
 if(id==='patient-app'){const p=panel('Patient app','Patient accounts are separate from administrator access. Patients must verify their identity before seeing their own records.');p.append(el('p','Patients will see their own appointments, released reports, medicines, invoices and reminders.'));}
 {const refresh=btn('Refresh records',async()=>{});if(designed)refresh.classList.add('design-refresh');root.prepend(refresh);}status.textContent='Authorized records loaded. Up to 250 per table; not a complete export.';
 }catch{if(isCurrent())status.textContent='Unable to load authorized records. Check your access and connection.';}
}


// A4 staff forms. All nodes live in the current authorized workspace only.
function staffField(box,label,type='text',options={}){
 const wrap=el('label',label,'kpm-form-field');
 const control=el(type==='textarea'||type==='select'?type:'input');
 if(control.tagName==='INPUT')control.type=type;
 if(type==='text')control.maxLength=150;
 control.setAttribute('aria-label',label);Object.assign(control,options);wrap.append(control);box.append(wrap);return control;
}
function staffGroup(parent,heading){
 const fieldset=el('fieldset',undefined,'kpm-staff-group');
 fieldset.append(el('legend',heading));parent.append(fieldset);return fieldset;
}
function staffRows(parent,name,fields,max=20,initial=1){
 const list=el('div'),add=el('button','+ Add '+name,'secondary'),rows=[];
 parent.append(list,add);add.type='button';
 const sync=()=>{add.disabled=rows.length>=max;rows.forEach((r,i)=>{r.label.textContent=name[0].toUpperCase()+name.slice(1)+' '+(i+1);r.remove.disabled=rows.length<=initial;});};
 function append(){
  if(rows.length>=max)return;
  const card=el('div',undefined,'kpm-staff-row'),top=el('div',undefined,'kpm-form-bar'),label=el('strong'),remove=el('button','Remove','secondary');
  remove.type='button';top.append(label,remove);card.append(top);
  const controls={};for(const [key,title,type='text',options={}] of fields)controls[key]=staffField(card,title,type,options);
  const row={label,remove,controls};rows.push(row);list.append(card);
  remove.onclick=()=>{const i=rows.indexOf(row);if(i<0||rows.length<=initial)return;rows.splice(i,1);card.remove();sync();parent.dispatchEvent(new Event('input',{bubbles:true}));};
  sync();return Object.values(controls)[0];
 }
 add.onclick=()=>{append()?.focus();parent.dispatchEvent(new Event('input',{bubbles:true}));};
 for(let i=0;i<initial;i++)append();
 return ()=>rows.map(r=>Object.fromEntries(Object.entries(r.controls).map(([k,e])=>[k,e.value.trim()])));
}
function medicineFields(controls){
 const anchor=controls.instructions,box=el('div',undefined,'kpm-staff-row');
 const label=anchor.previousElementSibling;
 label.textContent='Directions / route and other instructions';box.setAttribute('aria-label','Optional structured prescription details');
 label.before(box);
 box.append(el('small','Fill all three fields together or write the complete order in Directions.','muted'));const dose=staffField(box,'Dose'),frequency=staffField(box,'Frequency'),duration=staffField(box,'Duration');
 // A readable, lossless representation for legacy pharmacy and patient views.
 // Free-text-only prescriptions are kept verbatim.
 anchor.composeOrder=()=>{
  const vals=[dose,frequency,duration].map(x=>x.value.trim());
  if(!vals.some(Boolean))return anchor.value.trim();
  if(!vals.every(Boolean))throw Error('Enter dose, frequency and duration together, or leave all three blank and use the full directions field.');
  const value='Dose: '+vals[0]+'\nFrequency: '+vals[1]+'\nDuration: '+vals[2]+'\nDirections: '+anchor.value.trim();
  if(!anchor.value.trim()||value.length>5000)throw Error('Check the directions and keep the complete order under 5,000 characters.');
  return value;
 };
}
function appendClinicalValue(base,extra){
 const text=[base,extra].filter(Boolean).join('\n');
 if(text.length>5000)throw Error('Shorten the entry to 5,000 characters including the added fields.');
 return text;
}
// New structured entry fields compose into the existing clinical narrative before
// the existing explicit clinician signature action. No new encounter columns:
// historical attestation fingerprints include the full stored encounter row.
function optionalConsultationNarrative({note='',exam='',allergyStatus='',allergyDetails='',history='',vitals=[]},now=Date.now()){
 const allergies=String(allergyDetails??'').trim(),historyValue=String(history??'').trim();
 const labels={unknown:'Unknown / not established',none:'No known allergies (explicitly recorded by clinician)',documented:'Documented by clinician'};
 if(!['','unknown','none','documented'].includes(allergyStatus))throw Error('Choose a valid allergy review status.');
 if(allergies.length>1000||historyValue.length>2000)throw Error('Keep allergy details within 1,000 characters and history within 2,000.');
 if(allergyStatus==='documented'&&!allergies)throw Error('Enter the actual documented allergy information.');
 if((!allergyStatus||allergyStatus==='none')&&allergies)throw Error('Choose an appropriate allergy status for the entered details; leave details blank when explicitly recording no known allergies.');
 if(!Array.isArray(vitals)||vitals.length>10)throw Error('Record up to ten observed vital entries.');
 const observations=vitals.map(r=>{
  const [name,value,unit,at]=['name','value','unit','at'].map(k=>String(r?.[k]??'').trim());
  if(!name||!value||!unit||!at)throw Error('Complete the actual observation name, measured value, units and observed time for every row, or remove the unused row.');
  if(name.length>100||value.length>80||unit.length>40||[name,value,unit].some(x=>/[|\x00-\x1f\x7f]/.test(x)))throw Error('Use concise recorded observations and units without separators or control characters.');
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at))throw Error('Choose the actual observation date and time.');
  const instant=new Date(at);
  if(!Number.isFinite(instant.getTime())||instant.getTime()>now)throw Error('Observation time must be a valid recorded time, not a future time.');
  const local=new Date(instant.getTime()-instant.getTimezoneOffset()*60000).toISOString().slice(0,16);
  if(local!==at)throw Error('Choose a valid local observation time.');
  return name+' | '+value+' | '+unit+' | '+instant.toISOString();
 });
 const noteExtras=[allergyStatus?'Allergy review status: '+labels[allergyStatus]:'',allergies?'Allergy review details:\n'+allergies:'',historyValue?'Relevant clinical history (clinician-entered):\n'+historyValue:''].filter(Boolean);
 const noteValue=appendClinicalValue(note,noteExtras.join('\n'));
 const examValue=appendClinicalValue(exam,observations.length?['Observed vitals (clinician-entered; measurement date/time UTC)','Observation | Measured value | Units | Observed time (UTC)',...observations].join('\n'):'');
 return {note:noteValue,exam:examValue};
}
function consultationExtras(controls){
 const fields=el('div',undefined,'kpm-staff-row');controls.at.after(fields);
 const allergyStatus=staffField(fields,'Allergy review status (optional)','select'),allergyDetails=staffField(fields,'Actual allergy information / unknown-status details (optional)','textarea',{maxLength:1000}),history=staffField(fields,'Relevant clinical history (optional)','textarea',{maxLength:2000}),next=staffField(fields,'Planned follow-up','date');
 for(const [value,label] of [['','Not recorded (leave blank)'],['unknown','Unknown / not established'],['none','No known allergies (explicit clinical review)'],['documented','Documented allergy information']]){const opt=el('option',label);opt.value=value;allergyStatus.append(opt);}
 const observations=staffGroup(fields,'Optional observed vitals');
 observations.append(el('p','Enter only actual measured values and units, with the time observed. No normal ranges, diagnosis, interpretation or automatic conversion is provided. Omit unused rows.','muted'));
 const getVitals=staffRows(observations,'observation',[['name','Observation name','text',{maxLength:100}],['value','Measured value','text',{maxLength:80}],['unit','Units (as observed)','text',{maxLength:40}],['at','Observed date and time (local)','datetime-local']],10,0);
 const composed=()=>optionalConsultationNarrative({note:controls.note.value.trim(),exam:controls.exam.value.trim(),allergyStatus:allergyStatus.value,allergyDetails:allergyDetails.value,history:history.value,vitals:getVitals()});
 controls.note.composeOrder=()=>composed().note;
 controls.exam.composeOrder=()=>composed().exam;
 const read=(input,label)=>input.value.trim()?label+': '+input.value.trim():'';
 controls.plan.composeOrder=()=>{
  if(next.value&&next.value<controls.at.value.slice(0,10))throw Error('Follow-up cannot precede the consultation.');
  return appendClinicalValue(controls.plan.value.trim(),read(next,'Planned review'));
 };
 fields.append(el('small','These optional entries become part of this visit’s signed clinical note and examination and will be included if you explicitly release this consultation copy to the patient. Blank does not mean no known allergies. The review date is printed in the care plan; use the separate follow-up task or Appointments when appropriate.','muted'));
}
function labPanel(controls,form){
 const area=staffGroup(form,'Optional panel results');
 area.append(el('p','For a multi-test order, use one row per parameter. Keep the main result as the recorded summary.','muted'));
 const get=staffRows(area,'parameter',[['test','Parameter','text',{required:true}],['value','Result','text',{required:true}],['unit','Unit'],['range','Reference range'],['flag','Flag as reported']],20,0);
 const dates=el('div',undefined,'kpm-staff-row');area.append(dates);
 const collected=staffField(dates,'Collected (local time)','datetime-local'),received=staffField(dates,'Received (local time)','datetime-local'),method=staffField(dates,'Method / analyser');
 controls.result.composeOrder=()=>{
  const lines=get().map(r=>{
   if(!r.test||!r.value||Object.values(r).some(v=>v.includes('|')))throw Error('Enter the parameter and result. Use no vertical bars in panel fields.');
   return [r.test,r.value,r.unit,r.range,r.flag].map(v=>v||'—').join(' | ');
  });
  if(!controls.result.value.trim())throw Error('Enter the actual result or panel summary.');
  return appendClinicalValue(controls.result.value.trim(),lines.length?['Parameter | Result | Unit | Reference range | Flag',...lines].join('\n'):'');
 };
 controls.remark.composeOrder=()=>{
  if(collected.value&&received.value&&received.value<collected.value)throw Error('Specimen receipt cannot precede collection.');
  const extra=[collected.value&&'Collected: '+new Date(collected.value).toISOString(),received.value&&'Received: '+new Date(received.value).toISOString(),method.value.trim()&&'Method: '+method.value.trim()].filter(Boolean);
  return appendClinicalValue(controls.remark.value.trim(),extra.join('\n'));
 };
}
function staffCharges(controls,f,money){
 const box=staffGroup(f,'Itemized charges');
 const lines=staffRows(box,'service',[['description','Service / item','text',{required:true}],['quantity','Quantity','number',{min:1,max:99999,step:1,value:1,required:true}],['rate','Unit rate (₹)','number',{min:0.01,max:1000000,step:0.01,required:true}]],30);
 const discount=staffField(box,'Approved discount (₹)','number',{min:0,max:1000000,step:0.01,value:'0',required:true});
 const total=el('p',undefined,'kpm-live-total');total.setAttribute('aria-live','polite');box.append(total);
 const paise=v=>Math.round(Number(v)*100);
 function read(){
  const items=lines().map(r=>({description:r.description,quantity:Number(r.quantity),unit_minor:paise(r.rate)}));
  const gross=items.reduce((s,x)=>s+x.quantity*x.unit_minor,0),off=paise(discount.value);
  total.textContent='Subtotal '+money(gross)+'   ·   Discount '+money(off)+'   ·   Total '+money(gross-off);
  discount.setCustomValidity(gross>100000000?'The invoice exceeds ₹10,00,000.':gross&&off>=gross?'Discount must be below the subtotal.':'');
  return {lines:items,discount_minor:off};
 }
 box.addEventListener('input',read);read();
 const request_key=crypto.randomUUID();
 return ()=>{const bill=read();if(!f.reportValidity()||bill.lines.some(x=>!x.description||!x.unit_minor))throw Error('Check the line descriptions, rates and discount.');return {...bill,request_key};};
}
function addPatientBanner(form,controls){
 const patient=controls.p;if(!patient||patient.tagName!=='SELECT')return;
 const info=el('div',undefined,'kpm-patient-strip');info.setAttribute('aria-live','polite');
 const update=()=>{info.hidden=!patient.value;info.textContent=patient.value?'Selected patient  ·  '+patient.selectedOptions[0].textContent:'';};
 patient.after(info);patient.addEventListener('change',update);update();
}
function reportLayouts(controls,f,physioOptions){
 const section=staffGroup(f,'Document layout');
 controls.category.previousElementSibling.before(section);
 const layout=staffField(section,'Choose a format','select');
 for(const [key,name] of [['report','Medical report'],['letter','Consultation letter'],['physio','Physiotherapy report (manual one-off)'],['xray','X-ray report']]){
  const opt=el('option',name);opt.value=key;layout.append(opt);
 }
 const extras=el('div');section.append(extras);
 const boxes=new Map(),input=(box,label,options={})=>staffField(box,label,'text',options);
 for(const name of ['report','letter','physio','xray']){const group=el('fieldset',undefined,'kpm-staff-row');boxes.set(name,group);extras.append(group);}
 const report=boxes.get('report'),letter=boxes.get('letter'),therapy=boxes.get('physio'),xray=boxes.get('xray');
 const purpose=input(report,'Reason for report'),history=staffField(report,'Relevant history','textarea',{maxLength:2500});
 const to=input(letter,'Addressee'),subject=input(letter,'Subject'),next=staffField(letter,'Review date','date');
 const physioEditor=mountPhysioReportFields(therapy,physioOptions);
 const study=input(xray,'Examination',{required:true}),view=input(xray,'View / projection'),ref=input(xray,'Study ID'),reason=input(xray,'Reason for study'),tech=input(xray,'Technique / comparison'),image=input(xray,'Image reference');
 const wording={letter:['Letter text','Plan agreed at the visit'],physio:['Progress / clinical response','Treatment process / care plan'],xray:['Findings','Impression'],report:['Findings / observations','Conclusion / follow-up']};
 let previousTitle='';
 function select(){
  const key=layout.value;
  for(const [k,box] of boxes)box.disabled=box.hidden=k!==key;
  const category=controls.category;category.value=key==='xray'?'radiology':key==='letter'?'referral':'general';
  category.disabled=key!=='report';
  if(!controls.title.value||previousTitle===controls.title.value)controls.title.value=layout.selectedOptions[0].textContent;
  previousTitle=layout.selectedOptions[0].textContent;
  controls.findings.previousElementSibling.textContent=wording[key][0];
  controls.impression.previousElementSibling.textContent=wording[key][1]+' (optional)';if(key==='physio')void physioEditor.refreshCatalog();
 }
 layout.addEventListener('change',select);
 controls.report_date.value=istDate();select();
 return v=>{
  const key=layout.value,[first,second]=wording[key];
  if(!v.findings)throw Error('Enter the clinical content before saving.');
  const sections=key==='letter'?[['To',to.value],['Subject',subject.value]]:
   key==='xray'?[['Examination',study.value],['View / projection',view.value],['Study ID',ref.value],['Reason for study',reason.value],['Technique / comparison',tech.value]]:
   key==='physio'?[]:
   [['Reason for report',purpose.value],['Relevant history',history.value]];
  const report=key==='physio'?physioEditor.read():{sessionRows:[],physio:null};
  sections.push([first,v.findings],[second,v.impression]);
  if(key==='letter')sections.push(['Next review',next.value]);
  if(key==='xray')sections.push(['Image reference',image.value]);
  return {layout:key,...report,sections};
 };
}
