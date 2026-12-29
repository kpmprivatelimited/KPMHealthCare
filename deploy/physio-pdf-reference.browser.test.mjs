// Actual browser Canvas -> production PDF renderer, with wholly fictional
// samples. No authenticated portal, database, clinical, or network writes.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
const repo=fileURLToPath(new URL('..',import.meta.url)),auth=resolve(repo,'auth');
const server=createServer((req,res)=>{try{
 const pathname=new URL(req.url,'http://127.0.0.1').pathname;
 if(pathname==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset="utf-8"><title>Fictional physiotherapy PDF renderer verification</title>');return;}
 const file=resolve(repo,'.'+pathname);if(!file.startsWith(auth+'/')||!file.endsWith('.js'))throw Error();
 res.setHeader('Content-Type','text/javascript');res.end(readFileSync(file));
}catch{res.statusCode=404;res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port,artifact=resolve(process.env.ARTIFACT_DIR||'artifacts/physio-pdf-reference');
mkdirSync(artifact,{recursive:true});
let browser;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1280,height:900}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await page.route('**/*',route=>route.request().url().startsWith(url+'/')?route.continue():route.abort());
 await page.goto(url);
 const sample={layout:'physio',title:'Physiotherapy sessions',hospitalName:'Uma Physio Care',reportId:'DEMO-PT-018',reportDate:'2026-12-28',patientName:'Sample Patient A',mrn:'UMA-0101',doctorName:'A. Sample',doctorDesignation:'Physiotherapist',doctorRegistration:'DEMO-001',preview:true,isDemo:true,physio:{age:'32 years',sex:'Female',reference:'Nil',goal:'Track comfort during a regular working day.',completed:'3',planned:'6',next:'04 Jan 2027 · 10:30 am'},sessionRows:[['2026-12-21','30','Initial activity review','Personal goals recorded.'],['2026-12-24','30','Supervised activity practice','Completed the planned visit.'],['2026-12-28','30','Progress review','Reported better tolerance at work.']],sections:[['Course started','2026-12-21'],['Progress','Three visits are recorded. The patient would like to review longer tasks at the next session.']]};
 const canonical={...sample,reportId:'0af86304-d4ab-4c47-877d-8bfbada2b0dd',sections:[...sample.sections,['Course reference','b0b14a0a-f639-4ff2-9a9b-100f481fd8c2'],['Initial assessment','Illustrative baseline assessment.'],['Treatment process / care plan','Illustrative clinician-recorded care plan.']]};
 const result=await page.evaluate(async({sample,canonical})=>{
   const {createReportPdf}=await import('/auth/report-pdf.js');
   const demo=await import('/auth/demo/demo-assets/report-pdf.js');
   async function render(renderer,fixture,includeBytes=true){const file=renderer(fixture);const bytes=new Uint8Array(await file.arrayBuffer()),txt=new TextDecoder('latin1').decode(bytes);const count=Number(txt.match(/\/Type \/Pages \/Count (\d+)/)?.[1]);return {size:file.size,type:file.type,count,metadata:txt.match(/\/Title <[0-9a-f]+> \/Subject <[0-9a-f]+>/i)?.[0],bytes:includeBytes?[...bytes]:[]};}
   const basic=await render(createReportPdf,sample),record=await render(createReportPdf,canonical),mirror=await render(demo.createReportPdf,sample);
   const many={...canonical,physio:{...sample.physio,completed:'36',planned:'40'},sessionRows:Array.from({length:36},(_,i)=>['2026-12-28','30','Fictional Activity '+i,('Detailed fictional response '+i+'. ').repeat(14)+' END'+i])};
   return {basic,record,mirror,long:await render(createReportPdf,many,false)};
 },{sample,canonical});
 for(const key of ['basic','record','mirror']){assert.equal(result[key].type,'application/pdf');assert.equal(result[key].count,1);assert(result[key].size>10000&&result[key].size<5242880);assert(result[key].metadata);}
 assert.deepEqual(result.basic.bytes,result.mirror.bytes,'Production and demo must render identical fictional input the same way');
 const subject='Report reference: '+canonical.reportId+' | Course reference: b0b14a0a-f639-4ff2-9a9b-100f481fd8c2';
 const hex='FEFF'+Array.from(subject,c=>c.charCodeAt(0).toString(16).padStart(4,'0')).join('');
 assert(result.record.metadata.includes('/Subject <'+hex+'>'),'Full registry references must be present in PDF metadata');
 assert(result.long.count>1&&result.long.count<=20&&result.long.size<5242880);
 for(const [key,name] of [['basic','Physiotherapy-original-layout-SAMPLE'],['record','Physiotherapy-authorized-fields-SAMPLE']]){
   const pdf=Buffer.from(result[key].bytes);writeFileSync(resolve(artifact,name+'.pdf'),pdf);
   const header=pdf.toString('latin1').match(/<< \/Type \/XObject \/Subtype \/Image [^\n]+\/Length (\d+) >>\nstream\n/);
   assert(header,'Actual PDF page must contain a real raster image');
   const start=header.index+header[0].length,jpeg=pdf.subarray(start,start+Number(header[1]));
   assert.equal(jpeg[0],255);assert.equal(jpeg[1],216);writeFileSync(resolve(artifact,name+'.jpg'),jpeg);
 }
 assert.deepEqual(errors,[]);
 console.log('PASS original one-page browser PDF + clinically recorded notes and full metadata + demo parity + long-history pagination ('+result.long.count+' pages).');
}finally{if(browser)await browser.close();server.close();}
