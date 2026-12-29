-- OPTIONAL KPM subscription upgrade/renewal QR. Separate platform receiving
-- account, no outside calls or automatic payment acceptance.
set local lock_timeout='5s';
create table kpm_private.subscription_upi_destination (
 singleton boolean primary key default true check(singleton),
 upi_id text not null check(upi_id ~ '^[A-Za-z0-9._-]{2,100}@[A-Za-z0-9.-]{2,64}$' and length(upi_id)<=128),
 payee_name text not null check(length(payee_name) between 2 and 100 and payee_name !~ '[[:cntrl:]]'),
 verified_at timestamptz not null default now(),
 verified_by uuid not null references auth.users(id)
);
alter table kpm_private.subscription_upi_destination enable row level security;
revoke all on table kpm_private.subscription_upi_destination from public,anon,authenticated,service_role;

-- Existing tenant manifest already includes plan_upgrade_requests. No new
-- tenant relation or clinical/payment record is introduced.
alter table kpm_private.plan_upgrade_requests
 add column qr_managed boolean not null default false,
 add column quote_terms jsonb,
 add column quote_amount_minor bigint check(quote_amount_minor>=0),
 add column quote_upi_id text,
 add column quote_payee_name text,
 add column payment_utr text check(payment_utr ~ '^[0-9]{12}$'),
 add column payment_verified_at timestamptz,
 add column payment_verified_by uuid references auth.users(id),
 add constraint plan_upgrade_quote_complete check(not qr_managed or (quote_terms is not null and jsonb_typeof(quote_terms)='object' and quote_amount_minor is not null)),
 add constraint plan_upgrade_destination_pair check((quote_upi_id is null)=(quote_payee_name is null)),
 add constraint plan_upgrade_receipt_pair check((payment_verified_at is null)=(payment_verified_by is null) and (payment_utr is null or payment_verified_at is not null));
create unique index plan_upgrade_unique_utr on kpm_private.plan_upgrade_requests(payment_utr) where payment_utr is not null;
create index plan_upgrade_pending_qr on kpm_private.plan_upgrade_requests(hospital_id) where qr_managed and status='pending';

-- Fail closed even through the existing direct Super Admin assignment RPC.
-- Atomic transaction rollback preserves the old assignment if an unrelated
-- direct assignment tries to close or fulfill a quoted request.
create function kpm_private.guard_subscription_qr_request() returns trigger
language plpgsql set search_path='' as $f$
begin
 if old.qr_managed and old.status='pending' and new.status in('fulfilled','closed') then
  if new.status<>'fulfilled' or new.payment_verified_at is null or new.payment_verified_by is null
     or (old.quote_amount_minor>0 and (new.payment_utr is null or old.quote_upi_id is null))
  then raise exception 'Use the subscription request payment approval, or reconcile and dismiss the unpaid request first';end if;
 end if;
 return new;
end;$f$;
revoke all on function kpm_private.guard_subscription_qr_request() from public,anon,authenticated,service_role;
create trigger guard_subscription_qr_request before update on kpm_private.plan_upgrade_requests for each row execute function kpm_private.guard_subscription_qr_request();
-- A pending commercial quote is a transaction-level commitment. Seat changes
-- and direct assignments must wait until it is explicitly approved or
-- reconciled/dismissed. The approval changes request state first, atomically.
create function kpm_private.guard_subscription_qr_assignment() returns trigger
language plpgsql set search_path='' as $f$
begin
 if new.revision is distinct from old.revision and exists(select 1 from kpm_private.plan_upgrade_requests r where r.hospital_id=old.hospital_id and r.qr_managed and r.status='pending') then
  raise exception 'Use the subscription request payment approval, or reconcile and dismiss the unpaid request first';
 end if;
 return new;
end;$f$;
revoke all on function kpm_private.guard_subscription_qr_assignment() from public,anon,authenticated,service_role;
create trigger guard_subscription_qr_assignment before update on kpm_private.hospital_plan_assignments for each row execute function kpm_private.guard_subscription_qr_assignment();


create function kpm_private.subscription_upi_settings(op text,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare d kpm_private.subscription_upi_destination%rowtype; address text; payee text;
begin
 if auth.uid() is null or not coalesce(kpm_private.is_platform_admin(),false) then raise exception 'Super Admin required' using errcode='42501';end if;
 if op='save' then
  if payload->'verified' is distinct from 'true'::jsonb then raise exception 'Independently verify the KPM receiving bank account first';end if;
  address:=trim(payload->>'upi_id');payee:=trim(payload->>'payee_name');
  if address is null or address !~ '^[A-Za-z0-9._-]{2,100}@[A-Za-z0-9.-]{2,64}$' or length(address)>128 or payee is null or length(payee) not between 2 and 100 or payee ~ '[[:cntrl:]]' then raise exception 'Invalid KPM merchant UPI ID or bank-verified payee name';end if;
  perform pg_advisory_xact_lock(712694118::bigint);
  select * into d from kpm_private.subscription_upi_destination where singleton;
  if found and (d.upi_id is distinct from address or d.payee_name is distinct from payee) and exists(select 1 from kpm_private.plan_upgrade_requests r where r.qr_managed and r.status='pending' and r.quote_amount_minor>0 and r.quote_upi_id is not null) then
   raise exception 'Resolve pending issued subscription QR requests before changing the KPM receiving account. Check the bank first.';
  end if;
  insert into kpm_private.subscription_upi_destination(singleton,upi_id,payee_name,verified_at,verified_by) values(true,address,payee,now(),auth.uid())
  on conflict(singleton) do update set upi_id=excluded.upi_id,payee_name=excluded.payee_name,verified_at=excluded.verified_at,verified_by=excluded.verified_by;
 elsif op<>'get' then raise exception 'Unknown KPM UPI settings action';end if;
 select * into d from kpm_private.subscription_upi_destination where singleton;
 return jsonb_build_object('configured',d.singleton is not null,'upi_id',d.upi_id,'payee_name',d.payee_name,'verified_at',d.verified_at);
end;$f$;
revoke all on function kpm_private.subscription_upi_settings(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function kpm_private.subscription_upi_settings(text,jsonb) to authenticated;
create function public.kpm_subscription_upi_settings(op text,payload jsonb) returns jsonb
language sql security invoker set search_path='' as $f$ select kpm_private.subscription_upi_settings(op,payload) $f$;
revoke all on function public.kpm_subscription_upi_settings(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.kpm_subscription_upi_settings(text,jsonb) to authenticated;

-- Only sanitized commercial quote fields. Never expose hospital patient UPI,
-- actor IDs or other client request information.
create function kpm_private.subscription_quote_json(r kpm_private.plan_upgrade_requests) returns jsonb
language sql immutable set search_path='' as $f$
 select jsonb_build_object('id',r.id,'hospital_id',r.hospital_id,'from_plan',r.from_plan,'target_plan',r.target_plan,'requested_period',r.requested_period,'requested_at',r.requested_at,'status',r.status,'qr_managed',r.qr_managed,
 'quote',case when r.qr_managed then jsonb_build_object('amount_minor',r.quote_amount_minor,'terms',r.quote_terms,'currency','INR','upi_id',r.quote_upi_id,'payee_name',r.quote_payee_name,'reference',replace(r.id::text,'-',''),'ready',r.quote_amount_minor=0 or r.quote_upi_id is not null) end,
 'payment_confirmed',r.payment_verified_at is not null)
$f$;
revoke all on function kpm_private.subscription_quote_json(kpm_private.plan_upgrade_requests) from public,anon,authenticated,service_role;

create or replace function kpm_private.plan_upgrade_action(h uuid,op text,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare a kpm_private.hospital_plan_assignments%rowtype;old_a kpm_private.hospital_plan_assignments%rowtype;r kpm_private.plan_upgrade_requests%rowtype;d kpm_private.subscription_upi_destination%rowtype;p kpm_private.subscription_plans%rowtype;actor uuid:=auth.uid();target text;
 mods text[];base bigint;unit bigint;inc integer;extra integer;rev integer;months integer;amount bigint;utr text;terms jsonb;is_super boolean;
begin
 if actor is null or not coalesce(kpm_private.portal_session_verified(),false) then raise exception 'Verified session required' using errcode='42501';end if;
 is_super:=coalesce(kpm_private.is_platform_admin(),false);
 if op='list' then
  if not is_super then raise exception 'Super Admin required' using errcode='42501';end if;
  return jsonb_build_object('pending_count',(select count(*) from kpm_private.plan_upgrade_requests where status='pending'),
   'requests',coalesce((select jsonb_agg(q.doc order by q.requested_at desc) from (select kpm_private.subscription_quote_json(u)||jsonb_build_object('hospital',x.name,'stale',pa.revision is distinct from u.assignment_revision) doc,u.requested_at from kpm_private.plan_upgrade_requests u join public.hospitals x on x.id=u.hospital_id left join kpm_private.hospital_plan_assignments pa on pa.hospital_id=u.hospital_id where u.status='pending' order by u.requested_at desc limit 100) q),'[]'::jsonb));
 end if;
 if op not in('request','renew','status','approve_qr','dismiss') then raise exception 'Unknown upgrade action';end if;
 if op in('approve_qr','dismiss') then
  if not is_super then raise exception 'Super Admin required' using errcode='42501';end if;
 elsif not (op='status' and is_super) and not exists(select 1 from public.memberships m join public.hospitals x on x.id=m.hospital_id where m.hospital_id=h and m.user_id=actor and m.role='hospital_admin' and m.active and x.active) then raise exception 'Active Hospital Admin required' using errcode='42501';end if;
 -- Serialize destination publication with settings edits. Do this before the
 -- tenant lock; receipt approval doesn't need a destination config lock.
 if op in('request','renew','status') then perform pg_advisory_xact_lock(712694118::bigint);end if;
 -- Existing assignment locks plan template before hospital; preserve that
 -- ordering for the FK checks on request creation and approval.
 if op in('request','renew','approve_qr') then perform 1 from kpm_private.subscription_plans order by plan_key for key share;end if;
 perform 1 from public.hospitals where id=h and active for update;
 if not found then raise exception 'Active hospital required';end if;
 select * into old_a from kpm_private.hospital_plan_assignments where hospital_id=h for update;
 if not found then raise exception 'Subscription assignment required';end if;
 select * into r from kpm_private.plan_upgrade_requests where hospital_id=h and status='pending' for update;
 if op='status' then
  if not found then return 'null'::jsonb;end if;
  if r.qr_managed and r.quote_amount_minor>0 and r.quote_upi_id is null and r.assignment_revision=old_a.revision then
   select * into d from kpm_private.subscription_upi_destination where singleton;
   if found then update kpm_private.plan_upgrade_requests set quote_upi_id=d.upi_id,quote_payee_name=d.payee_name where id=r.id returning * into r;end if;
  end if;
  return kpm_private.subscription_quote_json(r)||jsonb_build_object('stale',r.assignment_revision<>old_a.revision);
 end if;
 if op in('request','renew') then
  if (payload->>'expected_revision')::integer is distinct from old_a.revision then raise exception 'Subscription changed; refresh and review';end if;
  if r.id is not null then return kpm_private.subscription_quote_json(r)||jsonb_build_object('already_requested',true);end if;
  target:=case when op='renew' then old_a.plan_key else kpm_private.next_subscription_plan(old_a.plan_key) end;
  select * into p from kpm_private.subscription_plans where plan_key=target;
  if not found then raise exception 'Target plan unavailable';end if;
  -- Current custom contracts retain their existing client-specific terms on
  -- renewal; an explicit Upgrade uses the configured target template.
  if op='renew' and target='custom' then
   mods:=old_a.modules;base:=old_a.monthly_minor;unit:=old_a.extra_user_minor;inc:=old_a.included_users;rev:=old_a.template_revision;
  else
   mods:=p.modules;base:=p.monthly_minor;unit:=p.extra_user_minor;inc:=p.included_users;rev:=p.revision;
  end if;
  extra:=case when inc is null then 0 else greatest(0,case when target=old_a.plan_key then old_a.additional_users else 0 end,kpm_private.licensed_users(h)-inc) end;
  if inc is null then unit:=0;end if;
  if extra>100000 then raise exception 'Target plan cannot accommodate the existing staff licenses';end if;
  months:=kpm_private.subscription_months(old_a.billing_period);
  if months is null or rev is null or base is null or unit is null then raise exception 'Target term or pricing unavailable';end if;
  amount:=(base+unit*extra)*months;
  terms:=jsonb_build_object('plan_key',target,'template_revision',rev,'modules',mods,'base_monthly_minor',base,'additional_users',extra,'extra_user_minor',unit,'included_users',inc,'months',months);
  if not 'patient-app'=any(mods) and (exists(select 1 from kpm_private.patient_connection_requests q where q.hospital_id=h and q.status='pending') or exists(select 1 from kpm_private.patient_booking_requests q where q.hospital_id=h and q.status='requested')) then raise exception 'Resolve pending patient portal requests before removing Patient app';end if;
  select * into d from kpm_private.subscription_upi_destination where singleton;
  insert into kpm_private.plan_upgrade_requests(hospital_id,requested_by,from_plan,target_plan,assignment_revision,requested_period,qr_managed,quote_terms,quote_amount_minor,quote_upi_id,quote_payee_name)
  values(h,actor,old_a.plan_key,target,old_a.revision,old_a.billing_period,true,terms,amount,case when amount>0 then d.upi_id end,case when amount>0 then d.payee_name end) returning * into r;
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'hospital_plan',case when op='renew' then 'REQUEST_RENEWAL' else 'REQUEST_UPGRADE' end,r.id::text);
  return kpm_private.subscription_quote_json(r)||jsonb_build_object('already_requested',false);
 end if;
 if r.id is null or r.id is distinct from (payload->>'id')::uuid then raise exception 'Request no longer pending';end if;
 if op='dismiss' then
  if r.qr_managed and (payload->'no_payment_received' is distinct from 'true'::jsonb or r.payment_verified_at is not null) then raise exception 'Independently check the bank and reconcile any actual payment before dismissal';end if;
  update kpm_private.plan_upgrade_requests set status='dismissed',reviewed_at=now(),reviewed_by=actor where id=r.id returning * into r;
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'hospital_plan','DISMISS_UPGRADE',r.id::text);
  return kpm_private.subscription_quote_json(r);
 end if;
 if not r.qr_managed or r.assignment_revision<>old_a.revision then raise exception 'Quote missing or subscription changed. Reconcile any actual receipt before creating a new request.';end if;
 if payload->'payment_confirmed' is distinct from 'true'::jsonb or (payload->>'verified_amount_minor')::bigint is distinct from r.quote_amount_minor then raise exception 'Manually verify the exact quoted amount in the bank account first';end if;
 utr:=nullif(trim(payload->>'utr'),'');
 if r.quote_amount_minor>0 and (r.quote_upi_id is null or utr is null or utr !~ '^[0-9]{12}$') then raise exception 'Verified KPM receiving account and the 12-digit UPI transaction reference are required';end if;
 if r.quote_amount_minor=0 and utr is not null then raise exception 'Zero-charge approval must not claim a payment reference';end if;
 terms:=r.quote_terms;
 if terms->>'plan_key' is distinct from r.target_plan then raise exception 'Invalid stored quote';end if;
 mods:=kpm_private.plan_validate_modules(terms->'modules');base:=(terms->>'base_monthly_minor')::bigint;unit:=(terms->>'extra_user_minor')::bigint;inc:=(terms->>'included_users')::integer;extra:=(terms->>'additional_users')::integer;rev:=(terms->>'template_revision')::integer;months:=kpm_private.subscription_months(r.requested_period);
 if (base+unit*extra)*months is distinct from r.quote_amount_minor or (terms->>'months')::integer is distinct from months or inc is not null and kpm_private.licensed_users(h)>inc::bigint+extra then raise exception 'Stored quote or current licensed user count changed; reconcile before proceeding';end if;
 if not 'patient-app'=any(mods) and (exists(select 1 from kpm_private.patient_connection_requests q where q.hospital_id=h and q.status='pending') or exists(select 1 from kpm_private.patient_booking_requests q where q.hospital_id=h and q.status='requested')) then raise exception 'Resolve pending patient portal requests before removing Patient app';end if;
 -- Honor the frozen server-side quote even if a commercial template later
 -- changes. All normal assignment records, dates, audit events and billing
 -- evidence follow the existing assignment path's semantics.
 update kpm_private.plan_upgrade_requests set payment_utr=utr,payment_verified_at=now(),payment_verified_by=actor,status='fulfilled',reviewed_at=now(),reviewed_by=actor where id=r.id returning * into r;
 update kpm_private.hospital_plan_assignments set plan_key=r.target_plan,monthly_minor=base,modules=mods,template_revision=rev,revision=revision+1,assigned_at=now(),assigned_by=actor,billing_period=r.requested_period,starts_on=(now() at time zone 'Asia/Kolkata')::date,payment_confirmed_at=now(),payment_confirmed_by=actor,included_users=inc,extra_user_minor=unit,additional_users=extra where hospital_id=h returning * into a;
 insert into kpm_private.plan_change_log(hospital_id,plan_key,action,previous,current_value,actor_id) values(h,r.target_plan,'ASSIGN',to_jsonb(old_a),to_jsonb(a),actor);
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'hospital_plan','PAYMENT_CONFIRMED_ASSIGN',r.target_plan),(h,actor,'hospital_plan','APPROVE_UPGRADE_QR',r.id::text);
 update kpm_private.seat_requests set status='closed',reviewed_at=now(),reviewed_by=actor where hospital_id=h and status='pending';
 return kpm_private.subscription_quote_json(r)||jsonb_build_object('assignment',(to_jsonb(a)-'assigned_by'));
end;$f$;
revoke all on function kpm_private.plan_upgrade_action(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function kpm_private.plan_upgrade_action(uuid,text,jsonb) to authenticated;
