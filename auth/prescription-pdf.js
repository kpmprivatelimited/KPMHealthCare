import {clinicianDisplayName,clinicianRoleLabel} from './doctor-credentials.js?v=1';
import {resolveHospitalTheme} from './hospital-theme.js?v=full-theme2';
import {assembleInvoicePdf} from './clinic-operations.js?v=staff-forms1';

// Reference-style A4 prescription: actual stored released orders only. No external
// rendering service, invented clinical fields, or fabricated handwritten signature.
export function prescriptionReferencePdf({hospitalName,identity,patient,record,reportDate,clinical=null,signatureMark=null,demo=false,theme='teal'}){
 if(!record?.released||record.cancelled_at||!identity?.display_name||!patient?.full_name||!patient?.mrn||!hospitalName||!record.id||identity.prescriber_id!==record.prescriber_id||patient.id!==record.patient_id)throw Error('Released prescription identity or patient details are unavailable.');
 const nonMedical=!!identity.professional_designation&&identity.professional_designation!=='Medical Doctor',qualifiedName=clinicianDisplayName(identity.display_name,identity);
 const palette=resolveHospitalTheme(theme),W=1240,H=1754,M=80,CW=W-2*M,BOTTOM=H-120,teal=palette.accent,dark=palette.navy,muted=palette.muted,line=palette.line,images=[];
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
  // White reference masthead: medical cross, actual hospital name, thin teal rule.
  ctx.fillStyle=teal;ctx.fillRect(0,0,W,12);ctx.fillStyle=palette.secondaryColor||palette.controlBorder;ctx.fillRect(935,0,W-935,12);const crossX=M+2,crossY=54;
  ctx.fillStyle=teal;ctx.fillRect(crossX+19,crossY,20,58);ctx.fillRect(crossX,crossY+19,58,20);
  const nameX=M+82,nameW=CW-82-(demo?178:0);let mastFont=39,names=[];
  do{ctx.font='bold '+mastFont+'px sans-serif';names=wrap(hospitalName,nameW);if(names.length<=3||mastFont<=25)break;mastFont-=3;}while(true);
  if(names.length>3)throw Error('Hospital name is too long for the prescription header.');
  names.forEach((v,i)=>text(v,nameX,83+i*39,'bold '+mastFont+'px sans-serif',dark));
  const subY=83+(names.length-1)*39+35;
  text('KPM HEALTH CARE  |  PRESCRIPTION RECORD',nameX,subY,'22px sans-serif',muted);
  if(demo){
   const badgeX=W-M-148;ctx.fillStyle=palette.pale;ctx.fillRect(badgeX,52,148,44);ctx.strokeStyle=teal;ctx.lineWidth=2;ctx.strokeRect(badgeX,52,148,44);
   text('SAMPLE',badgeX+74,83,'bold 24px sans-serif',teal,'center');
  }
  const ruleY=Math.max(143,subY+28);ctx.fillStyle=teal;ctx.fillRect(M,ruleY,CW,3);
  y=ruleY+61;text(nonMedical?'Clinical medication record':'Doctor’s prescription',M,y,'bold 46px sans-serif',dark);y+=52;
  if(page>1){ctx.font='bold 25px sans-serif';for(const v of wrap(patient.full_name+' · '+patient.mrn,CW)){text(v,M,y,'bold 25px sans-serif',dark);y+=33;}y+=12;}
 }
 function ensure(height){if(y+height>BOTTOM)newPage();}
 function section(title){
  ensure(60);ctx.fillStyle=palette.pale;ctx.fillRect(M,y,CW,46);ctx.strokeStyle=line;ctx.lineWidth=2;ctx.strokeRect(M,y,CW,46);
  text(title,M+18,y+31,'bold 25px sans-serif',dark);y+=60;
 }
 function block(label,value){
  if(!clean(value))return;
  ensure(67);text(label,M,y,'bold 24px sans-serif',teal);y+=31;
  ctx.font='26px sans-serif';const content=wrap(value,CW);
  for(const v of content){if(y+38>BOTTOM){newPage();text(label+' (continued)',M,y,'bold 24px sans-serif',teal);y+=31;}text(v,M,y,'26px sans-serif',dark);y+=36;}y+=14;
 }
 function identityHeader(){
  // Center the actual captured prescriber under the document title. No invented
  // credentials and no substituted administrator or hospital primary doctor.
  const center=(value,font,color,lineHeight)=>{ctx.font=font;for(const v of wrap(value,CW)){text(v,W/2,y,font,color,'center');y+=lineHeight;}};
  center(qualifiedName,'bold 33px sans-serif',dark,42);
  if(identity.specialty)center(identity.specialty,'27px sans-serif',muted,36);
  if(identity.registration_verified===true&&clean(identity.registration_number))center('Medical registration no. '+identity.registration_number,'25px sans-serif',muted,34);
  if(identity.source==='legacy_profile')center('Clinician identity from existing hospital profile (historical record)','23px sans-serif',muted,32);
  y+=14;
 }
 function patientHeader(){
  section('PATIENT DETAILS');
  const widths=[485,265,330],labels=['PATIENT NAME','MEDICAL RECORD NO.','PRESCRIPTION DATE'],values=[patient.full_name,patient.mrn,reportDate||'Not recorded'];
  ctx.font='bold 28px sans-serif';const wrapped=values.map((v,i)=>wrap(v,widths[i]-30));const height=63+Math.max(...wrapped.map(x=>x.length))*35;ensure(height+12);
  let x=M;
  widths.forEach((w,i)=>{ctx.fillStyle=palette.pale;ctx.fillRect(x,y,w,height);ctx.strokeStyle=line;ctx.lineWidth=2;ctx.strokeRect(x,y,w,height);text(labels[i],x+15,y+28,'bold 20px sans-serif',muted);wrapped[i].forEach((v,j)=>text(v,x+15,y+59+j*35,'bold 26px sans-serif',dark));x+=w;});
  y+=height+22;
 }
 const widths=[236,128,160,195,361],headers=['MEDICINE','DOSE','FREQUENCY','DURATION','INSTRUCTIONS'];
 function tableHead(){
  ensure(64);let x=M;ctx.fillStyle=palette.pale;ctx.fillRect(M,y,CW,56);ctx.strokeStyle=line;ctx.lineWidth=2;
  for(let i=0;i<headers.length;i++){ctx.strokeRect(x,y,widths[i],56);text(headers[i],x+12,y+36,'bold 19px sans-serif',dark);x+=widths[i];}
  y+=56;
 }
 function rxTable(){
  section('Rx  |  MEDICATION ORDER');
  // Only consume the complete labeled format. Never infer a dose from prose.
  const original=clean(record.instructions);
  const fields=/^Dose: ([^\n]+)\nFrequency: ([^\n]+)\nDuration: ([^\n]+)\nDirections: ([\s\S]+)$/.exec(original);
  const interval=[fields?.[3],record.starts_on?'Start: '+record.starts_on:'',record.ends_on?'End: '+record.ends_on:''].filter(Boolean).join('\n');
  const raw=[record.medicine||'Not recorded',fields?.[1]||'—',fields?.[2]||'—',interval||'—',fields?.[4]||original||'Not recorded'];
  if(record.quantity_prescribed!=null)raw[0]+='\nTotal units: '+record.quantity_prescribed;
  ctx.font='24px sans-serif';const rows=raw.map((v,i)=>wrap(v,widths[i]-24));const count=Math.max(...rows.map(v=>v.length));let index=0;tableHead();
  while(index<count){
   let capacity=Math.floor((BOTTOM-y-24)/34);if(capacity<1){newPage();section('Rx  |  MEDICATION ORDER (continued)');tableHead();capacity=Math.floor((BOTTOM-y-24)/34);}
   const n=Math.min(capacity,count-index),height=24+n*34;let x=M;
   rows.forEach((cell,i)=>{ctx.fillStyle='#ffffff';ctx.fillRect(x,y,widths[i],height);ctx.strokeStyle=line;ctx.lineWidth=2;ctx.strokeRect(x,y,widths[i],height);cell.slice(index,index+n).forEach((v,j)=>text(v,x+12,y+33+j*34,i===0?'bold 24px sans-serif':'24px sans-serif',dark));x+=widths[i];});
   y+=height;index+=n;
  }
  y+=22; 
 }
 newPage();identityHeader();patientHeader();
 if(clinical){const noteFields=[['Presenting concern',clinical.chief_complaint],['Examination',clinical.examination],['Assessment',clinical.assessment],['Clinical notes',clinical.clinical_note]].filter(([,v])=>clean(v));if(noteFields.length){section('CLINICAL NOTES  |  LINKED CONSULTATION');for(const [label,value] of noteFields)block(label,value);}}
 rxTable();
 if(clinical&&clean(clinical.care_plan)){section('ADVICE / FOLLOW-UP  |  FROM RECORDED CONSULTATION');block('Care plan and follow-up',clinical.care_plan);}
 section('PRESCRIPTION RECORD');block('Prescription reference',record.id);block(nonMedical?'Clinician of record':'Prescriber of record',qualifiedName);block('Record status','Released to Pharmacy. This is a generated copy of the recorded prescription.');if(signatureMark?.image){if(y+250>BOTTOM)newPage();section(nonMedical?'CLINICIAN VISUAL E-SIGNATURE':'DOCTOR VISUAL E-SIGNATURE');ctx.drawImage(signatureMark.image,M,y,300,100);y+=115;block('Signature evidence',(nonMedical?'Clinician-owned visual mark captured on ':'Doctor-owned visual mark captured on ')+String(signatureMark.captured_at||'')+'. Official clinician identity is the prescriber of record. Not a cryptographic digital signature.');}else block('Signature evidence','No visual signature mark is available for this recorded version.');
 finish();const blob=assembleInvoicePdf(images);if(blob.size>5242880)throw Error('Generated prescription PDF exceeds 5 MB.');
 return new File([blob],'prescription.pdf',{type:'application/pdf'});
}
