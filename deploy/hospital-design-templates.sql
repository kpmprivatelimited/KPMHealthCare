-- Additive, opt-in visual template catalog and tenant assignment.
-- Do not use an assignment as authorization, specialty, commercial plan, or clinical identity.
-- Existing hospitals have no assignment and retain their current workspace exactly.
-- New design revisions must be introduced as separately reviewed revisions by migration.
-- All 20 initial revisions are intentionally UNAPPROVED; only a verified Super Admin
-- may approve the exact implemented version after review. Approval is not assignment.
-- Concept-review provenance is distinct from assignment eligibility. A reviewed
-- concept must never be mistaken for an in-app authenticated approval.

create table kpm_private.hospital_design_catalog (
 template_key text primary key check(template_key in(
  'general_hospital','physiotherapy','dental','ophthalmology','dermatology',
  'ent','pediatrics','orthopedics','gynecology','cardiology','neurology','urology',
  'diagnostics','multi_specialty','gastroenterology','nephrology','mental_health',
  'oncology','emergency_care','respiratory'
 )),
 design_version integer not null default 1 check(design_version>0),
 approved boolean not null default false,
 approved_by uuid references auth.users(id),
 approved_at timestamptz,
 concept_review_source text check(concept_review_source='deployment_operator'),
 concept_reviewed_at timestamptz,
 concept_review_design_version integer,
 concept_review_evidence_reference text,
 check ((concept_review_source is null and concept_reviewed_at is null
         and concept_review_design_version is null and concept_review_evidence_reference is null)
    or (concept_review_source is not null and concept_review_source='deployment_operator' and concept_reviewed_at is not null
         and concept_review_design_version is not null
         and concept_review_design_version=design_version
         and concept_review_evidence_reference is not null
         and length(btrim(concept_review_evidence_reference)) between 1 and 1000)),
 check ((approved and approved_by is not null and approved_at is not null)
     or (not approved and approved_by is null and approved_at is null))
);
insert into kpm_private.hospital_design_catalog(template_key) values
 ('general_hospital'),('physiotherapy'),('dental'),('ophthalmology'),('dermatology'),
 ('ent'),('pediatrics'),('orthopedics'),('gynecology'),('cardiology'),('neurology'),('urology'),
 ('diagnostics'),('multi_specialty'),('gastroenterology'),('nephrology'),('mental_health'),
 ('oncology'),('emergency_care'),('respiratory');
alter table kpm_private.hospital_design_catalog enable row level security;
revoke all on kpm_private.hospital_design_catalog from public,anon,authenticated;

-- A NULL assignment after clearing is retained as a revision tombstone so two
-- open Super Admin screens cannot inadvertently restore a stale selection.
create table kpm_private.hospital_design_assignments (
 hospital_id uuid primary key references public.hospitals(id),
 template_key text references kpm_private.hospital_design_catalog(template_key),
 design_version integer check(design_version>0),
 assigned_plan_key text check(assigned_plan_key in('basic','premium','enterprise','custom')),
 assigned_plan_revision integer check(assigned_plan_revision>0),
 revision integer not null default 1 check(revision>0),
 updated_at timestamptz not null default now(),
 updated_by uuid not null references auth.users(id),
 check ((template_key is null)=(design_version is null)),
 check ((template_key is null and assigned_plan_key is null and assigned_plan_revision is null)
      or (template_key is not null and assigned_plan_key is not null and assigned_plan_revision is not null))
);
alter table kpm_private.hospital_design_assignments enable row level security;
revoke all on kpm_private.hospital_design_assignments from public,anon,authenticated;

-- This privileged implementation is deliberately in kpm_private (not exposed).
-- No dynamic SQL and fixed search_path. The only public entry point is invoker.
create function kpm_private.hospital_design_template(h uuid,op text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare
 actor uuid:=auth.uid();
 platform boolean;
 requested_key text;
 requested_version integer;
 expected_revision integer;
 expected_plan_revision integer;
 plan kpm_private.hospital_plan_assignments%rowtype;
 plan_status text;
 local_today date:=(now() at time zone 'Asia/Kolkata')::date;
 requested_plan_key text;
 requested_plan_revision integer;
 catalog kpm_private.hospital_design_catalog%rowtype;
 assignment kpm_private.hospital_design_assignments%rowtype;
 old_key text;
 event_operation text;
 unchanged boolean:=false;
begin
 if actor is null or not coalesce(kpm_private.portal_session_verified(),false) then
  raise exception 'Authorized design workspace unavailable' using errcode='42501';
 end if;
 platform:=coalesce(kpm_private.is_platform_admin(),false);
 if payload is null or jsonb_typeof(payload) is distinct from 'object' then
  raise exception 'Expected a design request object' using errcode='22023';
 end if;

 -- Catalog visibility and approval are platform-only, not tenant-level.
 if op in('list','approve') then
  if not platform or h is not null then
   raise exception 'Super Admin authorization required' using errcode='42501';
  end if;
  if op='list' then
   return jsonb_build_object('templates',coalesce((
    select jsonb_agg(jsonb_build_object(
      'template_key',c.template_key,'design_version',c.design_version,
      'approved',c.approved,'approved_at',c.approved_at,
      'concept_reviewed',c.concept_review_source is not null,
      'concept_reviewed_at',c.concept_reviewed_at,
      'concept_review_source',c.concept_review_source,
      'concept_review_design_version',c.concept_review_design_version
     ) order by c.template_key)
    from kpm_private.hospital_design_catalog c
   ),'[]'::jsonb));
  end if;
  -- Exact version approval is separate from selecting a template.
  if payload->'confirmed' is distinct from 'true'::jsonb then
   raise exception 'Explicit Super Admin design approval required' using errcode='42501';
  end if;
  if jsonb_typeof(payload->'template_key') is distinct from 'string'
     or jsonb_typeof(payload->'design_version') is distinct from 'number'
     or coalesce(payload->>'design_version','') !~ '^[1-9][0-9]{0,8}$' then
   raise exception 'Select an exact design version' using errcode='22023';
  end if;
  requested_key:=payload->>'template_key';
  requested_version:=(payload->>'design_version')::integer;
  select * into catalog from kpm_private.hospital_design_catalog c
   where c.template_key=requested_key for update;
  if not found then raise exception 'Unknown design template' using errcode='22023'; end if;
  if catalog.design_version<>requested_version then
   raise exception 'Design version changed; review again' using errcode='40001';
  end if;
  if catalog.approved then
   unchanged:=true;
  else
   update kpm_private.hospital_design_catalog c
    set approved=true,approved_by=actor,approved_at=now()
    where c.template_key=requested_key returning * into catalog;
   insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id)
   values(null,actor,'hospital_design_catalog','APPROVE_VERSION',
    requested_key||':v'||requested_version::text);
  end if;
  return jsonb_build_object('template_key',catalog.template_key,
   'design_version',catalog.design_version,'approved',catalog.approved,
   'approved_at',catalog.approved_at,'unchanged',unchanged,
   'concept_reviewed',catalog.concept_review_source is not null,
   'concept_reviewed_at',catalog.concept_reviewed_at,
   'concept_review_source',catalog.concept_review_source,
   'concept_review_design_version',catalog.concept_review_design_version);
 end if;

 -- Never expose tenant assignment to a different or inactive tenant member.
 -- Platform Super Admin may configure an existing hospital, including inactive
 -- onboarding clients, without activating a hospital or changing membership.
 if h is null or (
   not platform and not exists(
    select 1 from public.memberships m join public.hospitals x on x.id=m.hospital_id
    where m.hospital_id=h and m.user_id=actor and m.active and x.active
   )
  ) or not exists(select 1 from public.hospitals x where x.id=h) then
   raise exception 'Authorized design workspace unavailable' using errcode='42501';
 end if;
 if op='get' then
  select * into assignment from kpm_private.hospital_design_assignments x where x.hospital_id=h;
  if platform then
   select * into plan from kpm_private.hospital_plan_assignments a where a.hospital_id=h;
  end if;
 elsif op in('set','clear') then
  if not platform or payload->'confirmed' is distinct from 'true'::jsonb then
   raise exception 'Explicit Super Admin design assignment required' using errcode='42501';
  end if;
  if jsonb_typeof(payload->'expected_revision') is distinct from 'number'
     or coalesce(payload->>'expected_revision','') !~ '^(0|[1-9][0-9]{0,8})$' then
   raise exception 'Expected current assignment revision' using errcode='22023';
  end if;
  expected_revision:=(payload->>'expected_revision')::integer;

  -- Serialize assignments even when no assignment row exists yet.
  perform 1 from public.hospitals x where x.id=h for update;
  if not found then raise exception 'Authorized design workspace unavailable' using errcode='42501';end if;
  select * into assignment from kpm_private.hospital_design_assignments x where x.hospital_id=h for update;
  if expected_revision<>coalesce(assignment.revision,0) then
   raise exception 'Assignment changed; refresh and confirm again' using errcode='40001';
  end if;
  old_key:=assignment.template_key;

  -- Plan actions also lock the hospital row. The row-level plan lock prevents
  -- any other direct plan update until this assignment is committed.
  select * into plan from kpm_private.hospital_plan_assignments a where a.hospital_id=h for share;

  if op='set' then
   -- subscription_current() alone intentionally allows a missing plan. Design
   -- assignment must instead require a real, current subscription assignment.
   if plan.hospital_id is null or plan.starts_on is null or plan.starts_on>local_today
      or plan.expires_on is null or plan.expires_on<local_today
      or not coalesce(kpm_private.subscription_current(h),false) then
    raise exception 'An active subscription plan is required before design assignment' using errcode='42501';
   end if;
   if jsonb_typeof(payload->'expected_plan_revision') is distinct from 'number'
      or coalesce(payload->>'expected_plan_revision','') !~ '^[1-9][0-9]{0,8}$' then
    raise exception 'Expected current subscription revision' using errcode='22023';
   end if;
   expected_plan_revision:=(payload->>'expected_plan_revision')::integer;
   if expected_plan_revision<>plan.revision then
    raise exception 'Subscription changed; refresh and confirm again' using errcode='40001';
   end if;
   requested_plan_key:=plan.plan_key;
   requested_plan_revision:=plan.revision;
   if jsonb_typeof(payload->'template_key') is distinct from 'string'
      or jsonb_typeof(payload->'design_version') is distinct from 'number'
      or coalesce(payload->>'design_version','') !~ '^[1-9][0-9]{0,8}$' then
    raise exception 'Select an exact design version' using errcode='22023';
   end if;
   requested_key:=payload->>'template_key';
   requested_version:=(payload->>'design_version')::integer;
   select * into catalog from kpm_private.hospital_design_catalog c
    where c.template_key=requested_key for share;
   if not found then raise exception 'Unknown design template' using errcode='22023'; end if;
   if catalog.design_version<>requested_version then
    raise exception 'Design version changed; review again' using errcode='40001';
   end if;
   if not catalog.approved then
    raise exception 'Review and approve this design before assignment' using errcode='42501';
   end if;
   event_operation:='ASSIGN_'||upper(requested_key)||'_V'||requested_version::text;
  else
   -- Clear always reverts to the existing legacy layout, not a different design.
   requested_key:=null;
   requested_version:=null;
   requested_plan_key:=null;
   requested_plan_revision:=null;
   event_operation:='CLEAR_'||upper(old_key);
  end if;

  if assignment.template_key is not distinct from requested_key
     and assignment.design_version is not distinct from requested_version
     and assignment.assigned_plan_key is not distinct from requested_plan_key
     and assignment.assigned_plan_revision is not distinct from requested_plan_revision then
   unchanged:=true;
  else
   insert into kpm_private.hospital_design_assignments(
    hospital_id,template_key,design_version,assigned_plan_key,assigned_plan_revision,updated_by)
    values(h,requested_key,requested_version,requested_plan_key,requested_plan_revision,actor)
   on conflict(hospital_id) do update
    set template_key=excluded.template_key,design_version=excluded.design_version,
        assigned_plan_key=excluded.assigned_plan_key,assigned_plan_revision=excluded.assigned_plan_revision,
        revision=kpm_private.hospital_design_assignments.revision+1,
        updated_by=actor,updated_at=now()
   returning * into assignment;
   insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id)
    values(h,actor,'hospital_design_assignment',event_operation,h::text);
  end if;
 else
  raise exception 'Unknown design template operation' using errcode='22023';
 end if;

 -- Only platform Super Admin sees plan selection metadata. Ordinary tenant
 -- members receive the opt-in design assignment and never commercial details.
 if platform then
  plan_status:=case
   when plan.hospital_id is null then 'missing'
   when plan.starts_on is null or plan.starts_on>local_today then 'not_started'
   when plan.expires_on is null or plan.expires_on<local_today
     or not coalesce(kpm_private.subscription_current(h),false) then 'expired'
   else 'active' end;
 end if;
 return jsonb_build_object('template_key',assignment.template_key,
  'design_version',assignment.design_version,'revision',coalesce(assignment.revision,0),
  'updated_at',assignment.updated_at,'unchanged',unchanged)
  ||case when platform then jsonb_build_object(
    'plan_eligible',plan_status='active','plan_status',plan_status,'plan_key',plan.plan_key,
    'plan_revision',coalesce(plan.revision,0),'plan_modules',coalesce(to_jsonb(plan.modules),'[]'::jsonb),
    'assigned_plan_key',assignment.assigned_plan_key,'assigned_plan_revision',assignment.assigned_plan_revision
   ) else '{}'::jsonb end;
end;
$f$;
revoke all on function kpm_private.hospital_design_template(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function kpm_private.hospital_design_template(uuid,text,jsonb) to authenticated;

create function public.kpm_hospital_design_template(h uuid,op text,payload jsonb)
returns jsonb language sql security invoker set search_path='' as $f$
 select kpm_private.hospital_design_template(h,op,payload)
$f$;
revoke all on function public.kpm_hospital_design_template(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.kpm_hospital_design_template(uuid,text,jsonb) to authenticated;
