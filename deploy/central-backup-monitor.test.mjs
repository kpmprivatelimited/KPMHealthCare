import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const src=readFileSync(new URL('../auth/backup-monitor.js',import.meta.url),'utf8');
const {monitorView}=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
test('unknown quota and all product sections fail closed',()=>{
 const d=monitorView(null);assert.equal(d.known,false);assert.equal(d.canPreview,false);assert.equal(d.sections.length,4);assert(d.sections.every(s=>!s.configured&&s.size===null));
});
test('quota boundaries and worker readiness',()=>{
 for(const [used,warning] of [[8999,false],[9000,true],[10000,true]]){const s=monitorView({quota_known:true,used_bytes:used,limit_bytes:10000,warning:true,cleanup_ready:true});assert.equal(s.warning,warning);assert.equal(s.canPreview,warning);}
 assert.equal(monitorView({quota_known:true,used_bytes:99,limit_bytes:100,cleanup_ready:false,warning:true}).canPreview,false);
 assert.equal(monitorView({quota_known:false,used_bytes:99,limit_bytes:100,cleanup_ready:true,warning:true}).canPreview,false);
});
test('historical GitHub provenance is not Drive or tenant attribution',()=>{
 const s=monitorView({sections:{healthcare:{configured:true,byte_count:2972424,provenance:'private_github_artifact',completed_at:'2026-12-29T03:53:00Z'}}});
 assert.match(s.sections[0].provenance,/not proof of Drive transfer/);assert(s.sections.slice(1).every(x=>!x.configured&&x.size===null));
});
test('staged RPC no storage delete, no worker endpoint, super and AAL2 checks',()=>{
 const sql=readFileSync(new URL('./central-backup-monitor.sql',import.meta.url),'utf8');
 assert.match(sql,/is_platform_admin\(\)/);assert.match(sql,/auth\.jwt\(\)->>'aal'/);assert.match(sql,/backup_require_admin\(true\)/);
 assert.match(sql,/completed_at < at_time - interval '4320 hours'/);assert.match(sql,/recovery_rank>2 and not held/);
 assert.match(sql,/candidate_ids is distinct from kpm_private.backup_candidates/);assert.match(sql,/executed',false/);
 assert.doesNotMatch(sql,/delete\s+from|storage\.objects|service_role/i);
 const page=readFileSync(new URL('../auth/production-setup.js',import.meta.url),'utf8');
 assert(page.includes("nav-backups').hidden=workspaceMode!=='super'"));assert(page.includes("tab==='backups'&&workspaceMode==='super'"));assert(page.includes('backupMonitor?.hide()'));
});

test('reporting groups stay distinct; vendor and partner are one shared data source',()=>{
 const v=monitorView({quota_known:true,used_bytes:4612179,limit_bytes:16106127360,sections:{vendor_partner:{configured:true,byte_count:123,provenance:'verified_private_drive',verified_at:'2026-12-29T13:06:40Z'}}});
 assert.equal(v.sections.length,4);assert.equal(v.sections.filter(s=>s.key==='vendor_partner').length,1);assert.equal(v.sections.filter(s=>s.configured).length,1);assert(v.percent>0&&v.percent<0.1);
});
