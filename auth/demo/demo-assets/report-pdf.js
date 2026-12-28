import {clinicianDisplayName,clinicianRoleLabel} from './doctor-credentials.js?v=1';
import {resolveHospitalTheme} from './hospital-theme.js?v=full-theme2';
import {assembleInvoicePdf} from './clinic-operations.js?v=staff-forms1';

// Reference-aligned report layout. Render only values present in the authorized
// record or clinician-entered report fields. Existing uploaded PDFs are untouched.
export function createReportPdf({title,patientName,mrn,category,reportDate,hospitalName,hospitalLogo=null,reportId=null,physio=null,doctorName,doctorDesignation,doctorQualification,doctorSpecialty,doctorRegistration,doctorLabel='Doctor',signatureEvidence,signatureMark=null,sections=[],layout='',sessionRows=[],preview=false,isDemo=false,theme='teal'}){
 isDemo=isDemo||/^\/auth\/demo(?:\/|$)/.test(globalThis.location?.pathname||'');
 if(!String(title||'').trim()||!String(patientName||'').trim()||!String(mrn||'').trim())throw Error('Report title and verified patient identity are required');
 const palette=resolveHospitalTheme(theme),W=1240,H=1754,M=86,right=W-M,width=right-M,footer=H-165,teal=palette.accent,navy=palette.navy,muted=palette.muted,mint=palette.pale,border=palette.line;
 const pages=[];let canvas,ctx,y,index=0;
 const clean=v=>String(v??'').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,' ').trim();
 const has=v=>clean(v)!=='';
 const pairs=sections.filter(x=>Array.isArray(x)&&has(x[0])&&has(x[1])).map(([k,v])=>[clean(k),clean(v)]);
 const isLab=/laboratory|blood|haematology|hematology/i.test(category||'');
 const isImaging=/radiology|imaging|x.?ray|scan|ultrasound|ct\b|mri\b/i.test([category,title].join(' '));
 const isConsult=/^consultation$/i.test(clean(category));
 const reportHeading=({visit:'Visit & appointment slip',letter:'Consultation letter',physio:'Physiotherapy report',xray:'X-ray report'})[layout]||
  (isLab?'Laboratory report':isConsult?'Outpatient consultation':isImaging?'Imaging report':'Medical report');
 const professional={professional_designation:doctorDesignation,professional_qualification:doctorQualification},doctor=has(doctorName)?clinicianDisplayName(doctorName,professional):'';doctorLabel=layout==='physio'?'Doctor':clinicianRoleLabel(doctorLabel,professional);
 function wrapped(value,max,font){
  ctx.font=font;const out=[];
  for(const paragraph of String(value??'').split('\n')){
   let line='';
   for(const word of paragraph.trim().split(/\s+/)){
    const combined=line?line+' '+word:word;
    if(ctx.measureText(combined).width<=max){line=combined;continue;}
    if(line){out.push(line);line='';}
    for(const ch of Array.from(word)){if(line&&ctx.measureText(line+ch).width>max){out.push(line);line='';}line+=ch;}
   }
   out.push(line);
  }
  return out;
 }
 function drawText(value,x,base,font,color=navy){ctx.font=font;ctx.fillStyle=color;ctx.fillText(String(value),x,base);}
 function centered(value,base,font,color=navy){ctx.font=font;ctx.fillStyle=color;ctx.fillText(String(value),(W-ctx.measureText(String(value)).width)/2,base);}
 function rule(at){ctx.fillStyle=teal;ctx.fillRect(M,at,width,3);}
 function footerDraw(){
  rule(H-110);
  drawText(preview?'DRAFT • NOT RELEASED • REVIEW ONLY':isDemo?'SAMPLE ONLY • NOT FOR MEDICAL CARE':'Confidential patient report',M,H-77,'22px sans-serif',muted);
  const page='Page '+index;ctx.font='22px sans-serif';drawText(page,right-ctx.measureText(page).width,H-77,'22px sans-serif',muted);
 }
 function finish(){
  if(!canvas)return;footerDraw();const url=canvas.toDataURL('image/jpeg',0.88);
  if(!url.startsWith('data:image/jpeg;base64,'))throw Error('Local report PDF encoder unavailable');
  pages.push({width:W,height:H,bytes:Uint8Array.from(atob(url.split(',')[1]),c=>c.charCodeAt(0))});
  canvas.width=canvas.height=1;
 }
 function newPage(){
  finish();if(pages.length>=20)throw Error('Report exceeds the 20-page limit. Use a shorter report.');
  canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;ctx=canvas.getContext('2d');if(!ctx)throw Error('PDF generation is unavailable on this device');index++;
  ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);ctx.fillStyle=teal;ctx.fillRect(0,0,W,12);ctx.fillStyle=palette.secondaryColor||palette.controlBorder;ctx.fillRect(935,0,W-935,12);if(hospitalLogo?.naturalWidth&&hospitalLogo?.naturalHeight){const scale=Math.min(76/hospitalLogo.naturalWidth,76/hospitalLogo.naturalHeight),lw=hospitalLogo.naturalWidth*scale,lh=hospitalLogo.naturalHeight*scale;ctx.drawImage(hospitalLogo,M+(76-lw)/2,48+(76-lh)/2,lw,lh);}else{ctx.fillStyle=teal;ctx.fillRect(M,48,76,76);ctx.fillStyle='#fff';ctx.fillRect(M+30,59,16,54);ctx.fillRect(M+11,78,54,16);}
  const brand=clean(hospitalName)||'Hospital';let by=76;
  for(const line of wrapped(brand,isDemo||preview?width-300:width-110,'bold 35px sans-serif')){drawText(line,M+100,by,'bold 35px sans-serif',teal);by+=39;}
  if(layout==='physio')drawText('Physiotherapy department',M+100,by+5,'22px sans-serif',muted);
  if(isDemo||preview){ctx.fillStyle=mint;ctx.fillRect(right-174,51,174,47);drawText(preview?'DRAFT':'SAMPLE',right-147,84,'bold 25px sans-serif',teal);}
  const top=Math.max(145,by+24);rule(top);drawText(reportHeading,M,top+58,'bold 46px sans-serif');
  y=top+87;
  if(index>1){for(const line of wrapped(clean(patientName)+' • MRN '+clean(mrn),width,'24px sans-serif')){drawText(line,M,y+21,'24px sans-serif',muted);y+=32;}y+=14;}
 }
 const ensure=n=>{if(y+n>footer)newPage();};
 function section(label){
  const lines=wrapped(label,width-24,'bold 26px sans-serif');ensure(70+lines.length*32);
  ctx.fillStyle=teal;ctx.fillRect(M,y+7,6,26);
  for(const line of lines){drawText(line,M+20,y+29,'bold 26px sans-serif',teal);y+=32;}y+=12;
 }
 function writeBlock(value,font='28px sans-serif'){
  for(const line of wrapped(value,width,font)){ensure(46);drawText(line,M,y+27,font);y+=41;}y+=10;
 }
 // Table draws bounded wrapped rows with repeated headers and continuation pages.
 function table(headers,rows,colWidths){
  const pad=18,lineH=36,headerH=58;
  function header(){ensure(headerH+78);let x=M;for(let j=0;j<headers.length;j++){let w=colWidths[j];ctx.fillStyle=mint;ctx.fillRect(x,y,w,headerH);ctx.strokeStyle=border;ctx.lineWidth=2;ctx.strokeRect(x,y,w,headerH);drawText(headers[j],x+pad,y+36,'bold 24px sans-serif');x+=w;}y+=headerH;}
  header();
  for(const row of rows){
   let cols=row.map((value,i)=>wrapped(has(value)?clean(value):'—',colWidths[i]-pad*2,'26px sans-serif')),offset=0;
   const count=Math.max(1,...cols.map(v=>v.length));
   while(offset<count){
    let cap=Math.floor((footer-y-pad*2)/lineH);
    if(cap<1){newPage();header();cap=Math.floor((footer-y-pad*2)/lineH);}
    const take=Math.min(cap,count-offset),height=take*lineH+pad*2;let x=M;
    for(let j=0;j<headers.length;j++){let w=colWidths[j];ctx.fillStyle=j===0?mint:'#fff';ctx.fillRect(x,y,w,height);ctx.strokeStyle=border;ctx.lineWidth=2;ctx.strokeRect(x,y,w,height);cols[j].slice(offset,offset+take).forEach((line,k)=>drawText(line,x+pad,y+pad+27+k*lineH,j===0?'bold 26px sans-serif':'26px sans-serif'));x+=w;}
    y+=height;offset+=take;
   }
  }
  y+=28;
 }
 // Compact two-column facts and short clinical text keep an ordinary physio
 // report on one A4 page while long real records continue onto further pages.
 function compactFacts(items){
  const fieldW=(width-14)/2;
  for(let i=0;i<items.length;i+=2){
   const subset=items.slice(i,i+2),parts=subset.map(([label,value])=>[label,wrapped(clean(value)||'Not recorded',fieldW-30,'23px sans-serif')]);
   const height=42+Math.max(...parts.map(([,lines])=>lines.length))*29;ensure(height+5);
   parts.forEach(([label,lines],j)=>{const x=M+j*(fieldW+14);ctx.fillStyle=mint;ctx.fillRect(x,y,fieldW,height);drawText(label,x+15,y+25,'bold 19px sans-serif',muted);lines.forEach((line,k)=>drawText(line,x+15,y+52+k*29,'23px sans-serif'));});y+=height+8;
  }y+=4;
 }
 function compactBlock(label,value){
  if(!has(value))return;const lines=wrapped(label+': '+clean(value),width-20,'25px sans-serif');
  for(const line of lines){ensure(38);drawText(line,M+8,y+25,'25px sans-serif');y+=34;}y+=7;
 }
 newPage();
 const cols=[['PATIENT',patientName,425],[layout==='physio'?'PATIENT ID / MRN':'MRN',mrn,288],[layout==='visit'||layout==='physio'?'VISIT (IST)':'DATE',reportDate||'Not recorded',width-713]];
 const wrapMeta=cols.map(([,value,w])=>wrapped(clean(value),w-32,'bold 25px sans-serif'));
 const metaHeight=64+Math.max(...wrapMeta.map(lines=>lines.length))*32;
 if(metaHeight>480)throw Error('Patient identifiers exceed the printable area.');
 ctx.fillStyle=mint;ctx.fillRect(M,y,width,metaHeight);
 let pos=M;
 cols.forEach(([label,,w],j)=>{
  drawText(label,pos+16,y+31,'bold 20px sans-serif',muted);
  wrapMeta[j].forEach((line,k)=>drawText(line,pos+16,y+65+k*32,'bold 25px sans-serif'));pos+=w;
 });
 y+=metaHeight+17;
 if(layout==='physio'&&physio)compactFacts([['AGE',physio.age],['SEX',physio.sex],['REFERENCE',physio.reference||'Nil'],['REPORT ID',reportId||'Not assigned — preview']]);
 if(doctor){
  const value=clean(doctorLabel)+': '+doctor+(has(doctorSpecialty)?' • '+clean(doctorSpecialty):'');
  writeBlock(value,'bold 25px sans-serif');
  if(has(doctorRegistration))writeBlock('Registration: '+clean(doctorRegistration),'24px sans-serif');
 }
 if(clean(title).toLowerCase()!==reportHeading.toLowerCase())writeBlock(title,'bold 27px sans-serif');
 if(has(category)&&!isConsult&&layout!=='visit'&&layout!=='physio')writeBlock('Category: '+clean(category),'23px sans-serif');
 if(layout==='physio'&&physio){
  compactBlock('Functional goal',physio.goal);
  if(sessionRows.length){section('Session log');table(['Date','Minutes','Treatments','Response'],sessionRows,[182,128,420,width-730]);}
  compactFacts([['COMPLETED SESSIONS',physio.completed],['PLANNED SESSIONS',physio.planned],['NEXT SESSION',physio.next||'Not recorded'],['PAIN SCORE',physio.pain||'Not recorded']]);
  for(const [k,v] of pairs)compactBlock(k,v);
  compactBlock('Home care',physio.home);
 }else if(layout==='physio'&&sessionRows.length){section('Session log');table(['Date','Minutes','Treatments','Response'],sessionRows,[198,144,347,width-689]);}
 if(layout==='physio'&&physio){/* all physio fields rendered compactly above */}
 else if(isLab){
  const get=k=>pairs.find(x=>x[0]===k)?.[1];
  const test=get('Performed test')||get('Ordered test'),result=get('Actual recorded result'),unit=get('Reported units'),range=get('Reference range');
  if(has(result)){
   const parts=result.split('\nParameter | Result | Unit | Reference range | Flag\n');
   const panel=parts.length===2?parts[1].split('\n').map(line=>line.split(' | ')):[];
   if(panel.length&&panel.every(r=>r.length===5)){
    section('Test results');table(['Parameter','Result','Unit','Reference range','Flag'],panel,[265,175,142,270,width-852]);
    writeBlock([test,parts[0],unit&&'Unit: '+unit,range&&'Reference range: '+range].filter(Boolean).join(' · '));
   }else{
    section('Test results');table(['Test / analyte','Result','Unit','Reference range'],[[test,result,unit,range]],[305,293,170,width-768]);
   }
  }
  const used=new Set(['Performed test','Actual recorded result','Reported units','Reference range']);
  const extras=pairs.filter(([k])=>!used.has(k));
  if(extras.length){section('Specimen & test details');table(['FIELD','RECORDED INFORMATION'],extras,[310,width-310]);}
 }else{
  const sectionsToShow=pairs.filter(([k,v])=>has(v));
  for(const [k,v] of sectionsToShow){section(k);writeBlock(v);}
 }
 if(signatureMark?.image){ensure(220);section(clinicianRoleLabel('DOCTOR VISUAL E-SIGNATURE',signatureMark?.professional_designation?signatureMark:professional).toUpperCase());ctx.drawImage(signatureMark.image,M,y,300,100);y+=112;writeBlock((signatureMark?.professional_designation&&signatureMark.professional_designation!=='Medical Doctor'?'Clinician-owned visual mark captured on ':'Doctor-owned visual mark captured on ')+String(signatureMark.captured_at||'')+'. Clinician name remains the official identity. Not a cryptographic digital signature.','22px sans-serif');}
 if(has(signatureEvidence)||doctor){ensure(layout==='physio'?95:145);rule(y+7);y+=32;if(doctor&&layout!=='physio'){for(const line of wrapped(clean(doctorLabel)+': '+doctor,width,'bold 26px sans-serif')){ensure(38);drawText(line,M,y+24,'bold 26px sans-serif');y+=38;}}if(has(signatureEvidence))writeBlock(signatureEvidence,'22px sans-serif');}
 finish();const blob=assembleInvoicePdf(pages);if(blob.size>5242880)throw Error('Report PDF exceeds 5 MB. Use a shorter report.');
 return new File([blob],'medical-report.pdf',{type:'application/pdf'});
}
