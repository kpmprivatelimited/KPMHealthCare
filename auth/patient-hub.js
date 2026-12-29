import {setupAppointmentSlots} from './appointment-slots.js?v=physio-pro2';

// Reuse the exact tenant-neutral startup ECG for blocking page/module loads.
// Unique SVG definition IDs avoid duplicate gradients/patterns in the DOM.
// Updating status.textContent replaces the decoration immediately on success
// or failure; no timers, minimum display duration, or authentication changes.
let ecgStatusSequence=0;
export function markWorkspaceLoading(status){
 if(!status)return;
 const doc=status.ownerDocument,source=doc?.querySelector?.('.kpm-workspace-loading .kpm-ecg');
 status.textContent='Opening your healthcare workspace…';
 status.setAttribute('role','status');status.classList.add('kpm-module-loading');
 if(!source)return;
 const graphic=source.cloneNode(true),prefix='kpm-module-ecg-'+(++ecgStatusSequence)+'-',ids=new Map();
 for(const node of graphic.querySelectorAll('[id]')){const old=node.id,next=prefix+old;ids.set(old,next);node.id=next;}
 for(const node of graphic.querySelectorAll('[stroke],[fill]'))for(const attr of ['stroke','fill']){const value=node.getAttribute(attr),match=/^url\(#([^\)]+)\)$/.exec(value||'');if(match&&ids.has(match[1]))node.setAttribute(attr,'url(#'+ids.get(match[1])+')');}
 status.prepend(graphic);
}

// Shared patient hospital selector and review controls. No record data is inferred from names.
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const action=(label,fn,primary=false)=>{const b=el('button',label,primary?'primary':'secondary');b.type='button';b.addEventListener('click',fn);return b;};
const displayTime=value=>value?new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(value))+' IST':'—';
function field(parent,label,type,opt={}){
 const wrap=el('label',label),input=el(type==='select'?'select':type==='textarea'?'textarea':'input');
 if(!['select','textarea'].includes(type))input.type=type;
 Object.assign(input,opt);wrap.append(input);parent.append(wrap);return input;
}
function options(select,values,placeholder){select.replaceChildren();if(placeholder){const o=el('option',placeholder);o.value='';select.append(o);}for(const [id,label] of values){const o=el('option',label);o.value=id;select.append(o);}}
function statusText(s){return ({pending:'Identity verification pending',linked:'Verified connection',declined:'Returned for correction',not_connected:'Not connected',requested:'Appointment requested',scheduled:'Appointment confirmed',cancelled:'Cancelled',completed:'Completed'})[s]||s||'Not connected';}
const istInput=()=>new Date(Date.now()+5.5*3600000).toISOString().slice(0,16);
const toIST=value=>new Date(value+':00+05:30').toISOString();
export function createPatientHub(root,api,{onSelect,onRecords,confirm}){
 let hospitals=[],current='',seq=0,active=false;
 const refresh=async()=>{const run=++seq;active=true;root.replaceChildren();
  const header=el('div',undefined,'patient-hub-heading');header.append(el('span','PATIENT ACCOUNT','patient-hub-kicker'),el('h2','Choose your hospital'),el('p','One secure account. Select a hospital to view your own appointments and linked health records.'));root.append(header);
  const info=el('p','Loading available hospitals…','muted');info.setAttribute('role','status');markWorkspaceLoading(info);root.append(info);
  try{const list=await api(null,'directory',{});if(run!==seq||!active)return;hospitals=Array.isArray(list)?list:[];if(!hospitals.length){info.textContent='No hospitals are currently available for patient access.';onSelect(null);return;}
   const listBox=el('div',undefined,'patient-hospital-cards');const controls=el('div',undefined,'patient-hub-controls');root.append(listBox,controls);
   const selector=field(controls,'Hospital','select');options(selector,hospitals.map(h=>[h.id,h.name+(h.linked?' · Connected':'')]),'Select a hospital');
   const renderCards=()=>{listBox.replaceChildren();for(const h of hospitals){const b=action(h.name,()=>{selector.value=h.id;void loadHospital(h.id);});b.className='patient-hospital-card'+(current===h.id?' selected':'');b.append(el('span',h.linked?'Connected':statusText(h.connection_status),'patient-hub-status'));b.setAttribute('aria-pressed',String(current===h.id));listBox.append(b);}};
   const body=el('div',undefined,'patient-hub-body');root.append(body);info.textContent='Hospitals currently available for online access.';
   const loadHospital=async(h)=>{const token=++seq;current=h;renderCards();body.replaceChildren();const chosen=hospitals.find(x=>x.id===h);onSelect(chosen||null);if(!chosen)return;
    const notice=el('p','Checking your connection…','muted');notice.setAttribute('role','status');markWorkspaceLoading(notice);body.append(notice);
    const same=()=>active&&seq===token&&current===h;
    try{const data=await api(h,'status',{});if(!same())return;
      const linked=data.linked===true,connection=data.connection?.status||'not_connected';chosen.linked=linked;chosen.connection_status=connection;renderCards();notice.textContent=linked?'Connection verified. Your records are loaded for '+chosen.name+'.':connection==='pending'?'Hospital verification is pending. No medical records are available until the hospital confirms your identity.':connection==='linked'?'This hospital must review your account access. No records are available.':'You are not connected to this hospital. Request identity verification.';
      if(data.booking_enabled!==false&&!linked&&['not_connected','declined'].includes(connection)){
       const card=el('section',undefined,'panel patient-hub-section');card.append(el('h3','Connect to '+chosen.name),el('p','Enter your real contact details. Hospital staff must verify your identity and link the correct patient record; a matching name never grants access.'));
       if(data.connection?.review_note)card.append(el('p','Hospital note: '+data.connection.review_note,'muted'));
       const name=field(card,'Full name','text',{maxLength:120}),phone=field(card,'Contact phone','tel',{maxLength:32});
       const send=action('Request hospital connection',async()=>{if(name.value.trim().length<2||phone.value.trim().length<5){notice.textContent='Enter your full name and contact phone.';return;}if(!await confirm('Send your contact details to '+chosen.name+' for identity verification?')||!same())return;send.disabled=true;try{await api(h,'request_link',{name:name.value,phone:phone.value});if(same()){await loadHospital(h);}}catch(e){if(same()){notice.textContent='Connection request failed: '+e.message;send.disabled=false;}}},true);card.append(send);body.append(card);
      }
      if(data.booking_enabled!==false&&(linked||connection==='pending')){
       const book=el('section',undefined,'panel patient-hub-section');book.dataset.patientBookingForm='true';book.append(el('h3','Request an appointment'),el('p','Choose your preferred doctor and an available time. The hospital will confirm your appointment.'));
       const doctors=await api(h,'doctors',{});if(!same())return;
       const doctor=field(book,'Preferred doctor','select');options(doctor,(doctors||[]).map(d=>[d.id,d.name]),'Select doctor');
       const day=field(book,'Visit date (IST)','date'),time=field(book,'Available time (IST)','select'),slotNotice=el('p',undefined,'muted');slotNotice.setAttribute('role','status');book.append(slotNotice);
       const open=(data.bookings||[]).some(x=>x.status==='requested');
       const refreshSlots=setupAppointmentSlots({doctor,day,time,notice:slotNotice,fetchSlots:(op,payload)=>api(h,op,payload),isCurrent:same});
       const send=action('Request appointment',async()=>{if(!doctor.value||!time.value||time.disabled){notice.textContent='Select a doctor and available appointment time.';return;}if(!await confirm('Send an appointment request to '+chosen.name+'?')||!same())return;send.disabled=true;try{await api(h,'request_booking',{doctor_id:doctor.value,preferred_at:time.value});if(same())await loadHospital(h);}catch(e){if(same()){notice.textContent='Appointment request failed: '+e.message;send.disabled=false;await refreshSlots();}}},true);
       send.disabled=open;if(open){book.append(el('p','You already have an appointment request awaiting the hospital.','muted'));doctor.disabled=day.disabled=true;}book.append(send);body.append(book);
      }
      if(data.booking_enabled===false)body.append(el('p','Online requests are unavailable for this hospital’s current plan. Existing linked records remain accessible. Contact your hospital for appointments.','notice'));
      const history=el('section',undefined,'panel patient-hub-section');history.append(el('h3','Appointment requests'));
      if(!data.bookings?.length)history.append(el('p','No appointment requests for this hospital yet.','muted'));
      for(const b of data.bookings||[]){const item=el('article',undefined,'patient-booking-row');item.append(el('strong',statusText(b.status)),el('p','Requested: '+displayTime(b.preferred_at)),...(b.preferred_doctor?[el('p','Preferred doctor: '+b.preferred_doctor)]:[]),el('p',b.scheduled_at?'Confirmed: '+displayTime(b.scheduled_at):'Awaiting hospital confirmation'));if(b.review_note)item.append(el('p','Hospital note: '+b.review_note));if(b.status==='requested')item.append(action('Cancel request',async()=>{if(!await confirm('Cancel this pending appointment request?')||!same())return;try{await api(h,'cancel_booking',{id:b.id});if(same())await loadHospital(h);}catch(e){if(same())notice.textContent='Cancellation failed: '+e.message;}}));history.append(item);}body.append(history);
      if(linked&&same())await onRecords(chosen,same);
    }catch(e){if(same())notice.textContent='Unable to load hospital status: '+e.message;}
   };
   selector.addEventListener('change',()=>void loadHospital(selector.value));
   controls.append(action('Refresh hospital status',()=>void refresh()));
   if(hospitals.some(x=>x.id===current))selector.value=current;
   // Automatically open the sole available hospital or the previously selected one.
   else if(hospitals.length===1){current=hospitals[0].id;selector.value=current;}else{current='';onSelect(null);}
   renderCards();if(current)await loadHospital(current);
  }catch(e){if(run===seq&&active){info.textContent='Could not load available hospitals: '+e.message;onSelect(null);}}
 };
 return {show:refresh,hide(){active=false;seq++;root.replaceChildren();onSelect(null);}};
}

export async function renderPatientQueue(root,h,api,{isCurrent,confirm,reload,connections=true}){
 const panel=el('section',undefined,'panel patient-hub-section');panel.append(el('h2','Patient portal requests'),el('p','Verify patient identity before linking existing medical records. Staff must confirm appointment requests with an assigned doctor.'));
 const notice=el('p','Loading requests…','muted');notice.setAttribute('role','status');panel.append(notice);root.append(panel);
 try{
  const data=await api(h,'list',{});if(!isCurrent())return;notice.textContent=(data.connections?.length||0)+' connection requests · '+(data.bookings?.length||0)+' pending appointment requests';
  if(connections&&data.can_link){
   panel.append(el('h3','Hospital connection requests'));
   if(!data.connections?.length)panel.append(el('p','No pending connection requests.','muted'));
   for(const r of data.connections||[]){const card=el('article',undefined,'patient-booking-row');card.append(el('strong',r.name),el('p',r.email+' · '+r.phone),el('p','Match only after verifying the patient’s identity against your hospital record.'));
    const select=field(card,'Verified patient record','select');options(select,(data.patients||[]).map(p=>[p.id,p.name+' · '+p.mrn]),'Choose verified patient');
    const note=field(card,'Verification note (patient-visible; no private clinical details)','textarea',{maxLength:1000});
    const check=field(card,'I independently verified this patient’s identity','checkbox');
    const review=async(op)=>{if(note.value.trim().length<10||(op==='link'&&(!check.checked||!select.value))){notice.textContent='Record actual verification or decline reason. Select the verified record and confirm identity when linking.';return;}
      if(!await confirm(op==='link'?'Link this verified patient account to the selected hospital record? This grants access to their own authorized records.':'Decline this hospital connection request?')||!isCurrent())return;
      try{await api(h,op,{user_id:r.user_id,patient_id:select.value,verified:check.checked,note:note.value});if(isCurrent())reload();}catch(e){if(isCurrent())notice.textContent='Review failed: '+e.message;}
    };
    card.append(action('Verify and link',()=>review('link'),true),action('Decline',()=>review('decline_link')));panel.append(card);
   }
  }
  panel.append(el('h3','Appointment requests'));
  if(!data.bookings?.length)panel.append(el('p','No pending appointment requests.','muted'));
  for(const b of data.bookings||[]){const card=el('article',undefined,'patient-booking-row');card.append(el('strong',b.name||'Patient request'),el('p','Preferred: '+displayTime(b.preferred_at)+(b.preferred_doctor?' · '+b.preferred_doctor:'')));
   if(!b.patient_id)card.append(el('p','Patient identity must be linked before scheduling. Register or match their patient record first.','muted'));
   const available=Array.isArray(b.eligible_doctors)?b.eligible_doctors:[];const doctor=field(card,'Assigned doctor','select');options(doctor,available.map(d=>[d.id,d.name]),'Choose verified assigned doctor');if(!available.length&&b.patient_id)card.append(el('p','No eligible doctor assigned to this patient. Hospital Admin must use Patients → Assign Staff, then refresh this request.','notice'));
   const day=field(card,'Confirmed visit date (IST)','date'),time=field(card,'Available time (IST)','select'),slotNotice=el('p',undefined,'muted');card.append(slotNotice);const refreshSlots=setupAppointmentSlots({doctor,day,time,notice:slotNotice,fetchSlots:(op,payload)=>api(h,op,payload),isCurrent,preferredAt:b.preferred_at,preferredDoctor:available.some(d=>d.id===b.preferred_doctor_id)?b.preferred_doctor_id:undefined});
   const note=field(card,'Scheduling note (patient-visible)','textarea',{maxLength:1000});
   const review=async(op)=>{if(note.value.trim().length<10||(op==='schedule'&&(!b.patient_id||!doctor.value||!time.value))){notice.textContent='Record the actual decision and choose assigned doctor/time for scheduling.';return;}
    if(!await confirm(op==='schedule'?'Confirm this hospital appointment for the verified patient?':'Decline the appointment request?')||!isCurrent())return;
    try{await api(h,op,{id:b.id,doctor_id:doctor.value,scheduled_at:time.value||null,note:note.value});if(isCurrent())reload();}catch(e){if(isCurrent()){notice.textContent='Booking review failed: '+e.message;await refreshSlots();}}
   };
   const schedule=action('Confirm appointment',()=>review('schedule'),true);schedule.disabled=!b.patient_id||!available.length;card.append(schedule,action('Decline request',()=>review('decline_booking')));panel.append(card);
  }
 }catch(e){if(isCurrent())notice.textContent='Unable to load patient requests: '+e.message;}
}

// Mounted only after the selected hospital, verified patient link, current plan,
// clinical release gate and scoped records have been verified. The underlying
// patient directory, account security, booking workflow and role scopes stay intact.
export function mountAssignedPatientChrome(nav,{isCurrent,patientName,template,onChoose,icon}){
 const shell=document.getElementById('production-shell'),topbar=document.getElementById('production-topbar'),sidebar=document.getElementById('production-sidebar'),brand=sidebar?.querySelector('.client-brand'),topAccount=topbar?.querySelector('.topbar-account');
 if(!isCurrent()||!shell?.dataset.assignedDesign||shell.dataset.assignedDesign!==template||!nav||nav.id!=='clinical-nav'||!topbar||!brand||!topAccount||!shell.classList.contains('production-workspace'))return null;
 const originalTopParent=topbar.parentNode,originalTopNext=topbar.nextSibling,originalBrandParent=brand.parentNode,originalBrandNext=brand.nextSibling;
 const originalNavHidden=nav.hidden;
 const label=el('small',template==='physiotherapy'?'Physiotherapy & Rehabilitation':'Patient portal','patient-portal-subtitle');
 brand.lastElementChild?.append(label);topbar.insertBefore(brand,topbar.querySelector('.workspace-header-label'));shell.insertBefore(topbar,sidebar);
 const account=action(patientName||'My account',()=>{if(isCurrent())onChoose('account');});account.className='patient-portal-account';account.prepend(icon('person'));account.setAttribute('aria-label','Open patient account settings');topAccount.prepend(account);
 const buttons=new Map(),iconGraphic=icon;
 const add=(key,title,icon)=>{const b=action(title,()=>{if(isCurrent())onChoose(key);});b.className='nav patient-portal-nav';b.dataset.patientView=key;b.prepend(iconGraphic(icon));buttons.set(key,b);nav.append(b);};
 nav.replaceChildren();nav.hidden=false;
 for(const [key,title,icon] of [['overview','Overview','grid'],['appointments','Appointments','calendar'],['reports','My reports','document'],['bills','Bills','money'],['account','Account','person']])add(key,title,icon);
 nav.append(el('span','MORE CARE','patient-portal-nav-caption'));add('followups','Follow-ups','pulse');add('notifications','Notifications','bell');add('hospitals','Change hospital','grid');
 shell.dataset.patientPortal='overview';
 function select(view){if(!isCurrent())return;shell.dataset.patientPortal=view;for(const [key,b] of buttons){b.classList.toggle('active',key===view);if(key===view)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');}document.getElementById('production-nav')?.classList.remove('mobile-open');document.getElementById('mobile-nav')?.setAttribute('aria-expanded','false');}
 function destroy(){delete shell.dataset.patientPortal;label.remove();account.remove();if(originalBrandParent&&brand.parentNode!==originalBrandParent)originalBrandParent.insertBefore(brand,originalBrandNext?.parentNode===originalBrandParent?originalBrandNext:null);if(originalTopParent&&topbar.parentNode!==originalTopParent)originalTopParent.insertBefore(topbar,originalTopNext?.parentNode===originalTopParent?originalTopNext:null);nav.replaceChildren();nav.hidden=originalNavHidden;}
 select('overview');return {select,destroy};
}
