import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=readFileSync(new URL('../auth/backup-monitor.js',import.meta.url),'utf8');
const {metadataView,monitorView}=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const sql=readFileSync(new URL('./central-d1-metadata-monitor.sql',import.meta.url),'utf8');
test('unconnected, stale and inaccurate D1 telemetry is not portrayed as a backup',()=>{
 assert(metadataView(null).every(s=>!s.fresh&&s.size===null&&s.rollback===null));
 const row={scope:'d1_metadata_only',sources:{marketplace:{checked_at:'2026-12-29T13:42:00Z',fresh:false,metadata_reachable:true,database_bytes:1466368,rollback_available:true}}};
 assert.equal(metadataView(row)[0].size,null);assert.equal(metadataView(row)[0].rollback,null);
 const connected={...row,sources:{marketplace:{...row.sources.marketplace,fresh:true}}};
 assert.equal(metadataView(connected)[0].size,1466368);assert.equal(metadataView(connected)[0].rollback,true);
 assert(monitorView(null).sections.every(s=>!s.configured));
});
test('four independent physical groups: marketplace size counted once',()=>{
 assert.deepEqual(metadataView(null).map(s=>s.key),['marketplace','crm','auth','support']);
 assert.match(src,/Shared by E-commerce, Vendor and Partner. Counted once/);
 assert.match(src,/not an encrypted Drive copy, application uptime, or tested restore/);
});
test('metadata endpoint and status are independently restricted; no backup or clinical write',()=>{
 assert.match(sql,/backup_require_admin\(false\)/);
 assert.match(sql,/grant execute on function public.kpm_d1_metadata_status\(\) to authenticated/);
 assert.match(sql,/grant execute on function public.kpm_d1_metadata_report\(text,text\) to anon/);
 assert.match(sql,/enable row level security/);assert.match(sql,/extensions\.hmac/);
 assert.match(sql,/stamp<=k\.last_observed_at\+interval '30 seconds'/);
 assert.match(sql,/jsonb_array_length\(p->'sources'\)<>4/);
 assert.doesNotMatch(sql,/delete\s+from|update kpm_private\.backup_|insert into kpm_private\.backup_|storage\.objects|service_role/i);
 assert.match(src,/clearInterval\(metadataTimer\)/);
});
