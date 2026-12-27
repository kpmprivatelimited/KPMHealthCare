-- Four configurable plans. Assignments are explicit, versioned snapshots so
-- editing a template never silently changes an existing hospital's contract.
create function kpm_private.plan_modules() returns text[] language sql immutable set search_path='' as $f$
 select array['patients','appointments','consultation','lab','reports','prescriptions','pharmacy','followups','billing','notifications','patient-app']::text[]
$f$;
revoke all on function kpm_private.plan_modules() from public,anon,authenticated;
create table kpm_private.subscription_plans(
 plan_key text primary key check(plan_key in('basic','premium','enterprise','custom')),
 monthly_minor bigint not null check(monthly_minor between 0 and 1000000000),
 modules text[] not null,
 revision integer not null default 1,
 updated_at timestamptz not null default now(),
 updated_by uuid references auth.users(id)
);
insert into kpm_private.subscription_plans(plan_key,monthly_minor,modules) values
('basic',200000,array['patients','appointments','consultation','reports','prescriptions','followups','billing','notifications']),
('premium',400000,array['patients','appointments','consultation','lab','reports','prescriptions','pharmacy','followups','billing','notifications']),
('enterprise',800000,kpm_private.plan_modules()),
('custom',600000,array['patients','appointments','consultation','reports','prescriptions','followups','billing','notifications']);
create table kpm_private.hospital_plan_assignments(
 hospital_id uuid primary key references public.hospitals(id),
 plan_key text not null references kpm_private.subscription_plans(plan_key),
 monthly_minor bigint not null check(monthly_minor between 0 and 1000000000),
 modules text[] not null,
 template_revision integer not null,
 revision integer not null default 1,
 assigned_at timestamptz not null default now(),
 assigned_by uuid not null references auth.users(id)
);
create table kpm_private.plan_change_log(
 id uuid primary key default gen_random_uuid(),
 hospital_id uuid references public.hospitals(id),
 plan_key text not null,
 action text not null check(action in('TEMPLATE_EDIT','ASSIGN')),
 previous jsonb,
 current_value jsonb not null,
 actor_id uuid not null references auth.users(id),
 recorded_at timestamptz not null default now()
);
alter table kpm_private.subscription_plans enable row level security;
alter table kpm_private.hospital_plan_assignments enable row level security;
alter table kpm_private.plan_change_log enable row level security;
revoke all on kpm_private.subscription_plans,kpm_private.hospital_plan_assignments,kpm_private.plan_change_log from public,anon,authenticated;
create function kpm_private.plan_validate_modules(chosen jsonb) returns text[]
language plpgsql immutable set search_path='' as $f$
declare m text[];
begin
 if jsonb_typeof(chosen) is distinct from 'array' or jsonb_array_length(chosen) not between 1 and 11 then raise exception 'Select at least one valid module';end if;
 if exists(select 1 from jsonb_array_elements(chosen) x where jsonb_typeof(x)<>'string') then raise exception 'Invalid module';end if;
 select coalesce(array_agg(x order by x),'{}') into m from (select distinct jsonb_array_elements_text(chosen) x) q;
 if not m <@ kpm_private.plan_modules() or cardinality(m)<>jsonb_array_length(chosen) then raise exception 'Unknown or duplicate module';end if;
 if not ('patients'=any(m)) and exists(select 1 from unnest(m) x where x<>'notifications') then raise exception 'Patient records are required for clinical modules';end if;
 if 'pharmacy'=any(m) and not (array['prescriptions','billing']::text[] <@ m) then raise exception 'Pharmacy requires Prescriptions and Billing';end if;
 if 'patient-app'=any(m) and not (array['patients','appointments']::text[] <@ m) then raise exception 'Patient app requires Patients and Appointments';end if;
 return m;
end;$f$;
revoke all on function kpm_private.plan_validate_modules(jsonb) from public,anon,authenticated;
create function kpm_private.plan_module_enabled(h uuid,m text) returns boolean
language sql stable security definer set search_path='' as $f$
 select m=any(kpm_private.plan_modules()) and not exists(select 1 from kpm_private.hospital_plan_assignments a where a.hospital_id=h and not m=any(a.modules))
$f$;
revoke all on function kpm_private.plan_module_enabled(uuid,text) from public,anon,authenticated;

-- Preserve existing independently verified patient self-access to records.
-- Clinical staff require both their professional role and the assigned plan.
create or replace function kpm_private.custom_module_allowed(h uuid,module_name text) returns boolean
language sql stable security definer set search_path='' as $f$
 select auth.uid() is not null and not exists(select 1 from public.custom_staff_roles c where c.hospital_id=h and c.user_id=auth.uid() and not module_name=any(c.modules))
 and (kpm_private.plan_module_enabled(h,module_name) or
   (exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=auth.uid() and m.role='patient' and m.active)
    and not exists(select 1 from public.memberships m where m.user_id=auth.uid() and m.role<>'patient')))
$f$;

create function kpm_private.plan_access(h uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $f$
declare a kpm_private.hospital_plan_assignments%rowtype;admin boolean;
begin
 if h is null or auth.uid() is null or not kpm_private.portal_session_verified()
 or not (kpm_private.is_platform_admin() or exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=auth.uid())) then raise exception 'Hospital access unavailable' using errcode='42501';end if;
 admin:=kpm_private.is_platform_admin() or exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=auth.uid() and m.role='hospital_admin');
 select * into a from kpm_private.hospital_plan_assignments where hospital_id=h;
 if not found then return jsonb_build_object('plan_key',null,'modules',kpm_private.plan_modules(),'revision',0);end if;
 return jsonb_build_object('plan_key',a.plan_key,'modules',a.modules,'revision',a.revision)||case when admin then jsonb_build_object('monthly_minor',a.monthly_minor,'template_revision',a.template_revision) else '{}'::jsonb end;
end;$f$;
revoke all on function kpm_private.plan_access(uuid) from public,anon,authenticated;
grant execute on function kpm_private.plan_access(uuid) to authenticated;
create function public.kpm_plan_access(h uuid) returns jsonb language sql stable security invoker set search_path='' as $f$ select kpm_private.plan_access(h) $f$;
revoke all on function public.kpm_plan_access(uuid) from public,anon,authenticated;
grant execute on function public.kpm_plan_access(uuid) to authenticated;

create function kpm_private.plan_management(h uuid,op text,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare p kpm_private.subscription_plans%rowtype;old_p kpm_private.subscription_plans%rowtype; a kpm_private.hospital_plan_assignments%rowtype;old_a kpm_private.hospital_plan_assignments%rowtype;key text;mods text[];amount bigint;expected integer;actor uuid:=auth.uid();
begin
 if not coalesce(kpm_private.is_platform_admin(),false) then raise exception 'Super Admin required' using errcode='42501';end if;
 if op='list' then return jsonb_build_object('plans',(select jsonb_agg(to_jsonb(x)-'updated_by' order by case x.plan_key when 'basic' then 1 when 'premium' then 2 when 'enterprise' then 3 else 4 end) from kpm_private.subscription_plans x),
 'assignments',coalesce((select jsonb_agg(to_jsonb(x)-'assigned_by' order by x.hospital_id) from kpm_private.hospital_plan_assignments x),'[]'::jsonb));end if;
 key:=payload->>'plan_key';expected:=(payload->>'expected_revision')::integer;
 if key is null or key not in('basic','premium','enterprise','custom') or expected is null then raise exception 'Choose a plan and refresh current version';end if;
 select * into p from kpm_private.subscription_plans where plan_key=key for update;
 if not found then raise exception 'Plan unavailable';end if;
 if op='save_template' then
  if p.revision<>expected then raise exception 'Plan changed; refresh before editing';end if;
  old_p:=p;mods:=kpm_private.plan_validate_modules(payload->'modules');amount:=(payload->>'monthly_minor')::bigint;
  if amount is null or amount not between 0 and 1000000000 then raise exception 'Enter a valid monthly amount in INR';end if;
  update kpm_private.subscription_plans set modules=mods,monthly_minor=amount,revision=revision+1,updated_at=now(),updated_by=actor where plan_key=key returning * into p;
  insert into kpm_private.plan_change_log(plan_key,action,previous,current_value,actor_id) values(key,'TEMPLATE_EDIT',to_jsonb(old_p),to_jsonb(p),actor);
  return to_jsonb(p)-'updated_by';
 elsif op='assign' then
  if h is null then raise exception 'Select a client hospital';end if;
  perform 1 from public.hospitals where id=h for update;if not found then raise exception 'Hospital unavailable';end if;
  select * into old_a from kpm_private.hospital_plan_assignments where hospital_id=h for update;
  if coalesce(old_a.revision,0)<>expected or (payload->>'template_revision')::integer is distinct from p.revision then raise exception 'Hospital or template changed; refresh and review';end if;
  mods:=p.modules;amount:=p.monthly_minor;
  if key='custom' then mods:=kpm_private.plan_validate_modules(payload->'modules');amount:=(payload->>'monthly_minor')::bigint;end if;
  if amount is null or amount not between 0 and 1000000000 then raise exception 'Enter a valid monthly amount in INR';end if;
  -- Never strand open patient requests on a downgrade.
  if not 'patient-app'=any(mods) and (exists(select 1 from kpm_private.patient_connection_requests r where r.hospital_id=h and r.status='pending') or exists(select 1 from kpm_private.patient_booking_requests r where r.hospital_id=h and r.status='requested')) then raise exception 'Resolve pending patient portal requests before removing Patient app';end if;
  insert into kpm_private.hospital_plan_assignments(hospital_id,plan_key,monthly_minor,modules,template_revision,assigned_by) values(h,key,amount,mods,p.revision,actor)
  on conflict(hospital_id) do update set plan_key=excluded.plan_key,monthly_minor=excluded.monthly_minor,modules=excluded.modules,template_revision=excluded.template_revision,revision=kpm_private.hospital_plan_assignments.revision+1,assigned_at=now(),assigned_by=actor returning * into a;
  insert into kpm_private.plan_change_log(hospital_id,plan_key,action,previous,current_value,actor_id) values(h,key,'ASSIGN',case when old_a.hospital_id is not null then to_jsonb(old_a) end,to_jsonb(a),actor);
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'hospital_plan','ASSIGN',key);
  return to_jsonb(a)-'assigned_by';
 end if;
 raise exception 'Unknown plan action';
end;$f$;
revoke all on function kpm_private.plan_management(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function kpm_private.plan_management(uuid,text,jsonb) to authenticated;
create function public.kpm_plan_management(h uuid,op text,payload jsonb) returns jsonb language sql security invoker set search_path='' as $f$ select kpm_private.plan_management(h,op,payload) $f$;
revoke all on function public.kpm_plan_management(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.kpm_plan_management(uuid,text,jsonb) to authenticated;

-- Retain verified patient historical access while restricting new requests.
do $guard$ declare d text;old text;begin
 d:=pg_get_functiondef('kpm_private.patient_portal_action(uuid,text,jsonb)'::regprocedure);
 old:='where kpm_private.patient_portal_hospital(x.id);';if strpos(d,old)=0 then raise exception 'Patient directory guard missing';end if;
 d:=replace(d,old,'where kpm_private.patient_portal_hospital(x.id) and (kpm_private.plan_module_enabled(x.id,''patient-app'') or exists(select 1 from public.patient_accounts p join public.memberships m on m.hospital_id=p.hospital_id and m.user_id=p.user_id and m.role=''patient'' and m.active where p.hospital_id=x.id and p.user_id=actor));');
 old:='''connection'',(select';if strpos(d,old)=0 then raise exception 'Patient status guard missing';end if;
 d:=replace(d,old,'''booking_enabled'',kpm_private.plan_module_enabled(h,''patient-app''), ''connection'',(select');
 old:='perform 1 from public.hospitals where id=h for update;';if strpos(d,old)=0 then raise exception 'Patient write guard missing';end if;
 d:=replace(d,old,old||' if op in (''request_link'',''request_booking'') and not kpm_private.plan_module_enabled(h,''patient-app'') then raise exception ''Online booking and new links are unavailable for this plan'' using errcode=''42501'';end if;');
 execute d;
 d:=pg_get_functiondef('kpm_private.patient_portal_hospital_action(uuid,text,jsonb)'::regprocedure);
 old:='if not (kpm_private.custom_module_allowed(h,''appointments''))';if strpos(d,old)=0 then raise exception 'Hospital patient request guard missing';end if;
 execute replace(d,old,'if not (kpm_private.custom_module_allowed(h,''appointments'') and kpm_private.plan_module_enabled(h,''patient-app''))');
 d:=pg_get_functiondef('kpm_private.stage_patient_account(uuid,uuid,uuid,uuid)'::regprocedure);
 old:='if actor is null or target is null';if strpos(d,old)=0 then raise exception 'Patient invitation guard missing';end if;
 execute replace(d,old,'if not kpm_private.plan_module_enabled(h,''patient-app'') or actor is null or target is null');
 d:=pg_get_functiondef('kpm_private.review_patient_account(uuid,uuid,boolean)'::regprocedure);
 old:='if activate is null or not kpm_private.clinical_ready(h)';if strpos(d,old)=0 then raise exception 'Patient activation guard missing';end if;
 execute replace(d,old,'if (activate and not kpm_private.plan_module_enabled(h,''patient-app'')) or activate is null or not kpm_private.clinical_ready(h)');
end;$guard$;
-- Dashboard financial totals remain accurate for historical invoices; hide
-- current stock metrics when the pharmacy module is not included.
do $guard$ declare d text;old text;begin
 d:=pg_get_functiondef('kpm_private.hospital_dashboard_metrics(uuid)'::regprocedure);
 old:='if not kpm_private.clinical_ready(h)';if strpos(d,old)=0 then raise exception 'Dashboard guard missing';end if;
 d:=replace(d,old,'if not kpm_private.plan_module_enabled(h,''billing'') or not kpm_private.clinical_ready(h)');
 old:='return result;';if strpos(d,old)=0 then raise exception 'Dashboard output guard missing';end if;
 execute replace(d,old,'if not kpm_private.plan_module_enabled(h,''pharmacy'') then result:=result - array[''stock_batches'',''low_stock'',''expired_batches'',''unpriced_batches'',''stock_cost_known'',''stock_sale_known''];end if; return result;');
end;$guard$;
