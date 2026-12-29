import {clinicianDisplayName,clinicianRoleLabel} from './doctor-credentials.js?v=1';
import {resolveHospitalTheme} from './hospital-theme.js?v=physio-theme2';
import {assembleInvoicePdf} from './clinic-operations.js?v=physio-sessions1';

// Physio-only approved A4 layout. Positions and type sizes are in PDF points
// matching the approved sample; the existing PDF assembler receives high-res
// raster pages. Clinical fields are laid out before drawing so overflow is
// paginated without truncation and the final page count is accurate.
function createPhysioTreatmentPdf({patientName,mrn,reportDate,hospitalName,hospitalLogo,reportId,physio,doctorName,doctorDesignation,doctorQualification,doctorSpecialty,doctorRegistration,signatureEvidence,signatureMark,sections,sessionRows,preview,isDemo,theme}){
 const W=1240,H=1754,PW=595.28,PH=841.89,S=W/PW,M=40,R=PW-40,WIDTH=R-M,BODY_END=715;
 // The approved physiotherapy template is blue/green independently of the
 // portal theme. No hospital preference is changed; other layouts continue
 // to render their verified hospital palette.
 const accent='#1b5c91',secondary='#38a68b',navy='#17364b',ink='#293e4b',muted='#607684',pale='#edf2f6',line='#d5e0e4';
 const measureCanvas=document.createElement('canvas'),measure=measureCanvas.getContext('2d');if(!measure)throw Error('PDF generation unavailable');
 const safe=v=>String(v??'').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,' ').trim();
 const font=(size,bold=false)=>(bold?'bold ':'')+(size*S)+'px Arial, Helvetica, sans-serif';
 function width(v,size,bold=false){measure.font=font(size,bold);return measure.measureText(String(v)).width/S;}
 function wrap(value,max,size,bold=false){
  const out=[];for(const paragraph of safe(value).split('\n')){
   let row='';for(const word of paragraph.split(/\s+/)){const combined=row?row+' '+word:word;if(width(combined,size,bold)<=max){row=combined;continue;}if(row){out.push(row);row='';}for(const ch of Array.from(word)){if(row&&width(row+ch,size,bold)>max){out.push(row);row='';}row+=ch;}}out.push(row);
  }return out;
 }
 function dateLabel(v){const s=safe(v);if(/^\d{4}-\d{2}-\d{2}$/.test(s)){const [y,m,d]=s.split('-').map(Number),dt=new Date(Date.UTC(y,m-1,d));if(dt.getUTCFullYear()===y&&dt.getUTCMonth()===m-1&&dt.getUTCDate()===d)return String(d).padStart(2,'0')+' '+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][m-1]+' '+y;}return s||'Not recorded';}
 const pairs=(sections||[]).filter(x=>Array.isArray(x)&&safe(x[0])&&safe(x[1])).map(([k,v])=>[safe(k),safe(v)]),used=new Set();
 function collect(...labels){const set=new Set(labels.map(k=>k.toLowerCase())),values=[];for(let i=0;i<pairs.length;i++)if(set.has(pairs[i][0].toLowerCase())){used.add(i);if(!values.includes(pairs[i][1]))values.push(pairs[i][1]);}return values.join('\n');}
 const courseRef=collect('Course reference','Course ID'),courseStart=collect('Course started','Course start'),assessment=collect('Initial assessment'),plan=collect('Treatment process / care plan','Treatment process / plan','Treatment process','Care plan','Treatment plan'),progress=collect('Latest recorded progress','Progress / clinical response','Progress so far','Progress'),follow=collect('Next session / follow-up','Next review','Follow-up'),courseState=collect('Course status'),goalFromSection=collect('Functional goal'),goal=[safe(physio?.goal),goalFromSection].filter(Boolean).filter((x,i,a)=>a.indexOf(x)===i).join('\n'),reference=safe(physio?.reference)||'Nil',age=safe(physio?.age).replace(/^(\d+) years$/i,'$1')||'Not recorded',sex=safe(physio?.sex)||'Not recorded',ageSex=age==='Not recorded'&&sex==='Not recorded'?'Not recorded':age+' / '+sex;
 const completed=safe(physio?.completed),planned=safe(physio?.planned),count=/^\d+$/.test(completed)&&/^\d+$/.test(planned)?completed+' of '+planned:/^\d+$/.test(completed)?completed+' documented':'Not recorded';
 const name=safe(doctorName)||'Not recorded',qualification=[safe(doctorDesignation),safe(doctorQualification)].filter(Boolean).filter((x,i,a)=>a.indexOf(x)===i).join(', '),specialty=safe(doctorSpecialty),registration=safe(doctorRegistration),doctorLine=[name,qualification,specialty&&specialty!==doctorDesignation&&specialty!==doctorQualification?specialty:'',registration?'Reg. '+registration:''].filter(Boolean).join(' · ');
 // Keep the entire registry reference in the PDF Info dictionary; the printed
 // summary uses a compact display reference, never an invented serial.
 const reportReference=safe(reportId),uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,displayReference=uuid.test(reportReference)?'PT-'+reportReference.slice(0,8).toUpperCase()+'-'+reportReference.slice(-4).toUpperCase():reportReference||'Draft — not assigned';
 const signName=name+(safe(doctorQualification)?' ('+safe(doctorQualification)+')':safe(doctorDesignation)?' ('+safe(doctorDesignation)+')':'');
 let y=0,ops,pages=[];
 function rect(x,t,w,h,color,radius=0){ops.push(['rect',x,t,w,h,color,radius]);}
 function rule(t,color=line,x=M,w=WIDTH,thick=.65){rect(x,t,w,color===accent?Math.max(.85,thick):thick,color);}
 function txt(v,x,b,size=9.8,bold=false,color=ink,align='left'){ops.push(['text',String(v),align==='right'?x-width(v,size,bold):x,b,size,bold,color]);}
 function picture(img,x,t,w,h){ops.push(['image',img,x,t,w,h]);}
 function fitImage(img,x,t,w,h){const iw=img?.naturalWidth||img?.width,ih=img?.naturalHeight||img?.height;if(!iw||!ih)return false;const sc=Math.min(w/iw,h/ih),dw=iw*sc,dh=ih*sc;picture(img,x+(w-dw)/2,t+(h-dh)/2,dw,dh);return true;}
 function startPage(first=false){
  if(pages.length>=20)throw Error('Report exceeds the 20-page limit. Use a shorter report.');
  ops=[];pages.push(ops);rect(0,0,PW,PH,'#ffffff');rect(0,0,PW*.78,7,accent);rect(PW*.78,0,PW*.22,7,secondary);
  const brand=safe(hospitalName)||'Hospital',flag=isDemo?'SAMPLE':preview?'DRAFT':'';
  if(!fitImage(hospitalLogo,M,34,37,37)){rect(M,34,37,37,accent,8);rect(M+15,41,7,23,'#fff');rect(M+7,49,23,7,'#fff');}
  const brandLines=wrap(brand,flag?320:R-89,20,true);let by=48;
  for(const v of brandLines){txt(v,89,by,20,true,accent);by+=22;}
  txt('Physiotherapy',89,by-6,9,false,muted);
  if(flag){txt(flag,R,48,8.5,true,accent,'right');txt(preview?'Unsigned draft':'Fictional demonstration',R,61,8,false,muted,'right');}
  const top=Math.max(87,by+5);rule(top,accent);
  const headline='Physiotherapy sessions';
  let headingSize=22;while(width(headline,headingSize,true)>WIDTH-145&&headingSize>16)headingSize-=.5;
  txt(headline,M,top+41,headingSize,true,navy);
  let ry=top+26;txt('REFERENCE',R,ry,7.8,true,muted,'right');
  let refSize=10;while(width(displayReference,refSize,true)>140&&refSize>8)refSize=Math.max(8,refSize-.25);
  const refLines=width(displayReference,refSize,true)<=140?[displayReference]:wrap(displayReference,140,refSize,true);
  for(const v of refLines){ry+=18;txt(v,R,ry,refSize,true,accent,'right');}
  y=Math.max(top+64,ry+20);
  if(!first){txt('Continued • '+safe(patientName)+' | '+safe(mrn),M,y+12,9,false,muted);y+=27;}
 }
 function ensure(amount){if(y+amount>BODY_END)startPage(false);}
 function meta(){
  const columns=[['PATIENT',patientName,161],['PATIENT ID',mrn,121],['AGE / SEX',ageSex,101],['VISIT DATE',dateLabel(reportDate),WIDTH-383]];
  const lines=columns.map(([,v,w])=>wrap(v,w-22,10.4,true)),height=Math.max(55,41+Math.max(...lines.map(x=>x.length))*12.8);
  if(y+height>BODY_END)throw Error('Patient identifiers exceed the printable area.');
  rect(M,y,WIDTH,height,pale,7);let x=M;
  columns.forEach(([label,,w],j)=>{txt(label,x+11,y+18,7.8,true,muted);lines[j].forEach((v,i)=>txt(v,x+11,y+38+i*12.8,10.4,true,navy));x+=w;});
  y+=height+22;
  function labeled(label,value){const values=wrap(value,WIDTH-56,9.8);ensure(15);txt(label,M,y,10,true,accent);for(const v of values){ensure(14);txt(v,M+56,y,9.8,false,ink);y+=13;}y+=4;}
  const referring='Reference: '+reference;
  if(width(doctorLine,9.8)+width(referring,9.8)+68<=WIDTH){ensure(18);txt('Doctor',M,y,10,true,accent);txt(doctorLine,M+56,y,9.8,false,ink);txt(referring,R,y,9.8,false,muted,'right');y+=18;}
  else{labeled('Doctor',doctorLine);labeled('Reference',reference);}
  y-=4;rule(y);
  const facts=[['COURSE START',dateLabel(courseStart)],['SESSIONS RECORDED',count],['NEXT REVIEW',dateLabel(physio?.next)]],xs=[M,M+178,M+355],ws=[166,167,WIDTH-355];
  const factLines=facts.map(([,v],j)=>wrap(v,ws[j]-10,10.4));const h=Math.max(58,40+Math.max(...factLines.map(x=>x.length))*13);
  ensure(h+8);facts.forEach(([label],j)=>{txt(label,xs[j],y+20,7.8,true,muted);factLines[j].forEach((v,i)=>txt(v,xs[j],y+40+i*13,10.4,false,ink));});y+=h;rule(y);y+=19;
 }
 function heading(label){ensure(38);rect(M,y,2.5,13,accent,1);txt(label,M+9,y+11,12,true,accent);y+=23;}
 function block(label,value,space=9){if(!safe(value))return;heading(label);const lines=wrap(value,WIDTH,10.2);for(const v of lines){ensure(16);txt(v,M,y+10,10.2,false,ink);y+=16;}y+=space;}
 function log(){
  if(!sessionRows?.length)return;ensure(94);heading('Session log');const col=[103,67,170,WIDTH-340],headers=['Date','Minutes','Activity','Response'];
  // The reference row spacing is kept for routine visits. For extended
  // histories use a compact but still readable 9-point typesetting so all
  // genuinely recorded details stay available without excessive page waste.
  const dense=sessionRows.length>12||sessionRows.reduce((n,row)=>n+(Array.isArray(row)?row.map(safe).join('').length:0),0)>5000;
  const rowSize=dense?9:10,rowMin=dense?29:36,padding=dense?13:22,rowStep=dense?12.5:14,baseline=dense?16:20;
  function header(){ensure(67);rect(M,y,WIDTH,31,pale,6);let x=M;headers.forEach((v,i)=>{txt(v,x+7,y+19,9.6,true,accent);x+=col[i];});y+=31;}
  header();
  for(const [index,raw] of sessionRows.entries()){
   if(!Array.isArray(raw)||raw.length!==4)throw Error('Saved session fields unavailable.');
   const recorded=safe(raw[3]),next=safe(physio?.next);
   // The latest review date is already in the three-fact summary. Keep earlier
   // recorded next-review dates and every other response/clinical note.
   const response=index===sessionRows.length-1&&courseRef&&next?recorded.split('\n').filter(v=>v.trim()!=='Next review date: '+next).join('\n'):recorded;
   const row=[dateLabel(raw[0]),safe(raw[1]),safe(raw[2]),response||'—'],lines=row.map((v,i)=>wrap(v||'—',col[i]-14,rowSize,i===0));let offset=0;const max=Math.max(...lines.map(x=>x.length));
   while(offset<max){if(y+rowMin>BODY_END){startPage();heading('Session log (continued)');header();}
    const capacity=Math.floor((BODY_END-y-padding)/rowStep);if(capacity<1){startPage();heading('Session log (continued)');header();continue;}
    const take=Math.min(capacity,max-offset),height=Math.max(rowMin,padding+take*rowStep);if(y+height>BODY_END){startPage();heading('Session log (continued)');header();continue;}
    let x=M;lines.forEach((values,i)=>{values.slice(offset,offset+take).forEach((v,k)=>txt(v,x+7,y+baseline+k*rowStep,rowSize,i===0,ink));x+=col[i];});y+=height;rule(y);offset+=take;
   }
  }y+=21;
 }
 startPage(true);meta();
 block('Functional goal',goal,29);
 log();
 block('Progress so far',progress);
 // The compact original has no separate plan or repeated next-review block.
 // Preserve genuinely recorded extra clinical information in one concise
 // subordinate section, only when the underlying clinician supplied it.
 const next=safe(physio?.next),closed=courseState&&/^closed/i.test(courseState)?courseState:'';
 const latestResponse=courseRef&&Array.isArray(sessionRows)?safe(sessionRows.at(-1)?.[3]):'';
 const additional=[assessment&&assessment!==goal&&assessment!==progress?'Assessment: '+assessment:'',
  plan&&plan!==goal&&plan!==progress&&plan!==assessment?'Care plan: '+plan:'',
  follow&&follow!==next&&follow!==dateLabel(next)&&follow!==('Next session: '+dateLabel(next))?'Review instructions: '+follow:'',
  closed?'Course status: '+closed:'',
  safe(physio?.pain)&&!latestResponse.includes('Recorded pain score: '+safe(physio.pain))?'Pain score: '+safe(physio.pain):'',
  safe(physio?.home)&&!latestResponse.includes('Recorded home care: '+safe(physio.home))?'Home care: '+safe(physio.home):'',
  ...pairs.filter((_,i)=>!used.has(i)).map(([k,v])=>k+': '+v)].filter(Boolean);
 if(additional.length)block('Additional clinical notes',additional.join('\n'));
 // Bottom sign-off: blank signature line is not a fabricated signature.
 const signLines=wrap(signName,WIDTH-175,10,true),evidenceLines=signatureEvidence?wrap(signatureEvidence,WIDTH,7.4):[];
 const signHeight=Math.max(62,32+signLines.length*12+evidenceLines.length*9);
 if(y>PH-111-signHeight+62)startPage();
 let sy=Math.min(731,PH-49-signHeight);rule(sy);txt('Doctor',M,sy+20,8.5,true,muted);signLines.forEach((v,i)=>txt(v,M,sy+36+i*12,10,true,navy));
 const sameSigner=signatureMark?.image&&safe(signatureMark.signer_name)&&safe(signatureMark.signer_name)===safe(doctorName);
 if(sameSigner){fitImage(signatureMark.image,R-147,sy+2,147,35);txt('Doctor’s recorded visual mark',R,sy+48,8.5,false,muted,'right');}
 else{rule(sy+24,muted,R-147,147,.6);txt('Doctor’s own signature',R,sy+38,8.5,false,muted,'right');}
 evidenceLines.forEach((v,i)=>txt(v,M,Math.max(sy+49,sy+36+signLines.length*12)+i*9,7.4,false,muted));
 const total=pages.length,encoded=[];
 for(let i=0;i<total;i++){
  ops=pages[i];rule(793,accent);txt(isDemo?'SAMPLE ONLY  |  Not for medical care':preview?'DRAFT  |  Not released — review only':'Confidential patient report',M,809,7.8,false,muted);txt('Page '+(i+1)+' of '+total,R,809,7.8,false,muted,'right');
  const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;const ctx=canvas.getContext('2d');if(!ctx)throw Error('PDF generation unavailable');
  for(const operation of ops){const [kind,...a]=operation;if(kind==='rect'){const [x,t,w,h,color,rad]=a;ctx.fillStyle=color;if(rad&&typeof ctx.roundRect==='function'){ctx.beginPath();ctx.roundRect(x*S,t*S,w*S,h*S,rad*S);ctx.fill();}else if(h<1)ctx.fillRect(Math.round(x*S),Math.round(t*S),Math.round(w*S),Math.max(1,Math.round(h*S)));else ctx.fillRect(x*S,t*S,w*S,h*S);}
   else if(kind==='text'){const [v,x,b,size,bold,color]=a;ctx.font=font(size,bold);ctx.fillStyle=color;ctx.fillText(v,x*S,b*S);}
   else if(kind==='image'){const [img,x,t,w,h]=a;ctx.drawImage(img,x*S,t*S,w*S,h*S);}}
  const url=canvas.toDataURL('image/jpeg',.9);if(!url.startsWith('data:image/jpeg;base64,'))throw Error('Local report PDF encoder unavailable');encoded.push({width:W,height:H,bytes:Uint8Array.from(atob(url.split(',')[1]),c=>c.charCodeAt(0))});canvas.width=canvas.height=1;
 }
 measureCanvas.width=measureCanvas.height=1;
 const blob=assembleInvoicePdf(encoded,{title:'Physiotherapy sessions',subject:[reportReference?'Report reference: '+reportReference:'',courseRef?'Course reference: '+courseRef:''].filter(Boolean).join(' | ')});if(blob.size>5242880)throw Error('Report PDF exceeds 5 MB. Use a shorter report.');return new File([blob],'physiotherapy-report.pdf',{type:'application/pdf'});
}

// Consultation reference: one compact A4 page for a normal encounter, hospital
// logo/header, four patient facts, doctor/reference row, and clinical notes.
// Preserve every recorded clinical field; additional pages are automatic.
// The same layout renders the unsigned draft, the saved clinician record and
// the immutable explicitly released snapshot. No draft is ever signed.
function createConsultationReportPdf({patientName,mrn,patientAge,reportDate,hospitalName,hospitalLogo,hospitalSubtitle,doctorName,doctorDesignation,doctorQualification,doctorSpecialty,doctorRegistration,signatureEvidence,signatureMark,sections,reportId,releaseRef,releasedAt,preview,isDemo,theme}){
 const palette=resolveHospitalTheme(theme),W=1240,H=1754,M=62,R=W-M,WIDTH=R-M,END=H-205;
 const accent=palette.accent,navy=palette.navy,muted=palette.muted,pale=palette.pale,line=palette.line;
 const safe=v=>String(v??'').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,' ').trim();
 const doctor=clinicianDisplayName(doctorName,{professional_designation:doctorDesignation,professional_qualification:doctorQualification});
 const clinician=[doctor,doctorSpecialty&&doctorSpecialty!==doctorDesignation&&doctorSpecialty!==doctorQualification?doctorSpecialty:'',doctorRegistration?'Reg. '+doctorRegistration:''].filter(Boolean).join(' · ');
 let canvas,ctx,y=0,index=0;const pages=[];
 const font=(size,bold=false)=>(bold?'bold ':'')+size+'px Arial, Helvetica, sans-serif';
 function text(v,x,at,size=27,bold=false,color=navy,align='left'){ctx.font=font(size,bold);ctx.fillStyle=color;ctx.textAlign=align;ctx.fillText(safe(v),x,at);ctx.textAlign='left';}
 function rule(at,color=line){ctx.fillStyle=color;ctx.fillRect(M,at,WIDTH,3);}
 function wrap(v,max,size=27,bold=false){ctx.font=font(size,bold);const out=[];for(const paragraph of safe(v).split('\n')){let row='';for(const word of paragraph.trim().split(/\s+/)){const combined=row?row+' '+word:word;if(ctx.measureText(combined).width<=max){row=combined;continue;}if(row){out.push(row);row='';}for(const ch of Array.from(word)){if(row&&ctx.measureText(row+ch).width>max){out.push(row);row='';}row+=ch;}}out.push(row);}return out;}
 function dateText(v){const str=safe(v);if(/^\d{4}-\d{2}-\d{2}/.test(str)){const dt=new Date(str.length===10?str+'T00:00:00+05:30':str);if(Number.isFinite(+dt))return dt.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'Asia/Kolkata'});}return str||'Not recorded';}
 function fit(img,x,t,w,h){const iw=img?.naturalWidth||img?.width,ih=img?.naturalHeight||img?.height;if(!iw||!ih)return false;const scale=Math.min(w/iw,h/ih),dw=iw*scale,dh=ih*scale;ctx.drawImage(img,x+(w-dw)/2,t+(h-dh)/2,dw,dh);return true;}
 function finish(){if(!canvas)return;rule(H-99,accent);text(safe(hospitalName)||'Hospital',W/2,H-60,28,true,navy,'center');text(preview?'DRAFT · UNSIGNED · NOT RELEASED':isDemo?'SAMPLE ONLY · NOT FOR MEDICAL CARE':releasedAt?'Confidential · Explicitly released':'Confidential · Recorded consultation',M,H-28,19,false,muted);text('Page '+index,R,H-28,19,false,muted,'right');const uri=canvas.toDataURL('image/jpeg',.9);if(!uri.startsWith('data:image/jpeg;base64,'))throw Error('Local report PDF encoder unavailable');pages.push({width:W,height:H,bytes:Uint8Array.from(atob(uri.split(',')[1]),v=>v.charCodeAt(0))});canvas.width=canvas.height=1;canvas=null;}
 function start(first=false){finish();if(pages.length>=20)throw Error('Report exceeds the 20-page limit. Use a shorter report.');canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;ctx=canvas.getContext('2d');if(!ctx)throw Error('PDF generation is unavailable on this device');index++;ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);
  if(!fit(hospitalLogo,M+26,50,105,100)){ctx.fillStyle=accent;ctx.fillRect(M+35,56,88,88);ctx.fillStyle='#fff';ctx.fillRect(M+70,68,18,64);ctx.fillRect(M+47,91,64,18);}
  ctx.fillStyle=accent;ctx.fillRect(M+150,53,3,104);const flag=preview?'UNSIGNED DRAFT':isDemo?'SAMPLE':'',brand=wrap(safe(hospitalName)||'Hospital',WIDTH-180-(flag?210:0),44,true);let by=94;
  for(const row of brand){text(row,M+180,by,44,true);by+=49;}if(safe(hospitalSubtitle)){for(const row of wrap(hospitalSubtitle,WIDTH-180,30)){text(row,M+180,by,30,false,muted);by+=36;}}
  if(flag){ctx.fillStyle=pale;ctx.fillRect(R-194,32,194,44);text(flag,R-12,61,20,true,accent,'right');}
  const header=Math.max(181,by+7);rule(header,accent);y=header+26;
  if(!first){let sy=y+25;for(const row of wrap('Continued · '+patientName+' · '+mrn,WIDTH,23,true)){text(row,M,sy,23,true,muted);sy+=32;}y=sy+10;}
 }
 function ensure(amount){if(y+amount>END)start(false);}
 start(true);
 const age=safe(patientAge),cols=[['Patient',patientName,350],['ID / MRN',mrn,250],['Age',age||'—',180],['Date',dateText(reportDate),WIDTH-780]];
 let cx=M;const wrapped=cols.map(([,value,w])=>wrap(value,w-33,27,true));const h=Math.max(104,67+Math.max(...wrapped.map(v=>v.length))*34);if(y+h>END)throw Error('Patient identifiers exceed the printable area.');ctx.fillStyle=pale;ctx.fillRect(M,y,WIDTH,h);cols.forEach(([label,,w],i)=>{if(i){ctx.fillStyle=line;ctx.fillRect(cx,y+15,2,h-30);}text(label,cx+17,y+30,22,false,muted);wrapped[i].forEach((v,j)=>text(v,cx+17,y+69+j*34,27,true));cx+=w;});y+=h+30;
 const doctorLines=wrap('Doctor: '+(clinician||'Not recorded'),WIDTH-260,26,true);for(const [i,l] of doctorLines.entries())text(l,M,y+26+i*33,26,true);text('Reference: Nil',R,y+26,25,false,muted,'right');y+=Math.max(52,doctorLines.length*33+20);rule(y,accent);y+=29;
 const blocks=(sections||[]).filter(v=>Array.isArray(v)&&safe(v[0])&&safe(v[1]));
 function heading(label){ensure(90);for(const l of wrap(label,WIDTH,34,true)){ensure(47);text(l,M,y+34,34,true);y+=45;}y+=4;}
 function body(value){for(const l of wrap(value,WIDTH,28)){ensure(42);text(l,M,y+28,28,false,navy);y+=39;}y+=19;}
 heading('Consultation notes');
 if(!blocks.length&&preview)body('No clinical comments entered yet.');
 for(const [label,value] of blocks){heading(label);body(value);}
 if(releasedAt&&!preview){heading('Release');body('Explicitly released: '+safe(releasedAt));}
 // Keep the existing truthful sign-off and recorded attestation. Never render
 // a visual signature mark for a draft, even if one was accidentally supplied.
 const evidence=safe(signatureEvidence),mark=!preview&&signatureMark?.image&&safe(signatureMark.signer_name)===safe(doctorName)?signatureMark.image:null;
 const evidenceLines=wrap(evidence,WIDTH,20,false),signHeight=125+evidenceLines.length*26;ensure(signHeight);y=Math.max(y,Math.min(END-signHeight,H-318));if(mark){fit(mark,R-362,y,350,80);text('Recorded doctor visual mark',R,y+105,21,false,muted,'right');}
 else{ctx.fillStyle=line;ctx.fillRect(R-355,y+66,355,2);text(preview?'Unsigned draft — doctor signature not applied':'Treating doctor signature',R,y+99,21,false,muted,'right');}
 y+=120;for(const l of evidenceLines){ensure(28);text(l,M,y+21,20,false,muted);y+=26;}
 finish();const subject=[reportId?'Consultation reference: '+reportId:'',releaseRef?'Release reference: '+releaseRef:''].filter(Boolean).join(' | ');
 const blob=assembleInvoicePdf(pages,{title:'Consultation notes',subject});if(blob.size>5242880)throw Error('Report PDF exceeds 5 MB. Use a shorter report.');return new File([blob],'consultation-report.pdf',{type:'application/pdf'});
}

// Reference-aligned report layout. Render only values present in the authorized
// record or clinician-entered report fields. Existing uploaded PDFs are untouched.
export function createReportPdf({title,patientName,mrn,category,reportDate,hospitalName,hospitalLogo=null,reportId=null,physio=null,patientAge=null,hospitalSubtitle=null,releaseRef=null,releasedAt=null,doctorName,doctorDesignation,doctorQualification,doctorSpecialty,doctorRegistration,doctorLabel='Doctor',signatureEvidence,signatureMark=null,sections=[],layout='',sessionRows=[],preview=false,isDemo=false,theme='teal'}){
 isDemo=isDemo||/^\/auth\/demo(?:\/|$)/.test(globalThis.location?.pathname||'');
 if(!String(title||'').trim()||!String(patientName||'').trim()||!String(mrn||'').trim())throw Error('Report title and verified patient identity are required');
 if(layout==='consultation')return createConsultationReportPdf({patientName,mrn,patientAge,reportDate,hospitalName,hospitalLogo,hospitalSubtitle,doctorName,doctorDesignation,doctorQualification,doctorSpecialty,doctorRegistration,signatureEvidence,signatureMark,sections,reportId,releaseRef,releasedAt,preview,isDemo,theme});
 if(layout==='physio'&&physio)return createPhysioTreatmentPdf({patientName,mrn,reportDate,hospitalName,hospitalLogo,reportId,physio,doctorName,doctorDesignation,doctorQualification,doctorSpecialty,doctorRegistration,signatureEvidence,signatureMark,sections,sessionRows,preview,isDemo,theme});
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
