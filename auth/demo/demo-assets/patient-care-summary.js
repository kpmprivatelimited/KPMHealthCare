// Patient care summary over explicit, already-authorized linked records.
// No care recommendations, title-based clinical classification or private course data.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const own=(row,h,patients)=>row?.hospital_id===h&&patients.has(row.patient_id);
const openFollowup=x=>x.completed===false&&!x.cancelled_at;
const released=x=>x.released===true&&!x.cancelled_at;
function uniqueRows(rows){return [...new Map(rows.filter(x=>uuid.test(String(x.id||''))).map(x=>[x.id,x])).values()];}
const time=x=>Date.parse(x?.due_at);
const dateKey=x=>Number.isFinite(time(x))?time(x):Infinity;
export function patientCareSummary({hospitalId,patientIds,followups,reports,physioIds,now=Date.now()}){
 const patients=new Set(Array.isArray(patientIds)?patientIds:[]);
 const ownFollowups=uniqueRows((Array.isArray(followups)?followups:[]).filter(x=>own(x,hospitalId,patients)&&openFollowup(x)));
 const upcoming=ownFollowups.filter(x=>Number.isFinite(time(x))&&time(x)>=now).sort((a,b)=>dateKey(a)-dateKey(b)||String(a.id).localeCompare(String(b.id)));
 const classified=physioIds instanceof Set||Array.isArray(physioIds),allowed=new Set(classified?physioIds:[]);
 const ownReports=uniqueRows((Array.isArray(reports)?reports:[]).filter(x=>own(x,hospitalId,patients)&&released(x)&&allowed.has(x.id)));
 ownReports.sort((a,b)=>String(b.report_date||b.created_at||'').localeCompare(String(a.report_date||a.created_at||''))||String(a.id).localeCompare(String(b.id)));
 return {nextFollowup:upcoming[0]||null,openFollowupCount:ownFollowups.length,earlierOpenCount:ownFollowups.filter(x=>Number.isFinite(time(x))&&time(x)<now).length,followupsPartial:Array.isArray(followups)&&followups.length>=250,physioReports:ownReports,physioIds:new Set(ownReports.map(x=>x.id)),physioClassificationAvailable:classified};
}
export async function fetchPatientPhysioIds(client,h,reports,{patientIds,isCurrent=()=>true}={}){
 const patients=new Set(Array.isArray(patientIds)?patientIds:[]);
 const ids=uniqueRows((Array.isArray(reports)?reports:[]).filter(x=>own(x,h,patients)&&released(x))).map(x=>x.id);
 if(!isCurrent())return null;
 if(!ids.length)return new Set();
 if(ids.length>250)return null;
 try{
  const {data,error}=await client.rpc('kpm_my_released_physio_report_ids',{h,report_ids:ids});if(!isCurrent()||error||!Array.isArray(data))return null;
  const requested=new Set(ids);
  if(data.some(id=>typeof id!=='string'||!requested.has(id)))return null;
  return new Set(data);
 }catch{return null;}
}
const element=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const link=(parent,label,onClick,isCurrent)=>{const b=element('button',label,'secondary');b.type='button';b.onclick=()=>{if(isCurrent())onClick();};parent.append(b);};
export function renderPatientCareSummary(parent,summary,{isCurrent=()=>true,dateLabel,onFollowups,onPhysioReports,patientDetails=[]}){
 if(!isCurrent())return;
 const follow=element('section',undefined,'panel');follow.append(element('h2','Follow-up'));
 const next=summary.nextFollowup;
 if(next){
  let when='';try{when=dateLabel(next.due_at);}catch{}follow.append(element('p','Next upcoming follow-up: '+(when||'Date unavailable')));
  if(patientDetails.length>1){const patient=patientDetails.find(p=>p.id===next.patient_id);if(patient?.full_name)follow.append(element('p','Patient: '+patient.full_name,'muted'));}
 }else follow.append(element('p','No upcoming follow-up shown in your loaded records.'));
 if(summary.earlierOpenCount)follow.append(element('p',summary.earlierOpenCount+' earlier open follow-up'+(summary.earlierOpenCount===1?'':'s')+' in loaded records.','muted'));
 if(summary.followupsPartial)follow.append(element('p','Only the first 250 loaded records are included.','muted'));
 link(follow,'View follow-ups',onFollowups,isCurrent);parent.append(follow);
 if(summary.physioClassificationAvailable&&summary.physioReports.length){
  const physio=element('section',undefined,'panel');physio.append(element('h2','Physiotherapy reports'),element('p',summary.physioReports.length+' released treatment course PDF'+(summary.physioReports.length===1?'':'s')+' in your loaded records.'),element('p','Only the copies released by your hospital are available here.','muted'));
  link(physio,'View physiotherapy reports',onPhysioReports,isCurrent);parent.append(physio);
 }
}
