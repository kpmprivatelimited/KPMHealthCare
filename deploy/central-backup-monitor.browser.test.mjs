import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const src=readFileSync(new URL('../auth/backup-monitor.js',import.meta.url),'utf8'), url='data:text/javascript;base64,'+Buffer.from(src).toString('base64');
const browser=await chromium.launch({headless:true,...(process.env.KPM_CHROMIUM?{executablePath:process.env.KPM_CHROMIUM}:{}),args:['--no-sandbox']});
try{for(const width of [1280,320]){
 const page=await browser.newPage({viewport:{width,height:900}});
 await page.route(/^https?:/,r=>r.abort());
 await page.setContent('<section id="monitor"></section>');
 await page.evaluate(async moduleURL=>{
  const {createBackupMonitor}=await import(moduleURL);
  window.calls=[];window.allow=true;window.payload=null;
  const client={rpc:async(name,args)=>{window.calls.push([name,args]);
   if(name==='kpm_backup_monitor_status')return {data:window.payload};
   if(name==='kpm_backup_cleanup_preview')return {data:{id:'fixture-request',expires_at:'2027-01-01T00:00:00Z',count:1,items:[{id:'fixture-backup',product:'healthcare',completed_at:'2026-01-01T00:00:00Z',byte_count:100}]}};
   if(name==='kpm_backup_cleanup_confirm')return {data:{state:'confirmed',executed:false}};
  }};
  window.monitor=createBackupMonitor({host:document.getElementById('monitor'),client,allowed:()=>window.allow});
  await monitor.show();
 },url);
 assert.match(await page.locator('#monitor').innerText(),/Storage quota: Unknown/);
 for(const label of ['KPM Health Care','E-commerce','CRM','Vendor / partner accounts'])assert.equal(await page.getByRole('heading',{name:label,exact:true}).count(),1);
 assert(await page.getByRole('button',{name:'Preview eligible backups'}).isDisabled());
 await page.evaluate(async()=>{window.payload={quota_known:true,used_bytes:90,limit_bytes:100,warning:true,cleanup_ready:true};await monitor.show();});
 assert.match(await page.locator('#monitor').innerText(),/reached 90%/);
 await page.getByRole('button',{name:'Preview eligible backups'}).click();
 await page.getByText('Cleanup preview — nothing deleted').waitFor();
 const confirm=page.getByRole('button',{name:'Confirm cleanup request'});assert(await confirm.isDisabled());
 await page.locator('input').fill('CONFIRM BACKUP CLEANUP');assert(await confirm.isEnabled());await confirm.click();
 await page.getByText('Confirmed request recorded; no backup deleted. Await owner-run verification.').waitFor();
 assert(await confirm.isDisabled());
 assert.deepEqual(await page.evaluate(()=>calls.filter(a=>a[0]==='kpm_backup_cleanup_confirm')), [['kpm_backup_cleanup_confirm',{request_id:'fixture-request',confirmation:'CONFIRM BACKUP CLEANUP'}]]);
 await page.evaluate(()=>{window.allow=false;monitor.hide();});assert.equal(await page.locator('#monitor').innerText(),'');
 await page.close();console.log('PASS browser mock: '+width+'px, unknown quota, 4 sections, threshold warning, typed queue, no deletion and signout cleanup');
}}finally{await browser.close();}
