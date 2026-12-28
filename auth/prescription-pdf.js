import {assembleInvoicePdf} from './clinic-operations.js?v=subscription-plans1';

// Reference-style A4 prescription: actual stored released orders only. No external
// rendering service, invented clinical fields, or fabricated handwritten signature.
export function prescriptionReferencePdf({hospitalName,identity,patient,record,reportDate,clinical=null,demo=false}){
 if(!record?.released||record.cancelled_at||!identity?.display_name||!patient?.full_name||!patient?.mrn||!hospitalName||!record.id||identity.prescriber_id!==record.prescriber_id||patient.id!==record.patient_id)throw Error('Released prescription identity or patient details are unavailable.');
 const W=1240,H=1754,M=80,CW=W-2*M,BOTTOM=H-120,teal='#08746d',dark='#173735',muted='#476760',line='#c8d9d5',images=[];
 let canvas,ctx,y,page=0;
 const clean=v=>String(v??'').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,' ').trim();
 const parts=s=>typeof Intl.Segmenter==='function'?Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(s),v=>v.segment):Array.from(s);
 function wrap(value,width){
  const out=[];
  for(const para of clean(value).split('\n')){
   let text='';
   for(const word of para.split(/\s+/)){
    const next=text?text+' '+word:word;
    if(ctx.measureText(next).width<=width){text=next;continue;}
    if(text){out.push(text);text='';}
    for(const ch of parts(word)){if(text&&ctx.measureText(text+ch).width>width){out.push(text);text='';}text+=ch;}
   }
   out.push(text);
  }
  return out;
 }
 function text(value,x,at,font='26px sans-serif',color=dark,align='left'){
  ctx.font=font;ctx.fillStyle=color;ctx.textAlign=align;ctx.fillText(String(value),x,at);ctx.textAlign='left';
 }
 function finish(){
  if(!canvas)return;
  ctx.fillStyle=teal;ctx.fillRect(M,H-90,CW,3);
  text(demo?'DEMO SAMPLE • NOT FOR CLINICAL USE':'Confidential • Verify current release status in the portal',M,H-53,'23px sans-serif',muted);
  text('Page '+page,W-M,H-53,'23px sans-serif',muted,'right');
  const jpeg=canvas.toDataURL('image/jpeg',0.9);
  if(!jpeg.startsWith('data:image/jpeg;base64,'))throw Error('Local PDF image encoder unavailable');
  images.push({width:W,height:H,bytes:Uint8Array.from(atob(jpeg.split(',')[1]),v=>v.charCodeAt(0))});
  canvas.width=canvas.height=1;
 }
 function newPage(){
  finish();if(images.length>=20)throw Error('Prescription is too long to render locally.');
  canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;ctx=canvas.getContext('2d');if(!ctx)throw Error('Local prescription PDF generation is unavailable.');
  page++;ctx.fillStyle='#ffffff';ctx.fillRect(0,0,W,H);
  // Full-width teal masthead followed by the centered document title.
  ctx.fillStyle=teal;ctx.fillRect(0,0,W,170);
  let mastFont=40,names=[];do{ctx.font='bold '+mastFont+'px sans-serif';names=wrap(hospitalName,CW-40);if(names.length<=3||mastFont<=25)break;mastFont-=3;}while(true);
  if(names.length>3)throw Error('Hospital name is too long for the prescription header.');
  names.forEach((v,i)=>text(v,W/2,52+i*36,'bold '+mastFont+'px sans-serif','#ffffff','center'));
  text('KPM HEALTH CARE  |  PRESCRIPTION RECORD',W/2,153,'bold 22px sans-serif','#e5f6f3','center');
  y=222;text("DOCTOR'S PRESCRIPTION",W/2,y,'bold 41px sans-serif',teal,'center');
  y+=27;ctx.fillStyle=teal;ctx.fillRect(W/2-150,y,300,4);y+=38;
  if(demo){text('DEMO SAMPLE • NOT FOR CLINICAL USE',W/2,y,'bold 26px sans-serif','#9a431f','center');y+=36;}
  if(page>1){ctx.font='bold 25px sans-serif';for(const v of wrap(patient.full_name+' · '+patient.mrn,CW)){text(v,M,y,'bold 25px sans-serif',dark);y+=33;}y+=12;}
 }
 function ensure(height){if(y+height>BOTTOM)newPage();}
 function section(title){
  ensure(60);ctx.fillStyle='#eaf5f2';ctx.fillRect(M,y,CW,46);ctx.fillStyle=teal;ctx.fillRect(M,y,5,46);
  text(title,M+18,y+31,'bold 25px sans-serif',teal);y+=60;
 }
 function block(label,value){
  if(!clean(value))return;
  ensure(67);text(label,M,y,'bold 24px sans-serif',teal);y+=31;
  ctx.font='26px sans-serif';const content=wrap(value,CW);
  for(const v of content){if(y+38>BOTTOM){newPage();text(label+' (continued)',M,y,'bold 24px sans-serif',teal);y+=31;}text(v,M,y,'26px sans-serif',dark);y+=36;}y+=14;
 }
 function identityHeader(){
  section('PRESCRIBING DOCTOR');
  block('Name',identity.display_name);
  if(identity.specialty)block('Specialty',identity.specialty);
  // The current data model stores no medical registration number. Only an
  // explicitly verified structured number may be printed if available in future.
  if(identity.registration_verified===true&&clean(identity.registration_number))block('Medical registration no.',identity.registration_number);
  if(identity.source==='legacy_profile')text('Clinician identity from existing hospital profile (historical record)',M,y,'23px sans-serif',muted),y+=34;
 }
 function patientHeader(){
  section('PATIENT DETAILS');
  const widths=[485,265,330],labels=['PATIENT NAME','MEDICAL RECORD NO.','PRESCRIPTION DATE'],values=[patient.full_name,patient.mrn,reportDate||'Not recorded'];
  ctx.font='bold 28px sans-serif';const wrapped=values.map((v,i)=>wrap(v,widths[i]-30));const height=63+Math.max(...wrapped.map(x=>x.length))*35;ensure(height+12);
  let x=M;
  widths.forEach((w,i)=>{ctx.fillStyle='#ffffff';ctx.fillRect(x,y,w,height);ctx.strokeStyle=line;ctx.lineWidth=2;ctx.strokeRect(x,y,w,height);text(labels[i],x+15,y+28,'bold 20px sans-serif',muted);wrapped[i].forEach((v,j)=>text(v,x+15,y+59+j*35,'bold 26px sans-serif',dark));x+=w;});
  y+=height+22;
 }
 const widths=[245,130,145,180,380],headers=['MEDICINE','DOSE','FREQUENCY','DURATION','INSTRUCTIONS'];
 function tableHead(){
  ensure(64);let x=M;ctx.fillStyle=teal;ctx.fillRect(M,y,CW,56);
  for(let i=0;i<headers.length;i++){text(headers[i],x+12,y+36,'bold 19px sans-serif','#ffffff');x+=widths[i];}
  y+=56;
 }
 function rxTable(){
  section('Rx  |  MEDICATION ORDER');
  // Dose/frequency are not separately structured in current records. Do not
  // infer them from the free-text instructions or invent a treatment schedule.
  const interval=[record.starts_on?'Start: '+record.starts_on:'',record.ends_on?'End: '+record.ends_on:''].filter(Boolean).join('\n');
  const raw=[record.medicine||'Not recorded','Not separately recorded','Not separately recorded',interval||'Not recorded',clean(record.instructions)||'Not recorded'];
  if(record.quantity_prescribed!=null)raw[0]+='\nTotal units: '+record.quantity_prescribed;
  ctx.font='24px sans-serif';const rows=raw.map((v,i)=>wrap(v,widths[i]-24));const count=Math.max(...rows.map(v=>v.length));let index=0;tableHead();
  while(index<count){
   let capacity=Math.floor((BOTTOM-y-24)/34);if(capacity<1){newPage();section('Rx  |  MEDICATION ORDER (continued)');tableHead();capacity=Math.floor((BOTTOM-y-24)/34);}
   const n=Math.min(capacity,count-index),height=24+n*34;let x=M;
   rows.forEach((cell,i)=>{ctx.fillStyle=i%2===0?'#f3faf8':'#ffffff';ctx.fillRect(x,y,widths[i],height);ctx.strokeStyle=line;ctx.lineWidth=2;ctx.strokeRect(x,y,widths[i],height);cell.slice(index,index+n).forEach((v,j)=>text(v,x+12,y+33+j*34,i===0?'bold 24px sans-serif':'24px sans-serif',dark));x+=widths[i];});
   y+=height;index+=n;
  }
  y+=22;block('Medication instructions', 'Dose and frequency are not separately recorded in this portal. Follow the actual prescriber instructions shown above.'); 
 }
 newPage();identityHeader();patientHeader();
 if(clinical){const noteFields=[['Presenting concern',clinical.chief_complaint],['Examination',clinical.examination],['Assessment',clinical.assessment],['Clinical notes',clinical.clinical_note]].filter(([,v])=>clean(v));if(noteFields.length){section('CLINICAL NOTES  |  LINKED CONSULTATION');for(const [label,value] of noteFields)block(label,value);}}
 rxTable();
 if(clinical&&clean(clinical.care_plan)){section('ADVICE / FOLLOW-UP  |  FROM RECORDED CONSULTATION');block('Care plan and follow-up',clinical.care_plan);}
 section('PRESCRIPTION RECORD');block('Prescription reference',record.id);block('Prescriber of record',identity.display_name);block('Record status','Released to Pharmacy. This is a generated copy of the recorded prescription; no handwritten signature image is stored.');
 finish();const blob=assembleInvoicePdf(images);if(blob.size>5242880)throw Error('Generated prescription PDF exceeds 5 MB.');
 return new File([blob],'prescription.pdf',{type:'application/pdf'});
}
