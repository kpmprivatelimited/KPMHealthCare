import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../auth/backup-monitor.js',import.meta.url),'utf8');
const {rankStorage,websiteView,ageLabel,monitorView,knownInitialAliasIncident,storageTrendSeries,backupCoverageView}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
test('ranking includes separate measured Postgres, physical shared D1 exactly once, ignores unknown',()=>{
 const ts='2026-12-29T14:45:00Z';const d={scope:'d1_metadata_only',sources:{marketplace:{checked_at:ts,fresh:true,metadata_reachable:true,database_bytes:1466368},support:{checked_at:ts,fresh:true,metadata_reachable:true,database_bytes:2154496},crm:{checked_at:ts,fresh:false,metadata_reachable:true,database_bytes:999999999}}};
 const s={scope:'healthcare_physical_postgres_storage',healthcare_postgres:{checked_at:ts,fresh:true,database_bytes:25165824,limit_bytes:null}};
 const out=rankStorage(d,s);assert.equal(out.length,5);assert.equal(out[0].label,'Health Care Postgres');assert.equal(out.filter(x=>x.key==='marketplace').length,1);assert.equal(out.find(x=>x.key==='crm').size,null);
 assert(out.filter(x=>x.size!==null).length===3);assert.equal(rankStorage(null,null).every(x=>x.size===null),true);
});
test('website stale unavailable and live checks separated; no fake health',()=>{
 const ts='2026-12-29T14:50:00Z';const v=websiteView({scope:'public_http_sampled',sources:{healthcare:{checked_at:ts,fresh:true,state:'up',http_status:200,latency_ms:50},ecommerce:{checked_at:ts,fresh:false,state:'down',http_status:503,latency_ms:100},crm:{checked_at:ts,fresh:true,state:'suspect',http_status:503}}});
 assert.equal(v[0].status,'up');assert.equal(v[1].status,'unknown');assert.equal(v[1].httpStatus,null);assert.equal(v[2].status,'suspect');assert.equal(v[3].status,'unknown');
 assert.equal(websiteView({scope:'d1_metadata_only'}).every(r=>r.status==='unknown'),true);
 assert.equal(ageLabel(ts,Date.parse(ts)+65000),'1m 5s ago');assert.equal(ageLabel('invalid'),'Unknown');
 assert.equal(monitorView(null).sections.every(x=>x.reported===false),true);
 assert.equal(monitorView({sections:{crm:{configured:false}}}).sections.find(x=>x.key==='crm').reported,true);
});
test('website/storage schema keeps anonymous reports HMAC-scoped, gated read and metadata only',()=>{
 const sql=readFileSync(new URL('./central-website-health-monitor.sql',import.meta.url),'utf8');
 assert.match(sql,/kpm_private\.monitor_verify_signature/);
 assert.match(sql,/kpm_website_health:v1/);assert.match(sql,/kpm_storage:v1/);
 assert.match(sql,/grant execute on function public\.kpm_website_health_report\(text,text\) to anon/);
 assert.match(sql,/grant execute on function public\.kpm_monitor_storage_report\(text,text\) to anon/);
 assert.match(sql,/grant execute on function public\.kpm_website_health_status\(\) to authenticated/);
 assert.match(sql,/grant execute on function public\.kpm_monitor_storage_status\(\) to authenticated/);
 assert.equal((sql.match(/perform kpm_private\.backup_require_admin\(false\)/g)||[]).length,2);
 assert.match(sql,/production_storage_daily enable row level security/);
 assert.match(sql,/where excluded\.last_observed_at>production_storage_daily\.last_observed_at/);
 assert.match(sql,/pg_catalog\.pg_database_size\(pg_catalog\.current_database\(\)\)/);
 assert.doesNotMatch(sql,/delete\s+from|update kpm_private\.backup_|insert into kpm_private\.backup_|storage\.objects|service_role/i);
});

test('routing errors are probe issues, known false initial samples annotated without hiding real incidents',()=>{
 const stamp='2026-12-29T15:26:01Z';
 const v=websiteView({scope:'public_http_sampled',sources:{healthcare:{checked_at:stamp,fresh:true,state:'down',reason:'unexpected_redirect',http_status:404},crm:{checked_at:stamp,fresh:true,state:'down',reason:'http_status',http_status:503}}});
 assert.equal(v[0].status,'probe_issue');assert.equal(v[2].status,'down');
 assert.equal(knownInitialAliasIncident({source:'healthcare',started_at:'2026-12-29T15:22:01.227Z'}),true);
 assert.equal(knownInitialAliasIncident({source:'vendor_partner',started_at:'2026-12-29T15:22:01.227Z'}),false);
 assert.equal(knownInitialAliasIncident({source:'healthcare',started_at:'2026-12-29T15:40:00Z'}),false);
});

test('trend points retain actual first and last recorded values; deduplicated and sorted, no implied samples or missing dates',()=>{
 const row=(day,first,last,firstBytes,lastBytes)=>({utc_day:day,first_observed_at:first,last_observed_at:last,first_bytes:firstBytes,last_bytes:lastBytes,samples:100});
 const result=storageTrendSeries({scope:'healthcare_physical_postgres_storage',trends:{
  healthcare_postgres:[row('2026-12-29','2026-12-29T15:20:05Z','2026-12-29T15:40:05Z',22787763,22869683),row('2026-12-27','2026-12-27T15:20:05Z','2026-12-27T15:20:05Z',100,100),row('2026-12-28','invalid','invalid',100,100)],
  marketplace:[row('2026-12-29','2026-12-29T15:20:05Z','2026-12-29T15:20:05Z',0,0)]
 }});
 assert.equal(result.length,5);
 assert.deepEqual(result[0].points.map(p=>p.bytes),[100,22787763,22869683]);
 assert.equal(result[1].points.length,1);assert.equal(result[1].points[0].bytes,0);
 assert.equal(result[2].points.length,0);
 assert(storageTrendSeries({scope:'wrong'}).every(s=>s.points.length===0));
});

test('Central Backup coverage distinguishes verified, no backup and unknown only; shared vendor/partner counts once',()=>{
 const data=backupCoverageView(monitorView({sections:{healthcare:{configured:true,provenance:'verified_private_drive'},ecommerce:{configured:false},crm:{configured:true,provenance:'private_github_artifact'},vendor_partner:{configured:false}}}));
 assert.deepEqual(data.counts,{verified:1,none:2,unknown:1});
 assert.equal(data.total,4);assert.equal(data.sections.filter(x=>x.key==='vendor_partner').length,1);
 assert.equal(data.sections.find(x=>x.key==='crm').category,'unknown');
 assert.deepEqual(backupCoverageView(monitorView(null)).counts,{verified:0,none:0,unknown:4});
 assert.deepEqual(backupCoverageView(monitorView({sections:Object.fromEntries(['healthcare','ecommerce','crm','vendor_partner'].map(k=>[k,{configured:false}]))})).counts,{verified:0,none:4,unknown:0});
});
