// Doctor schedule selector: date/time in IST, never displays a booked routine slot.
export const istDate=()=>new Date(Date.now()+19800000).toISOString().slice(0,10);
const DAY_MS=86400000,IST_OFFSET_MS=19800000,MAX_SERIES_VISITS=12;
const maxDay=()=>new Date(Date.now()+IST_OFFSET_MS+180*DAY_MS).toISOString().slice(0,10);
const dayInIst=at=>new Date(at+IST_OFFSET_MS).toISOString().slice(0,10);
// A recurring preview is read-only. It creates no appointments, holds no slots,
// bypasses no access checks and does not claim that a series was booked.
export function recurringVisitDates(startAt,count,intervalDays,nowMs=Date.now()){
 const n=Number(count),interval=Number(intervalDays),start=typeof startAt==='string'?Date.parse(startAt):NaN;
 if(!Number.isFinite(start)||start<=nowMs)throw Error('Select a future available visit time first.');
 if(!Number.isInteger(n)||n<2||n>MAX_SERIES_VISITS||![1,2,3,7,14,28].includes(interval))throw Error('Choose 2–12 visits and a supported repeat interval.');
 const lastDay=dayInIst(nowMs+180*DAY_MS),dates=[];
 for(let i=0;i<n;i++){
  const at=start+i*interval*DAY_MS,day=dayInIst(at);
  if(day>lastDay)throw Error('All visits must be within the next 180 days. Select fewer visits or a shorter interval.');
  dates.push({number:i+1,day,at:new Date(at).toISOString()});
 }
 return dates;
}
export async function previewRecurringVisitAvailability({doctorId,startAt,count,intervalDays,fetchSlots,isCurrent=()=>true,nowMs=Date.now()}){
 if(!doctorId)throw Error('Choose a doctor before previewing repeated visits.');
 const dates=recurringVisitDates(startAt,count,intervalDays,nowMs),results=[];
 // Limit simultaneous reads to three, using the existing normal availability
 // endpoint. Never call emergency_slots or create/modify appointments.
 for(let i=0;i<dates.length;i+=3){
  if(!isCurrent())return [];
  const batch=await Promise.all(dates.slice(i,i+3).map(async row=>{
   try{
    const slots=await fetchSlots('slots',{doctor_id:doctorId,day:row.day});
    if(!Array.isArray(slots))return {...row,status:'unverified'};
    const target=Date.parse(row.at),match=slots.find(slot=>Date.parse(typeof slot==='string'?slot:slot?.at)===target&&!(typeof slot==='object'&&slot?.booked));
    return {...row,status:match&&target>nowMs?'available':'unavailable'};
   }catch{return {...row,status:'unverified'};}
  }));
  if(!isCurrent())return [];
  results.push(...batch);
 }
 return results;
}
export const slotTimeLabel=at=>new Intl.DateTimeFormat('en-IN',{hour:'numeric',minute:'2-digit',timeZone:'Asia/Kolkata',hour12:true}).format(new Date(at));
export function setupAppointmentSlots({doctor,day,time,notice,fetchSlots,isCurrent=()=>true,emergency=()=>false,mode,preferredAt,preferredDoctor,series}){
 let seq=0;
 day.min=istDate();day.max=maxDay();
 if(preferredAt){const d=new Date(new Date(preferredAt).getTime()+19800000).toISOString().slice(0,10);if(d>=day.min&&d<=day.max)day.value=d;}
 if(!day.value||day.value<day.min)day.value=day.min;
 if(preferredDoctor)doctor.value=preferredDoctor;
 function placeholder(label){time.replaceChildren();const o=document.createElement('option');o.value='';o.textContent=label;time.append(o);time.value='';time.disabled=true;}
 async function load(selectionAt=preferredAt){
  const token=++seq,doctorId=doctor.value,selectedDay=day.value,override=!!emergency();
  placeholder('Select time');notice.textContent='';
  day.min=istDate();day.max=maxDay();
  if(!doctorId)return;
  if(!selectedDay||selectedDay<day.min||selectedDay>day.max){notice.textContent='Choose today or a future date.';return;}
  notice.textContent='Checking available times…';
  try{
   const rows=await fetchSlots(override?'emergency_slots':'slots',{doctor_id:doctorId,day:selectedDay});
   if(token!==seq||!isCurrent())return;
   const slots=Array.isArray(rows)?rows:[];
   for(const row of slots){const at=typeof row==='string'?row:row.at;if(!at||new Date(at).getTime()<=Date.now()||(!override&&typeof row==='object'&&row.booked))continue;const o=document.createElement('option');o.value=at;o.textContent=slotTimeLabel(at)+(override&&row.booked?' · Booked (emergency override)':'');time.append(o);}
   time.disabled=time.options.length===1;
   notice.textContent=time.disabled?'No available times on this date. Select another date.':'';
   if(selectionAt&&!time.disabled){const p=slots.find(row=>new Date(typeof row==='string'?row:row.at).getTime()===new Date(selectionAt).getTime()&&(override||!(typeof row==='object'&&row.booked)));if(p)time.value=typeof p==='string'?p:p.at;}
   return !!selectionAt&&Date.parse(time.value)===Date.parse(selectionAt);
  }catch(e){if(token===seq&&isCurrent())notice.textContent='Could not load available times. Please select the date again.';}
 }
 doctor.addEventListener('change',()=>void load());day.addEventListener('change',()=>void load());mode?.addEventListener('change',()=>void load());
 if(series?.patient&&!preferredAt&&!preferredDoctor)installRecurringVisitPreview({doctor,day,time,notice,patient:series.patient,newPatient:!!series.newPatient,mode,fetchSlots,isCurrent,emergency,load});
 void load();return load;
}

// Only enabled by the existing registered-patient booking form. Each selected
// row fills that form's date and time; staff still explicitly books one visit
// through the normal checked, audited single-appointment RPC.
function installRecurringVisitPreview({doctor,day,time,notice,patient,newPatient=false,mode,fetchSlots,isCurrent,emergency,load}){
 const el=(tag,text)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;return x;};
 const box=el('details'),summary=el('summary','Plan repeated treatment visits (preview only)');
 const help=el('p',(newPatient?'Enter the new patient name, doctor, first date and available time. ':'Choose a registered patient, doctor, first date and available time. ')+'Preview later visits at the same time in IST. This does not book or reserve any visit. Select one available date and use Book appointment; confirm every visit separately. The preview resets when the appointment form reloads.');
 const options=(values,label)=>{const parent=el('label',label),select=el('select');for(const [v,text] of values){const o=el('option',text);o.value=String(v);select.append(o);}parent.append(select);box.append(parent);return select;};
 box.append(summary,help);
 const count=options(Array.from({length:11},(_,i)=>[i+2,String(i+2)]),'Number of planned visits');count.value='6';
 const interval=options([[1,'Daily'],[2,'Every 2 days'],[3,'Every 3 days'],[7,'Weekly'],[14,'Every 2 weeks'],[28,'Every 4 weeks']],'Repeat interval');interval.value='7';
 const preview=el('button','Check repeated visit availability'),status=el('p',''),rows=el('div');
 preview.type='button';preview.className='secondary';status.setAttribute('role','status');status.setAttribute('aria-live','polite');rows.setAttribute('aria-label','Repeated visit availability');
 box.append(preview,status,rows);notice.after(box);
 let revision=0,loading=false;
 function clear(message=''){revision++;loading=false;rows.replaceChildren();status.textContent=message;preview.disabled=false;}
 const updateVisibility=()=>{box.hidden=!!emergency()||(newPatient&&mode?.value!=='repeat');};
 function sync(){updateVisibility();clear(box.open?'Selection changed. Check the repeated visit availability again.':'');}
 for(const e of [doctor,day,time,patient,count,interval,mode])e?.addEventListener('change',sync);
 if(newPatient)patient.addEventListener('input',sync);mode?.addEventListener('change',()=>{if(mode.value==='repeat')box.open=true;});
 preview.onclick=async()=>{
  if(loading||!isCurrent()||emergency()||box.hidden)return;
  clear();const token=revision,doctorId=doctor.value,patientId=patient.value,firstAt=time.value;
  if(!patientId.trim()||!doctorId||!firstAt||!Number.isFinite(Date.parse(firstAt))||dayInIst(Date.parse(firstAt))!==day.value){status.textContent=newPatient?'Enter the new patient name and choose the doctor, date and an available time first.':'Choose the existing patient, doctor, date and an available time first.';return;}
  loading=true;preview.disabled=true;status.textContent='Checking planned dates against current doctor availability…';
  const current=()=>isCurrent()&&token===revision&&patient.value===patientId&&doctor.value===doctorId&&time.value===firstAt&&!emergency()&&!box.hidden;
  try{
   const result=await previewRecurringVisitAvailability({doctorId,startAt:firstAt,count:count.value,intervalDays:interval.value,fetchSlots,isCurrent:current});
   if(!current())return;
   const available=result.filter(r=>r.status==='available').length,blocked=result.filter(r=>r.status==='unavailable').length,unknown=result.filter(r=>r.status==='unverified').length;
   status.textContent=available+' available now · '+blocked+' unavailable · '+unknown+' not verified. No appointments have been booked.';
   const tableWrap=el('div'),table=el('table'),head=el('thead'),headRow=el('tr'),body=el('tbody');tableWrap.className='table-wrap';table.className='care-records';
   const headers=['Visit','Date (IST)','Time (IST)','Availability','Action'];for(const title of headers){const th=el('th',title);th.scope='col';headRow.append(th);}head.append(headRow);
   for(const row of result){
    const tr=el('tr'),action=el('button','Select visit '+row.number);action.type='button';action.className='secondary';action.disabled=row.status!=='available';action.setAttribute('aria-label','Select planned visit '+row.number+' '+row.day+' '+slotTimeLabel(row.at));
    action.onclick=async()=>{
     if(!current()||row.status!=='available')return;
     const selectionRevision=++revision;loading=true;preview.disabled=true;rows.replaceChildren();
     status.textContent='Rechecking selected visit '+row.number+'…';day.value=row.day;
     const selected=await load(row.at);
     if(!isCurrent()||selectionRevision!==revision||patient.value!==patientId||doctor.value!==doctorId||emergency())return;
     loading=false;preview.disabled=false;
     status.textContent=selected&&Date.parse(time.value)===Date.parse(row.at)?'Selected '+row.day+' at '+slotTimeLabel(row.at)+' IST. Nothing booked yet. Review details and use Book appointment to confirm this single visit.':'This time is no longer verified as available. Nothing booked. Choose another time and preview again.';
    };
    const cells=[String(row.number),row.day,slotTimeLabel(row.at),row.status==='available'?'Available now · not reserved':row.status==='unavailable'?'Unavailable / booked':'Could not verify',action];
    cells.forEach((value,i)=>{const td=el('td');td.dataset.label=headers[i];if(typeof value==='string')td.textContent=value;else td.append(value);tr.append(td);});body.append(tr);
   }
   table.append(head,body);tableWrap.append(table);rows.append(tableWrap);
  }catch(e){if(current())status.textContent=e.message||'Unable to check the planned dates. No appointments have been booked.';}
  finally{if(current()){loading=false;preview.disabled=false;}}
 };
 updateVisibility();
}
