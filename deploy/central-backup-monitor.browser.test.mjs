import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const src=readFileSync(new URL('../auth/backup-monitor.js',import.meta.url),'utf8'), url='data:text/javascript;base64,'+Buffer.from(src).toString('base64');
const browser=await chromium.launch({headless:true,...(process.env.KPM_CHROMIUM?{executablePath:process.env.KPM_CHROMIUM}:{}),args:['--no-sandbox']});
try{for(const width of [1280,320]){
 const page=await browser.newPage({viewport:{width,height:900}});
 await page.route(/^https?:/,r=>r.abort());
 await page.route('https://monitor.test/',r=>r.fulfill({contentType:'text/html',body:'<section id="backup-monitor-panel"><div id="monitor"></div></section>'}));
 await page.goto('https://monitor.test/');
 await page.addStyleTag({content:readFileSync(new URL('../auth/dashboard.css',import.meta.url),'utf8')});
 await page.evaluate(async moduleURL=>{
  const {createBackupMonitor}=await import(moduleURL);
  window.calls=[];window.allow=true;window.payload=null;window.d1Metadata=null;window.siteStatus=null;window.storageStatus=null;window.ageTick=null;
  window.monitorTimer=null;const nativeSet=window.setInterval,nativeClear=window.clearInterval;
  window.setInterval=(fn,delay,...args)=>{if(delay===60000){window.monitorTimer=fn;return 987654;}if(delay===1000){window.ageTick=fn;return 987655;}return nativeSet(fn,delay,...args);};
  window.clearInterval=id=>{if(id===987654){window.monitorTimer=null;return;}if(id===987655){window.ageTick=null;return;}return nativeClear(id);};
  const client={rpc:async(name,args)=>{window.calls.push([name,args]);
   if(name==='kpm_backup_monitor_status')return {data:window.payload};
   if(name==='kpm_d1_metadata_status')return {data:window.d1Metadata};
   if(name==='kpm_website_health_status')return {data:window.siteStatus};
   if(name==='kpm_monitor_storage_status')return {data:window.storageStatus};
   if(name==='kpm_backup_cleanup_preview')return {data:{id:'fixture-request',expires_at:'2027-01-01T00:00:00Z',count:1,items:[{id:'fixture-backup',product:'healthcare',completed_at:'2026-01-01T00:00:00Z',byte_count:100}]}};
   if(name==='kpm_backup_cleanup_confirm')return {data:{state:'confirmed',executed:false}};
  }};
  window.makeMonitor=()=>createBackupMonitor({host:document.getElementById('monitor'),client,allowed:()=>window.allow});
  window.monitor=makeMonitor();
  await monitor.show();
 },url);
 assert.match(await page.locator('#monitor').innerText(),/Storage quota: Unknown/);
 for(const label of ['KPM Health Care','E-commerce','CRM','Vendor accounts','Partner accounts'])assert.equal(await page.getByRole('heading',{name:label,exact:true}).count(),1);
 assert(await page.getByRole('button',{name:'Preview eligible backups'}).isDisabled());
 assert.equal(await page.getByText('Awaiting live telemetry',{exact:true}).count(),5);
 assert.equal(await page.getByRole('heading',{name:'Monitor',exact:true}).count(),1);
 assert.match(await page.locator('.website-daily').innerText(),/No actual daily samples yet/);
 for(const format of ['table','timeline','cards']){
   await page.getByLabel('Observed downtime history view').selectOption(format);
   assert.match(await page.locator('.monitor-history-records').innerText(),/Awaiting genuine website telemetry/);
   assert.equal(await page.locator('.monitor-incident,.monitor-history-event,.monitor-history-table tbody tr').count(),0);
 }

 assert.equal(await page.getByRole('navigation',{name:'Monitor sections'}).getByRole('button').count(),3);
 assert.equal(await page.getByLabel('Central backup coverage graph format').locator('option').count(),5);
 assert.equal(await page.getByLabel('Central backup coverage graph format').inputValue(),'meter');
 assert.equal(await page.getByLabel('Reporting groups with verified private Drive metadata').count(),1);
 await page.getByLabel('Central backup coverage graph format').selectOption('circle');
 assert.match(await page.locator('.backup-coverage-donut').getAttribute('aria-label'),/Verified private Drive 0.*No backup 0.*Unknown \/ not verified 4/);
 await page.getByLabel('Central backup coverage graph format').selectOption('meter');
 assert.equal(await page.getByLabel('Storage graph format').locator('option').count(),5);
 assert.equal(await page.getByLabel('Website reachability graph format').locator('option').count(),4);
 await page.getByLabel('Storage graph format').selectOption('circle');
 assert.match(await page.locator('.storage-circle-card').innerText(),/No measured storage observations yet/);
 await page.getByLabel('Storage graph format').selectOption('line');
 await page.getByLabel('Website reachability graph format').selectOption('tiles');
 assert.equal(await page.locator('.website-reach-tile').count(),4);
 assert.equal(await page.locator('.website-reach-tile').getByText('No current valid sample',{exact:true}).count(),4);
 await page.getByLabel('Website reachability graph format').selectOption('circle');
 await page.evaluate(()=>{window.d1Metadata={scope:'d1_metadata_only',sources:Object.fromEntries(['marketplace','crm','auth','support'].map((source,i)=>[source,{checked_at:'2026-12-29T13:42:00Z',fresh:true,metadata_reachable:true,database_bytes:[1466368,176128,81920,2154496][i],rollback_available:true}]))};window.storageStatus={scope:'healthcare_physical_postgres_storage',healthcare_postgres:{checked_at:'2026-12-29T13:42:00Z',fresh:true,database_bytes:25165824,limit_bytes:null}};window.siteStatus={scope:'public_http_sampled',sources:{healthcare:{checked_at:'2026-12-29T13:42:00Z',fresh:true,state:'up',http_status:200,latency_ms:100},ecommerce:{checked_at:'2026-12-29T13:42:00Z',fresh:true,state:'down',http_status:503,latency_ms:300,consecutive_failures:2,first_failure_at:'2026-12-29T13:40:00Z',incident_confirmed_at:'2026-12-29T13:41:00Z'}},today:{healthcare:{samples:5,successes:5,failures:0},ecommerce:{samples:5,successes:3,failures:2}},recent_incidents:[{source:'ecommerce',started_at:'2026-12-29T13:40:00Z',confirmed_at:'2026-12-29T13:41:00Z',last_failed_at:'2026-12-29T13:41:00Z',recovered_at:'2026-12-29T13:42:00Z'}]};window.monitorTimer();});
 await page.getByText('Metadata reachable',{exact:true}).first().waitFor();
 assert.equal(await page.getByText('Metadata reachable',{exact:true}).count(),4);
 assert.equal(await page.getByText('Provider rollback bookmark: Available',{exact:true}).count(),4);
 assert.equal(await page.getByRole('heading',{name:'Marketplace database',exact:true}).count(),1);
 assert.equal(await page.locator('.monitor-source-size').getByText('1.40 MiB',{exact:true}).count(),1);
 assert.equal(await page.getByText('Backup status unknown',{exact:true}).count(),5);
 await page.evaluate(async()=>{window.payload={sections:Object.fromEntries(['healthcare','ecommerce','crm','vendor_partner'].map(key=>[key,{configured:false}]))};await monitor.show();});
 assert.equal(await page.getByText('No backup',{exact:true}).count(),5);
 assert.match(await page.locator('#monitor').innerText(),/Highest storage workspace\s+Health Care Postgres\s+24.00 MiB measured/);
 assert.equal(await page.getByRole('img',{name:'Measured physical database storage distribution, not provider capacity'}).count(),1);
 assert.match(await page.locator('.monitor-trend').innerText(),/Trend appears after at least two actual storage observations/);
 await page.evaluate(()=>{window.storageStatus.trends={healthcare_postgres:[{utc_day:'2026-12-29',first_observed_at:'2026-12-29T13:42:00Z',last_observed_at:'2026-12-29T13:52:00Z',first_bytes:25000000,last_bytes:25165824,samples:2}]};window.monitorTimer();});
 await page.locator('.monitor-trend-point').first().waitFor();
 assert.equal(await page.locator('.monitor-trend-point').count(),2);
 assert.equal(await page.locator('.monitor-trend-point').first().getAttribute('data-bytes'),'25000000');
 assert.equal(await page.getByLabel('Storage graph format').locator('option').count(),5);
 const numBefore=await page.evaluate(()=>calls.length);
 for(const format of ['area','bar','mini','circle','line']){
   await page.getByLabel('Storage graph format').selectOption(format);
   assert.equal(await page.locator('.monitor-trend-display').getAttribute('data-format'),format);
   if(format==='bar')assert.equal(await page.locator('.monitor-trend-bar-track').count(),2);
   else if(format==='circle'){
     assert.equal(await page.locator('.storage-circle-card .monitor-donut').count(),1);
     assert.match(await page.locator('.storage-circle-card').innerText(),/1 of 5 measured/);
     assert.equal(await page.locator('.storage-circle-card').getByText('No recorded observation · excluded from total',{exact:true}).count(),4);
     assert.equal(await page.getByRole('img',{name:'Measured physical database storage distribution, not provider capacity'}).count(),1);
   }else assert.equal(await page.locator('.monitor-trend-point').count(),2);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
 }
 assert.equal(await page.evaluate(()=>calls.length),numBefore);
 assert.equal(await page.locator('.monitor-trend-details').getByText('2026-12-29T13:42:00.000Z',{exact:false}).count(),1);
 await page.getByLabel('Storage graph format').selectOption('area');
 await page.evaluate(()=>window.monitorTimer());
 await page.waitForFunction(()=>document.querySelector('.monitor-trend-display').dataset.format==='area');
 assert.equal(await page.getByLabel('Storage graph format').inputValue(),'area');
 assert.equal(await page.evaluate(()=>localStorage.getItem('kpm.monitor.storageTrendFormat.v1')),'area');
 await page.evaluate(async()=>{monitor.hide();window.monitor=makeMonitor();await monitor.show();});
 assert.equal(await page.getByLabel('Storage graph format').inputValue(),'area');
 await page.getByLabel('Storage graph format').selectOption('line');
 assert.equal(await page.locator('.website-source-card').getByText('Down at sampled endpoint',{exact:true}).count(),1);
 assert.equal(await page.getByRole('img',{name:/Website status distribution:/}).count(),1);
 const websiteBefore=await page.evaluate(()=>calls.length);
 for(const format of ['horizontal','vertical','tiles','circle']){
  await page.getByLabel('Website reachability graph format').selectOption(format);
  assert.equal(await page.locator('.website-reachability-format').getAttribute('data-format'),format);
  if(format==='tiles'){assert.equal(await page.locator('.website-reach-tile').count(),4);assert.equal(await page.locator('.website-reach-tile').getByText('Unknown / waiting',{exact:true}).count(),2);}
  if(format==='horizontal'){assert.equal(await page.locator('.website-reach-horizontal-row').count(),5);assert.match(await page.locator('.website-reach-horizontal').getAttribute('aria-label'),/Reachable 1.*Down at sampled endpoint 1.*Unknown \/ waiting 2/);}
  if(format==='vertical')assert.equal(await page.locator('.website-reach-column').count(),5);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
 }
 assert.equal(await page.evaluate(()=>calls.length),websiteBefore);
 await page.getByLabel('Website reachability graph format').selectOption('tiles');
 await page.evaluate(async()=>{monitor.hide();window.monitor=makeMonitor();await monitor.show();});
 assert.equal(await page.getByLabel('Website reachability graph format').inputValue(),'tiles');
 assert.equal(await page.evaluate(()=>localStorage.getItem('kpm.monitor.websiteReachabilityFormat.v1')),'tiles');
 await page.getByLabel('Website reachability graph format').selectOption('circle');

 assert.equal(await page.locator('.website-latency-chart .monitor-bar-fill').count(),2);
 assert.match(await page.locator('.website-daily').innerText(),/8 reachable checks · 2 failed checks · 80.0% of observed checks reachable/);
 assert.match(await page.locator('#monitor').innerText(),/Recovery first observed: 2026-12-29T13:42:00.000Z/);
 assert.equal(await page.locator('.monitor-history-details').getAttribute('open'),'');
 assert.match(await page.locator('.monitor-history-latest').innerText(),/2026-12-29T13:42:00.000Z.*2 \/ 4 current valid samples/);
 await page.locator('.monitor-history-details summary').click();
 await page.waitForFunction(()=>!document.querySelector('.monitor-history-details').open&&document.querySelector('.monitor-history-details summary').textContent.startsWith('View history'));
 assert.match(await page.locator('.monitor-history-details summary').innerText(),/View history/);
 const historyCalls=await page.evaluate(()=>calls.length);
 await page.evaluate(()=>window.monitorTimer());await page.waitForFunction(n=>calls.length===n+3&&!document.querySelector('.monitor-history-details').open,historyCalls);
 assert.equal(await page.locator('.monitor-history-details').getAttribute('open'),null);
 await page.locator('.monitor-history-details summary').click();
 await page.waitForFunction(()=>document.querySelector('.monitor-history-details').open&&document.querySelector('.monitor-history-details summary').textContent.startsWith('Hide history'));
 await page.evaluate(()=>{window.savedSite=window.siteStatus;window.siteStatus={scope:'public_http_sampled',sources:Object.fromEntries(['healthcare','ecommerce','crm','vendor_partner'].map(k=>[k,{checked_at:'2026-12-29T15:44:56Z',fresh:true,state:'up',http_status:200,latency_ms:50}])),recent_incidents:[{source:'healthcare',started_at:'2026-12-29T15:22:01.227Z',confirmed_at:'2026-12-29T15:23:01Z',last_failed_at:'2026-12-29T15:27:01Z',recovered_at:'2026-12-29T15:28:01Z'}]};window.monitorTimer();});
 await page.getByText('No new confirmed downtime in available incident history.',{exact:false}).waitFor();
 assert.equal(await page.locator('.monitor-history-details').getAttribute('open'),'');
 assert.match(await page.locator('.monitor-history-latest').innerText(),/2026-12-29T15:44:56.000Z.*4 \/ 4 current valid samples/);
 assert.equal(await page.locator('.monitor-probe-note').count(),1);
 assert.match(await page.locator('.monitor-probe-note').innerText(),/Not verified downtime/);
 const viewBefore=await page.evaluate(()=>calls.length);
 for(const format of ['table','timeline','cards']){
  await page.getByLabel('Observed downtime history view').selectOption(format);
  assert.equal(await page.locator('.monitor-history-records').getAttribute('data-format'),format);
  assert.match(await page.locator('.monitor-history-records').innerText(),/Not verified downtime/);
  assert.match(await page.locator('.monitor-history-records').innerText(),/2026-12-29T15:28:01.000Z/);
  if(format==='table')assert.equal(await page.locator('.monitor-history-table tbody tr').count(),1);
  if(format==='timeline')assert.equal(await page.locator('.monitor-history-event').count(),1);
  if(format==='cards')assert.equal(await page.locator('.monitor-incident').count(),1);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
 }
 assert.equal(await page.evaluate(()=>calls.length),viewBefore);
 await page.getByLabel('Observed downtime history view').selectOption('timeline');
 assert.equal(await page.evaluate(()=>localStorage.getItem('kpm.monitor.downtimeHistoryFormat.v1')),'timeline');
 await page.evaluate(async()=>{monitor.hide();window.monitor=makeMonitor();await monitor.show();});
 assert.equal(await page.getByLabel('Observed downtime history view').inputValue(),'timeline');
 await page.getByLabel('Observed downtime history view').selectOption('cards');

 await page.evaluate(()=>{window.siteStatus=window.savedSite;window.monitorTimer();});
 await page.getByText('Recovery first observed: 2026-12-29T13:42:00.000Z',{exact:true}).waitFor();

 assert.equal(await page.evaluate(()=>{const n=calls.length;window.ageTick();return calls.length-n;}),0);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
 assert.equal(await page.getByLabel('Account-wide storage used').count(),0);
 await page.evaluate(async()=>{window.payload={quota_known:true,used_bytes:4612179,limit_bytes:16106127360,sections:{vendor_partner:{configured:true,byte_count:1048576,provenance:'verified_private_drive',completed_at:'2026-12-29T03:53:00Z',verified_at:'2026-12-29T13:06:40Z'}}};await monitor.show();});
 assert.match(await page.locator('#monitor').innerText(),/0.03%/);
 assert.equal(await page.getByLabel('Account-wide storage used').count(),1);
 assert.equal(await page.getByText('Shared snapshot size: 1.00 MiB',{exact:true}).count(),1);
 assert.match(await page.locator('#monitor').innerText(),/1 \/ 4/);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
 // Central Backup modes are independent, count reporting groups rather than duplicate product cards, and never write or call the API.
 await page.evaluate(async()=>{window.payload={quota_known:true,used_bytes:4612179,limit_bytes:16106127360,sections:{healthcare:{configured:true,provenance:'verified_private_drive'},ecommerce:{configured:false},crm:{configured:true,provenance:'private_github_artifact'},vendor_partner:{configured:false}}};await monitor.show();});
 const backupBefore=await page.evaluate(()=>calls.length);
 for(const format of ['circle','horizontal','vertical','tiles','meter']){
  await page.getByLabel('Central backup coverage graph format').selectOption(format);
  assert.equal(await page.locator('.backup-coverage-format').getAttribute('data-format'),format);
  assert.equal(await page.locator('#monitor-central-backup .backup-product-card').count(),5);
  if(format==='circle'){assert.equal(await page.locator('.backup-coverage-donut').count(),1);assert.match(await page.locator('.backup-coverage-donut').getAttribute('aria-label'),/Verified private Drive 1.*No backup 2.*Unknown \/ not verified 1/);}
  if(format==='horizontal')assert.equal(await page.locator('.backup-coverage-bar').count(),3);
  if(format==='vertical')assert.equal(await page.locator('.backup-coverage-column').count(),3);
  if(format==='tiles'){assert.equal(await page.locator('.backup-coverage-tile').count(),4);assert.equal(await page.locator('.backup-coverage-tile').getByText('Historical artifact only',{exact:true}).count(),1);}
  if(format==='meter')assert.equal(await page.getByLabel('Reporting groups with verified private Drive metadata').count(),1);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
 }
 assert.equal(await page.evaluate(()=>calls.length),backupBefore);
 await page.getByLabel('Central backup coverage graph format').selectOption('circle');
 assert.equal(await page.evaluate(()=>localStorage.getItem('kpm.monitor.backupCoverageFormat.v1')),'circle');
 await page.evaluate(async()=>{monitor.hide();window.monitor=makeMonitor();await monitor.show();});
 assert.equal(await page.getByLabel('Central backup coverage graph format').inputValue(),'circle');
 assert.equal(await page.getByLabel('Storage graph format').locator('option').count(),5);
 assert.equal(await page.getByLabel('Website reachability graph format').locator('option').count(),4);
 await page.getByLabel('Central backup coverage graph format').selectOption('meter');
 await page.evaluate(async()=>{window.payload={quota_known:true,used_bytes:90,limit_bytes:100,warning:true,cleanup_ready:true};await monitor.show();});
 assert.match(await page.locator('#monitor').innerText(),/reached 90%/);
 await page.getByRole('button',{name:'Preview eligible backups'}).click();
 await page.getByText('Cleanup preview — nothing deleted').waitFor();
 const confirm=page.getByRole('button',{name:'Confirm cleanup request'});assert(await confirm.isDisabled());
 await page.locator('input').fill('CONFIRM BACKUP CLEANUP');assert(await confirm.isEnabled());await page.evaluate(()=>window.monitorTimer());assert(await confirm.isEnabled());await confirm.click();
 await page.getByText('Confirmed request recorded; no backup deleted. Await owner-run verification.').waitFor();
 assert(await confirm.isDisabled());
 assert.deepEqual(await page.evaluate(()=>calls.filter(a=>a[0]==='kpm_backup_cleanup_confirm')), [['kpm_backup_cleanup_confirm',{request_id:'fixture-request',confirmation:'CONFIRM BACKUP CLEANUP'}]]);
 await page.evaluate(()=>{window.allow=false;monitor.hide();});assert.equal(await page.locator('#monitor').innerText(),'');assert.equal(await page.evaluate(()=>window.monitorTimer),null);assert.equal(await page.evaluate(()=>window.ageTick),null);
 await page.close();console.log('PASS browser mock: '+width+'px, unknown quota, 5 visual cards, shared source counted once, threshold warning, typed queue, no deletion and signout cleanup');
}}finally{await browser.close();}
