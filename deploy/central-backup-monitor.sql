-- STAGED ONLY: no credentials, no telemetry seed, no Drive access, no execution endpoint.
begin;
create table kpm_private.backup_monitor_status(
 singleton boolean primary key default true check(singleton),
 measured_at timestamptz not null,
 used_bytes bigint check(used_bytes>=0),
 limit_bytes bigint check(limit_bytes>0),
 all_sources_held boolean not null default true,
 worker_ready boolean not null default false
);
create table kpm_private.backup_monitor_snapshots(
 id uuid primary key default gen_random_uuid(),
 product text not null check(product in ('healthcare','ecommerce','crm','vendor_partner')),
 completed_at timestamptz not null,
 byte_count bigint not null check(byte_count>=0),
 checksum_sha256 text check(checksum_sha256 ~ '^[a-f0-9]{64}$'),
 verified_at timestamptz,
 provenance text not null check(provenance in ('private_github_artifact','verified_private_drive')),
 drive_pair_verified boolean not null default false,
 held boolean not null default true,
 recoverable boolean not null default false,
 active boolean not null default true
);
create table kpm_private.backup_cleanup_requests(
 id uuid primary key default gen_random_uuid(),
 actor uuid not null,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null,
 candidate_ids uuid[] not null check(cardinality(candidate_ids)>0),
 candidate_manifest jsonb not null,
 state text not null default 'preview' check(state in ('preview','confirmed','claimed','cancelled','expired','completed','failed','reconciliation')),
 confirmed_at timestamptz
);
create table kpm_private.backup_monitor_audit(
 id bigint generated always as identity primary key,
 actor uuid not null,
 action text not null check(action in ('preview','confirmed','claimed','acknowledged','reconciliation')),
 request_id uuid not null references kpm_private.backup_cleanup_requests(id),
 happened_at timestamptz not null default now()
);
alter table kpm_private.backup_monitor_status enable row level security;
alter table kpm_private.backup_monitor_snapshots enable row level security;
alter table kpm_private.backup_cleanup_requests enable row level security;
alter table kpm_private.backup_monitor_audit enable row level security;
revoke all on kpm_private.backup_monitor_status,kpm_private.backup_monitor_snapshots,kpm_private.backup_cleanup_requests,kpm_private.backup_monitor_audit from public,anon,authenticated;

create function kpm_private.backup_require_admin(strong boolean default false) returns void
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(kpm_private.is_platform_admin(),false) then
   raise exception 'Super Admin required' using errcode='42501';
 end if;
 if strong and coalesce(auth.jwt()->>'aal','') <> 'aal2' then
   raise exception 'Two-factor verification required' using errcode='42501';
 end if;
end $$;
revoke all on function kpm_private.backup_require_admin(boolean) from public,anon,authenticated;

create function kpm_private.backup_candidates(at_time timestamptz) returns uuid[]
language sql stable security definer set search_path='' as $$
 with ranked as (
 select s.*,row_number() over(partition by product order by completed_at desc,id) as recovery_rank
 from kpm_private.backup_monitor_snapshots s
 where active and verified_at is not null and verified_at<=at_time and completed_at<=at_time
 and provenance='verified_private_drive' and drive_pair_verified and recoverable and checksum_sha256 is not null
 )
 select coalesce(array_agg(id order by id),'{}'::uuid[]) from (select id from ranked
 where recovery_rank>2 and not held
 and completed_at < at_time - interval '4320 hours' order by completed_at,id limit 50) bounded
 $$;
revoke all on function kpm_private.backup_candidates(timestamptz) from public,anon,authenticated;

create function kpm_private.backup_candidate_manifest(ids uuid[]) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'product',s.product,'completed_at',s.completed_at,'byte_count',s.byte_count,'checksum_sha256',s.checksum_sha256) order by s.id),'[]'::jsonb)
 from kpm_private.backup_monitor_snapshots s where s.id=any(ids)
 $$;
revoke all on function kpm_private.backup_candidate_manifest(uuid[]) from public,anon,authenticated;

create function public.kpm_backup_monitor_status() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare q kpm_private.backup_monitor_status%rowtype; current_quota boolean; warning boolean; counts uuid[];
begin
 perform kpm_private.backup_require_admin(false);
 select * into q from kpm_private.backup_monitor_status where singleton;
 current_quota:=coalesce(q.used_bytes is not null and q.limit_bytes is not null and q.measured_at<=now() and q.measured_at>now()-interval '15 minutes',false);
 warning:=current_quota and q.used_bytes::numeric*100>=q.limit_bytes::numeric*90;
 counts:=kpm_private.backup_candidates(now());
 return jsonb_build_object('scope','account_wide','quota_known',current_quota,
  'used_bytes',case when current_quota then q.used_bytes else null end,'limit_bytes',case when current_quota then q.limit_bytes else null end,
  'measured_at',q.measured_at,'warning',warning,'cleanup_ready',coalesce(warning and not q.all_sources_held and q.worker_ready and cardinality(counts)>0,false),
  'eligible_count',cardinality(counts),'sections',
  (select jsonb_object_agg(p.product,jsonb_build_object('configured',s.id is not null,
   'completed_at',s.completed_at,'verified_at',s.verified_at,'provenance',s.provenance,
   'byte_count',s.byte_count))
   from (values('healthcare'),('ecommerce'),('crm'),('vendor_partner')) as p(product)
   left join lateral(select y.* from kpm_private.backup_monitor_snapshots y
    where y.product=p.product and y.active and y.verified_at is not null and y.verified_at<=now()
      and y.completed_at<=now() order by y.completed_at desc,y.id limit 1) s on true));
end $$;
create function public.kpm_backup_cleanup_preview() returns jsonb
language plpgsql security definer set search_path='' as $$
declare q jsonb; ids uuid[]; req uuid; exp timestamptz; manifest jsonb;
begin
 perform kpm_private.backup_require_admin(true);
 -- Serialize cleanup state (not an owner/Drive operation).
 lock table kpm_private.backup_cleanup_requests in share row exclusive mode;
 lock table kpm_private.backup_monitor_status,kpm_private.backup_monitor_snapshots in share mode;
 if exists(select 1 from kpm_private.backup_cleanup_requests where state in ('confirmed','claimed','reconciliation')) then
 raise exception 'A confirmed cleanup is awaiting reconciliation'; end if;
 q:=public.kpm_backup_monitor_status();
 if not coalesce((q->>'cleanup_ready')::boolean,false) then raise exception 'Cleanup unavailable';end if;
 ids:=kpm_private.backup_candidates(now());
 if cardinality(ids)=0 then raise exception 'No eligible backups';end if;
 exp:=now()+interval '5 minutes';
 manifest:=kpm_private.backup_candidate_manifest(ids);
 insert into kpm_private.backup_cleanup_requests(actor,expires_at,candidate_ids,candidate_manifest) values(auth.uid(),exp,ids,manifest) returning id into req;
 insert into kpm_private.backup_monitor_audit(actor,action,request_id) values(auth.uid(),'preview',req);
 return jsonb_build_object('id',req,'expires_at',exp,'count',cardinality(ids),'items',
  manifest);
end $$;
create function public.kpm_backup_cleanup_confirm(request_id uuid,confirmation text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare q jsonb; r kpm_private.backup_cleanup_requests%rowtype;
begin
 perform kpm_private.backup_require_admin(true);
 if confirmation is distinct from 'CONFIRM BACKUP CLEANUP' then raise exception 'Explicit confirmation required';end if;
 lock table kpm_private.backup_cleanup_requests in share row exclusive mode;
 lock table kpm_private.backup_monitor_status,kpm_private.backup_monitor_snapshots in share mode;
 select * into r from kpm_private.backup_cleanup_requests where id=request_id and actor=auth.uid() for update;
 if r.id is null or r.state<>'preview' or r.expires_at<=now() then raise exception 'Preview expired or unavailable';end if;
 if exists(select 1 from kpm_private.backup_cleanup_requests where state in ('confirmed','claimed','reconciliation')) then raise exception 'A confirmed cleanup is awaiting reconciliation';end if;
 q:=public.kpm_backup_monitor_status();
 if not coalesce((q->>'cleanup_ready')::boolean,false) or r.candidate_ids is distinct from kpm_private.backup_candidates(now()) or r.candidate_manifest is distinct from kpm_private.backup_candidate_manifest(r.candidate_ids) then
  raise exception 'Conditions changed; preview again';end if;
 update kpm_private.backup_cleanup_requests set state='confirmed',confirmed_at=now() where id=r.id;
 insert into kpm_private.backup_monitor_audit(actor,action,request_id) values(auth.uid(),'confirmed',r.id);
 return jsonb_build_object('request_id',r.id,'state','confirmed','executed',false);
end $$;
revoke all on function public.kpm_backup_monitor_status(),public.kpm_backup_cleanup_preview(),public.kpm_backup_cleanup_confirm(uuid,text) from public,anon;
grant execute on function public.kpm_backup_monitor_status(),public.kpm_backup_cleanup_preview(),public.kpm_backup_cleanup_confirm(uuid,text) to authenticated;
commit;
