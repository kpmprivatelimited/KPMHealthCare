import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const loadModule=async path=>import('data:text/javascript;base64,' + readFileSync(new URL(path,import.meta.url)).toString('base64'));
const p=await loadModule('../auth/appointment-slots.js');
const d=await loadModule('../auth/demo/demo-assets/appointment-slots.js');
assert.equal(readFileSync(new URL('../auth/appointment-slots.js',import.meta.url),'utf8'),readFileSync(new URL('../auth/demo/demo-assets/appointment-slots.js',import.meta.url),'utf8'),'production/demo scheduling parity');
const now=Date.parse('2026-12-28T00:00:00Z'),first='2026-12-29T04:30:00Z';
for(const mod of [p,d]){
 const dates=mod.recurringVisitDates(first,6,7,now);
 assert.deepEqual(dates.map(x=>x.day),['2026-12-29','2027-01-05','2027-01-12','2027-01-19','2027-01-26','2027-02-02']);
 assert.ok(dates.every(x=>x.at.endsWith('04:30:00.000Z')),'same IST time across year boundary');
 assert.equal(mod.recurringVisitDates('2026-12-28T19:00:00Z',2,1,now)[0].day,'2026-12-29','IST day boundary');
 for(const args of [[first,1,7],[first,13,7],[first,6,4],['bad',6,7],['2026-12-27T04:30:00Z',6,7],[first,12,28]])assert.throws(()=>mod.recurringVisitDates(...args,now));
 let ops=[];let result=await mod.previewRecurringVisitAvailability({doctorId:'d-demo',startAt:first,count:4,intervalDays:7,nowMs:now,fetchSlots:async(op,payload)=>{ops.push([op,payload]);if(payload.day==='2027-01-12')throw Error('network');if(payload.day==='2027-01-05')return [{at:payload.day+'T04:30:00Z',booked:true}];if(payload.day==='2027-01-19')return ['2027-01-19T05:00:00Z'];return [payload.day+'T04:30:00Z'];}});
 assert.deepEqual(result.map(x=>x.status),['available','unavailable','unverified','unavailable']);
 assert.ok(ops.every(([op,payload])=>op==='slots'&&payload.doctor_id==='d-demo'),'normal availability only; no booking/override');
 let stale=true,calls=0;result=await mod.previewRecurringVisitAvailability({doctorId:'d-demo',startAt:first,count:6,intervalDays:7,nowMs:now,isCurrent:()=>stale,fetchSlots:async()=>{calls++;stale=false;return [];}});
 assert.deepEqual(result,[]);assert.ok(calls<=3,'stale preview stops remaining batches');
}
class E {
 constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.value='';this.dataset={};this.attrs={};this.handlers=new Map();this.local='';}
 set textContent(value){this.local=String(value);this.children=[];}get textContent(){return this.local+this.children.map(x=>x.textContent).join(' ');}
 append(...values){for(const x of values){this.children.push(x);x.parentElement=this;}}
 after(x){const parent=this.parentElement;if(!parent)throw Error('missing parent');parent.children.splice(parent.children.indexOf(this)+1,0,x);x.parentElement=parent;}
 replaceChildren(...values){this.children=[];this.append(...values);}
 setAttribute(key,value){this.attrs[key]=value;}
 addEventListener(event,fn){const handlers=this.handlers.get(event)||[];handlers.push(fn);this.handlers.set(event,handlers);}
 emit(event){for(const f of this.handlers.get(event)||[])f();}
 get options(){return this.children;}
}
const all=x=>[x,...x.children.flatMap(all)];
globalThis.document={createElement:t=>new E(t)};
const doctor=new E('select'),patient=new E('select'),day=new E('input'),time=new E('select'),notice=new E('small'),mode=new E('select'),form=new E('form');
doctor.value='doctor-demo';patient.value='patient-demo';mode.value='normal';day.value=p.istDate();form.append(doctor,patient,day,time,notice,mode);
const origDay=day.value,secondDay=new Date(Date.parse(origDay+'T00:00:00Z')+7*86400000).toISOString().slice(0,10);
let blockedDay='',readOperations=[];
const fetchSlots=async(op,payload)=>{readOperations.push(op);if(blockedDay===payload.day)return [];return [{at:payload.day+'T13:45:00.000Z'}];};
const load=p.setupAppointmentSlots({doctor,patient,day,time,notice,mode,series:{patient},fetchSlots,isCurrent:()=>true,emergency:()=>mode.value==='emergency'});
// Choose a date two days in the future to be independent of current IST clock.
let firstDay=new Date(Date.parse(origDay+'T00:00:00Z')+2*86400000).toISOString().slice(0,10),nextDay=new Date(Date.parse(firstDay+'T00:00:00Z')+7*86400000).toISOString().slice(0,10);
day.value=firstDay;await load(firstDay+'T13:45:00.000Z');
assert.equal(time.value,firstDay+'T13:45:00.000Z');
const findText=value=>all(form).find(x=>x.tagName==='BUTTON'&&x.textContent===value);
await findText('Check repeated visit availability').onclick();
assert.match(form.textContent,/6 available now.*No appointments have been booked/);
assert.equal(day.value,firstDay,'preview does not alter appointment date');
await findText('Select visit 2').onclick();
assert.equal(day.value,nextDay);
assert.equal(time.value,nextDay+'T13:45:00.000Z');
assert.match(form.textContent,/Nothing booked yet.*Book appointment.*single visit/);
assert.ok(readOperations.every(op=>op==='slots'),'selecting only uses availability reads');
// A slot can become occupied after the preview; selecting it re-queries and
// refuses to fill the booking time when that check no longer returns the slot.
day.value=firstDay;day.emit('change');await load(firstDay+'T13:45:00.000Z');
await findText('Check repeated visit availability').onclick();
blockedDay=nextDay;await findText('Select visit 2').onclick();
assert.equal(time.value,'','conflicted slot cannot be selected from stale preview');
assert.match(form.textContent,/no longer verified as available.*Nothing booked/);
mode.value='emergency';mode.emit('change');
assert.equal(all(form).find(x=>x.tagName==='DETAILS').hidden,true,'no series preview in emergency override');
console.log('PASS recurrence date rules, availability collision and stale checks, read-only single-visit selection, emergency exclusion and production/demo parity.');
