import {createReportPdf} from '../auth/report-pdf.js?v=physio-reference2';
const fixture={
  "layout": "physio",
  "title": "Physiotherapy course report",
  "hospitalName": "Sample Physio Care",
  "patientName": "Sample Patient A",
  "mrn": "DEMO-PATIENT-018",
  "reportDate": "2026-12-28",
  "reportId": "DEMO-PT-018",
  "doctorName": "Sample clinician",
  "doctorDesignation": "Physiotherapist",
  "doctorQualification": "SAMPLE BPT",
  "physio": {
    "age": "32 years",
    "sex": "Female",
    "reference": "Nil",
    "goal": "Patient-specific functional goal entered by the treating doctor.",
    "planned": "6",
    "completed": "3",
    "next": "2027-01-04",
    "home": "",
    "pain": ""
  },
  "sections": [
    [
      "Course reference",
      "DEMO-COURSE-018"
    ],
    [
      "Course started",
      "2026-12-21"
    ],
    [
      "Treatment process / care plan",
      "Doctor-selected treatment names, planned procedure and instructions."
    ],
    [
      "Latest recorded progress",
      "Progress and response as recorded by the treating doctor."
    ],
    [
      "Next session / follow-up",
      "Next visit date, planned treatment and follow-up notes."
    ]
  ],
  "sessionRows": [
    [
      "2026-12-21",
      "30",
      "Treatment A (sample)",
      "Response recorded"
    ],
    [
      "2026-12-24",
      "30",
      "Treatment A, Treatment B",
      "Response recorded"
    ],
    [
      "2026-12-28",
      "30",
      "Treatment B (sample)",
      "Progress recorded"
    ]
  ],
  "isDemo": true,
  "preview": true,
  "theme": {
    "key": "custom",
    "customColor": "#1b5c91",
    "secondaryColor": "#38a68b"
  },
  "signatureEvidence": ""
};
const captures=[],original=HTMLCanvasElement.prototype.toDataURL;
try{
 HTMLCanvasElement.prototype.toDataURL=function(...args){const value=original.apply(this,args);if(this.width===1240&&this.height===1754&&value.startsWith('data:image/jpeg;base64,'))captures.push(value);return value;};
 const file=createReportPdf(fixture);const url=URL.createObjectURL(file);const link=document.getElementById('pdf');
 link.href=url;link.download='Physiotherapy-reference-renderer-proof.pdf';link.hidden=false;
 const image=document.getElementById('image');image.src=captures[0];image.hidden=false;
 document.getElementById('status').textContent='Actual portal PDF renderer: '+captures.length+' A4 page(s), '+file.size+' PDF bytes. Synthetic-only proof.';
 window.__physioRendererProof={pages:captures.length,size:file.size,name:file.name,pdfUrl:url};
 if(captures.length!==1||file.type!=='application/pdf')throw Error('Expected a one-page PDF');
}catch(e){document.getElementById('status').textContent='Render failed: '+e.message;throw e;}
finally{HTMLCanvasElement.prototype.toDataURL=original;}
