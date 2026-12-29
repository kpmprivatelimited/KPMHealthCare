-- STAGED ONLY, apply after central-backup-monitor.sql in a disposable test project.
-- No identity, account, credentials, grants to regular app users, or live worker seeded.
-- Dedicated opaque token, no auth user/clinical role. Header is never stored or returned.
begin;
create table kpm_private.backup_monitor_workers (
 worker_id uuid primary key default gen_random_uuid(),
 token_hash bytea not null unique check(octet_length(token_hash)=32),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null check(expires_at>created_at and expires_at<=created_at+interval '90 days'),
 enabled boolean not null default false,
 execution_enabled boolean not null default false,
 products text[] not null default array['healthcare']::text[],
 rate_window timestamptz not null default now(),
 rate_count integer not null default 0 check(rate_count>=0),
 check(cardinality(products) between 1 and 4 and products <@ array['healthcare','ecommerce','crm','vendor_partner']::text[])
);
alter table kpm_private.backup_monitor_workers enable row level security;
revoke all on kpm_private.backup_monitor_workers from public,anon,authenticated;
alter table kpm_private.backup_cleanup_requests add column claimed_by uuid,
 add column lease_id uuid unique,add column lease_expires_at timestamptz,add column outcomes jsonb;
alter table kpm_private.backup_monitor_status add column reporter uuid;

create function kpm_private.backup_hash_match(a bytea,b bytea) returns boolean
language plpgsql immutable strict set search_path='' as $$
declare diff integer:=0;
begin
 if pg_catalog.octet_length(a)<>32 or pg_catalog.octet_length(b)<>32 then return false;end if;
 for i in 0..31 loop diff:=diff | (pg_catalog.get_byte(a,i) # pg_catalog.get_byte(b,i));end loop;
 return diff=0;
end $$;
revoke all on function kpm_private.backup_hash_match(bytea,bytea) from public,anon,authenticated;

create function kpm_private.backup_require_worker(strong boolean default false) returns kpm_private.backup_monitor_workers
language plpgsql security definer set search_path='' as $$
declare t text; h bytea; candidate kpm_private.backup_monitor_workers%rowtype; w kpm_private.backup_monitor_workers%rowtype;
begin
 -- PostgREST exposes per-request headers. Never return, store or log token plaintext.
 if auth.uid() is not null or coalesce(auth.jwt()->>'role','')<>'anon' then
  raise exception 'Dedicated backup worker required' using errcode='42501';end if;
 begin t:=nullif(current_setting('request.headers',true),'')::jsonb->>'x-kpm-monitor-token'; exception when others then t:=null;end;
 if t is null or length(t)<>64 or t !~ '^[0-9a-f]{64}$' then
  raise exception 'Dedicated backup worker required' using errcode='42501';end if;
 h:=pg_catalog.sha256(pg_catalog.convert_to(t,'UTF8'));t:=null;
 -- Explicit bounded active-token registry; scan each candidate with fixed 32-byte comparison.
 lock table kpm_private.backup_monitor_workers in share row exclusive mode;
 if (select count(*) from kpm_private.backup_monitor_workers x where x.enabled and x.expires_at>now())>8 then
  raise exception 'Dedicated backup worker required' using errcode='42501';end if;
 for candidate in select * from kpm_private.backup_monitor_workers x where x.enabled and x.expires_at>now() loop
  if kpm_private.backup_hash_match(candidate.token_hash,h) then w:=candidate;end if;
 end loop;
 if w.worker_id is null or (strong and not w.execution_enabled) then raise exception 'Dedicated backup worker required' using errcode='42501';end if;
 if w.rate_window<=now()-interval '1 minute' then
  update kpm_private.backup_monitor_workers x set rate_window=now(),rate_count=1 where x.worker_id=w.worker_id;
 elsif w.rate_count>=60 then raise exception 'Backup worker rate limit' using errcode='54000';
 else update kpm_private.backup_monitor_workers x set rate_count=x.rate_count+1 where x.worker_id=w.worker_id;end if;
 return w;
end $$;
revoke all on function kpm_private.backup_require_worker(boolean) from public,anon,authenticated;

create function public.kpm_backup_worker_heartbeat(observed_at timestamptz,usage_bytes bigint,quota_limit_bytes bigint,ready boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare w kpm_private.backup_monitor_workers%rowtype; q kpm_private.backup_monitor_status%rowtype;
begin
 w:=kpm_private.backup_require_worker(false);
 if observed_at is null or observed_at>now() or observed_at<=now()-interval '5 minutes'
 or usage_bytes<0 or quota_limit_bytes<=0 or ready is null then
 raise exception 'Invalid or stale quota observation';end if;
 lock table kpm_private.backup_monitor_status in share row exclusive mode;
 select * into q from kpm_private.backup_monitor_status where singleton;
 if q.measured_at is not null and observed_at<=q.measured_at then raise exception 'Stale or replayed telemetry';end if;
 insert into kpm_private.backup_monitor_status(singleton,measured_at,used_bytes,limit_bytes,worker_ready,reporter)
 values(true,observed_at,usage_bytes,quota_limit_bytes,false,w.worker_id)
 on conflict (singleton) do update set measured_at=excluded.measured_at,used_bytes=excluded.used_bytes,
 limit_bytes=excluded.limit_bytes,reporter=excluded.reporter,
 worker_ready=(ready and w.execution_enabled and not kpm_private.backup_monitor_status.all_sources_held and usage_bytes is not null and quota_limit_bytes is not null);
 return jsonb_build_object('accepted',true,'quota_known',usage_bytes is not null and quota_limit_bytes is not null);
end $$;

create function public.kpm_backup_worker_record(snapshot_id uuid, product text, completed_at timestamptz,
 byte_count bigint, verified_at timestamptz, checksum_sha256 text, pair_verified boolean, observed_held boolean, recoverable boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare w kpm_private.backup_monitor_workers%rowtype; s kpm_private.backup_monitor_snapshots%rowtype; q kpm_private.backup_monitor_status%rowtype;
begin
 w:=kpm_private.backup_require_worker(false);
 if snapshot_id is null or product is null or not product=any(w.products)
 or completed_at is null or verified_at is null or completed_at>verified_at or verified_at>now()
 or byte_count is null or byte_count<=0 or checksum_sha256 is null or checksum_sha256 !~ '^[a-f0-9]{64}$'
 or pair_verified is distinct from true or observed_held is null or recoverable is null then
 raise exception 'Invalid or unverified backup metadata';end if;
 lock table kpm_private.backup_monitor_status in share mode;
 select * into q from kpm_private.backup_monitor_status where singleton;
 lock table kpm_private.backup_monitor_snapshots in share row exclusive mode;
 select * into s from kpm_private.backup_monitor_snapshots m where m.id=snapshot_id;
 if s.id is not null then
  if not s.active or s.product<>product or s.completed_at<>completed_at or s.byte_count<>byte_count
  or s.checksum_sha256 is distinct from checksum_sha256 or s.provenance<>'verified_private_drive'
  or verified_at<s.verified_at then raise exception 'Backup manifest mismatch or inactive snapshot';end if;
  -- Existing holds cannot be cleared by worker telemetry. A worker can downgrade recovery verification.
  update kpm_private.backup_monitor_snapshots m set verified_at=kpm_backup_worker_record.verified_at,
   held=m.held or observed_held,recoverable=m.recoverable and kpm_backup_worker_record.recoverable
   where m.id=snapshot_id;
 else
  insert into kpm_private.backup_monitor_snapshots(id,product,completed_at,byte_count,checksum_sha256,verified_at,
   provenance,drive_pair_verified,held,recoverable,active)
  values(snapshot_id,product,completed_at,byte_count,checksum_sha256,verified_at,'verified_private_drive',true,
   observed_held or not w.execution_enabled or coalesce(q.all_sources_held,true),recoverable,true);
 end if;
 return jsonb_build_object('accepted',true,'id',snapshot_id);
end $$;

-- Claim/validate do not perform any Drive action. One confirmed job, one non-renewable lease.
create function kpm_private.backup_worker_request_valid(r kpm_private.backup_cleanup_requests,w kpm_private.backup_monitor_workers) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(r.expires_at>now() and exists(select 1 from public.platform_admins p where p.user_id=r.actor) and w.enabled and w.execution_enabled and w.expires_at>now() and exists(
  select 1 from kpm_private.backup_monitor_status q where singleton and q.reporter=w.worker_id
  and q.measured_at<=now() and q.measured_at>now()-interval '5 minutes'
  and q.used_bytes::numeric*100>=q.limit_bytes::numeric*90 and q.worker_ready and not q.all_sources_held
 ) and r.candidate_ids=kpm_private.backup_candidates(now())
 and r.candidate_manifest=kpm_private.backup_candidate_manifest(r.candidate_ids)
 and not exists(select 1 from kpm_private.backup_monitor_snapshots s where s.id=any(r.candidate_ids) and not s.product=any(w.products)),false)
 $$;
revoke all on function kpm_private.backup_worker_request_valid(kpm_private.backup_cleanup_requests,kpm_private.backup_monitor_workers) from public,anon,authenticated;

create or replace function public.kpm_backup_monitor_status() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare q kpm_private.backup_monitor_status%rowtype; current_quota boolean; warning boolean; counts uuid[];
begin
 perform kpm_private.backup_require_admin(false);
 select * into q from kpm_private.backup_monitor_status where singleton;
 current_quota:=coalesce(q.used_bytes is not null and q.limit_bytes is not null and q.measured_at<=now() and q.measured_at>now()-interval '5 minutes',false);
 warning:=current_quota and q.used_bytes::numeric*100>=q.limit_bytes::numeric*90;
 counts:=kpm_private.backup_candidates(now());
 return jsonb_build_object('scope','account_wide','quota_known',current_quota,
  'used_bytes',case when current_quota then q.used_bytes else null end,'limit_bytes',case when current_quota then q.limit_bytes else null end,
  'measured_at',q.measured_at,'warning',warning,'cleanup_ready',coalesce(warning and not q.all_sources_held and q.worker_ready and exists(select 1 from kpm_private.backup_monitor_workers w where w.worker_id=q.reporter and w.enabled and w.execution_enabled and w.expires_at>now()) and cardinality(counts)>0,false),
  'eligible_count',cardinality(counts),'sections',
  (select jsonb_object_agg(p.product,jsonb_build_object('configured',s.id is not null,
   'completed_at',s.completed_at,'verified_at',s.verified_at,'provenance',s.provenance,
   'byte_count',s.byte_count))
   from (values('healthcare'),('ecommerce'),('crm'),('vendor_partner')) as p(product)
   left join lateral(select y.* from kpm_private.backup_monitor_snapshots y
    where y.product=p.product and y.active and y.verified_at is not null and y.verified_at<=now()
      and y.completed_at<=now() order by y.completed_at desc,y.id limit 1) s on true));
end $$;
create function public.kpm_backup_worker_claim() returns jsonb
language plpgsql security definer set search_path='' as $$
declare w kpm_private.backup_monitor_workers%rowtype; r kpm_private.backup_cleanup_requests%rowtype; lease uuid;
begin
 w:=kpm_private.backup_require_worker(true);
 lock table kpm_private.backup_cleanup_requests in share row exclusive mode;
 lock table kpm_private.backup_monitor_status,kpm_private.backup_monitor_snapshots in share mode;
 if exists(select 1 from kpm_private.backup_cleanup_requests where state in ('claimed','reconciliation')) then return null;end if;
 select * into r from kpm_private.backup_cleanup_requests where state='confirmed' order by confirmed_at,id limit 1 for update;
 if r.id is null then return null;end if;
 if not kpm_private.backup_worker_request_valid(r,w) then
  update kpm_private.backup_cleanup_requests set state='reconciliation' where id=r.id;
  insert into kpm_private.backup_monitor_audit(actor,action,request_id) values(w.worker_id,'reconciliation',r.id);
  return null;
 end if;
 lease:=gen_random_uuid();
 update kpm_private.backup_cleanup_requests set state='claimed',claimed_by=w.worker_id,lease_id=lease,lease_expires_at=r.expires_at where id=r.id;
 insert into kpm_private.backup_monitor_audit(actor,action,request_id) values(w.worker_id,'claimed',r.id);
 return jsonb_build_object('request_id',r.id,'lease_id',lease,'expires_at',r.expires_at,'items',r.candidate_manifest);
end $$;

create function public.kpm_backup_worker_validate(request_id uuid,lease_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare w kpm_private.backup_monitor_workers%rowtype; r kpm_private.backup_cleanup_requests%rowtype; ok boolean:=false;
begin
 w:=kpm_private.backup_require_worker(true);
 lock table kpm_private.backup_cleanup_requests in share row exclusive mode;
 lock table kpm_private.backup_monitor_status,kpm_private.backup_monitor_snapshots in share mode;
 select * into r from kpm_private.backup_cleanup_requests x where x.id=request_id and x.lease_id=kpm_backup_worker_validate.lease_id and x.claimed_by=w.worker_id for update;
 if r.id is null or r.state<>'claimed' then return jsonb_build_object('valid',false,'expires_at',null);end if;
 ok:=r.lease_expires_at>now() and kpm_private.backup_worker_request_valid(r,w);
 if not ok then
  update kpm_private.backup_cleanup_requests set state='reconciliation' where id=r.id;
  insert into kpm_private.backup_monitor_audit(actor,action,request_id) values(w.worker_id,'reconciliation',r.id);
 end if;
 return jsonb_build_object('valid',ok,'expires_at',r.lease_expires_at);
end $$;

create function public.kpm_backup_worker_ack(request_id uuid,lease_id uuid,outcomes jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare w kpm_private.backup_monitor_workers%rowtype; r kpm_private.backup_cleanup_requests%rowtype; exact boolean:=false; all_trashed boolean:=false; ids uuid[]; result_state text; safe_outcomes jsonb;
begin
 -- A disabled executor may still acknowledge an existing authenticated claim; no new actions granted.
 w:=kpm_private.backup_require_worker(false);
 lock table kpm_private.backup_cleanup_requests in share row exclusive mode;
 lock table kpm_private.backup_monitor_status,kpm_private.backup_monitor_snapshots in share row exclusive mode;
 select * into r from kpm_private.backup_cleanup_requests x where x.id=request_id and x.lease_id=kpm_backup_worker_ack.lease_id and x.claimed_by=w.worker_id for update;
 if r.id is null or r.state NOT IN ('claimed','reconciliation') or r.outcomes is not null then raise exception 'Unknown or already acknowledged lease';end if;
 -- Validate bounded opaque UUID-only outcomes before interpreting; never store arbitrary client text.
 if jsonb_typeof(outcomes)='array' and pg_column_size(outcomes)<=16384 then
 if jsonb_array_length(outcomes)<=cardinality(r.candidate_ids) and
  not exists(select 1 from jsonb_array_elements(outcomes) e
   where jsonb_typeof(e)<>'object' or (e-'id'-'outcome')<>'{}'::jsonb or coalesce(e->>'id','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or coalesce(e->>'outcome','') not in ('trashed','retained','unknown'))
 then
  select coalesce(array_agg((e->>'id')::uuid order by (e->>'id')::uuid),'{}'::uuid[]) ,coalesce(bool_and(e->>'outcome'='trashed'),false)
   into ids,all_trashed from jsonb_array_elements(outcomes) e;
  exact:=ids=r.candidate_ids;
  if ids <@ r.candidate_ids then safe_outcomes:=outcomes;end if;
 end if;
 end if;
 -- Late, partial, duplicate, mismatched, unknown or safety-drift results never advance the cleanup queue.
 if exact and all_trashed and r.state='claimed' and r.lease_expires_at>now() and kpm_private.backup_worker_request_valid(r,w) then
  update kpm_private.backup_monitor_snapshots set active=false where id=any(r.candidate_ids);
  result_state:='completed';
 else result_state:='reconciliation';end if;
 update kpm_private.backup_cleanup_requests set state=result_state,outcomes=coalesce(safe_outcomes,'[]'::jsonb) where id=r.id;
 insert into kpm_private.backup_monitor_audit(actor,action,request_id) values(w.worker_id,case when result_state='completed' then 'acknowledged' else 'reconciliation' end,r.id);
 return jsonb_build_object('request_id',r.id,'state',result_state);
end $$;
revoke all on function public.kpm_backup_worker_heartbeat(timestamptz,bigint,bigint,boolean),public.kpm_backup_worker_record(uuid,text,timestamptz,bigint,timestamptz,text,boolean,boolean,boolean),public.kpm_backup_worker_claim(),public.kpm_backup_worker_validate(uuid,uuid),public.kpm_backup_worker_ack(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.kpm_backup_worker_heartbeat(timestamptz,bigint,bigint,boolean),public.kpm_backup_worker_record(uuid,text,timestamptz,bigint,timestamptz,text,boolean,boolean,boolean),public.kpm_backup_worker_claim(),public.kpm_backup_worker_validate(uuid,uuid),public.kpm_backup_worker_ack(uuid,uuid,jsonb) to anon;
commit;
