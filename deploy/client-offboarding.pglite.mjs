// Disposable Postgres emulator; never connects to the production database.
import {PGlite} from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const sql=readFileSync(new URL('./client-offboarding.sql',import.meta.url),'utf8');
const manifest=[...sql.match(/select array\[([\s\S]*?)\]::text\[\]/)[1].matchAll(/'([^']+)'/g)].map(x=>x[1]);
assert.equal(manifest.length,73);
const db=new PGlite();
await db.exec(`create schema auth;create schema storage;create schema kpm_private;create role anon;create role authenticated;create role service_role;
create table auth.users(id uuid primary key,raw_app_meta_data jsonb not null default '{}',deleted_at timestamptz);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
create table public.platform_admins(user_id uuid primary key);
create table public.hospitals(id uuid primary key,name text not null,code text not null unique,active boolean not null);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create function kpm_private.portal_session_verified() returns boolean language sql stable as $$ select current_setting('request.jwt.claim.aal',true)='aal2' and auth.uid() is not null $$;
create function kpm_private.is_platform_admin() returns boolean language sql stable security definer as $$ select kpm_private.portal_session_verified() and exists(select 1 from public.platform_admins where user_id=auth.uid()) $$;
create function kpm_private.hospital_access_control(h uuid,desired boolean,expected boolean) returns jsonb language plpgsql as $$ begin
 if not kpm_private.is_platform_admin() then raise exception 'denied';end if;
 update public.hospitals set active=desired where id=h and active=expected;
 if not found then raise exception 'conflict';end if;return jsonb_build_object('active',desired);end $$;
grant usage on schema auth,kpm_private to authenticated,anon,service_role;
`);
for(const t of manifest){
 const common='hospital_id uuid not null references public.hospitals(id),id uuid not null default gen_random_uuid()';
 const columns=t==='public.audit_events'?'hospital_id uuid,id uuid primary key default gen_random_uuid(),operation text':
 ['public.patients','public.appointments','public.reports','kpm_private.doctor_signature_versions','public.clinical_signature_attestations','public.memberships','public.patient_accounts','kpm_private.hospital_plan_assignments','kpm_private.hospital_upi_settings','kpm_private.release_document_submissions'].includes(t)?
 common+({ 'public.patients':' , full_name text', 'public.appointments':' , patient_id uuid', 'public.reports':' , object_path text', 'public.clinical_signature_attestations':' , version_id uuid', 'public.memberships':' , user_id uuid references auth.users(id)', 'public.patient_accounts':' , user_id uuid references auth.users(id)', 'kpm_private.hospital_plan_assignments':' , paid boolean not null default true', 'kpm_private.hospital_upi_settings':' , qr_path text','kpm_private.release_document_submissions':' , signature_path text,evidence_path text'}[t]||'')+',primary key(hospital_id,id)':common;
 await db.exec('create table '+t+'('+columns+')');
}
await db.exec(`alter table public.appointments add foreign key(hospital_id,patient_id) references public.patients(hospital_id,id);
alter table kpm_private.doctor_signature_versions add unique(id);
alter table public.clinical_signature_attestations add foreign key(version_id) references kpm_private.doctor_signature_versions(id);
create function kpm_private.subscription_current(h uuid) returns boolean language sql stable as $$ select coalesce((select paid from kpm_private.hospital_plan_assignments where hospital_id=h limit 1),true) $$;
create function kpm_private.require_paid_term() returns trigger language plpgsql security definer as $$ begin if tg_op='DELETE' and not kpm_private.subscription_current(old.hospital_id) then raise exception 'Expired';end if; if tg_op='DELETE' then return old;end if;return new;end $$;
create trigger subscription_paid_write before delete on public.patients for each row execute function kpm_private.require_paid_term();
create function kpm_private.audit_hospital() returns trigger language plpgsql as $$ begin insert into public.audit_events(hospital_id,operation) values(old.id,tg_op);return null;end $$;
create trigger audit_hospital after delete on public.hospitals for each row execute function kpm_private.audit_hospital();
`);
const admin='00000000-0000-0000-0000-000000000001', otherUser='00000000-0000-0000-0000-000000000002', tenantUser='00000000-0000-0000-0000-000000000003';
const a='00000000-0000-0000-0000-000000000011', b='00000000-0000-0000-0000-000000000012', patient='00000000-0000-0000-0000-000000000014',sig='00000000-0000-0000-0000-000000000015';
await db.query('insert into auth.users(id) values($1),($2),($3)',[admin,otherUser,tenantUser]);
await db.query('update auth.users set raw_app_meta_data=jsonb_build_object(\'kpm_hospital_id\',$1::text) where id=$2',[a,tenantUser]);
await db.query('insert into public.platform_admins values($1)',[admin]);
await db.query("insert into public.hospitals values($1,'Synthetic A','TEST-A',true),($2,'Synthetic B','TEST-B',true)",[a,b]);
await db.query("insert into public.patients(hospital_id,id,full_name) values($1,$2,'Synthetic A'),($3,gen_random_uuid(),'Synthetic B')",[a,patient,b]);
await db.query('insert into public.appointments(hospital_id,patient_id) values($1,$2)',[a,patient]);
await db.query('insert into public.memberships(hospital_id,user_id) values($1,$2),($3,$2),($1,$4)',[a,otherUser,b,tenantUser]);
await db.query('insert into kpm_private.hospital_plan_assignments(hospital_id,paid) values($1,false),($2,true)',[a,b]);
await db.query('insert into kpm_private.doctor_signature_versions(hospital_id,id) values($1,$2)',[a,sig]);
await db.query('insert into public.clinical_signature_attestations(hospital_id,version_id) values($1,$2)',[a,sig]);
await db.query("insert into storage.objects(bucket_id,name) values('kpm-medical-reports',$1||'/synthetic.pdf'),('kpm-medical-reports',$2||'/safe.pdf')",[a,b]);
await db.query("insert into public.reports(hospital_id,object_path) values($1::uuid,$1::uuid::text||'/synthetic.pdf'),($2::uuid,$2::uuid::text||'/safe.pdf')",[a,b]);
await db.exec(sql);
const who=async(id=admin,aal='aal2',role='authenticated')=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.aal',$2,false)",[id,aal]);await db.exec('set role '+role);};
const get=async(fn,params=[])=>{const r=await db.query('select '+(fn.startsWith('count(*) from')?fn.replace('count(*) from','count(*)::int as result from'):fn+' as result'),params);return r.rows[0].result};
const call=(h,op,p={})=>get('public.kpm_client_offboarding($1,$2,$3)',[h,op,JSON.stringify(p)]);
const mut=(c,op,p={})=>call(a,op,{confirmed:true,expected_revision:c.revision,hospital_code:'TEST-A',...p});
await who('', 'aal1','anon');await assert.rejects(()=>call(a,'get'));
await who(otherUser);await assert.rejects(()=>call(a,'get'));await assert.rejects(()=>call(null,'list'));
await who(admin,'aal1');await assert.rejects(()=>call(a,'get'));await who();
await assert.rejects(()=>db.query('select * from kpm_private.hospital_offboarding_cases'));
await assert.rejects(()=>get('kpm_private.offboarding_erase_database($1,$1,1,\'bad\',\'bad\',\'bad\')',[a]));
let c=await call(a,'get');assert.equal(c.state,'none');
assert.equal((await call(b,'get')).state,'none');
await assert.rejects(()=>mut(c,'start',{authorization_reference:'R-1',hospital_code:'TEST-B'}));
await assert.rejects(()=>mut(c,'start',{authorization_reference:'R-1',confirmed:false}));
c=await mut(c,'start',{authorization_reference:'R-1'});assert.equal(c.state,'preparing');
await assert.rejects(()=>mut(c,'suspend'));
await assert.rejects(()=>mut(c,'record_preliminary_export',{export_reference:'X-1',expected_revision:0}));
c=await mut(c,'record_preliminary_export',{export_reference:'X-1'});c=await mut(c,'suspend');assert.equal(c.state,'suspended');assert.equal(c.hospital_access_active,false);
await db.exec('reset role');
assert.equal(await get('count(*) from public.hospitals where active'),1);
await assert.rejects(()=>db.query('update public.hospitals set active=true where id=$1',[a]));
await assert.rejects(()=>db.query("insert into public.patients(hospital_id,full_name) values($1,'No')",[a]));
await assert.rejects(()=>db.query("insert into storage.objects(bucket_id,name) values('kpm-medical-reports',$1||'/more')",[a]));
await db.query("insert into public.patients(hospital_id,full_name) values($1,'Safe other tenant')",[b]);
await who();
c=await mut(c,'cancel',{restore_access:true});assert.equal(c.state,'cancelled');assert.equal(c.hospital_access_active,true);
c=await mut(c,'start',{authorization_reference:'R-2'});c=await mut(c,'record_preliminary_export',{export_reference:'X-2'});c=await mut(c,'suspend');
const review={final_export_reference:'X-FINAL',retention_review_reference:'REVIEW',retain_until:'2020-01-01',backup_review_reference:'B-R'};
c=await mut(c,'record_clearance',{...review,retention_hold:true});
await assert.rejects(()=>mut(c,'request_permanent_delete',{delete_phrase:'DELETE TEST-A'}));
c=await mut(c,'record_clearance',{...review,retain_until:'2099-01-01',retention_hold:false});
await assert.rejects(()=>mut(c,'request_permanent_delete',{delete_phrase:'DELETE TEST-A'}));
c=await mut(c,'record_clearance',{...review,retention_hold:false});
await assert.rejects(()=>mut(c,'request_permanent_delete',{delete_phrase:'DELETE TEST-B'}));
c=await mut(c,'request_permanent_delete',{delete_phrase:'DELETE TEST-A'});assert.equal(c.state,'purge_requested');
assert.equal(c.can_cancel,true);
c=await mut(c,'cancel',{restore_access:true});assert.equal(c.state,'cancelled');assert.equal(c.hospital_access_active,true);
c=await mut(c,'start',{authorization_reference:'R-3'});c=await mut(c,'record_preliminary_export',{export_reference:'X-3'});c=await mut(c,'suspend');
c=await mut(c,'record_clearance',{...review,retention_hold:false});c=await mut(c,'request_permanent_delete',{delete_phrase:'DELETE TEST-A'});
await db.exec('reset role');
assert.equal(await get('count(*) from public.patients where hospital_id=$1',[a]),1);
const purge=()=>get('kpm_private.offboarding_erase_database($1,$2,$3,$4,$5,$6)',[a,c.case_id,c.revision,'ERASE DATABASE TEST-A '+c.case_id,'STORAGE-API-REVIEW','BACKUP-REVIEW']);
const preflight=()=>get('kpm_private.offboarding_operator_preflight($1,$2,$3)',[a,c.case_id,c.revision]);
await assert.rejects(preflight,/Reviewed mature deletion request required/);
await assert.rejects(purge,/Reviewed, mature, unchanged deletion request required/); // cooling period
await db.query("update kpm_private.hospital_offboarding_cases set not_before=now()-interval '1 second' where tenant_id=$1",[a]);
await who();const locked=await call(a,'get');assert.equal(locked.can_cancel,false);await assert.rejects(()=>mut(locked,'cancel',{restore_access:true}),/Cooling period ended/);await db.exec('reset role');
const pf=await preflight();assert.equal(pf.files.length,1);assert.equal(pf.files[0].path,a+'/synthetic.pdf');
await db.query("insert into public.reports(hospital_id,object_path) values($1::uuid,$2::text||'/bad-shared-reference.pdf')",[b,a]);
await assert.rejects(preflight,/file reference crosses tenant boundaries/);
await db.query("delete from public.reports where hospital_id=$1 and object_path like '%bad-shared-reference.pdf'",[b]);
await assert.rejects(purge,/Target files remain/); // target file remains
// Test-only in-memory simulation of completed Storage API removal.
await db.query('delete from storage.objects where split_part(name,\'/\',1)=$1',[a]);
await db.exec('create table public.unreviewed_new_tenant_relation(hospital_id uuid)');
await assert.rejects(purge,/Tenant schema changed/);await db.exec('drop table public.unreviewed_new_tenant_relation');
await db.query('insert into public.clinical_signature_attestations(hospital_id,version_id) values($1,$2)',[b,sig]);
await assert.rejects(purge,/violates foreign key constraint/); // cross-hospital FK prevents deletion, transaction rolls back
assert.equal(await get('count(*) from public.patients where hospital_id=$1',[a]),1);
assert.equal(await get('count(*) from public.hospitals where id=$1',[a]),1);
await db.query('delete from public.clinical_signature_attestations where hospital_id=$1',[b]);
c=await purge();assert.equal(c.state,'database_erased');
assert.equal(await get('count(*) from public.hospitals where id=$1',[a]),0);
assert.equal(await get('count(*) from public.hospitals where id=$1',[b]),1);
assert.equal(await get('count(*) from public.patients where hospital_id=$1',[b]),2);
assert.equal(await get('count(*) from public.memberships where hospital_id=$1 and user_id=$2',[b,otherUser]),1);
assert.equal(await get('count(*) from auth.users where id=$1',[otherUser]),1);
assert.equal(await get("count(*) from storage.objects where split_part(name,'/',1)=$1",[b]),1);
const complete=()=>get('kpm_private.offboarding_complete($1,$2,$3,$4,$5,$6)',[a,c.case_id,c.revision,'COMPLETE OFFBOARDING '+c.case_id,'IDENTITY-REVIEW','BACKUP-FINAL-REVIEW']);
await assert.rejects(complete); // tenant-bound identity remains
// In-memory fixture simulates reviewed Auth Admin API deletion, not a real API call.
await db.query('delete from auth.users where id=$1',[tenantUser]);
c=await complete();assert.equal(c.state,'completed');
await who();assert.equal((await call(a,'get')).state,'completed');assert.equal((await call(null,'list')).cases.length,1);assert.equal((await call(b,'get')).state,'none');
await assert.rejects(()=>mut(c,'request_permanent_delete',{delete_phrase:'DELETE TEST-A'}));
await db.close();console.log('PASS: disposable SQL workflow; scope/revision/auth, suspension + freeze, cancel, retention and cooldown, storage and schema/FK blockers, transactional tenant-only DB erasure, shared Auth preserved, final identity clearance, no production writes.');
