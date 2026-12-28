// Doctor schedule selector: date/time in IST, never displays a booked routine slot.
export const istDate=()=>new Date(Date.now()+19800000).toISOString().slice(0,10);
const maxDay=()=>new Date(Date.now()+19800000+180*86400000).toISOString().slice(0,10);
export const slotTimeLabel=at=>new Intl.DateTimeFormat('en-IN',{hour:'numeric',minute:'2-digit',timeZone:'Asia/Kolkata',hour12:true}).format(new Date(at));
export function setupAppointmentSlots({doctor,day,time,notice,fetchSlots,isCurrent=()=>true,emergency=()=>false,mode,preferredAt,preferredDoctor}){
 let seq=0;
 day.min=istDate();day.max=maxDay();
 if(preferredAt){const d=new Date(new Date(preferredAt).getTime()+19800000).toISOString().slice(0,10);if(d>=day.min&&d<=day.max)day.value=d;}
 if(!day.value||day.value<day.min)day.value=day.min;
 if(preferredDoctor)doctor.value=preferredDoctor;
 function placeholder(label){time.replaceChildren();const o=document.createElement('option');o.value='';o.textContent=label;time.append(o);time.value='';time.disabled=true;}
 async function load(){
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
   for(const row of slots){const at=typeof row==='string'?row:row.at;if(!at||new Date(at).getTime()<=Date.now())continue;const o=document.createElement('option');o.value=at;o.textContent=slotTimeLabel(at)+(override&&row.booked?' · Booked (emergency override)':'');time.append(o);}
   time.disabled=time.options.length===1;
   notice.textContent=time.disabled?'No available times on this date. Select another date.':'';
   if(preferredAt&&!time.disabled){const p=slots.find(row=>new Date(typeof row==='string'?row:row.at).getTime()===new Date(preferredAt).getTime());if(p)time.value=typeof p==='string'?p:p.at;}
  }catch(e){if(token===seq&&isCurrent())notice.textContent='Could not load available times. Please select the date again.';}
 }
 doctor.addEventListener('change',()=>void load());day.addEventListener('change',()=>void load());mode?.addEventListener('change',()=>void load());void load();return load;
}
