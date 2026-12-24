// Synthetic browser test only. Uses no live credentials or hosted endpoints.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID, createHmac, createHash } from 'node:crypto';
import { readFileSync, writeFileSync, cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, extname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright';
import { build } from 'esbuild';

if (process.env.GITHUB_ACTIONS !== 'true' || process.env.RUNNER_ENVIRONMENT !== 'github-hosted' ||
    process.env.GITHUB_REF !== 'refs/heads/qa/synthetic-browser-rehearsal' ||
    process.env.GITHUB_REPOSITORY !== 'kpmprivatelimited/KPMHealthCare')
  throw Error('Only the designated disposable GitHub-hosted test runner may execute this script.');
const root = resolve(process.env.KPM_REPO_ROOT);
const api = 'http://127.0.0.1:54321', origin = 'http://127.0.0.1:8017';
const db = 'supabase_db_kpm-health-care';
const temp = mkdtempSync(join(tmpdir(), 'kpm-browser-'));
const roles = ['hospital_admin','receptionist','doctor','nurse','lab_technician','pharmacist','accountant','patient'];
const expectedNav = {
  hospital_admin:['patients','appointments','consultation','lab','reports','prescriptions','pharmacy','followups','billing','notifications','patient-app'],
  receptionist:['patients','appointments','followups','billing','notifications'],
  doctor:['patients','appointments','consultation','lab','reports','prescriptions','followups','notifications'],
  nurse:['patients','appointments','consultation','reports','followups','notifications'],
  lab_technician:['lab','reports','notifications'],
  pharmacist:['prescriptions','pharmacy','notifications'],
  accountant:['billing','notifications'],
  patient:['patient-app']
};
const ids = Object.fromEntries(roles.map(r=>[r,null]));
const a = randomUUID(), b = randomUUID(), pa = randomUUID(), pb = randomUUID();
const password = 'Kpm!'+randomBytes(24).toString('hex');
const email = r=>'kpm-browser-'+r.replaceAll('_','-')+'@example.com';
let server,browser,step='initialization';
const psql = sql => execFileSync('docker',['exec','-i',db,'psql','-X','-q','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres'],{input:sql,stdio:['pipe','pipe','pipe']});
const scalar = sql => execFileSync('docker',['exec','-i',db,'psql','-X','-qAt','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres'],{input:sql,stdio:['pipe','pipe','pipe']}).toString().trim();
function totp(secret){
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let value=0,bits=0; const bytes=[];
  for(const char of secret.toUpperCase().replace(/=+$/,'')){const digit=alphabet.indexOf(char);assert(digit>=0);value=(value<<5)|digit;bits+=5;if(bits>=8){bytes.push((value>>>(bits-8))&255);bits-=8;}}
  const msg=Buffer.alloc(8);msg.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
  const mac=createHmac('sha1',Buffer.from(bytes)).update(msg).digest();const offset=mac[mac.length-1]&15;
  return String((mac.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
}
async function textVisible(page, text, timeout=25000){await page.getByText(text,{exact:true}).first().waitFor({state:'visible',timeout});}
async function tableContains(page, value){await page.locator('#clinical-workspace').getByText(value,{exact:true}).first().waitFor({state:'visible',timeout:25000});}
async function moduleOpen(page,id,expected='Authorized records loaded. Up to 250 per table; not a complete export.'){
  await page.locator('#clinical-nav [data-tab="'+id+'"]').click();
  await textVisible(page,'Clinical access verified');
  await textVisible(page,expected);
}
async function form(page,title,fill,button){
  const f=page.locator('#clinical-workspace form').filter({has:page.getByRole('heading',{name:title,exact:true})});
  await f.waitFor({state:'visible'});await fill(f);await f.getByRole('button',{name:button,exact:true}).click();
}
async function signIn(role,checkHold=false){
  step='browser sign-in '+role;const ctx=await browser.newContext({timezoneId:'Asia/Kolkata',acceptDownloads:true});
  await ctx.route('**/*',async route=>{const u=new URL(route.request().url());if(u.origin===api || u.origin===origin)await route.continue();else await route.abort();});
  const page=await ctx.newPage();page.on('dialog',d=>d.accept());
  page.on('response',r=>{const u=new URL(r.url());if(u.origin!==api||r.status()<400)return;const area=u.pathname.startsWith('/storage/v1/')?'storage':u.pathname.startsWith('/rest/v1/reports')?'reports':u.pathname.startsWith('/rest/v1/rpc/')?'rpc':u.pathname.startsWith('/auth/v1/')?'auth':u.pathname.startsWith('/functions/v1/')?'function':'data api';console.log('Local API '+area+' HTTP '+r.status());if(area==='reports')void r.json().then(x=>{if(/^[0-9A-Z]{5}$/.test(x.code||''))console.log('Local reports SQLSTATE '+x.code);}).catch(()=>{});});
  await page.goto(origin+'/auth/production-setup.html');await page.locator('#login').waitFor({state:'visible'});
  await page.locator('#email').fill(email(role));await page.locator('#password').fill(password);
  await page.locator('#login button[type=submit]').click();await page.locator('#production-sidebar').waitFor({state:'visible',timeout:30000});
  if(checkHold){step='AAL1 clinical denial';await page.locator('#clinical-nav [data-tab="patients"]').click();await textVisible(page,'Clinical operations unavailable');assert.equal(await page.locator('#clinical-workspace form').count(),0);console.log('PASS: password-only session cannot open clinical records');await page.locator('#nav-overview').click();}
  step='MFA enrollment and TOTP challenge '+role;await page.locator('#dashboard-mfa-action').click();await page.locator('#start-enrollment').click();
  await page.locator('#setup-key').waitFor({state:'visible'});const secret=(await page.locator('#setup-key').textContent()).trim();
  assert(secret.length>10);if(Date.now()%30000>27000)await new Promise(r=>setTimeout(r,3500));
  await page.locator('#factor').fill(totp(secret));await page.locator('#verify button[type=submit]').click();
  await page.locator('#production-sidebar').waitFor({state:'visible',timeout:30000});
  await textVisible(page,'2FA enabled');
  const nav=await page.locator('#clinical-nav button').evaluateAll(bs=>bs.map(b=>b.dataset.tab));
  assert.deepEqual(nav.sort(),expectedNav[role].sort());
  assert.equal(await page.getByText('Browser fixture B',{exact:true}).count(),0);
  console.log('PASS: real local Auth, TOTP and role-scoped navigation — '+role);
  return {page,ctx};
}
async function close(session){await session.page.locator('#sidebar-signout').click();await session.page.locator('#login').waitFor({state:'visible'});await session.ctx.close();}
try{
  step='local API verification';const cfg=JSON.parse(execFileSync('supabase',['status','-o','json'],{cwd:root,stdio:['ignore','pipe','pipe']}).toString());
  assert(['http://127.0.0.1:54321','http://localhost:54321'].includes(cfg.API_URL));
  const anon=cfg.ANON_KEY||cfg.PUBLISHABLE_KEY, service=cfg.SERVICE_ROLE_KEY||cfg.SECRET_KEY;assert(anon&&service);
  step='local overlays';
  for(const f of ['production-mfa.sql','production-clinical-foundation.sql','production-care-team-assignments.sql','production-patient-account-provisioning.sql','production-active-staff-management.sql'])psql(readFileSync(join(root,'deploy',f)));
  // Candidate for local validation only: avoid recursive RLS expansion when report
  // release checks storage.objects, whose gate previously selected public.reports.
  // report_access is the existing exact-object ownership/assignment check; the
  // restrictive clinical gate still requires AAL2 and an approved active tenant.
  // Existing restrictive MFA and permissive upload/download policies are unchanged.
  step='candidate offline report gate';
  psql(`alter policy clinical_release_gate on storage.objects
  using (bucket_id <> 'kpm-medical-reports' or (
    kpm_private.report_access(name,false) and
    case when split_part(name,'/',1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then kpm_private.clinical_ready(split_part(name,'/',1)::uuid) else false end))
  with check (bucket_id <> 'kpm-medical-reports' or (
    kpm_private.report_access(name,false) and
    case when split_part(name,'/',1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then kpm_private.clinical_ready(split_part(name,'/',1)::uuid) else false end));`);
  step='candidate read-only backup RLS';psql(readFileSync(join(root,'qa/report-backup-reader-candidate.sql')));
  const admin=createClient(api,service,{auth:{persistSession:false,autoRefreshToken:false}});
  step='ephemeral local accounts';for(const role of roles){const {data,error}=await admin.auth.admin.createUser({email:email(role),password,email_confirm:true});if(error||!data.user?.id)throw Error('Account creation failed');ids[role]=data.user.id;assert(/^[0-9a-f-]{36}$/.test(ids[role]));}
  step='local fixture setup';
  psql(`insert into public.hospitals(id,name,code,active) values ('${a}','Browser fixture A','BROWSER-A',true),('${b}','Browser fixture B','BROWSER-B',true);
  insert into public.memberships(hospital_id,user_id,role,active) values ${roles.map(r=>`('${a}','${ids[r]}','${r}',true)`).join(',')};
  insert into kpm_private.clinical_release_approvals(hospital_id,approved_by,security_reviewed,privacy_reviewed,recovery_tested,clinical_accepted,billing_reconciled) values('${a}','${ids.hospital_admin}',true,true,true,true,true);
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values ${roles.filter(r=>r!=='patient').map(r=>`('${a}','${ids.hospital_admin}','${r==='hospital_admin'?'hospital_admin_onboarding':'staff_onboarding_'+r}','APPROVE','${ids[r]}')`).join(',')};
  insert into public.patients(hospital_id,id,mrn,full_name) values('${a}','${pa}','BROWSER-A-001','Browser patient A'),('${b}','${pb}','BROWSER-B-001','Browser patient B');
  insert into public.patient_accounts(hospital_id,patient_id,user_id) values('${a}','${pa}','${ids.patient}');
  insert into public.care_assignments(hospital_id,patient_id,user_id) values ${['doctor','nurse','lab_technician','pharmacist'].map(r=>`('${a}','${pa}','${ids[r]}')`).join(',')};
  insert into public.staff_profiles(hospital_id,user_id,role,display_name) values('${a}','${ids.doctor}','doctor','Browser doctor');`);
  step='local-only frontend build';mkdirSync(join(temp,'auth'));for(const f of ['production-setup.html','production-setup.js','clinical-workspace.js','dashboard.css'])cpSync(join(root,'auth',f),join(temp,'auth',f));
  for(const f of ['production-setup.html','production-setup.js','clinical-workspace.js']){
    const path=join(temp,'auth',f);let s=readFileSync(path,'utf8').replaceAll('https://whkiqnytlecomiucyyeg.supabase.co',api);
    if(f==='production-setup.js'){
      s=s.replace("https://esm.sh/@supabase/supabase-js@2.49.4","./supabase-local.js").replace(/const publicKey="[^"]+";/,'const publicKey='+JSON.stringify(anon)+';');
      assert(s.includes('const publicKey='+JSON.stringify(anon)+';')&&s.includes('./supabase-local.js'));
    }
    assert(!s.includes('supabase.co'));writeFileSync(path,s);
  }
  await build({stdin:{contents:"export {createClient} from '@supabase/supabase-js';",resolveDir:process.cwd()},bundle:true,format:'esm',platform:'browser',outfile:join(temp,'auth','supabase-local.js'),logLevel:'silent'});
  const types={'.js':'text/javascript','.html':'text/html','.css':'text/css'};
  server=createServer((req,res)=>{const p=new URL(req.url,origin).pathname;const allow=['/auth/production-setup.html','/auth/production-setup.js','/auth/clinical-workspace.js','/auth/dashboard.css','/auth/supabase-local.js'];if(!allow.includes(p)){res.writeHead(404);res.end();return;}res.writeHead(200,{'Content-Type':types[extname(p)],'Cache-Control':'no-store'});res.end(readFileSync(join(temp,p)));});
  await new Promise(r=>server.listen(8017,'127.0.0.1',r));browser=await chromium.launch({headless:true});

  const adminSession=await signIn('hospital_admin',true);
  step='administrator patient registration';await moduleOpen(adminSession.page,'patients');
  await tableContains(adminSession.page,'Browser patient A');assert.equal(await adminSession.page.getByText('Browser patient B',{exact:true}).count(),0);
  await form(adminSession.page,'Register patient',async f=>{await f.getByLabel('Medical record number').fill('BROWSER-NEW');await f.getByLabel('Patient name').fill('Browser registered patient');},'Register patient');
  await tableContains(adminSession.page,'Browser registered patient');console.log('PASS: administrator registration and tenant isolation');await close(adminSession);

  const reception=await signIn('receptionist');step='receptionist booking';await moduleOpen(reception.page,'appointments');
  await form(reception.page,'Book appointment',async f=>{await f.getByLabel('Patient',{exact:true}).selectOption(pa);await f.getByLabel('Assigned doctor').selectOption(ids.doctor);await f.getByLabel('Visit date and time (local)').fill('2030-01-02T10:00');await f.getByLabel('Visit reason').fill('Synthetic browser visit');},'Book appointment');
  await tableContains(reception.page,'Browser patient A');console.log('PASS: receptionist appointment');await close(reception);

  const doctor=await signIn('doctor');step='doctor clinical note';await moduleOpen(doctor.page,'consultation');
  await form(doctor.page,'Record consultation',async f=>{await f.getByLabel('Patient',{exact:true}).selectOption(pa);await f.getByLabel('Visit time (local)').fill('2030-01-02T10:00');await f.getByLabel('Clinical note').fill('Synthetic note, not clinical advice');},'Save consultation');
  await tableContains(doctor.page,'Synthetic note, not clinical advice');
  step='doctor lab order';await moduleOpen(doctor.page,'lab');await form(doctor.page,'Order laboratory test',async f=>{await f.getByLabel('Patient',{exact:true}).selectOption(pa);await f.getByLabel('Test name').fill('Synthetic laboratory fixture');},'Create order');await tableContains(doctor.page,'Synthetic laboratory fixture');
  step='doctor prescription release';await moduleOpen(doctor.page,'prescriptions');await form(doctor.page,'Create prescription',async f=>{await f.getByLabel('Patient',{exact:true}).selectOption(pa);await f.getByLabel('Medicine',{exact:true}).fill('Synthetic item, not medication');await f.getByLabel('Prescriber instructions').fill('Fictional test instruction');},'Save draft');await tableContains(doctor.page,'Synthetic item, not medication');await doctor.page.getByRole('button',{name:'Release',exact:true}).click();await tableContains(doctor.page,'Released');
  step='doctor PDF module load';await moduleOpen(doctor.page,'reports');step='doctor PDF upload form';await form(doctor.page,'Upload report',async f=>{await f.getByLabel('Patient',{exact:true}).selectOption(pa);await f.getByLabel('Report title').fill('Synthetic PDF only');await f.getByLabel('PDF file (max 5 MB)').setInputFiles({name:'fixture.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\n% Synthetic fixture, no patient data\n%%EOF\n')});},'Save private draft');step='doctor PDF upload confirmation';await tableContains(doctor.page,'Synthetic PDF only');// Exercise independent backup credentials, with the report still an unreleased draft.
  step='backup reader isolated account';const backupEmail='kpm-backup-'+randomUUID()+'@example.com',backupPassword='Kpm!'+randomBytes(24).toString('hex');
  const createdBackup=await admin.auth.admin.createUser({email:backupEmail,password:backupPassword,email_confirm:true});
  assert(!createdBackup.error&&createdBackup.data.user?.id);
  const backupId=createdBackup.data.user.id;assert(/^[0-9a-f-]{36}$/.test(backupId));
  psql(`insert into kpm_private.report_backup_readers(user_id) values ('${backupId}');`);
  const reader=createClient(api,anon,{auth:{persistSession:false,autoRefreshToken:false}});
  const signed=await reader.auth.signInWithPassword({email:backupEmail,password:backupPassword});assert(!signed.error);
  const reportName=scalar("select object_path from public.reports where title='Synthetic PDF only';");assert(reportName.endsWith('.pdf'));
  assert((await reader.storage.from('kpm-medical-reports').download(reportName)).error);
  console.log('PASS: report backup password-only identity is denied');
  const enrollment=await reader.auth.mfa.enroll({factorType:'totp',friendlyName:'Synthetic backup reader'});
  assert(!enrollment.error&&enrollment.data.totp?.secret&&enrollment.data.id);
  const secret=enrollment.data.totp.secret;
  if(Date.now()%30000>27000)await new Promise(r=>setTimeout(r,3500));
  const verified=await reader.auth.mfa.challengeAndVerify({factorId:enrollment.data.id,code:totp(secret)});assert(!verified.error);
  step='backup draft download and write denial';
  const bytes=await reader.storage.from('kpm-medical-reports').download(reportName);
  assert(!bytes.error&&await bytes.data.text()==='%PDF-1.4\n% Synthetic fixture, no patient data\n%%EOF\n');
  const unexpectedPath=a+'/'+pa+'/'+randomUUID()+'.pdf';
  assert((await reader.storage.from('kpm-medical-reports').upload(unexpectedPath,new Blob(['%PDF-1.4\n'],{type:'application/pdf'}))).error);
  assert((await reader.storage.from('kpm-medical-reports').update(reportName,new Blob(['%PDF-1.4\n'],{type:'application/pdf'}))).error);
  await reader.storage.from('kpm-medical-reports').remove([reportName]);
  assert.equal(scalar("select count(*) from storage.objects where bucket_id='kpm-medical-reports';"),'1');
  for(const t of ['patients','reports','hospitals','memberships','invoices']){const list=await reader.from(t).select('*').limit(1);assert(list.error||list.data?.length===0);}
  const other=await admin.storage.createBucket('kpm-qa-private-other',{public:false});assert(!other.error);
  assert(!(await admin.storage.from('kpm-qa-private-other').upload('fixture.txt',new Blob(['private fixture']))).error);
  assert((await reader.storage.from('kpm-qa-private-other').download('fixture.txt')).error);
  console.log('PASS: AAL2 backup reader can read draft bytes but cannot alter/delete reports, read other buckets, or query clinical tables');
  step='independent read-only backup downloader';
  const copyDir=join(temp,'backup-copy');mkdirSync(copyDir);
  const inventory=join(temp,'storage-inventory.json');writeFileSync(inventory,JSON.stringify([{name:reportName,size:Buffer.byteLength('%PDF-1.4\n% Synthetic fixture, no patient data\n%%EOF\n')}]));
  // Avoid reusing the enrollment code; exercise a fresh independent login.
  await new Promise(r=>setTimeout(r,31000));
  execFileSync('python3',[join(root,'qa/download-report-files.py'),inventory,copyDir],{env:{...process.env,KPM_BACKUP_LOCAL_TEST:'1',KPM_REPORT_READER_JSON:JSON.stringify({email:backupEmail,password:backupPassword,factor_id:enrollment.data.id,totp_secret:secret,publishable_key:anon})},stdio:['ignore','pipe','pipe']});
  assert.equal(readFileSync(join(copyDir,reportName),'utf8'),'%PDF-1.4\n% Synthetic fixture, no patient data\n%%EOF\n');
  console.log('PASS: isolated downloader independently authenticated with TOTP and verified two downloads');
  step='synthetic encrypted report archive recovery';
  // A fresh test key and independent recovery keyring; no production keys or patient data.
  const keyHome=join(temp,'synthetic-archive-key'),recoverHome=join(temp,'synthetic-recovery-key');
  mkdirSync(keyHome,{mode:0o700});mkdirSync(recoverHome,{mode:0o700});
  const gpg=(home,args,input)=>execFileSync('gpg',['--homedir',home,'--batch','--yes','--pinentry-mode','loopback','--passphrase','',...args],{input,stdio:['pipe','pipe','pipe']});
  const keyUid='KPM synthetic archive recovery <kpm-synthetic@example.com>';
  try {
    gpg(keyHome,['--quick-generate-key',keyUid,'default','default','1d']);
    const secretKey=gpg(keyHome,['--export-secret-keys',keyUid]);
    assert(secretKey.length>0);
    gpg(recoverHome,['--import'],secretKey);secretKey.fill(0);
    const staging=join(temp,'synthetic-archive-payload');mkdirSync(staging,{mode:0o700});
    cpSync(copyDir,join(staging,'reports'),{recursive:true});cpSync(inventory,join(staging,'storage-inventory.json'));
    const plain=join(temp,'synthetic-payload.tar.gz'),encrypted=plain+'.gpg';
    execFileSync('tar',['-czf',plain,'-C',staging,'.'],{stdio:['ignore','pipe','pipe']});
    gpg(keyHome,['--trust-model','always','--recipient',keyUid,'--output',encrypted,'--encrypt',plain]);
    const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
    const cipherHash=hash(encrypted),copyEncrypted=join(temp,'independent-copy.tar.gz.gpg');cpSync(encrypted,copyEncrypted);
    assert.equal(hash(copyEncrypted),cipherHash);
    rmSync(plain);rmSync(staging,{recursive:true});rmSync(copyDir,{recursive:true});
    const restoredArchive=join(temp,'restored.tar.gz'),restoredDir=join(temp,'restored');mkdirSync(restoredDir,{mode:0o700});
    gpg(recoverHome,['--output',restoredArchive,'--decrypt',copyEncrypted]);
    execFileSync('tar',['-xzf',restoredArchive,'-C',restoredDir],{stdio:['ignore','pipe','pipe']});
    assert.deepEqual(JSON.parse(readFileSync(join(restoredDir,'storage-inventory.json'),'utf8')),JSON.parse(readFileSync(inventory,'utf8')));
    const restoredBytes=readFileSync(join(restoredDir,'reports',reportName));
    assert.equal(restoredBytes.toString(),'%PDF-1.4\n% Synthetic fixture, no patient data\n%%EOF\n');
    step='synthetic private storage restore';
    const restoredBucket='kpm-qa-recovered';assert(!(await admin.storage.createBucket(restoredBucket,{public:false})).error);
    assert(!(await admin.storage.from(restoredBucket).upload(reportName,new Blob([restoredBytes],{type:'application/pdf'}))).error);
    const recovered=await admin.storage.from(restoredBucket).download(reportName);assert(!recovered.error);
    assert.equal(createHash('sha256').update(Buffer.from(await recovered.data.arrayBuffer())).digest('hex'),createHash('sha256').update(restoredBytes).digest('hex'));
    assert((await reader.storage.from(restoredBucket).download(reportName)).error);
    console.log('PASS: synthetic encrypted report archive verified, independently decrypted and recovered into private isolated Storage with matching SHA-256');
  } finally {
    for(const home of [keyHome,recoverHome]){try{execFileSync('gpgconf',['--homedir',home,'--kill','gpg-agent'],{stdio:'ignore'});}catch{}}
  }
  step='backup revocation';psql(`delete from kpm_private.report_backup_readers where user_id='${backupId}';`);
  assert((await reader.storage.from('kpm-medical-reports').download(reportName)).error);
  await reader.auth.signOut();await admin.auth.admin.deleteUser(backupId);
  console.log('PASS: removing dedicated allowlist revokes access even with existing session');
  const patient=await signIn('patient');step='draft PDF hidden from linked patient';await moduleOpen(patient.page,'patient-app','Your linked records loaded. Up to 250 per table.');assert.equal(await patient.page.getByText('Synthetic PDF only',{exact:true}).count(),0);console.log('PASS: draft medical PDF not displayed to linked patient');
  step='doctor PDF release';await doctor.page.getByRole('button',{name:'Release',exact:true}).click();await tableContains(doctor.page,'Released');
  console.log('PASS: doctor note, lab order, prescription and private PDF release');
  const nurse=await signIn('nurse');step='nurse follow-up';await moduleOpen(nurse.page,'followups');await form(nurse.page,'Schedule follow-up',async f=>{await f.getByLabel('Patient',{exact:true}).selectOption(pa);await f.getByLabel('Due date and time (local)').fill('2030-01-03T10:00');await f.getByLabel('Instructions').fill('Synthetic follow-up');},'Save follow-up');await tableContains(nurse.page,'Synthetic follow-up');console.log('PASS: nurse follow-up');await close(nurse);
  const lab=await signIn('lab_technician');step='laboratory result';await moduleOpen(lab.page,'lab');await form(lab.page,'Record specimen and result',async f=>{await f.getByLabel('Open test order').selectOption({index:1});await f.getByLabel('Specimen reference').fill('SYNTHETIC');await f.getByLabel('Result as recorded by the laboratory').fill('Synthetic result, not a diagnosis');},'Record result');await tableContains(lab.page,'result_entered');await close(lab);await moduleOpen(doctor.page,'lab');await doctor.page.getByRole('button',{name:'Verify',exact:true}).click();await tableContains(doctor.page,'verified');console.log('PASS: lab result entry and doctor verification');await close(doctor);
  const pharmacy=await signIn('pharmacist');step='pharmacy stock and dispensing';await moduleOpen(pharmacy.page,'pharmacy');await form(pharmacy.page,'Receive medicine batch',async f=>{await f.getByLabel('Medicine name').fill('Synthetic item, not medication');await f.getByLabel('Batch number').fill('BROWSER-BATCH');await f.getByLabel('Expiry date').fill('2030-12-31');await f.getByLabel('Units received').fill('10');},'Receive stock');await tableContains(pharmacy.page,'BROWSER-BATCH');await form(pharmacy.page,'Record dispensing',async f=>{await f.getByLabel('Released prescription').selectOption({index:1});await f.getByLabel('Stock batch').selectOption({index:1});await f.getByLabel('Units dispensed').fill('1');},'Confirm dispensing');await tableContains(pharmacy.page,'9');assert.equal(scalar(`select count(*) from public.pharmacy_dispensations where hospital_id='${a}';`),'1');console.log('PASS: pharmacy stock debit');await close(pharmacy);
  const accountant=await signIn('accountant');step='accountant invoice and simulated receipt';await moduleOpen(accountant.page,'billing');await form(accountant.page,'Issue invoice',async f=>{await f.getByLabel('Patient',{exact:true}).selectOption(pa);await f.getByLabel('Service description').fill('Synthetic service');await f.getByLabel('Amount (INR)').fill('10');},'Issue invoice');await tableContains(accountant.page,'issued');await form(accountant.page,'Record verified payment',async f=>{await f.getByLabel('Invoice',{exact:true}).selectOption({index:1});await f.getByLabel('Amount (INR)').fill('10');await f.getByLabel('Method').selectOption('cash');},'Confirm payment');await tableContains(accountant.page,'confirmed');assert.equal(scalar(`select count(*) from public.payments where hospital_id='${a}' and amount_minor=1000 and status='confirmed';`),'1');console.log('PASS: accountant invoice and fictional cash record; no money moved');await close(accountant);
  step='linked patient read and download';await moduleOpen(patient.page,'patient-app','Your linked records loaded. Up to 250 per table.');await tableContains(patient.page,'Synthetic item, not medication');await tableContains(patient.page,'Synthetic PDF only');await tableContains(patient.page,'Synthetic follow-up');assert.equal(await patient.page.getByText('Browser patient B',{exact:true}).count(),0);
  const downloaded=patient.page.waitForEvent('download');await patient.page.getByRole('button',{name:'Download PDF',exact:true}).click();const file=await downloaded;const contents=readFileSync(await file.path(),'utf8');assert.equal(contents,'%PDF-1.4\n% Synthetic fixture, no patient data\n%%EOF\n');await close(patient);console.log('PASS: linked patient reads released records and private PDF bytes');
  step='final local checks';assert.equal(scalar(`select count(*) from public.patients where hospital_id='${b}';`),'1');console.log('PASS: eight-role localhost browser rehearsal with candidate report policy; no production endpoint contacted, no medical or monetary transaction made.');
}catch(err){console.error('FAIL at stage: '+step+' ('+(err?.name||'Error')+')');if(step.includes('PDF')){try{console.log('Local synthetic report metadata count: '+scalar("select count(*) from public.reports where title='Synthetic PDF only';"));console.log('Local synthetic file count: '+scalar("select count(*) from storage.objects where bucket_id='kpm-medical-reports';"));console.log('Local released report count: '+scalar("select count(*) from public.reports where title='Synthetic PDF only' and released;"));}catch{}}process.exitCode=1;}
finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));rmSync(temp,{recursive:true,force:true});}
