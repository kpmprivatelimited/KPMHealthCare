-- Explicit manual payment confirmation, calendar-term validity and hospital
-- requests. Expiry is informational: never automatically suspend care.
create function kpm_private.subscription_expiry(start_on date,period text) returns date
language sql immutable set search_path='' as $f$
 select case period when 'monthly' then (start_on+interval '1 month')::date-1 when 'yearly' then (start_on+interval '1 year')::date-1 end
$f$;
revoke all on function kpm_private.subscription_expiry(date,text) from public,anon,authenticated;
alter table kpm_private.hospital_plan_assignments
 add column billing_period text not null default 'monthly' check(billing_period in('monthly','yearly')),
 add column starts_on date,
 add column payment_confirmed_at timestamptz,
 add column payment_confirmed_by uuid references auth.users(id);
update kpm_private.hospital_plan_assignments set starts_on=(assigned_at at time zone 'Asia/Kolkata')::date where starts_on is null;
alter table kpm_private.hospital_plan_assignments alter column starts_on set not null,
 add column expires_on date generated always as (kpm_private.subscription_expiry(starts_on,billing_period)) stored,
 add constraint hospital_plan_payment_attestation_pair check((payment_confirmed_at is null)=(payment_confirmed_by is null));

create table kpm_private.plan_upgrade_requests(
 id uuid primary key default gen_random_uuid(),
 hospital_id uuid not null references public.hospitals(id),
 requested_by uuid not null references auth.users(id),
 from_plan text not null references kpm_private.subscription_plans(plan_key),
 target_plan text not null references kpm_private.subscription_plans(plan_key),
 assignment_revision integer not null,
 requested_period text not null check(requested_period in('monthly','yearly')),
 status text not null default 'pending' check(status in('pending','fulfilled','closed','dismissed')),
 requested_at timestamptz not null default now(),
 reviewed_at timestamptz,
 reviewed_by uuid references auth.users(id),
 check((status='pending' and reviewed_at is null and reviewed_by is null) or (status<>'pending' and reviewed_at is not null and reviewed_by is not null))
);
create unique index one_pending_upgrade_per_hospital on kpm_private.plan_upgrade_requests(hospital_id) where status='pending';
create index pending_plan_upgrade_date on kpm_private.plan_upgrade_requests(requested_at) where status='pending';
alter table kpm_private.plan_upgrade_requests enable row level security;
revoke all on kpm_private.plan_upgrade_requests from public,anon,authenticated;
create function kpm_private.next_subscription_plan(key text) returns text
language sql immutable set search_path='' as $f$
 select case key when 'basic' then 'premium' when 'premium' then 'enterprise' when 'enterprise' then 'custom' when 'custom' then 'custom' end
$f$;
revoke all on function kpm_private.next_subscription_plan(text) from public,anon,authenticated;

create or replace function kpm_private.plan_access(h uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $f$
declare a kpm_private.hospital_plan_assignments%rowtype;admin boolean;eligible boolean;suggestion jsonb;pending jsonb;
begin
 if h is null or auth.uid() is null or not kpm_private.portal_session_verified()
 or not (kpm_private.is_platform_admin() or exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=auth.uid())) then raise exception 'Hospital access unavailable' using errcode='42501';end if;
 admin:=kpm_private.is_platform_admin() or exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=auth.uid() and m.role='hospital_admin');
 select * into a from kpm_private.hospital_plan_assignments where hospital_id=h;
 if not found then return jsonb_build_object('plan_key',null,'modules',kpm_private.plan_modules(),'revision',0);end if;
 if admin then
  eligible:=exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=auth.uid() and m.role='hospital_admin' and m.active);
  select jsonb_build_object('plan_key',p.plan_key,'monthly_minor',p.monthly_minor,'modules',p.modules) into suggestion from kpm_private.subscription_plans p where p.plan_key=kpm_private.next_subscription_plan(a.plan_key);
  select jsonb_build_object('id',r.id,'target_plan',r.target_plan,'requested_at',r.requested_at,'status',r.status) into pending from kpm_private.plan_upgrade_requests r where r.hospital_id=h and r.status='pending';
 end if;
 return jsonb_build_object('plan_key',a.plan_key,'modules',a.modules,'revision',a.revision)||case when admin then jsonb_build_object(
 'monthly_minor',a.monthly_minor,'template_revision',a.template_revision,'billing_period',a.billing_period,'starts_on',a.starts_on,'expires_on',a.expires_on,'renewal_on',a.expires_on+1,
 'term_amount_minor',a.monthly_minor*case when a.billing_period='yearly' then 12 else 1 end,
 'term_status',case when a.expires_on<(now() at time zone 'Asia/Kolkata')::date then 'expired' else 'active' end,
 'payment_confirmed',a.payment_confirmed_at is not null,'can_request_upgrade',eligible,'suggested_upgrade',suggestion,'pending_upgrade',pending) else '{}'::jsonb end;
end;$f$;

create function kpm_private.plan_upgrade_action(h uuid,op text,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare a kpm_private.hospital_plan_assignments%rowtype;r kpm_private.plan_upgrade_requests%rowtype;actor uuid:=auth.uid();target text;result jsonb;
begin
 if actor is null or not kpm_private.portal_session_verified() then raise exception 'Verified session required' using errcode='42501';end if;
 if op='list' then
  if not kpm_private.is_platform_admin() then raise exception 'Super Admin required' using errcode='42501';end if;
  return jsonb_build_object('pending_count',(select count(*) from kpm_private.plan_upgrade_requests where status='pending'),'requests',coalesce((select jsonb_agg(to_jsonb(q) order by q.requested_at desc) from (select u.id,u.hospital_id,x.name as hospital,u.from_plan,u.target_plan,u.requested_period,u.requested_at,u.status from kpm_private.plan_upgrade_requests u join public.hospitals x on x.id=u.hospital_id where u.status='pending' order by u.requested_at desc limit 100) q),'[]'::jsonb));
 elsif op='request' then
  if h is null or not exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=actor and m.role='hospital_admin' and m.active) then raise exception 'Active Hospital Admin required' using errcode='42501';end if;
  perform 1 from public.hospitals where id=h for update;
  select * into a from kpm_private.hospital_plan_assignments where hospital_id=h;
  if not found or (payload->>'expected_revision')::integer is distinct from a.revision then raise exception 'Subscription changed; refresh and review';end if;
  select * into r from kpm_private.plan_upgrade_requests where hospital_id=h and status='pending';
  if found then return jsonb_build_object('id',r.id,'target_plan',r.target_plan,'status',r.status,'already_requested',true);end if;
  target:=kpm_private.next_subscription_plan(a.plan_key);
  insert into kpm_private.plan_upgrade_requests(hospital_id,requested_by,from_plan,target_plan,assignment_revision,requested_period) values(h,actor,a.plan_key,target,a.revision,a.billing_period) returning * into r;
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'hospital_plan','REQUEST_UPGRADE',r.id::text);
  return jsonb_build_object('id',r.id,'target_plan',r.target_plan,'status',r.status,'already_requested',false);
 elsif op='dismiss' then
  if not kpm_private.is_platform_admin() then raise exception 'Super Admin required' using errcode='42501';end if;
  perform 1 from public.hospitals where id=h for update;
  update kpm_private.plan_upgrade_requests set status='dismissed',reviewed_at=now(),reviewed_by=actor where id=(payload->>'id')::uuid and hospital_id=h and status='pending' returning * into r;
  if not found then raise exception 'Request is no longer pending';end if;
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'hospital_plan','DISMISS_UPGRADE',r.id::text);
  return jsonb_build_object('id',r.id,'status',r.status);
 end if;
 raise exception 'Unknown upgrade action';
end;$f$;
revoke all on function kpm_private.plan_upgrade_action(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function kpm_private.plan_upgrade_action(uuid,text,jsonb) to authenticated;
create function public.kpm_plan_upgrade(h uuid,op text,payload jsonb) returns jsonb
language sql security invoker set search_path='' as $f$ select kpm_private.plan_upgrade_action(h,op,payload) $f$;
revoke all on function public.kpm_plan_upgrade(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.kpm_plan_upgrade(uuid,text,jsonb) to authenticated;

create or replace function kpm_private.plan_management(h uuid,op text,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare p kpm_private.subscription_plans%rowtype;old_p kpm_private.subscription_plans%rowtype; a kpm_private.hospital_plan_assignments%rowtype;old_a kpm_private.hospital_plan_assignments%rowtype;key text;mods text[];amount bigint;expected integer;period text;start_date date;actor uuid:=auth.uid();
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
  period:=payload->>'billing_period';
  if period is null or period not in('monthly','yearly') then raise exception 'Choose monthly or yearly billing';end if;
  if payload->'payment_confirmed' is distinct from 'true'::jsonb then raise exception 'Super Admin must verify subscription payment before enabling';end if;
  start_date:=(now() at time zone 'Asia/Kolkata')::date;
  perform 1 from public.hospitals where id=h for update;if not found then raise exception 'Hospital unavailable';end if;
  select * into old_a from kpm_private.hospital_plan_assignments where hospital_id=h for update;
  if coalesce(old_a.revision,0)<>expected or (payload->>'template_revision')::integer is distinct from p.revision then raise exception 'Hospital or template changed; refresh and review';end if;
  mods:=p.modules;amount:=p.monthly_minor;
  if key='custom' then mods:=kpm_private.plan_validate_modules(payload->'modules');amount:=(payload->>'monthly_minor')::bigint;end if;
  if amount is null or amount not between 0 and 1000000000 then raise exception 'Enter a valid monthly amount in INR';end if;
  -- Never strand open patient requests on a downgrade.
  if not 'patient-app'=any(mods) and (exists(select 1 from kpm_private.patient_connection_requests r where r.hospital_id=h and r.status='pending') or exists(select 1 from kpm_private.patient_booking_requests r where r.hospital_id=h and r.status='requested')) then raise exception 'Resolve pending patient portal requests before removing Patient app';end if;
  insert into kpm_private.hospital_plan_assignments(hospital_id,plan_key,monthly_minor,modules,template_revision,assigned_by,billing_period,starts_on,payment_confirmed_at,payment_confirmed_by) values(h,key,amount,mods,p.revision,actor,period,start_date,now(),actor)
  on conflict(hospital_id) do update set plan_key=excluded.plan_key,monthly_minor=excluded.monthly_minor,modules=excluded.modules,template_revision=excluded.template_revision,revision=kpm_private.hospital_plan_assignments.revision+1,assigned_at=now(),assigned_by=actor,billing_period=excluded.billing_period,starts_on=excluded.starts_on,payment_confirmed_at=excluded.payment_confirmed_at,payment_confirmed_by=actor returning * into a;
  insert into kpm_private.plan_change_log(hospital_id,plan_key,action,previous,current_value,actor_id) values(h,key,'ASSIGN',case when old_a.hospital_id is not null then to_jsonb(old_a) end,to_jsonb(a),actor);
  update kpm_private.plan_upgrade_requests set status=case when target_plan=key then 'fulfilled' else 'closed' end,reviewed_at=now(),reviewed_by=actor where hospital_id=h and status='pending';
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'hospital_plan','PAYMENT_CONFIRMED_ASSIGN',key);
  return to_jsonb(a)-'assigned_by';
 end if;
 raise exception 'Unknown plan action';
end;$f$;
