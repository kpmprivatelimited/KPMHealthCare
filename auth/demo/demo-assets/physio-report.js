// Reusable clinician-entered treatment names. Only an explicit Save action
// writes to the selected hospital catalog; session notes are never scraped.
export const normalizeTreatment=value=>String(value??'').trim().replace(/\s+/g,' ').slice(0,100);
export const treatmentKey=value=>normalizeTreatment(value).toLowerCase();
export function validTreatment(value){return typeof value==='string'&&value.trim().replace(/\s+/g,' ').length>=2&&value.trim().replace(/\s+/g,' ').length<=100&&!/[\x00-\x1f\x7f]/.test(value);}
export function ageAtVisit(dob,visit){
 const parse=s=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(String(s||'')))return null;const [y,m,d]=s.split('-').map(Number),dt=new Date(Date.UTC(y,m-1,d));return dt.getUTCFullYear()===y&&dt.getUTCMonth()===m-1&&dt.getUTCDate()===d?[y,m,d]:null;};
 const born=parse(dob),at=parse(visit);if(!born||!at||String(dob)>String(visit))return null;
 return at[0]-born[0]-(at[1]<born[1]||(at[1]===born[1]&&at[2]<born[2])?1:0);
}
export async function decodeHospitalReportLogo(base64){
 if(typeof base64!=='string'||base64.length>174764||!/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(base64))return null;
 let timer;try{const image=new Image();const ready=new Promise((resolve,reject)=>{image.onload=()=>resolve(image);image.onerror=reject;});image.src='data:image/png;base64,'+base64;
  const result=await Promise.race([ready,new Promise(resolve=>{timer=setTimeout(()=>resolve(null),2000);})]);
  return result?.naturalWidth>0&&result?.naturalHeight>0&&result.naturalWidth<=1024&&result.naturalHeight<=1024?result:null;
 }catch{return null;}finally{clearTimeout(timer);}
}
const el=(tag,value,classes)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=value;if(classes)n.className=classes;return n;};
function field(parent,label,type='text',options={}){const wrap=el('label',label,'kpm-form-field'),n=el(type==='textarea'||type==='select'?type:'input');if(n.tagName==='INPUT')n.type=type;Object.assign(n,options);n.setAttribute('aria-label',label);wrap.append(n);parent.append(wrap);return n;}
function button(label,fn){const b=el('button',label,'secondary');b.type='button';b.onclick=fn;return b;}
export function mountPhysioReportFields(parent,{today,loadCatalog,saveTreatment,isCurrent,confirm,patient,reportDate,demo=false}){
 const goal=field(parent,'Functional goal','textarea',{maxLength:600}),planned=field(parent,'Planned total sessions','number',{min:1,max:999,step:1}),referral=field(parent,'Referring doctor (optional; actual name only)','text',{maxLength:120}),sex=field(parent,'Recorded sex (optional)','select');
 for(const [value,label] of [['','Not recorded in report'],['Female','Female'],['Male','Male'],['Intersex','Intersex'],['Other recorded','Other recorded']]){const o=el('option',label);o.value=value;sex.append(o);}
 const next=field(parent,'Next session / review date','date'),home=field(parent,'Home-care instructions (optional)','textarea',{maxLength:600}),pain=field(parent,'Recorded pain score (optional; 0–10)','number',{min:0,max:10,step:1});
 const intro=el('p',demo?'DEMO ONLY: use generic fictional treatment names; never enter patient identifiers.':'Choose from your hospital’s reusable treatment catalog. To reuse a new treatment next time, explicitly save the generic treatment name. Never add patient names, identifiers or session notes to the catalog.','muted');
 const catalogStatus=el('p','','muted');catalogStatus.setAttribute('role','status');parent.append(intro,catalogStatus);
 const datalist=el('datalist');datalist.id='physio-catalog-'+crypto.randomUUID();parent.append(datalist);
 let catalog=[],loaded=false,loading=false,rows=[];
 const live=()=>isCurrent()&&parent.isConnected;
 function drawCatalog(){datalist.replaceChildren(...catalog.map(name=>{const option=el('option');option.value=name;return option;}));}
 const remember=name=>{if(!catalog.some(n=>treatmentKey(n)===treatmentKey(name)))catalog.push(name);catalog.sort((a,b)=>a.localeCompare(b));drawCatalog();};
 async function refreshCatalog(){if(loaded||loading||!live())return;loading=true;catalogStatus.textContent='Loading reusable treatments…';try{const data=await loadCatalog();if(!live())return;if(!Array.isArray(data))throw Error('Catalog unavailable');catalog=[...new Map(data.filter(validTreatment).map(n=>[treatmentKey(n),normalizeTreatment(n)])).values()];drawCatalog();loaded=true;catalogStatus.textContent=catalog.length?'Choose a saved treatment or enter a new one.':'No reusable treatments yet. Save a generic treatment name to begin.';}catch{if(live())catalogStatus.textContent='Treatment catalog unavailable. You may still add treatment names to this session only, or retry catalog loading.';}finally{loading=false;}}
 const retry=button('Refresh treatment catalog',()=>{loaded=false;void refreshCatalog();});parent.append(retry);
 const list=el('div');parent.append(el('h3','Session log'),list);
 const count=el('p','','kpm-live-total');count.setAttribute('aria-live','polite');
 const add=button('+ Add session',()=>{append().focus();});parent.append(add,count);
 function sync(){add.disabled=rows.length>=20;count.textContent=rows.length+' completed session'+(rows.length===1?'':'s')+' documented in this report';rows.forEach((r,i)=>{r.label.textContent='Session '+(i+1);r.remove.disabled=rows.length<=1;});}
 function append(){const card=el('div',undefined,'kpm-staff-row'),bar=el('div',undefined,'kpm-form-bar'),label=el('strong'),remove=button('Remove session',()=>{const idx=rows.indexOf(row);if(idx<0||rows.length<=1)return;rows.splice(idx,1);card.remove();sync();});
  bar.append(label,remove);card.append(bar);const day=field(card,'Session date','date',{value:today(),required:true}),minutes=field(card,'Treatment minutes','number',{min:1,max:1440,step:1,required:true});
  const treatment=field(card,'Search or enter treatment name','text',{maxLength:100,autocomplete:'off'});treatment.setAttribute('list',datalist.id);
  const actions=el('div',undefined,'clinical-actions'),note=el('p','','muted'),tags=el('ul');note.setAttribute('role','status');const selected=[];
  function render(){tags.replaceChildren(...selected.map((name,i)=>{const li=el('li',name+' ');const remove=button('Remove',()=>{selected.splice(i,1);render();});remove.setAttribute('aria-label','Remove '+name);li.append(remove);return li;}));}
  function addName(name){if(!validTreatment(name)){note.textContent='Enter a treatment name, 2–100 characters.';return false;}const canonical=catalog.find(x=>treatmentKey(x)===treatmentKey(name))||normalizeTreatment(name);if(!selected.some(x=>treatmentKey(x)===treatmentKey(canonical))){if(selected.length>=10){note.textContent='Maximum ten treatments per session.';return false;}selected.push(canonical);}treatment.value='';note.textContent='Added to this session.';render();return true;}
  const addOne=button('Add treatment to session',()=>addName(treatment.value));treatment.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();addName(treatment.value);}});
  const save=button('Save reusable treatment & add',async()=>{const name=treatment.value;if(!validTreatment(name)){note.textContent='Enter a valid generic treatment name.';return;}if(!live()||!card.isConnected||save.disabled)return;if(selected.length>=10&&!selected.some(x=>treatmentKey(x)===treatmentKey(name))){note.textContent='Maximum ten treatments per session.';return;}if(!await confirm('Save “'+normalizeTreatment(name)+'” as a reusable treatment for this hospital? Confirm it is a generic treatment name and contains no patient information.')||!live()||!card.isConnected)return;save.disabled=true;
   try{const result=await saveTreatment(normalizeTreatment(name));if(!live()||!card.isConnected)return;if(!result||!validTreatment(result.name))throw Error('Catalog save unconfirmed');remember(result.name);addName(result.name);note.textContent=result.added?'Saved to this hospital catalog and added to session.':'Existing reusable treatment added to session.';}
   catch{if(live()&&card.isConnected)note.textContent='Catalog save could not be confirmed. Add to session only or retry.';}finally{save.disabled=false;}
  });actions.append(addOne,save);card.append(actions,tags,note);const response=field(card,'Session response / progress (optional)','textarea',{maxLength:400});
  const row={label,remove,day,minutes,treatment,selected,response};rows.push(row);list.append(card);sync();return day;
 }
 append();
 function read(){
  const sessionRows=rows.map(r=>{if(r.treatment.value.trim())throw Error('Add the treatment to the session or clear the search before creating the report.');if(!r.day.value||!Number.isInteger(Number(r.minutes.value))||Number(r.minutes.value)<1||Number(r.minutes.value)>1440||!r.selected.length)throw Error('Each completed session needs a date, duration and at least one treatment.');if(String(r.day.value)>today())throw Error('A completed session cannot have a future date.');return [r.day.value,r.minutes.value,r.selected.join(' · '),r.response.value.trim()];});
  const total=planned.value?Number(planned.value):null;if(total!=null&&(!Number.isInteger(total)||total<sessionRows.length||total>999))throw Error('Planned sessions cannot be less than completed sessions.');
  const p=patient(),visit=reportDate()||today();const age=ageAtVisit(p?.date_of_birth,visit);
  const actualSex=typeof p?.sex==='string'&&p.sex.trim()?p.sex.trim():sex.value||'Not recorded';
  return {sessionRows,physio:{age:age===null?'Not recorded':String(age)+' years',sex:actualSex,reference:referral.value.trim()||'Nil',goal:goal.value.trim(),planned:total==null?'Not recorded':String(total),completed:String(sessionRows.length),next:next.value,home:home.value.trim(),pain:pain.value===''?'':pain.value+'/10'}};
 }
 return {read,refreshCatalog};
}
