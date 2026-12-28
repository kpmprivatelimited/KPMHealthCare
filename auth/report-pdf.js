import {clinicianDisplayName,clinicianRoleLabel} from './doctor-credentials.js?v=1';
import {resolveHospitalTheme} from './hospital-theme.js?v=full-theme2';
import {assembleInvoicePdf} from './clinic-operations.js?v=full-theme2';

// Reference-aligned report layout. Render only values present in the authorized
// record or clinician-entered report fields. Existing uploaded PDFs are untouched.
export function createReportPdf({title,patientName,mrn,category,reportDate,hospitalName,doctorName,doctorDesignation,doctorQualification,doctorSpecialty,doctorRegistration,doctorLabel='Doctor',signatureEvidence,signatureMark=null,sections=[],isDemo=false,theme='teal'}){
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
 const reportHeading=isLab?'LABORATORY REPORT':isImaging?'IMAGING REPORT':isConsult?'CONSULTATION REPORT':'MEDICAL REPORT';
 const professional={professional_designation:doctorDesignation,professional_qualification:doctorQualification},doctor=has(doctorName)?clinicianDisplayName(doctorName,professional):'';doctorLabel=clinicianRoleLabel(doctorLabel,professional);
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
  drawText(isDemo?'SAMPLE ONLY • NOT FOR MEDICAL CARE':'KPM Health Care • Confidential patient report',M,H-77,'22px sans-serif',muted);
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
  ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);ctx.fillStyle=teal;ctx.fillRect(M,48,76,76);ctx.fillStyle='#fff';ctx.fillRect(M+30,59,16,54);ctx.fillRect(M+11,78,54,16);
  const brand=clean(hospitalName)||'KPM Health Care';let by=76;
  for(const line of wrapped(brand,isDemo?width-300:width-110,'bold 35px sans-serif')){drawText(line,M+100,by,'bold 35px sans-serif',teal);by+=39;}
  drawText('KPM HEALTH CARE',M+100,by+5,'22px sans-serif',muted);
  if(isDemo){ctx.fillStyle=mint;ctx.fillRect(right-174,51,174,47);drawText('SAMPLE',right-147,84,'bold 25px sans-serif',teal);}
  const top=Math.max(145,by+24);rule(top);centered(reportHeading,top+58,'bold 42px sans-serif');
  y=top+87;
  if(index>1){for(const line of wrapped(clean(patientName)+' • MRN '+clean(mrn),width,'24px sans-serif')){drawText(line,M,y+21,'24px sans-serif',muted);y+=32;}y+=14;}
 }
 const ensure=n=>{if(y+n>footer)newPage();};
 function section(label){ensure(78);drawText(label,M,y+34,'bold 31px sans-serif');y+=55;}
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
 newPage();
 if(doctor){const line=clean(doctorLabel)+': '+doctor+(has(doctorSpecialty)?' • '+clean(doctorSpecialty):'');for(const t of wrapped(line,width,'bold 27px sans-serif')){drawText(t,M,y+30,'bold 27px sans-serif');y+=38;}if(has(doctorRegistration)){drawText('Registration: '+clean(doctorRegistration),M,y+25,'24px sans-serif',muted);y+=38;}y+=10;}
 section('PATIENT & REPORT DETAILS');
 const meta=[['Patient name',patientName],['MRN',mrn],['Report title',title],...(has(reportDate)?[['Report date',reportDate]]:[]),...(has(category)?[['Report category',category]]:[])];
 table(['DETAIL','INFORMATION'],meta,[310,width-310]);
 if(isLab){
  const get=k=>pairs.find(x=>x[0]===k)?.[1];
  const test=get('Performed test')||get('Ordered test'),result=get('Actual recorded result'),unit=get('Reported units'),range=get('Reference range');
  if(has(result)){section('TEST RESULTS');table(['TEST / ANALYTE','RESULT','UNIT','REFERENCE RANGE'],[[test,result,unit,range]],[305,293,170,width-768]);}
  const used=new Set(['Performed test','Actual recorded result','Reported units','Reference range']);
  const extras=pairs.filter(([k])=>!used.has(k));
  if(extras.length){section('SPECIMEN & TEST DETAILS');table(['FIELD','RECORDED INFORMATION'],extras,[310,width-310]);}
 }else{
  const sectionsToShow=pairs.filter(([k,v])=>has(v));
  for(const [k,v] of sectionsToShow){section(k.toUpperCase());writeBlock(v);}
 }
 if(signatureMark?.image){ensure(220);section(clinicianRoleLabel('DOCTOR VISUAL E-SIGNATURE',signatureMark?.professional_designation?signatureMark:professional).toUpperCase());ctx.drawImage(signatureMark.image,M,y,300,100);y+=112;writeBlock((signatureMark?.professional_designation&&signatureMark.professional_designation!=='Medical Doctor'?'Clinician-owned visual mark captured on ':'Doctor-owned visual mark captured on ')+String(signatureMark.captured_at||'')+'. Clinician name remains the official identity. Not a cryptographic digital signature.','22px sans-serif');}
 if(has(signatureEvidence)||doctor){ensure(100);rule(y+7);y+=32;if(doctor){for(const line of wrapped(clean(doctorLabel)+': '+doctor,width,'bold 26px sans-serif')){ensure(38);drawText(line,M,y+24,'bold 26px sans-serif');y+=38;}}if(has(signatureEvidence))writeBlock(signatureEvidence,'22px sans-serif');}
 finish();const blob=assembleInvoicePdf(pages);if(blob.size>5242880)throw Error('Report PDF exceeds 5 MB. Use a shorter report.');
 return new File([blob],'medical-report.pdf',{type:'application/pdf'});
}
