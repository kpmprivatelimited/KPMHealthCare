-- Additive subscription seats, paid-term gating and manually approved add-on requests.
alter table kpm_private.subscription_plans add column if not exists included_users integer check(included_users is null or included_users between 1 and 100000), add column if not exists extra_user_minor bigint not null default 50000 check(extra_user_minor between 0 and 1000000000);
update kpm_private.subscription_plans set included_users=case plan_key when 'basic' then 3 when 'premium' then 5 when 'custom' then 5 else null end,extra_user_minor=case when plan_key='enterprise' then 0 else 50000 end;
alter table kpm_private.hospital_plan_assignments add column if not exists included_users integer check(included_users is null or included_users between 1 and 100000), add column if not exists extra_user_minor bigint not null default 50000 check(extra_user_minor between 0 and 1000000000), add column if not exists additional_users integer not null default 0 check(additional_users between 0 and 100000);
update kpm_private.hospital_plan_assignments a set included_users=p.included_users,extra_user_minor=p.extra_user_minor from kpm_private.subscription_plans p where p.plan_key=a.plan_key;
create or replace function kpm_private.subscription_current(h uuid) returns boolean language sql stable security definer set search_path='' as $$ select not exists(select 1 from kpm_private.hospital_plan_assignments a where a.hospital_id=h and a.expires_on<(now() at time zone 'Asia/Kolkata')::date) $$;
create or replace function kpm_private.subscription_read_allowed(h uuid) returns boolean language sql stable security definer set search_path='' as $$ select kpm_private.subscription_current(h) or (exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=auth.uid() and m.role='patient' and m.active) and not exists(select 1 from public.memberships m where m.user_id=auth.uid() and m.role<>'patient')) $$;
create or replace function kpm_private.seat_reserved(h uuid,u uuid,r public.staff_role,a boolean) returns boolean language sql stable security definer set search_path='' as $$ select r<>'patient' and (a or coalesce((select e.operation from public.audit_events e where e.hospital_id=h and e.record_id=u::text and e.entity=case when r='hospital_admin' then 'hospital_admin_onboarding' else 'staff_onboarding_'||r::text end order by e.id desc limit 1),'')<>'REVOKE') $$;
create or replace function kpm_private.licensed_users(h uuid) returns bigint language sql stable security definer set search_path='' as $$ select count(distinct m.user_id) from public.memberships m where m.hospital_id=h and kpm_private.seat_reserved(h,m.user_id,m.role,m.active) $$;
create or replace function kpm_private.enforce_hospital_seats() returns trigger language plpgsql security definer set search_path='' as $$ declare seat_limit bigint; begin
 if tg_op='UPDATE' and new.hospital_id=old.hospital_id and new.user_id=old.user_id and new.role=old.role and (old.active or not new.active) then return new;end if;
 perform 1 from public.hospitals where id=new.hospital_id for update;
 if not kpm_private.subscription_current(new.hospital_id) then raise exception 'Subscription expired. Renew in Account Security.' using errcode='42501';end if;
 if new.role='patient' then return new;end if;
 select a.included_users::bigint+a.additional_users into seat_limit from kpm_private.hospital_plan_assignments a where a.hospital_id=new.hospital_id;
 if seat_limit is null or exists(select 1 from public.memberships m where m.hospital_id=new.hospital_id and m.user_id=new.user_id and kpm_private.seat_reserved(m.hospital_id,m.user_id,m.role,m.active)) then return new;end if;
 if kpm_private.licensed_users(new.hospital_id)>=seat_limit then raise exception 'Licensed user limit reached. Contact Super Admin for an additional user license.' using errcode='P0001';end if;return new;end $$;
revoke all on function kpm_private.seat_reserved(uuid,uuid,public.staff_role,boolean),kpm_private.licensed_users(uuid),kpm_private.enforce_hospital_seats() from public,anon,authenticated;
revoke all on function kpm_private.subscription_current(uuid),kpm_private.subscription_read_allowed(uuid) from public,anon,authenticated;
grant execute on function kpm_private.subscription_current(uuid),kpm_private.subscription_read_allowed(uuid) to authenticated;
create trigger enforce_hospital_seats before insert or update of hospital_id,user_id,role,active on public.memberships for each row execute function kpm_private.enforce_hospital_seats();
create table if not exists kpm_private.seat_requests(id uuid primary key default gen_random_uuid(),hospital_id uuid not null references public.hospitals(id),requested_by uuid not null,assignment_revision integer not null,requested_seats integer not null check(requested_seats between 1 and 10000),unit_minor bigint not null check(unit_minor>=0),status text not null default 'pending' check(status in('pending','fulfilled','dismissed','closed')),requested_at timestamptz not null default now(),reviewed_at timestamptz,reviewed_by uuid);
alter table kpm_private.seat_requests enable row level security;
revoke all on kpm_private.seat_requests from public,anon,authenticated;
create unique index if not exists seat_requests_pending on kpm_private.seat_requests(hospital_id) where status='pending';
create or replace function kpm_private.seat_request_action(h uuid,op text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare a kpm_private.hospital_plan_assignments%rowtype; r kpm_private.seat_requests%rowtype; actor uuid:=auth.uid(); n integer; before_a jsonb;
begin
 if actor is null or not kpm_private.portal_session_verified() then raise exception 'Verified session required' using errcode='42501';end if;
 if op='list' then if not kpm_private.is_platform_admin() then raise exception 'Super Admin required' using errcode='42501';end if;return jsonb_build_object('pending_count',(select count(*) from kpm_private.seat_requests where status='pending'),'requests',coalesce((select jsonb_agg(to_jsonb(q) order by q.requested_at desc) from (select req.id,req.hospital_id,x.name hospital,req.requested_seats,req.assignment_revision,req.unit_minor,req.requested_at from kpm_private.seat_requests req join public.hospitals x on x.id=req.hospital_id where req.status='pending') q),'[]'::jsonb));end if;
 if op in ('request','status') then if not exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=actor and m.role='hospital_admin' and m.active) then raise exception 'Active Hospital Admin required' using errcode='42501';end if;else if not kpm_private.is_platform_admin() then raise exception 'Super Admin required' using errcode='42501';end if;end if;
 if op='status' then return coalesce((select to_jsonb(q)-'requested_by'-'reviewed_by' from kpm_private.seat_requests q where q.hospital_id=h and q.status='pending'),'null'::jsonb);end if;
 perform 1 from public.hospitals where id=h for update;if not found then raise exception 'Hospital unavailable';end if;
 select * into a from kpm_private.hospital_plan_assignments where hospital_id=h for update;if not found then raise exception 'Subscription assignment required';end if;
 if op='add_one' then
 if payload->'payment_confirmed' is distinct from 'true'::jsonb then raise exception 'Verify payment first';end if;
 if a.revision is distinct from (payload->>'expected_revision')::integer then raise exception 'Subscription changed; refresh and review';end if;
 if a.included_users is null then raise exception 'Unlimited plan does not require additional user licenses';end if;
 if not kpm_private.subscription_current(h) then raise exception 'Renew subscription before adding additional licenses';end if;
 if a.additional_users>=100000 then raise exception 'Additional user limit reached';end if;
 if exists(select 1 from kpm_private.seat_requests req where req.hospital_id=h and req.status='pending') then raise exception 'Review the pending additional user request before adding another license';end if;
 before_a:=to_jsonb(a);
 update kpm_private.hospital_plan_assignments set additional_users=additional_users+1,revision=revision+1 where hospital_id=h returning * into a;
 insert into kpm_private.plan_change_log(hospital_id,plan_key,action,previous,current_value,actor_id) values(h,a.plan_key,'ASSIGN',before_a,to_jsonb(a),actor);
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'hospital_plan','PAYMENT_CONFIRMED_ADD_ONE',a.revision::text);
 return (to_jsonb(a)-'assigned_by')||jsonb_build_object('licensed_users',kpm_private.licensed_users(h));
 elsif op='request' then
 if a.included_users is null then raise exception 'Unlimited plan does not require additional user licenses';end if;if not kpm_private.subscription_current(h) then raise exception 'Renew subscription before requesting additional licenses';end if;
 if a.revision is distinct from (payload->>'expected_revision')::integer then raise exception 'Subscription changed; refresh and review';end if;
 n:=(payload->>'requested_seats')::integer;if n is null or n not between 1 and 10000 then raise exception 'Select a valid additional user count';end if;
 select * into r from kpm_private.seat_requests where hospital_id=h and status='pending';if found then raise exception 'Additional user request already pending';end if;
 insert into kpm_private.seat_requests(hospital_id,requested_by,assignment_revision,requested_seats,unit_minor) values(h,actor,a.revision,n,a.extra_user_minor) returning * into r;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'hospital_plan','REQUEST_SEATS',r.id::text);
 elsif op in('approve','dismiss') then
 select * into r from kpm_private.seat_requests where id=(payload->>'id')::uuid and hospital_id=h and status='pending' for update;if not found then raise exception 'Request no longer pending';end if;
 if op='approve' then if payload->'payment_confirmed' is distinct from 'true'::jsonb then raise exception 'Verify payment first';end if;
 if a.revision<>r.assignment_revision or a.included_users is null or a.extra_user_minor<>r.unit_minor or not kpm_private.subscription_current(h) then raise exception 'Subscription changed or expired; dismiss and request again after renewal';end if;
 before_a:=to_jsonb(a);update kpm_private.hospital_plan_assignments set additional_users=additional_users+r.requested_seats,revision=revision+1 where hospital_id=h returning * into a;
 insert into kpm_private.plan_change_log(hospital_id,plan_key,action,previous,current_value,actor_id) values(h,a.plan_key,'ASSIGN',before_a,to_jsonb(a),actor);end if;
 update kpm_private.seat_requests set status=case when op='approve' then 'fulfilled' else 'dismissed' end,reviewed_at=now(),reviewed_by=actor where id=r.id returning * into r;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'hospital_plan',case when op='approve' then 'PAYMENT_CONFIRMED_SEATS' else 'DISMISS_SEATS' end,r.id::text);
 else raise exception 'Unknown license request action';end if;return to_jsonb(r)-'requested_by'-'reviewed_by';end $$;
create or replace function public.kpm_seat_request(h uuid,op text,payload jsonb) returns jsonb language sql set search_path='' as $$select kpm_private.seat_request_action(h,op,payload)$$;
revoke all on function kpm_private.seat_request_action(uuid,text,jsonb),public.kpm_seat_request(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function kpm_private.seat_request_action(uuid,text,jsonb),public.kpm_seat_request(uuid,text,jsonb) to authenticated;

CREATE OR REPLACE FUNCTION kpm_private.plan_management(h uuid, op text, payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p kpm_private.subscription_plans%rowtype;old_p kpm_private.subscription_plans%rowtype; a kpm_private.hospital_plan_assignments%rowtype;old_a kpm_private.hospital_plan_assignments%rowtype;key text;mods text[];amount bigint;expected integer;period text;start_date date;actor uuid:=auth.uid();inc integer;extra integer;extra_price bigint;
begin
 if not coalesce(kpm_private.is_platform_admin(),false) then raise exception 'Super Admin required' using errcode='42501';end if;
 if op='list' then return jsonb_build_object('plans',(select jsonb_agg(to_jsonb(x)-'updated_by' order by case x.plan_key when 'basic' then 1 when 'premium' then 2 when 'enterprise' then 3 else 4 end) from kpm_private.subscription_plans x),
 'assignments',coalesce((select jsonb_agg((to_jsonb(x)-'assigned_by')||jsonb_build_object('licensed_users',kpm_private.licensed_users(x.hospital_id)) order by x.hospital_id) from kpm_private.hospital_plan_assignments x),'[]'::jsonb));end if;
 key:=payload->>'plan_key';expected:=(payload->>'expected_revision')::integer;
 if key is null or key not in('basic','premium','enterprise','custom') or expected is null then raise exception 'Choose a plan and refresh current version';end if;
 select * into p from kpm_private.subscription_plans where plan_key=key for update;
 if not found then raise exception 'Plan unavailable';end if;
 if op='save_template' then
  if p.revision<>expected then raise exception 'Plan changed; refresh before editing';end if;
  old_p:=p;mods:=kpm_private.plan_validate_modules(payload->'modules');amount:=(payload->>'monthly_minor')::bigint;
  if amount is null or amount not between 0 and 1000000000 then raise exception 'Enter a valid monthly amount in INR';end if;
  inc:=case key when 'basic' then 3 when 'premium' then 5 when 'enterprise' then null else case when payload?'included_users' then (payload->>'included_users')::integer else p.included_users end end;
  extra_price:=case when inc is null then 0 else coalesce((payload->>'extra_user_minor')::bigint,p.extra_user_minor) end;
  if (inc is not null and inc not between 1 and 100000) or extra_price not between 0 and 1000000000 then raise exception 'Enter valid included users and monthly extra-user INR amount';end if;
  update kpm_private.subscription_plans set modules=mods,monthly_minor=amount,included_users=inc,extra_user_minor=extra_price,revision=revision+1,updated_at=now(),updated_by=actor where plan_key=key returning * into p;
  insert into kpm_private.plan_change_log(plan_key,action,previous,current_value,actor_id) values(key,'TEMPLATE_EDIT',to_jsonb(old_p),to_jsonb(p),actor);
  return to_jsonb(p)-'updated_by';
 elsif op='assign' then
  if h is null then raise exception 'Select a client hospital';end if;
  period:=payload->>'billing_period';
  if kpm_private.subscription_months(period) is null then raise exception 'Choose monthly, quarterly, half-yearly or yearly billing';end if;
  if payload->'payment_confirmed' is distinct from 'true'::jsonb then raise exception 'Super Admin must verify subscription payment before enabling';end if;
  start_date:=(now() at time zone 'Asia/Kolkata')::date;
  perform 1 from public.hospitals where id=h for update;if not found then raise exception 'Hospital unavailable';end if;
  select * into old_a from kpm_private.hospital_plan_assignments where hospital_id=h for update;
  if coalesce(old_a.revision,0)<>expected or (payload->>'template_revision')::integer is distinct from p.revision then raise exception 'Hospital or template changed; refresh and review';end if;
  mods:=p.modules;amount:=p.monthly_minor;inc:=p.included_users;extra_price:=p.extra_user_minor;
  if key='custom' then mods:=kpm_private.plan_validate_modules(payload->'modules');amount:=(payload->>'monthly_minor')::bigint;if payload?'included_users' then inc:=(payload->>'included_users')::integer;end if;extra_price:=coalesce((payload->>'extra_user_minor')::bigint,extra_price);end if;
  if inc is null then extra:=0;extra_price:=0;else extra:=coalesce((payload->>'additional_users')::integer,case when old_a.plan_key=key then old_a.additional_users end,0);end if;
  if amount is null or amount not between 0 and 1000000000 or (inc is not null and inc not between 1 and 100000) or extra_price not between 0 and 1000000000 or extra not between 0 and 100000 then raise exception 'Enter valid monthly amount and user counts';end if;
  -- Never strand open patient requests on a downgrade.
  if not 'patient-app'=any(mods) and (exists(select 1 from kpm_private.patient_connection_requests r where r.hospital_id=h and r.status='pending') or exists(select 1 from kpm_private.patient_booking_requests r where r.hospital_id=h and r.status='requested')) then raise exception 'Resolve pending patient portal requests before removing Patient app';end if;
  insert into kpm_private.hospital_plan_assignments(hospital_id,plan_key,monthly_minor,modules,template_revision,assigned_by,billing_period,starts_on,payment_confirmed_at,payment_confirmed_by,included_users,extra_user_minor,additional_users) values(h,key,amount,mods,p.revision,actor,period,start_date,now(),actor,inc,extra_price,extra)
  on conflict(hospital_id) do update set plan_key=excluded.plan_key,monthly_minor=excluded.monthly_minor,modules=excluded.modules,template_revision=excluded.template_revision,revision=kpm_private.hospital_plan_assignments.revision+1,assigned_at=now(),assigned_by=actor,billing_period=excluded.billing_period,starts_on=excluded.starts_on,payment_confirmed_at=excluded.payment_confirmed_at,payment_confirmed_by=actor,included_users=excluded.included_users,extra_user_minor=excluded.extra_user_minor,additional_users=excluded.additional_users returning * into a;
  insert into kpm_private.plan_change_log(hospital_id,plan_key,action,previous,current_value,actor_id) values(h,key,'ASSIGN',case when old_a.hospital_id is not null then to_jsonb(old_a) end,to_jsonb(a),actor);
  update kpm_private.plan_upgrade_requests set status=case when target_plan=key then 'fulfilled' else 'closed' end,reviewed_at=now(),reviewed_by=actor where hospital_id=h and status='pending';
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'hospital_plan','PAYMENT_CONFIRMED_ASSIGN',key);
  update kpm_private.seat_requests set status='closed',reviewed_at=now(),reviewed_by=actor where hospital_id=h and status='pending';
  return (to_jsonb(a)-'assigned_by')||jsonb_build_object('licensed_users',kpm_private.licensed_users(h));
 end if;
 raise exception 'Unknown plan action';
end;$function$;

CREATE OR REPLACE FUNCTION kpm_private.plan_access(h uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a kpm_private.hospital_plan_assignments%rowtype;admin boolean;eligible boolean;suggestion jsonb;pending jsonb;
begin
 if h is null or auth.uid() is null or not kpm_private.portal_session_verified()
 or not (kpm_private.is_platform_admin() or exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=auth.uid())) then raise exception 'Hospital access unavailable' using errcode='42501';end if;
 admin:=kpm_private.is_platform_admin() or exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=auth.uid() and m.role='hospital_admin');
 select * into a from kpm_private.hospital_plan_assignments where hospital_id=h;
 if not found then return jsonb_build_object('plan_key',null,'modules',kpm_private.plan_modules(),'revision',0);end if;
 if admin then
  eligible:=exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=auth.uid() and m.role='hospital_admin' and m.active);
  select jsonb_build_object('plan_key',p.plan_key,'monthly_minor',p.monthly_minor,'included_users',p.included_users,'extra_user_minor',p.extra_user_minor,'modules',p.modules) into suggestion from kpm_private.subscription_plans p where p.plan_key=kpm_private.next_subscription_plan(a.plan_key);
  select jsonb_build_object('id',r.id,'target_plan',r.target_plan,'requested_at',r.requested_at,'status',r.status) into pending from kpm_private.plan_upgrade_requests r where r.hospital_id=h and r.status='pending';
 end if;
 return jsonb_build_object('plan_key',a.plan_key,'modules',a.modules,'revision',a.revision,'license_version',1,'term_status',case when kpm_private.subscription_current(h) then 'active' else 'expired' end,'expires_on',a.expires_on)||case when admin then jsonb_build_object(
 'included_users',a.included_users,'extra_user_minor',a.extra_user_minor,'additional_users',a.additional_users,'licensed_users',kpm_private.licensed_users(h),'seat_limit',case when a.included_users is null then null else a.included_users+a.additional_users end,'recurring_monthly_minor',a.monthly_minor+a.extra_user_minor*a.additional_users,'monthly_minor',a.monthly_minor,'template_revision',a.template_revision,'billing_period',a.billing_period,'starts_on',a.starts_on,'expires_on',a.expires_on,'renewal_on',a.expires_on+1,
 'term_amount_minor',(a.monthly_minor+a.extra_user_minor*a.additional_users)*kpm_private.subscription_months(a.billing_period),
 'term_status',case when a.expires_on<(now() at time zone 'Asia/Kolkata')::date then 'expired' else 'active' end,
 'payment_confirmed',a.payment_confirmed_at is not null,'can_request_upgrade',eligible,'suggested_upgrade',suggestion,'pending_upgrade',pending) else '{}'::jsonb end;
end;$function$;

CREATE OR REPLACE FUNCTION kpm_private.plan_upgrade_action(h uuid, op text, payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a kpm_private.hospital_plan_assignments%rowtype;r kpm_private.plan_upgrade_requests%rowtype;actor uuid:=auth.uid();target text;result jsonb;
begin
 if actor is null or not kpm_private.portal_session_verified() then raise exception 'Verified session required' using errcode='42501';end if;
 if op='list' then
  if not kpm_private.is_platform_admin() then raise exception 'Super Admin required' using errcode='42501';end if;
  return jsonb_build_object('pending_count',(select count(*) from kpm_private.plan_upgrade_requests where status='pending'),'requests',coalesce((select jsonb_agg(to_jsonb(q) order by q.requested_at desc) from (select u.id,u.hospital_id,x.name as hospital,u.from_plan,u.target_plan,u.requested_period,u.requested_at,u.status from kpm_private.plan_upgrade_requests u join public.hospitals x on x.id=u.hospital_id where u.status='pending' order by u.requested_at desc limit 100) q),'[]'::jsonb));
 elsif op in ('request','renew') then
  if h is null or not exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=actor and m.role='hospital_admin' and m.active) then raise exception 'Active Hospital Admin required' using errcode='42501';end if;
  perform 1 from public.hospitals where id=h for update;
  select * into a from kpm_private.hospital_plan_assignments where hospital_id=h;
  if not found or (payload->>'expected_revision')::integer is distinct from a.revision then raise exception 'Subscription changed; refresh and review';end if;
  select * into r from kpm_private.plan_upgrade_requests where hospital_id=h and status='pending';
  if found then return jsonb_build_object('id',r.id,'target_plan',r.target_plan,'status',r.status,'already_requested',true);end if;
  target:=case when op='renew' then a.plan_key else kpm_private.next_subscription_plan(a.plan_key) end;
  insert into kpm_private.plan_upgrade_requests(hospital_id,requested_by,from_plan,target_plan,assignment_revision,requested_period) values(h,actor,a.plan_key,target,a.revision,a.billing_period) returning * into r;
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'hospital_plan',case when op='renew' then 'REQUEST_RENEWAL' else 'REQUEST_UPGRADE' end,r.id::text);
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
end;$function$;

CREATE OR REPLACE FUNCTION kpm_private.plan_module_enabled(h uuid, m text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select kpm_private.subscription_current(h) and m=any(kpm_private.plan_modules()) and not exists(select 1 from kpm_private.hospital_plan_assignments a where a.hospital_id=h and not m=any(a.modules))
$function$;

CREATE OR REPLACE FUNCTION kpm_private.scoped_hospital_admin(h uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select coalesce(kpm_private.subscription_current(h) and kpm_private.clinical_ready(h) and kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]) and not exists(select 1 from public.platform_admins p where p.user_id=auth.uid()) and coalesce((select a.operation='APPROVE' from public.audit_events a where a.hospital_id=h and a.record_id=auth.uid()::text and a.entity='hospital_admin_onboarding' order by a.id desc limit 1),false),false)
$function$;

CREATE OR REPLACE FUNCTION kpm_private.doctor_admin_action(h uuid, target uuid, op text, payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); old public.doctor_admin_grants%rowtype;selected public.staff_role[]; managed public.staff_role[]; role_value public.staff_role;display text;quals text; scope_all boolean;was_active boolean; existing_count integer;
begin
 if target is null or h is null or target=actor or not kpm_private.scoped_hospital_admin(h) then raise exception 'Verified Hospital Admin required' using errcode='42501';end if;
 if not exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=target and m.role='hospital_admin') then raise exception 'Existing Hospital Admin required' using errcode='42501';end if;
 select * into old from public.doctor_admin_grants g where g.hospital_id=h and g.user_id=target;
 if op='get' then
  return jsonb_build_object('enabled',coalesce(old.enabled,false),'roles',coalesce(old.roles,array[]::public.staff_role[]),'all_patients',coalesce(old.all_patients,false),'display_name',old.display_name,'verified_at',old.verified_at);
 end if;
 perform 1 from public.hospitals x where x.id=h for update;
 perform 1 from public.memberships m where m.hospital_id=h and m.user_id=target and m.role='hospital_admin' for update;
 select * into old from public.doctor_admin_grants g where g.hospital_id=h and g.user_id=target for update;
 if op='disable' then
  if not found or not old.enabled then return jsonb_build_object('enabled',false);end if;
  for role_value in select unnest(old.managed_roles) loop
   update public.memberships set active=false where hospital_id=h and user_id=target and role=role_value and active;
   if found then insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'staff_onboarding_'||role_value::text,'REVOKE',target::text);end if;
  end loop;
  update public.doctor_admin_grants set enabled=false,verified_by=actor,verified_at=now() where hospital_id=h and user_id=target;
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'doctor_admin_grant','REVOKE',target::text);
  return jsonb_build_object('enabled',false);
 end if;
 if op<>'enable' then raise exception 'Combined role action unavailable';end if;
 if not exists(select 1 from public.hospitals where id=h and active)
 or not exists(select 1 from kpm_private.clinical_release_approvals a where a.hospital_id=h and a.security_reviewed and a.privacy_reviewed and a.recovery_tested and a.clinical_accepted and a.billing_reconciled)
 or not exists(select 1 from public.memberships where hospital_id=h and user_id=target and role='hospital_admin' and active)
 or not coalesce((select a.operation='APPROVE' from public.audit_events a where a.hospital_id=h and a.record_id=target::text and a.entity='hospital_admin_onboarding' order by a.id desc limit 1),false)
 or exists(select 1 from public.platform_admins p where p.user_id=target)
 or exists(select 1 from public.custom_staff_roles c where c.hospital_id=h and c.user_id=target)
 or not exists(select 1 from auth.users u where u.id=target and u.email_confirmed_at is not null and coalesce(u.encrypted_password,'')<>'' and not coalesce(u.is_anonymous,false) and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now()) and coalesce(u.raw_app_meta_data->>'kpm_password_pending','false')<>'true')
 or (kpm_private.portal_mfa_required() and not exists(select 1 from auth.mfa_factors where user_id=target and status='verified' and factor_type='totp'))
 then raise exception 'Active released hospital and independently approved, verified Hospital Admin required' using errcode='42501';end if;
 if jsonb_typeof(payload->'roles') is distinct from 'array' or jsonb_array_length(payload->'roles') not between 1 and 6 then raise exception 'Select approved clinical and operational roles';end if;
 if exists(select 1 from jsonb_array_elements_text(payload->'roles') v where v not in ('doctor','nurse','receptionist','accountant','pharmacist','lab_technician')) then raise exception 'Invalid additional responsibility';end if;
 select array_agg(distinct v::public.staff_role order by v::public.staff_role) into selected from jsonb_array_elements_text(payload->'roles') v;
 display:=btrim(coalesce(payload->>'display_name',''));quals:=btrim(coalesce(payload->>'qualification_reference',''));
 scope_all:=coalesce(payload->>'all_patients'='true',false);
 if payload->>'use_existing_verified_roles'='true' and old.enabled and not exists(select 1 from unnest(selected) sr where not (sr=any(old.roles))) then quals:=old.qualification_reference;end if;
 if not ('doctor'::public.staff_role=any(selected)) or length(display) not between 2 and 100 or display ~ '[[:cntrl:]]'
 or length(quals) not between 10 and 500 or quals ~ '[[:cntrl:]]'
 or payload->>'qualification_verified' is distinct from 'true' or (scope_all and payload->>'all_patients_verified' is distinct from 'true')
 then raise exception 'Verify doctor credentials and each selected duty, provide display name and verification reference, and confirm any whole-hospital patient scope';end if;
 select count(*) into existing_count from public.memberships where hospital_id=h and role in ('doctor','nurse','receptionist','accountant','pharmacist','lab_technician');
 insert into kpm_private.doctor_admin_responsibility_reviews(hospital_id,target_user_id,approved_by,old_roles,new_roles,old_reference,new_reference) values(h,target,actor,coalesce(old.roles,array[]::public.staff_role[]),selected,old.qualification_reference,quals);
 managed:=coalesce(old.managed_roles,array[]::public.staff_role[]);
 -- Remove only responsibilities previously managed by this grant, never independent roles.
 for role_value in select unnest(managed) loop
  if not(role_value=any(selected)) then
   update public.memberships set active=false where hospital_id=h and user_id=target and role=role_value and active;
   if found then insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'staff_onboarding_'||role_value::text,'REVOKE',target::text);end if;
  end if;
 end loop;
 for role_value in select unnest(selected) loop
  select m.active into was_active from public.memberships m where m.hospital_id=h and m.user_id=target and m.role=role_value for update;
  if not coalesce(was_active,false) and not(role_value=any(managed)) then managed:=array_append(managed,role_value);end if;
  insert into public.memberships(hospital_id,user_id,role,active) values(h,target,role_value,true) on conflict(hospital_id,user_id,role) do update set active=true;
  insert into public.staff_profiles(hospital_id,user_id,role,display_name) values(h,target,role_value,display) on conflict(hospital_id,user_id,role) do update set display_name=excluded.display_name;
  if not coalesce(was_active,false) then insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'staff_onboarding_'||role_value::text,'APPROVE',target::text);end if;
 end loop;
 insert into public.doctor_admin_grants(hospital_id,user_id,enabled,roles,managed_roles,all_patients,display_name,qualification_reference,verified_by) values(h,target,true,selected,managed,scope_all,display,quals,actor)
 on conflict(hospital_id,user_id) do update set enabled=true,roles=excluded.roles,managed_roles=excluded.managed_roles,all_patients=excluded.all_patients,display_name=excluded.display_name,qualification_reference=excluded.qualification_reference,verified_by=excluded.verified_by,verified_at=now();
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'doctor_admin_grant','APPROVE',target::text);
 return jsonb_build_object('enabled',true,'roles',selected,'all_patients',scope_all);
end;$function$;

CREATE OR REPLACE FUNCTION public.kpm_stage_custom_staff(h uuid, target uuid, actor uuid, requested text[], qualification text, verified boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare roles public.staff_role[]; selected text[];
begin
 if h is null or target is null or actor is null or actor=target
  or not exists(select 1 from public.memberships m join public.hospitals x on x.id=m.hospital_id where m.hospital_id=h and m.user_id=actor and m.role='hospital_admin' and m.active and x.active)
  or (select a.operation from public.audit_events a where a.hospital_id=h and a.record_id=actor::text and entity='hospital_admin_onboarding' order by id desc limit 1) is distinct from 'APPROVE'
  or exists(select 1 from public.memberships m where m.user_id=target)
  or exists(select 1 from public.platform_admins p where p.user_id=target) then raise exception 'Authorized hospital administrator and new employee required' using errcode='42501';end if;
 if requested is null or cardinality(requested) not between 1 and 10 or array_position(requested,null) is not null or not (requested <@ array['patients','appointments','consultation','lab','reports','prescriptions','pharmacy','followups','billing','notifications']::text[]) then raise exception 'Select supported modules';end if;
 select array_agg(distinct m order by m) into selected from unnest(requested) m;
 select array_agg(distinct case
  when m in ('patients','appointments','notifications') then 'receptionist'::public.staff_role
  when m in ('consultation','prescriptions') then 'doctor'::public.staff_role
  when m in ('lab','reports') then 'lab_technician'::public.staff_role
  when m='pharmacy' then 'pharmacist'::public.staff_role
  when m='followups' then 'nurse'::public.staff_role
  when m='billing' then 'accountant'::public.staff_role end) into roles from unnest(selected) m;
 if roles && array['doctor','nurse','pharmacist','lab_technician']::public.staff_role[]
  and (verified is distinct from true or coalesce(length(btrim(qualification)),0) not between 5 and 240 or qualification ~ '[[:cntrl:]]')
  then raise exception 'Independently verify all selected clinical qualifications and provide a credential reference';end if;
 insert into public.custom_staff_roles(hospital_id,user_id,modules,qualification_reference,qualification_verified_by,created_by)
 values(h,target,selected,case when roles && array['doctor','nurse','pharmacist','lab_technician']::public.staff_role[] then btrim(qualification) end,case when roles && array['doctor','nurse','pharmacist','lab_technician']::public.staff_role[] then actor end,actor);
 insert into public.memberships(hospital_id,user_id,role,active) select h,target,r,false from unnest(roles) r;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'custom_staff_role','STAGE',target::text);
end;$function$;
-- Paid staff workspace locks at inclusive IST term expiry. Own released patient records remain read-only under existing RLS.
create or replace function kpm_private.clinical_ready(h uuid) returns boolean language sql stable security definer set search_path='' as $$
 select kpm_private.portal_session_verified() and kpm_private.subscription_read_allowed(h) and exists (
 select 1 from kpm_private.clinical_release_approvals a join public.hospitals x on x.id=a.hospital_id join public.memberships m on m.hospital_id=x.id where a.hospital_id=h and x.active and m.active and m.user_id=(select auth.uid()))
$$;
create or replace function kpm_private.require_paid_term() returns trigger language plpgsql security definer set search_path='' as $$begin
 if tg_op<>'INSERT' and not kpm_private.subscription_current(old.hospital_id) then raise exception 'Subscription expired. Renew in Account Security.' using errcode='42501';end if;
 if tg_op<>'DELETE' and not kpm_private.subscription_current(new.hospital_id) then raise exception 'Subscription expired. Renew in Account Security.' using errcode='42501';end if;
 if tg_op='DELETE' then return old;end if;return new;end$$;
revoke all on function kpm_private.require_paid_term() from public,anon,authenticated;
do $$declare t text;begin
 foreach t in array array['appointments','care_assignments','demo_upi_claims','demo_upi_settings','departments','doctor_availability','encounters','followups','hospital_branches','hospital_integration_settings','integration_demo_events','invoice_items','invoices','lab_orders','notifications','patient_accounts','patients','payments','pharmacy_batches','pharmacy_dispensations','prescriptions','reports'] loop
  if exists(select 1 from information_schema.columns where table_schema='public' and table_name=t and column_name='hospital_id') then
    execute format('create policy subscription_term_read on public.%I as restrictive for select to authenticated using(kpm_private.subscription_read_allowed(hospital_id))',t);
    execute format('create policy subscription_term_insert on public.%I as restrictive for insert to authenticated with check(kpm_private.subscription_current(hospital_id))',t);
    execute format('create policy subscription_term_update on public.%I as restrictive for update to authenticated using(kpm_private.subscription_current(hospital_id)) with check(kpm_private.subscription_current(hospital_id))',t);
    execute format('create policy subscription_term_delete on public.%I as restrictive for delete to authenticated using(kpm_private.subscription_current(hospital_id))',t);
    execute format('create trigger subscription_paid_write before insert or update or delete on public.%I for each row execute function kpm_private.require_paid_term()',t);
  end if;
 end loop;
 foreach t in array array['staff_profiles','custom_staff_roles','doctor_admin_grants'] loop
  execute format('create trigger subscription_paid_write before insert or update or delete on public.%I for each row execute function kpm_private.require_paid_term()',t);
 end loop;
 foreach t in array array['appointment_emergency_overrides','clinical_bill_sources','clinical_corrections','hospital_lab_catalog','hospital_upi_settings','invoice_collection_state','patient_booking_requests','patient_connection_requests','pharmacy_availability','pharmacy_categories','pharmacy_orchestrated_requests','pharmacy_prescription_routes','pharmacy_stock_movements','hospital_branding'] loop
  if exists(select 1 from information_schema.columns where table_schema='kpm_private' and table_name=t and column_name='hospital_id') then execute format('create trigger subscription_paid_write before insert or update or delete on kpm_private.%I for each row execute function kpm_private.require_paid_term()',t);end if;
 end loop;
end$$;
