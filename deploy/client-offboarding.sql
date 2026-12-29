-- Bound DDL lock waits during explicit migration installation.
set local lock_timeout='5s';
-- KPM Client Offboarding v1. Additive only: no existing client is changed by installation.
-- The browser can create a case, freeze an explicitly selected hospital, document
-- handoff/retention and request erasure. Actual destructive work is separately
-- controlled by a privileged operator and cannot be called by a portal user.
create table if not exists kpm_private.hospital_offboarding_cases (
 tenant_id uuid primary key, case_id uuid not null unique default gen_random_uuid(),
 hospital_code text not null, state text not null check(state in ('preparing','suspended','purge_requested','database_erased','completed','cancelled')),
 revision integer not null default 1 check(revision>0),
 requested_by uuid not null, requested_at timestamptz not null default now(),
 client_authorization_ref text not null, preliminary_export_ref text,
 final_export_ref text, retention_review_ref text, retain_until date,
 retention_hold boolean not null default true, backup_review_ref text,
 was_active boolean, suspended_at timestamptz, purge_requested_at timestamptz,
 not_before timestamptz, erase_requested_by uuid, db_erased_at timestamptz,
 operator_storage_ref text, operator_identity_ref text, operator_backup_ref text,
 completed_at timestamptz, updated_at timestamptz not null default now()
);
create table if not exists kpm_private.hospital_offboarding_events (
 id uuid primary key default gen_random_uuid(), case_id uuid not null,
 tenant_id uuid not null, actor_id uuid, operation text not null, happened_at timestamptz not null default now()
);
-- Transaction-specific, inaccessible to browsers. Only the operator erasure
-- routine can create the token. A client-settable GUC is not an authority.
create table if not exists kpm_private.hospital_offboarding_execution (
 tenant_id uuid primary key, backend_pid int not null, tx_id bigint not null
);
alter table kpm_private.hospital_offboarding_cases enable row level security;
alter table kpm_private.hospital_offboarding_events enable row level security;
alter table kpm_private.hospital_offboarding_execution enable row level security;
revoke all on kpm_private.hospital_offboarding_cases,kpm_private.hospital_offboarding_events,kpm_private.hospital_offboarding_execution from public,anon,authenticated,service_role;

create or replace function kpm_private.offboarding_manifest() returns text[] language sql immutable set search_path='' as $f$
 select array[
  'kpm_private.appointment_emergency_overrides',
  'kpm_private.clinical_bill_sources',
  'kpm_private.clinical_corrections',
  'kpm_private.clinical_release_approvals',
  'kpm_private.consultation_followup_links',
  'kpm_private.consultation_handoffs',
  'kpm_private.consultation_release_snapshots',
  'kpm_private.doctor_admin_promotion_reviews',
  'kpm_private.doctor_admin_responsibility_reviews',
  'kpm_private.doctor_professional_reviews',
  'kpm_private.doctor_signature_versions',
  'kpm_private.hospital_branding',
  'kpm_private.hospital_design_assignments',
  'kpm_private.hospital_invoice_addresses',
  'kpm_private.hospital_lab_catalog',
  'kpm_private.hospital_plan_assignments',
  'kpm_private.hospital_profile',
  'kpm_private.hospital_theme',
  'kpm_private.hospital_upi_settings',
  'kpm_private.hospital_workspace_profiles',
  'kpm_private.invoice_collection_state',
  'kpm_private.patient_booking_requests',
  'kpm_private.patient_connection_requests',
  'kpm_private.pharmacy_availability',
  'kpm_private.pharmacy_categories',
  'kpm_private.pharmacy_orchestrated_requests',
  'kpm_private.pharmacy_prescription_routes',
  'kpm_private.pharmacy_stock_movements',
  'kpm_private.physio_course_report_bindings',
  'kpm_private.physio_courses',
  'kpm_private.physio_invoice_bindings',
  'kpm_private.physio_sessions',
  'kpm_private.physio_treatments',
  'kpm_private.plan_change_log',
  'kpm_private.plan_upgrade_requests',
  'kpm_private.release_document_submissions',
  'kpm_private.seat_requests',
  'kpm_private.staff_identity_reservations',
  'kpm_private.verified_identity_continuities',
  'public.appointments',
  'public.audit_events',
  'public.care_assignments',
  'public.clinical_signature_attestations',
  'public.consultation_signers',
  'public.custom_staff_roles',
  'public.demo_upi_claims',
  'public.demo_upi_settings',
  'public.departments',
  'public.doctor_admin_grants',
  'public.doctor_availability',
  'public.doctor_professional_profiles',
  'public.encounters',
  'public.followups',
  'public.hospital_branches',
  'public.hospital_integration_settings',
  'public.integration_demo_events',
  'public.invoice_items',
  'public.invoices',
  'public.lab_order_professional_signers',
  'public.lab_orders',
  'public.memberships',
  'public.notifications',
  'public.patient_accounts',
  'public.patients',
  'public.payments',
  'public.pharmacy_batches',
  'public.pharmacy_dispensations',
  'public.prescription_signers',
  'public.prescriptions',
  'public.report_lab_signature_bindings',
  'public.report_professional_signers',
  'public.reports',
  'public.staff_profiles'
 ]::text[]
$f$;
revoke all on function kpm_private.offboarding_manifest() from public,anon,authenticated,service_role;

create or replace function kpm_private.offboarding_erasure_authorized(h uuid) returns boolean language sql volatile security definer set search_path='' as $f$
 select exists(select 1 from kpm_private.hospital_offboarding_execution e
 where e.tenant_id=h and e.backend_pid=pg_backend_pid() and e.tx_id=txid_current())
$f$;
revoke all on function kpm_private.offboarding_erasure_authorized(uuid) from public,anon,authenticated,service_role;

-- Validated current schema; a newly introduced tenant relation or unsafe
-- cascading relationship blocks irreversible deletion until this manifest is reviewed.
create or replace function kpm_private.offboarding_check_manifest() returns void language plpgsql security definer set search_path='' as $f$
declare actual text[]; expected text[]:=kpm_private.offboarding_manifest(); scoped oid[];
begin
 select array_agg(n.nspname||'.'||c.relname order by n.nspname||'.'||c.relname)
 into actual from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
 join pg_catalog.pg_attribute a on a.attrelid=c.oid
 where n.nspname in ('public','kpm_private') and c.relkind in ('r','p')
 and a.attname='hospital_id' and a.atttypid='uuid'::regtype and not a.attisdropped;
 if actual is distinct from expected then raise exception 'Tenant schema changed. Review the erasure manifest before proceeding.' using errcode='55000';end if;
 select array_agg(to_regclass(x)::oid) into scoped from unnest(expected||array['public.hospitals']) x;
 if exists(select 1 from pg_catalog.pg_constraint c where c.contype='f' and c.confrelid=any(scoped) and not c.conrelid=any(scoped)) then raise exception 'New external reference to tenant data. Review before erasure.' using errcode='55000';end if;
 if exists(select 1 from pg_catalog.pg_constraint c where c.contype='f' and c.confrelid=any(scoped)
  and c.confdeltype in ('c','n','d')
  and not exists(select 1 from generate_subscripts(c.conkey,1) i
    join pg_catalog.pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[i]
    join pg_catalog.pg_attribute b on b.attrelid=c.confrelid and b.attnum=c.confkey[i]
    where a.attname='hospital_id' and (b.attname='hospital_id' or (c.confrelid='public.hospitals'::regclass and b.attname='id'))))
 then raise exception 'Unreviewed cross-tenant cascade or nullification. Review before erasure.' using errcode='55000';end if;
end
$f$;
revoke all on function kpm_private.offboarding_check_manifest() from public,anon,authenticated,service_role;

create or replace function kpm_private.offboarding_is_frozen(h uuid) returns boolean language sql volatile security definer set search_path='' as $f$
 select exists(select 1 from kpm_private.hospital_offboarding_cases c where c.tenant_id=h and c.state in ('suspended','purge_requested','database_erased','completed'))
$f$;
revoke all on function kpm_private.offboarding_is_frozen(uuid) from public,anon,authenticated,service_role;

-- Prevent stale operational writes, but no data is changed by installing these triggers.
-- Lock the selected hospital key for write transactions, ensuring a concurrent
-- suspension/purge cannot race a final snapshot or subsequent mutation.
create or replace function kpm_private.offboarding_write_guard() returns trigger language plpgsql security definer set search_path='' as $f$
declare old_h uuid; new_h uuid;
begin
 if tg_op<>'INSERT' then old_h:=old.hospital_id;end if;
 if tg_op<>'DELETE' then new_h:=new.hospital_id;end if;
 perform 1 from public.hospitals x where x.id in(old_h,new_h) order by x.id for key share;
 if old_h is not null and kpm_private.offboarding_is_frozen(old_h)
 and not (tg_op='DELETE' and kpm_private.offboarding_erasure_authorized(old_h)) then
  raise exception 'Hospital is suspended for offboarding. No operational edits allowed.' using errcode='42501';end if;
 if new_h is not null and kpm_private.offboarding_is_frozen(new_h) then
  raise exception 'Hospital is suspended for offboarding. No operational edits allowed.' using errcode='42501';end if;
 if tg_op='DELETE' then return old;else return new;end if;
end
$f$;
revoke all on function kpm_private.offboarding_write_guard() from public,anon,authenticated,service_role;

-- Do not globally disable the subscription trigger: permit only the private
-- transaction-scoped DELETE for exactly the authorized hospital. Existing paid
-- term behavior for every ordinary update/insert/delete is preserved.
create or replace function kpm_private.require_paid_term() returns trigger language plpgsql security definer set search_path='' as $f$
begin
 if tg_op='DELETE' and kpm_private.offboarding_erasure_authorized(old.hospital_id) then return old;end if;
 if tg_op<>'INSERT' and not kpm_private.subscription_current(old.hospital_id) then raise exception 'Subscription expired. Renew in Account Security.' using errcode='42501';end if;
 if tg_op<>'DELETE' and not kpm_private.subscription_current(new.hospital_id) then raise exception 'Subscription expired. Renew in Account Security.' using errcode='42501';end if;
 if tg_op='DELETE' then return old;end if;return new;
end
$f$;

create or replace function kpm_private.offboarding_hospital_guard() returns trigger language plpgsql security definer set search_path='' as $f$
begin
 if tg_op='INSERT' then
  if kpm_private.offboarding_is_frozen(new.id) then raise exception 'An offboarded tenant ID cannot be reused.' using errcode='42501';end if;return new;
 end if;
 if tg_op='DELETE' then
  if not kpm_private.offboarding_erasure_authorized(old.id) then raise exception 'Use the reviewed client offboarding process before deleting a hospital.' using errcode='42501';end if;
  return old;
 end if;
 if kpm_private.offboarding_is_frozen(old.id) and (new.active or new.id is distinct from old.id or new.code is distinct from old.code or new.name is distinct from old.name) then raise exception 'Cancel the offboarding case before restoring hospital access or identity.' using errcode='42501';end if;
 return new;
end
$f$;
revoke all on function kpm_private.offboarding_hospital_guard() from public,anon,authenticated,service_role;
drop trigger if exists offboarding_hospital_guard on public.hospitals;
create trigger offboarding_hospital_guard before insert or update or delete on public.hospitals for each row execute function kpm_private.offboarding_hospital_guard();

-- Storage uses tenant UUID as the first path component in all KPM buckets.
-- Never delete storage.objects directly. This only prevents new target writes.
create or replace function kpm_private.offboarding_storage_guard() returns trigger language plpgsql security definer set search_path='' as $f$
declare target uuid; old_target uuid;
begin
 if split_part(new.name,'/',1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then target:=split_part(new.name,'/',1)::uuid;end if;
 if tg_op='UPDATE' and split_part(old.name,'/',1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then old_target:=split_part(old.name,'/',1)::uuid;end if;
 perform 1 from public.hospitals x where x.id in(target,old_target) order by x.id for key share;
 if kpm_private.offboarding_is_frozen(target) or kpm_private.offboarding_is_frozen(old_target) then
  -- Permit access timestamp bookkeeping only, not changes to bucket, path, metadata, version or content.
  if tg_op='UPDATE' and (to_jsonb(new)-'last_accessed_at'-'updated_at') is not distinct from (to_jsonb(old)-'last_accessed_at'-'updated_at') then return new;end if;
  raise exception 'Hospital files frozen for offboarding' using errcode='42501';end if;
 return new;
end
$f$;
revoke all on function kpm_private.offboarding_storage_guard() from public,anon,authenticated,service_role;
drop trigger if exists offboarding_storage_guard on storage.objects;
create trigger offboarding_storage_guard before insert or update on storage.objects for each row execute function kpm_private.offboarding_storage_guard();

do $f$ declare rel text;begin
 perform kpm_private.offboarding_check_manifest();
 foreach rel in array kpm_private.offboarding_manifest() loop
  if rel='public.audit_events' then continue;end if;
  execute format('drop trigger if exists offboarding_write_guard on %s',to_regclass(rel));
  execute format('create trigger offboarding_write_guard before insert or update or delete on %s for each row execute function kpm_private.offboarding_write_guard()',to_regclass(rel));
 end loop;
end $f$;

-- No patient details or export contents are returned to the platform UI.
create or replace function kpm_private.offboarding_public_case(c kpm_private.hospital_offboarding_cases) returns jsonb language sql stable set search_path='' as $f$
 select jsonb_build_object('hospital_id',c.tenant_id,'case_id',c.case_id,'hospital_code',c.hospital_code,'state',c.state,'revision',c.revision,
 'authorization_recorded',c.client_authorization_ref is not null,'preliminary_export_recorded',c.preliminary_export_ref is not null,
 'final_export_recorded',c.final_export_ref is not null,'retention_review_recorded',c.retention_review_ref is not null,'retain_until',c.retain_until,
 'retention_hold',c.retention_hold,'backup_review_recorded',c.backup_review_ref is not null,'was_active',c.was_active,
 'suspended_at',c.suspended_at,'not_before',c.not_before,'db_erased_at',c.db_erased_at,'completed_at',c.completed_at,
 'can_cancel',c.state in ('preparing','suspended') or (c.state='purge_requested' and c.not_before>clock_timestamp()))
$f$;
revoke all on function kpm_private.offboarding_public_case(kpm_private.hospital_offboarding_cases) from public,anon,authenticated,service_role;

create or replace function kpm_private.offboarding_reference(v text) returns text language plpgsql immutable set search_path='' as $f$
begin
 v:=btrim(v);if v is null or length(v)<3 or length(v)>160 or v ~ '[[:cntrl:]]' then raise exception 'A non-sensitive evidence reference (3–160 characters) is required.' using errcode='22023';end if;return v;
end
$f$;
revoke all on function kpm_private.offboarding_reference(text) from public,anon,authenticated,service_role;

create or replace function kpm_private.client_offboarding(h uuid,op text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $f$
declare actor uuid:=auth.uid(); c kpm_private.hospital_offboarding_cases%rowtype; hospital public.hospitals%rowtype; ref text; keep_date date; state_rev integer;
begin
 if actor is null or not coalesce(kpm_private.is_platform_admin(),false) or not coalesce(kpm_private.portal_session_verified(),false) then raise exception 'Verified Super Admin required' using errcode='42501';end if;
 if payload is null or jsonb_typeof(payload) is distinct from 'object' then raise exception 'Invalid offboarding request' using errcode='22023';end if;
 if op='list' then
  if h is not null then raise exception 'Unexpected hospital' using errcode='22023';end if;
  return jsonb_build_object('cases',coalesce((select jsonb_agg(kpm_private.offboarding_public_case(x) order by x.updated_at desc) from kpm_private.hospital_offboarding_cases x),'[]'::jsonb));
 end if;
 if h is null then raise exception 'Choose a hospital' using errcode='22023';end if;
 if op='get' then
  select * into c from kpm_private.hospital_offboarding_cases where tenant_id=h;
  if found then return kpm_private.offboarding_public_case(c)||jsonb_build_object('hospital_access_active',coalesce((select active from public.hospitals where id=h),false));end if;
  select * into hospital from public.hospitals where id=h;
  if not found then raise exception 'Hospital unavailable' using errcode='42501';end if;
  return jsonb_build_object('hospital_id',h,'hospital_code',hospital.code,'state','none','revision',0,'active',hospital.active);
 end if;
 if payload->'confirmed' is distinct from 'true'::jsonb or jsonb_typeof(payload->'expected_revision') is distinct from 'number'
  or coalesce(payload->>'expected_revision','') !~ '^(0|[1-9][0-9]{0,8})$' then raise exception 'Explicit confirmation and current case revision required' using errcode='42501';end if;
 state_rev:=(payload->>'expected_revision')::int;
 -- Same locking order as the operational write guard (hospital, then case).
 select * into hospital from public.hospitals where id=h for update;
 if not found then raise exception 'Hospital unavailable' using errcode='42501';end if;
 select * into c from kpm_private.hospital_offboarding_cases where tenant_id=h for update;
 if state_rev<>coalesce(c.revision,0) then raise exception 'Case changed. Refresh and confirm again.' using errcode='40001';end if;
 if payload->>'hospital_code' is distinct from hospital.code then raise exception 'Type the exact selected hospital code' using errcode='22023';end if;
 if op='start' then
  if c.state is not null and c.state<>'cancelled' then raise exception 'An offboarding case already exists' using errcode='55000';end if;
  ref:=kpm_private.offboarding_reference(payload->>'authorization_reference');
  insert into kpm_private.hospital_offboarding_cases(tenant_id,hospital_code,state,revision,requested_by,client_authorization_ref)
  values(h,hospital.code,'preparing',state_rev+1,actor,ref)
  on conflict(tenant_id) do update set case_id=gen_random_uuid(),hospital_code=excluded.hospital_code,state='preparing',revision=excluded.revision,requested_by=actor,requested_at=now(),client_authorization_ref=ref,
    preliminary_export_ref=null,final_export_ref=null,retention_review_ref=null,retain_until=null,retention_hold=true,backup_review_ref=null,
    was_active=null,suspended_at=null,purge_requested_at=null,not_before=null,erase_requested_by=null,db_erased_at=null,
    operator_storage_ref=null,operator_identity_ref=null,operator_backup_ref=null,completed_at=null,updated_at=now()
  returning * into c;
 elsif op='record_preliminary_export' then
  if c.state is distinct from 'preparing' then raise exception 'Prepare an offboarding case first' using errcode='55000';end if;
  ref:=kpm_private.offboarding_reference(payload->>'export_reference');
  update kpm_private.hospital_offboarding_cases set preliminary_export_ref=ref,revision=revision+1,updated_at=now() where tenant_id=h returning * into c;
 elsif op='suspend' then
  if c.state is distinct from 'preparing' or c.preliminary_export_ref is null then raise exception 'Record the authorized preliminary export or backup handoff first' using errcode='55000';end if;
  perform kpm_private.hospital_access_control(h,false,hospital.active);
  update kpm_private.hospital_offboarding_cases set state='suspended',was_active=hospital.active,suspended_at=now(),revision=revision+1,updated_at=now() where tenant_id=h returning * into c;
 elsif op='record_clearance' then
  if c.state is distinct from 'suspended' or hospital.active then raise exception 'Hospital must be suspended before the final export and retention review' using errcode='55000';end if;
  if jsonb_typeof(payload->'retention_hold') is distinct from 'boolean' or coalesce(payload->>'retain_until','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Review retention hold and required retention date' using errcode='22023';end if;
  keep_date:=(payload->>'retain_until')::date;
  update kpm_private.hospital_offboarding_cases set final_export_ref=kpm_private.offboarding_reference(payload->>'final_export_reference'),
    retention_review_ref=kpm_private.offboarding_reference(payload->>'retention_review_reference'),retain_until=keep_date,retention_hold=(payload->>'retention_hold')::boolean,
    backup_review_ref=kpm_private.offboarding_reference(payload->>'backup_review_reference'),revision=revision+1,updated_at=now()
    where tenant_id=h returning * into c;
 elsif op='cancel' then
  if c.state not in ('preparing','suspended','purge_requested') or c.state is null then raise exception 'This case cannot be cancelled' using errcode='55000';end if;
  -- Allow explicit cancellation during the cooling window; the operator
  -- cannot obtain preflight until the deadline. Use wall clock after locking
  -- the case, rather than transaction-start time, to prevent a late cancel.
  if c.state='purge_requested' and (c.not_before is null or c.not_before<=clock_timestamp()) then raise exception 'Cooling period ended; erasure request is locked for operator review. Do not reactivate until independently verified.' using errcode='55000';end if;
  update kpm_private.hospital_offboarding_cases set state='cancelled',revision=revision+1,updated_at=now() where tenant_id=h returning * into c;
  if payload->'restore_access'='true'::jsonb and c.was_active is true then perform kpm_private.hospital_access_control(h,true,hospital.active);end if;
 elsif op='request_permanent_delete' then
  if c.state is distinct from 'suspended' or hospital.active or c.preliminary_export_ref is null or c.final_export_ref is null or c.retention_review_ref is null
   or c.retention_hold or c.retain_until is null or c.retain_until>(now() at time zone 'Asia/Kolkata')::date or c.backup_review_ref is null
   then raise exception 'Complete final export, retention clearance and backup review before requesting permanent deletion.' using errcode='55000';end if;
  if payload->>'delete_phrase' is distinct from 'DELETE '||hospital.code then raise exception 'Type the full permanent deletion phrase.' using errcode='22023';end if;
  perform kpm_private.offboarding_check_manifest();
  update kpm_private.hospital_offboarding_cases set state='purge_requested',purge_requested_at=clock_timestamp(),not_before=clock_timestamp()+interval '24 hours',
   erase_requested_by=actor,revision=revision+1,updated_at=now() where tenant_id=h returning * into c;
 else raise exception 'Unknown offboarding request' using errcode='22023';end if;
 insert into kpm_private.hospital_offboarding_events(case_id,tenant_id,actor_id,operation) values(c.case_id,h,actor,op);
 return kpm_private.offboarding_public_case(c)||jsonb_build_object('hospital_access_active',coalesce((select active from public.hospitals where id=h),false));
end
$f$;
revoke all on function kpm_private.client_offboarding(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function kpm_private.client_offboarding(uuid,text,jsonb) to authenticated;
create or replace function public.kpm_client_offboarding(h uuid,op text,payload jsonb) returns jsonb language sql security invoker set search_path='' as $f$
 select kpm_private.client_offboarding(h,op,payload)
$f$;
revoke all on function public.kpm_client_offboarding(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.kpm_client_offboarding(uuid,text,jsonb) to authenticated;

-- Operator-only, never grants to a portal role or public API. These checks are
-- deliberately conservative. Storage / Auth data must use provider APIs, not SQL.
create or replace function kpm_private.offboarding_storage_remaining(h uuid) returns bigint language sql stable security definer set search_path='' as $f$
 select count(*) from storage.objects o where lower(split_part(o.name,'/',1))=h::text or
 (o.bucket_id='kpm-medical-reports' and exists(select 1 from public.reports r where r.hospital_id=h and r.object_path=o.name)) or
 (o.bucket_id='kpm-hospital-upi-qr' and exists(select 1 from kpm_private.hospital_upi_settings r where r.hospital_id=h and r.qr_path=o.name)) or
 (o.bucket_id='kpm-release-documents' and exists(select 1 from kpm_private.release_document_submissions r where r.hospital_id=h and o.name in(r.signature_path,r.evidence_path)))
$f$;
revoke all on function kpm_private.offboarding_storage_remaining(uuid) from public,anon,authenticated,service_role;

-- Operator preflight, returns opaque object paths and tenant-bound identity IDs
-- only to the DB owner, after the actual reviewed request and cooldown. Never
-- make this a public RPC, write to Storage metadata, or delete a shared login.
create or replace function kpm_private.offboarding_storage_conflicts(h uuid) returns boolean language sql stable security definer set search_path='' as $f$
 select
 exists(select 1 from public.reports r where nullif(btrim(r.object_path),'') is not null and
  ((r.hospital_id=h and lower(split_part(r.object_path,'/',1))<>h::text) or (r.hospital_id<>h and lower(split_part(r.object_path,'/',1))=h::text))) or
 exists(select 1 from kpm_private.hospital_upi_settings r where nullif(btrim(r.qr_path),'') is not null and
  ((r.hospital_id=h and lower(split_part(r.qr_path,'/',1))<>h::text) or (r.hospital_id<>h and lower(split_part(r.qr_path,'/',1))=h::text))) or
 exists(select 1 from kpm_private.release_document_submissions r cross join lateral unnest(array[r.signature_path,r.evidence_path]) p(path)
  where nullif(btrim(p.path),'') is not null and ((r.hospital_id=h and lower(split_part(p.path,'/',1))<>h::text) or (r.hospital_id<>h and lower(split_part(p.path,'/',1))=h::text)))
$f$;
revoke all on function kpm_private.offboarding_storage_conflicts(uuid) from public,anon,authenticated,service_role;
create or replace function kpm_private.offboarding_operator_preflight(h uuid,case_ref uuid,expected_revision int) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare c kpm_private.hospital_offboarding_cases%rowtype;
begin
 select * into c from kpm_private.hospital_offboarding_cases where tenant_id=h for share;
 if c.case_id is distinct from case_ref or c.revision is distinct from expected_revision or c.state is distinct from 'purge_requested' or c.not_before is null or c.not_before>clock_timestamp()
  or c.retention_hold or c.retain_until is null or c.retain_until>(now() at time zone 'Asia/Kolkata')::date
  or not exists(select 1 from public.hospitals x where x.id=h and not x.active) then raise exception 'Reviewed mature deletion request required' using errcode='55000';end if;
 perform kpm_private.offboarding_check_manifest();
 if kpm_private.offboarding_storage_conflicts(h) then raise exception 'A file reference crosses tenant boundaries; independently review files before deletion' using errcode='55000';end if;
 return jsonb_build_object('hospital_id',h,'case_id',case_ref,'revision',expected_revision,
   'files',coalesce((select jsonb_agg(jsonb_build_object('bucket',o.bucket_id,'path',o.name) order by o.bucket_id,o.name)
      from storage.objects o where lower(split_part(o.name,'/',1))=h::text),'[]'::jsonb),
   'tenant_bound_auth_ids',coalesce((select jsonb_agg(u.id order by u.id) from auth.users u where u.raw_app_meta_data->>'kpm_hospital_id'=h::text and u.deleted_at is null),'[]'::jsonb),
   'warning','Review all identity references and mixed backups independently; the manifest authorizes no provider API operation by itself.');
end
$f$;
revoke all on function kpm_private.offboarding_operator_preflight(uuid,uuid,int) from public,anon,authenticated,service_role;


create or replace function kpm_private.offboarding_erase_database(h uuid,case_ref uuid,expected_revision int,confirmation text,storage_api_evidence text,backup_disposition_evidence text)
returns jsonb language plpgsql security definer set search_path='' set lock_timeout='5s' as $f$
declare c kpm_private.hospital_offboarding_cases%rowtype; hospital public.hospitals%rowtype; rel text; remaining oid[]; chosen oid;
 storage_ref text; backup_ref text; affected bigint; total bigint:=0;
begin
 -- This routine is intentionally not executable by authenticated, anon, or service_role.
 select * into hospital from public.hospitals where id=h for update;
 if not found then raise exception 'Hospital unavailable' using errcode='55000';end if;
 select * into c from kpm_private.hospital_offboarding_cases where tenant_id=h for update;
 if c.case_id is distinct from case_ref or c.revision is distinct from expected_revision or c.state is distinct from 'purge_requested' or hospital.active
  or c.not_before is null or c.not_before>clock_timestamp() or c.retention_hold or c.retain_until>(now() at time zone 'Asia/Kolkata')::date
  or c.erase_requested_by is null or c.final_export_ref is null or c.backup_review_ref is null then raise exception 'Reviewed, mature, unchanged deletion request required' using errcode='55000';end if;
 if confirmation is distinct from 'ERASE DATABASE '||hospital.code||' '||case_ref::text then raise exception 'Incorrect operator confirmation' using errcode='22023';end if;
 storage_ref:=kpm_private.offboarding_reference(storage_api_evidence);backup_ref:=kpm_private.offboarding_reference(backup_disposition_evidence);
 perform kpm_private.offboarding_check_manifest();
 -- Confirm all freeze triggers still exist and are enabled; a schema/trigger
 -- update between preparation and execution must be reviewed rather than guessed.
 if not exists(select 1 from pg_catalog.pg_trigger t where t.tgrelid='public.hospitals'::regclass and t.tgname='offboarding_hospital_guard' and t.tgenabled='O') or
 not exists(select 1 from pg_catalog.pg_trigger t where t.tgrelid='storage.objects'::regclass and t.tgname='offboarding_storage_guard' and t.tgenabled='O') or
 exists(select 1 from unnest(kpm_private.offboarding_manifest()) q(rel)
   where q.rel<>'public.audit_events' and not exists(select 1 from pg_catalog.pg_trigger t where t.tgrelid=to_regclass(q.rel) and t.tgname='offboarding_write_guard' and t.tgenabled='O' and not t.tgisinternal))
 then raise exception 'Offboarding freeze coverage changed' using errcode='55000';end if;
 -- Bounded maintenance lock, never disabling constraints or audit triggers.
 foreach rel in array kpm_private.offboarding_manifest() loop
  execute format('lock table %s in share row exclusive mode',to_regclass(rel));
 end loop;
 lock table storage.objects in share mode;
 perform kpm_private.offboarding_check_manifest();
 if kpm_private.offboarding_storage_conflicts(h) then raise exception 'Cross-tenant file reference; independently review before erasure.' using errcode='55000';end if;
 if kpm_private.offboarding_storage_remaining(h)<>0 then raise exception 'Target files remain. Complete authorized Storage API cleanup before database erasure.' using errcode='55000';end if;
 insert into kpm_private.hospital_offboarding_execution(tenant_id,backend_pid,tx_id) values(h,pg_backend_pid(),txid_current());
 select array_agg(to_regclass(q.rel)::oid) into remaining from unnest(kpm_private.offboarding_manifest()) q(rel) where q.rel<>'public.audit_events';
 -- FK topological order (children first); a cycle or surprise dependency fails
 -- atomically rather than cascading into another tenant or disabling checks.
 while coalesce(cardinality(remaining),0)>0 loop
  select o into chosen from unnest(remaining) o where not exists(
   select 1 from pg_catalog.pg_constraint f where f.contype='f' and f.confrelid=o and f.conrelid=any(remaining)) order by o limit 1;
  if chosen is null then raise exception 'Dependency cycle requires independent review' using errcode='55000';end if;
  execute format('delete from %s where hospital_id=$1',chosen::regclass) using h;
  get diagnostics affected=row_count;total:=total+affected;
  remaining:=array_remove(remaining,chosen);chosen:=null;
 end loop;
 delete from public.hospitals where id=h;
 if not found then raise exception 'Hospital erasure did not occur' using errcode='55000';end if;
 -- Existing audit_write() may append target hospital audit rows on the final
 -- delete; the retained case/event ledger itself stores no clinical snapshots.
 delete from public.audit_events where hospital_id=h;
 foreach rel in array kpm_private.offboarding_manifest() loop
  execute format('select count(*) from %s where hospital_id=$1',to_regclass(rel)) into affected using h;
  if affected<>0 then raise exception 'Target rows remain after database erasure' using errcode='55000';end if;
 end loop;
 delete from kpm_private.hospital_offboarding_execution where tenant_id=h and tx_id=txid_current();
 update kpm_private.hospital_offboarding_cases set state='database_erased',db_erased_at=now(),operator_storage_ref=storage_ref,operator_backup_ref=backup_ref,
  revision=revision+1,updated_at=now() where tenant_id=h returning * into c;
 insert into kpm_private.hospital_offboarding_events(case_id,tenant_id,actor_id,operation) values(c.case_id,h,c.erase_requested_by,'operator_database_erased');
 return kpm_private.offboarding_public_case(c)||jsonb_build_object('scoped_rows_removed',total,'identity_and_backup_completion_pending',true);
end
$f$;
revoke all on function kpm_private.offboarding_erase_database(uuid,uuid,int,text,text,text) from public,anon,authenticated,service_role;

-- Final operator acknowledgement verifies known tenant-bound Auth accounts
-- are gone through the Auth Admin API and all scoped data/file checks pass.
-- Shared (e.g. multi-hospital patient/clinician) identities are NOT deleted.
create or replace function kpm_private.offboarding_complete(h uuid,case_ref uuid,expected_revision int,confirmation text,identity_review_evidence text,final_backup_evidence text)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare c kpm_private.hospital_offboarding_cases%rowtype; rel text; left_rows bigint;
begin
 select * into c from kpm_private.hospital_offboarding_cases where tenant_id=h for update;
 if c.case_id is distinct from case_ref or c.revision is distinct from expected_revision or c.state is distinct from 'database_erased'
  or confirmation is distinct from 'COMPLETE OFFBOARDING '||case_ref::text then raise exception 'Reviewed database erasure and exact confirmation required' using errcode='55000';end if;
 perform kpm_private.offboarding_check_manifest();
 if exists(select 1 from public.hospitals x where x.id=h) or kpm_private.offboarding_storage_remaining(h)<>0 then raise exception 'Hospital or files still remain' using errcode='55000';end if;
 foreach rel in array kpm_private.offboarding_manifest() loop
  execute format('select count(*) from %s where hospital_id=$1',to_regclass(rel)) into left_rows using h;
  if left_rows<>0 then raise exception 'Hospital-scoped rows remain' using errcode='55000';end if;
 end loop;
 if exists(select 1 from auth.users u where u.raw_app_meta_data->>'kpm_hospital_id'=h::text and u.deleted_at is null) then raise exception 'Tenant-bound Auth accounts remain. Review shared identities and use the Auth Admin API.' using errcode='55000';end if;
 update kpm_private.hospital_offboarding_cases set state='completed',operator_identity_ref=kpm_private.offboarding_reference(identity_review_evidence),
 operator_backup_ref=kpm_private.offboarding_reference(final_backup_evidence),completed_at=now(),revision=revision+1,updated_at=now() where tenant_id=h returning * into c;
 insert into kpm_private.hospital_offboarding_events(case_id,tenant_id,actor_id,operation) values(c.case_id,h,c.erase_requested_by,'operator_completed');
 return kpm_private.offboarding_public_case(c);
end
$f$;
revoke all on function kpm_private.offboarding_complete(uuid,uuid,int,text,text,text) from public,anon,authenticated,service_role;

-- Restricted operator metadata only. No case is inserted during installation.
