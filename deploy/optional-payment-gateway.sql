-- Optional hospital-owned Razorpay UPI verification. Apply only after current
-- offboarding and plan overlays are present, reviewed and tested. No tenant is
-- enabled by this migration. Merchant secrets never enter this database.
set local lock_timeout='5s';
alter table kpm_private.hospital_upi_settings
 add column gateway_requested_by uuid,
 add column gateway_requested_at timestamptz,
 add column gateway_account_id text check(gateway_account_id ~ '^acc_[A-Za-z0-9]{8,40}$'),
 add column gateway_approved_by uuid,
 add column gateway_approved_at timestamptz,
 add column gateway_enabled boolean not null default false,
 add constraint gateway_approval_required check(not gateway_enabled or(gateway_requested_at is not null and gateway_account_id is not null and gateway_approved_at is not null));
create unique index gateway_one_hospital_merchant on kpm_private.hospital_upi_settings(gateway_account_id) where gateway_account_id is not null;

-- Retain previous QR mappings, including closed attempts, to handle late events.
create table kpm_private.gateway_attempts(
 hospital_id uuid not null, id uuid not null default gen_random_uuid(),
 invoice_id uuid not null, actor_id uuid not null, merchant_account text not null,
 amount_minor bigint not null check(amount_minor between 100 and 100000000),
 currency char(3) not null default 'INR' check(currency='INR'),
 state text not null default 'opening' check(state in('opening','active','closed','paid','review','resolved')),
 provider_qr_id text unique check(provider_qr_id ~ '^qr_[A-Za-z0-9]{8,64}$'),
 provider_payment_id text unique check(provider_payment_id ~ '^pay_[A-Za-z0-9]{8,64}$'),
 bank_reference text, payment_id uuid, conflict_payment_id text, conflict_rrn text, review_reason text, resolution_ref text, resolution_kind text, resolved_at timestamptz, created_at timestamptz not null default now(),
 close_by timestamptz not null, updated_at timestamptz not null default now(),
 primary key(hospital_id,id), unique(id),
 foreign key(hospital_id,invoice_id) references public.invoices(hospital_id,id),
 foreign key(hospital_id,payment_id) references public.payments(hospital_id,id)
);
create index gateway_attempt_invoice on kpm_private.gateway_attempts(hospital_id,invoice_id,created_at desc);
create unique index gateway_only_one_unresolved on kpm_private.gateway_attempts(hospital_id,invoice_id)
 where state in('opening','active');
alter table kpm_private.gateway_attempts enable row level security;
revoke all on kpm_private.gateway_attempts from public,anon,authenticated,service_role;

-- Extend the reviewed offboarding manifest additively. Preserve ALL prior
-- manifest entries, and refuse install if the expected existing definition
-- is unavailable. The new table is guarded and erased by the same tenant process.
do $m$ declare prior text[]:=kpm_private.offboarding_manifest(); body text;
begin
 if prior is null or not 'kpm_private.invoice_collection_state'=any(prior) then raise exception 'Current client offboarding overlay required';end if;
 select 'select array['||string_agg(quote_literal(rel),',' order by rel)||']::text[]' into body
 from unnest(prior||array['kpm_private.gateway_attempts']) q(rel);
 execute format('create or replace function kpm_private.offboarding_manifest() returns text[] language sql immutable set search_path='''' as %L',body);
 perform kpm_private.offboarding_check_manifest();
end $m$;
create trigger offboarding_write_guard before insert or update or delete on kpm_private.gateway_attempts
 for each row execute function kpm_private.offboarding_write_guard();
-- Existing receipts keep their original paid-term trigger. Only a PRIVATE
-- attempt may retain nonfinancial review/closure evidence after expiry; no
-- new attempt or paid state, ledger insert, or other tenant write is allowed.
create function kpm_private.gateway_attempt_term_guard() returns trigger
language plpgsql security definer set search_path='' as $f$
begin
 if tg_op='DELETE' then
  if kpm_private.offboarding_erasure_authorized(old.hospital_id) or kpm_private.subscription_current(old.hospital_id) then return old;end if;
 elsif kpm_private.subscription_current(new.hospital_id) then return new;
 elsif tg_op='UPDATE' and new.state in('review','closed','resolved') and old.state in('opening','active','review','closed') and
  (to_jsonb(new)-array['state','provider_qr_id','conflict_payment_id','conflict_rrn','review_reason','resolution_ref','resolution_kind','resolved_at','provider_payment_id','bank_reference','updated_at']) =
  (to_jsonb(old)-array['state','provider_qr_id','conflict_payment_id','conflict_rrn','review_reason','resolution_ref','resolution_kind','resolved_at','provider_payment_id','bank_reference','updated_at']) and
  (old.provider_qr_id is null or old.provider_qr_id is not distinct from new.provider_qr_id) and
  (new.state='resolved' or(new.provider_payment_id is not distinct from old.provider_payment_id and new.bank_reference is not distinct from old.bank_reference)) then return new;
 end if;
 raise exception 'Subscription expired; retain gateway evidence for reviewed reconciliation after renewal' using errcode='42501';
end $f$;
revoke all on function kpm_private.gateway_attempt_term_guard() from public,anon,authenticated,service_role;
create trigger subscription_paid_write before insert or update or delete on kpm_private.gateway_attempts
 for each row execute function kpm_private.gateway_attempt_term_guard();

-- Closing or suspending a hospital with an outstanding provider request could
-- prevent its eventual receipt being reconciled. Resolve those transactions first.
create function kpm_private.gateway_hospital_suspend_guard() returns trigger
language plpgsql security definer set search_path='' as $f$
begin
 if old.active and not new.active and exists(select 1 from kpm_private.gateway_attempts a where a.hospital_id=old.id and a.state in('opening','active','review')) then
  raise exception 'Resolve outstanding automatic payment QR attempts before suspending this hospital' using errcode='55000';
 end if;
 return new;
end $f$;
revoke all on function kpm_private.gateway_hospital_suspend_guard() from public,anon,authenticated,service_role;
create trigger gateway_hospital_suspend_guard before update of active on public.hospitals
 for each row execute function kpm_private.gateway_hospital_suspend_guard();

-- Server-approved account ID is non-secret and unique to one hospital.
-- A hospital admin can request or disable; only Super Admin can approve.
-- Approval alone does not make a gateway usable: Edge enforces its own
-- verified merchant credential mapping and live environment.
create function kpm_private.gateway_setting_action(h uuid,op text,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare admin boolean:=false; super boolean:=false; s kpm_private.hospital_upi_settings%rowtype;
begin
 super:=coalesce(kpm_private.is_platform_admin(),false) and coalesce(kpm_private.portal_session_verified(),false);
 admin:=coalesce(kpm_private.clinical_ready(h),false) and kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]);
 if h is null or not(super or admin or(kpm_private.clinical_ready(h) and kpm_private.has_role(h,array['accountant','pharmacist']::public.staff_role[]))) then
  raise exception 'Authorized hospital billing access required' using errcode='42501';end if;
 select * into s from kpm_private.hospital_upi_settings where hospital_id=h;
 if op='get' then
  return jsonb_build_object('requested',s.gateway_requested_at is not null,'approved',coalesce(s.gateway_enabled,false),'manual_configured',coalesce(s.enabled and s.dynamic_enabled,false),
  'account_last4',case when super or admin then right(s.gateway_account_id,4) end,'admin',admin,'super',super,
  'unresolved_count',case when super or admin then (select count(*) from kpm_private.gateway_attempts a where a.hospital_id=h and a.state in('opening','active','review')) else 0 end,
  'review_count',case when super or admin then (select count(*) from kpm_private.gateway_attempts a where a.hospital_id=h and a.state='review') else 0 end,
  'awaiting_renewal_count',case when super or admin then (select count(*) from kpm_private.gateway_attempts a where a.hospital_id=h and a.state='review' and a.review_reason='subscription_expired') else 0 end);
 end if;
 if op='request' then
  if not admin or not coalesce(s.enabled and s.dynamic_enabled,false) or not kpm_private.plan_module_enabled(h,'billing') or payload->'accepted_hospital_fees' is distinct from 'true'::jsonb then
   raise exception 'Hospital Admin must verify manual UPI and accept their own merchant fees first' using errcode='42501';end if;
  if s.gateway_enabled then raise exception 'Automatic verification already approved';end if;
  update kpm_private.hospital_upi_settings set gateway_requested_by=auth.uid(),gateway_requested_at=now() where hospital_id=h;
 elsif op='approve' then
  if not super or s.gateway_requested_at is null or not kpm_private.subscription_current(h) or not kpm_private.plan_module_enabled(h,'billing') or payload->'verified_merchant' is distinct from 'true'::jsonb or coalesce(payload->>'account_id','') !~ '^acc_[A-Za-z0-9]{8,40}$' then
   raise exception 'Super Admin must verify the consenting hospital merchant account' using errcode='42501';end if;
  if s.gateway_account_id is not null and s.gateway_account_id is distinct from payload->>'account_id' and exists(select 1 from kpm_private.gateway_attempts where hospital_id=h) then
   raise exception 'Merchant account change requires separate verified reconciliation and migration';end if;
  update kpm_private.hospital_upi_settings set gateway_account_id=payload->>'account_id',gateway_approved_by=auth.uid(),gateway_approved_at=now(),gateway_enabled=true where hospital_id=h;
 elsif op='disable' then
  if not(super or admin) then raise exception 'Only Hospital Admin or Super Admin can disable automatic verification' using errcode='42501';end if;
  update kpm_private.hospital_upi_settings set gateway_enabled=false,gateway_requested_at=null,gateway_requested_by=null where hospital_id=h;
 else raise exception 'Gateway setting action unavailable';end if;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'hospital_payment_gateway',upper(op),h::text);
 return jsonb_build_object('ok',true);
end $f$;
revoke all on function kpm_private.gateway_setting_action(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function kpm_private.gateway_setting_action(uuid,text,jsonb) to authenticated;
create function public.kpm_gateway_settings(h uuid,op text,payload jsonb) returns jsonb language sql security invoker set search_path='' as $f$
 select kpm_private.gateway_setting_action(h,op,payload)
$f$;
revoke all on function public.kpm_gateway_settings(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.kpm_gateway_settings(uuid,text,jsonb) to authenticated;

-- This read-only authorization is called with a real user's session by Edge,
-- never with provider authority; matches existing pharmacy/billing scopes.
create function kpm_private.gateway_invoice_access(h uuid,i uuid) returns jsonb language plpgsql security definer set search_path='' as $f$
declare inv public.invoices%rowtype; s kpm_private.hospital_upi_settings%rowtype; accounts boolean; pharmacy boolean; a kpm_private.gateway_attempts%rowtype;
begin
 if not coalesce(kpm_private.clinical_ready(h),false) then raise exception 'Verified hospital access required' using errcode='42501';end if;
 select * into inv from public.invoices where hospital_id=h and id=i and status='issued' and invoice_no not like 'DEMO-%' and currency='INR';
 if not found then raise exception 'Authorized issued invoice unavailable' using errcode='42501';end if;
 accounts:=kpm_private.has_role(h,array['accountant']::public.staff_role[]) and kpm_private.custom_module_allowed(h,'billing');
 pharmacy:=kpm_private.plan_module_enabled(h,'pharmacy') and exists(select 1 from public.pharmacy_dispensations d where d.hospital_id=h and d.invoice_id=i) and
 (kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]) or (kpm_private.has_role(h,array['pharmacist']::public.staff_role[]) and kpm_private.assigned(h,inv.patient_id,array['pharmacist']::public.staff_role[]) and kpm_private.custom_module_allowed(h,'pharmacy')));
 if not(accounts or pharmacy) then raise exception 'Authorized invoice collection required' using errcode='42501';end if;
 select * into s from kpm_private.hospital_upi_settings where hospital_id=h;
 select * into a from kpm_private.gateway_attempts where hospital_id=h and invoice_id=i order by (state='review') desc,(state in('opening','active')) desc,created_at desc limit 1;
 return jsonb_build_object('enabled',coalesce(s.enabled and s.dynamic_enabled and s.gateway_enabled,false),
  'account',s.gateway_account_id,'attempt',a.id,'state',a.state,'amount_minor',a.amount_minor);
end $f$;
revoke all on function kpm_private.gateway_invoice_access(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function kpm_private.gateway_invoice_access(uuid,uuid) to authenticated;
create function public.kpm_gateway_invoice_access(h uuid,i uuid) returns jsonb language sql security invoker set search_path='' as $f$
 select kpm_private.gateway_invoice_access(h,i)
$f$;
revoke all on function public.kpm_gateway_invoice_access(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.kpm_gateway_invoice_access(uuid,uuid) to authenticated;

-- All service mutations are callable only by the trusted Edge runtime.
-- No webhook/client claims directly create payments. The invoice row lock
-- serializes the provider reconciliation with existing manual collection RPCs.
create function kpm_private.gateway_service(h uuid,i uuid,op text,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare a kpm_private.gateway_attempts%rowtype; inv public.invoices%rowtype; s kpm_private.hospital_upi_settings%rowtype;
 actor uuid; bal numeric; qid text; pid text; rrn text; pay uuid; mode text;
begin
 if op in('lookup','lookup_opaque') then
  select * into a from kpm_private.gateway_attempts where hospital_id=h and merchant_account=payload->>'account' and (case when op='lookup' then provider_qr_id=payload->>'qr_id' else id=(payload->>'attempt')::uuid end);
  return case when found then to_jsonb(a) else null end;
 end if;
 -- Hospital lock order agrees with offboarding; invoice lock agrees with
 -- manual confirmation path. Provider API request runs outside DB transaction.
 perform 1 from public.hospitals where id=h and active for key share;
 if not found then raise exception 'Active hospital unavailable';end if;
 select * into inv from public.invoices where hospital_id=h and id=i and status='issued' and invoice_no not like 'DEMO-%' and currency='INR' for update;
 if not found then raise exception 'Issued INR invoice unavailable';end if;
 select coalesce(sum(x.quantity::numeric*x.unit_amount_minor),0)-(select coalesce(sum(p.amount_minor),0) from public.payments p where p.hospital_id=h and p.invoice_id=i and p.status='confirmed')
 into bal from public.invoice_items x where x.hospital_id=h and x.invoice_id=i;
 if op='reserve' then
  select * into s from kpm_private.hospital_upi_settings where hospital_id=h and gateway_enabled and enabled and dynamic_enabled for update;
  actor:=(payload->>'actor')::uuid;
  if not found or s.gateway_account_id is distinct from payload->>'account' or actor is null or not kpm_private.subscription_current(h)
   or not exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=actor and m.active and m.role in('hospital_admin','accountant','pharmacist')) then raise exception 'Verified merchant and authorized staff required';end if;
  select * into a from kpm_private.gateway_attempts where hospital_id=h and invoice_id=i and state in('opening','active','review') order by (state='review') desc,created_at desc limit 1 for update;
  if found then return to_jsonb(a)||jsonb_build_object('new',false);end if;
  if exists(select 1 from kpm_private.hospital_plan_assignments t where t.hospital_id=h and t.expires_on is not null and ((t.expires_on+1)::timestamp at time zone 'Asia/Kolkata')<=clock_timestamp()+interval '1 hour') then
   raise exception 'Subscription expires soon. Use manual payment or renew before creating another gateway QR';end if;
  if bal<100 or bal>100000000 or bal<>trunc(bal) then raise exception 'Gateway amount outside accepted range; use manual mode';end if;
  insert into kpm_private.gateway_attempts(hospital_id,invoice_id,actor_id,merchant_account,amount_minor,close_by)
  values(h,i,actor,s.gateway_account_id,bal::bigint,date_trunc('second',clock_timestamp()+interval '30 minutes')) returning * into a;
  return to_jsonb(a)||jsonb_build_object('new',true);
 end if;
 select * into a from kpm_private.gateway_attempts where hospital_id=h and invoice_id=i and id=(payload->>'attempt')::uuid for update;
 if not found or a.merchant_account is distinct from payload->>'account' then raise exception 'Merchant attempt unavailable';end if;
 qid:=payload->>'qr_id';pid:=payload->>'payment_id';rrn:=payload->>'rrn';
 if op='get' then return to_jsonb(a);end if;
 if op='attach' then
  if a.state not in('opening','active','closed') or qid is null or qid !~ '^qr_[A-Za-z0-9]{8,64}$' or (a.provider_qr_id is not null and a.provider_qr_id<>qid) then raise exception 'Provider QR mapping conflict';end if;
  update kpm_private.gateway_attempts set provider_qr_id=qid,state=case when not kpm_private.subscription_current(h) then 'review' when a.state='closed' then 'closed' else 'active' end,review_reason=case when not kpm_private.subscription_current(h) then 'subscription_expired' else a.review_reason end,updated_at=now() where hospital_id=h and id=a.id returning * into a;
 elsif op='close' then
  if a.provider_qr_id is distinct from qid or qid is null or payload->'provider_closed_without_payment' is distinct from 'true'::jsonb then raise exception 'Verified closed unpaid provider QR required';end if;
  if a.state in('active','opening','review') then update kpm_private.gateway_attempts set state='closed',updated_at=now() where hospital_id=h and id=a.id returning * into a;end if;
 elsif op='review' then
  if a.provider_qr_id is distinct from qid or qid is null then raise exception 'Verified mapped QR required';end if;
  -- A late conflict on an older attempt is retained even when another
  -- automatic QR is active. Review is prioritized before any new collection.
  if a.state not in('paid','resolved') then
   update kpm_private.gateway_attempts set state='review',updated_at=now() where hospital_id=h and id=a.id returning * into a;
  end if;
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,null,'hospital_payment_gateway','REVIEW_REQUIRED',a.id::text);
  return to_jsonb(a)||jsonb_build_object('review_required',true);
 elsif op='reconcile' then
  if qid is null or a.provider_qr_id is distinct from qid or pid is null or pid !~ '^pay_[A-Za-z0-9]{8,64}$' or rrn is null or rrn !~ '^[0-9]{6,30}$'
   or payload->>'currency' is distinct from 'INR' or payload->>'status' is distinct from 'captured'
   or payload->>'method' is distinct from 'upi' or payload->>'amount_minor' is distinct from a.amount_minor::text
   or payload->'refunded' is distinct from 'false'::jsonb then raise exception 'Captured provider receipt must match exact INR reservation';end if;
  if a.state in('paid','resolved') then
   if a.provider_payment_id=pid and a.bank_reference=rrn then return to_jsonb(a)||jsonb_build_object('duplicate',true);end if;
   raise exception 'Conflicting receipt for reconciled QR';
  end if;
  if not kpm_private.subscription_current(h) then
   update kpm_private.gateway_attempts set state='review',review_reason='subscription_expired',conflict_payment_id=pid,conflict_rrn=rrn,updated_at=now() where hospital_id=h and id=a.id returning * into a;
   insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,null,'hospital_payment_gateway','AWAITING_RENEWAL',a.id::text);
   return to_jsonb(a)||jsonb_build_object('review_required',true,'awaiting_renewal',true);
  end if;
  -- A late receipt following definitive closure is still checked. Never
  -- overcollect or reassign it if a different attempt/manual payment exists.
  if bal is distinct from a.amount_minor::numeric or exists(select 1 from public.payments p where p.hospital_id=h and p.provider_reference=rrn)
   or exists(select 1 from kpm_private.gateway_attempts x where x.provider_payment_id=pid and x.id<>a.id)
   or exists(select 1 from kpm_private.gateway_attempts x where x.hospital_id=h and x.invoice_id=i and x.id<>a.id and x.state in('opening','active','review')) then
   update kpm_private.gateway_attempts set state='review',conflict_payment_id=pid,conflict_rrn=rrn,updated_at=now() where hospital_id=h and id=a.id returning * into a;
   insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,null,'hospital_payment_gateway','REVIEW_REQUIRED',a.id::text);
   return to_jsonb(a)||jsonb_build_object('review_required',true);
  end if;
  pay:=gen_random_uuid();
  -- Complete the reservation and insert into the existing receipt ledger in a
  -- single transaction. No client-accessible operation can set paid state.
  update kpm_private.gateway_attempts set state='paid',provider_payment_id=pid,bank_reference=rrn,review_reason=null,updated_at=now() where hospital_id=h and id=a.id;
  insert into public.payments(hospital_id,id,invoice_id,amount_minor,method,provider_reference,status) values(h,pay,i,a.amount_minor,'upi',rrn,'confirmed');
  update kpm_private.gateway_attempts set payment_id=pay where hospital_id=h and id=a.id returning * into a;
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,null,'payments','GATEWAY_CAPTURED',pay::text);
 else raise exception 'Unknown gateway server operation';end if;
 return to_jsonb(a);
end $f$;
revoke all on function kpm_private.gateway_service(uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function kpm_private.gateway_service(uuid,uuid,text,jsonb) to service_role;
create function public.kpm_gateway_service(h uuid,i uuid,op text,payload jsonb) returns jsonb language sql security invoker set search_path='' as $f$
 select kpm_private.gateway_service(h,i,op,payload)
$f$;
revoke all on function public.kpm_gateway_service(uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.kpm_gateway_service(uuid,uuid,text,jsonb) to service_role;

-- Existing manual APIs lock the same invoice row and write here. Block an
-- overlapping receipt while a gateway QR is unresolved; no change otherwise.
create function kpm_private.gateway_manual_payment_guard() returns trigger
language plpgsql security definer set search_path='' as $f$
begin
 if new.status='confirmed' and exists(select 1 from kpm_private.gateway_attempts a where a.hospital_id=new.hospital_id and a.invoice_id=new.invoice_id and a.state in('opening','active','review')) then
  raise exception 'An automatic QR is unresolved. Verify or close it before accepting another payment.' using errcode='55000';
 end if;
 return new;
end $f$;
revoke all on function kpm_private.gateway_manual_payment_guard() from public,anon,authenticated,service_role;
create trigger gateway_manual_payment_guard before insert or update on public.payments for each row execute function kpm_private.gateway_manual_payment_guard();

-- Block new manual QR display for an unresolved automatic reservation.
create or replace function kpm_private.hospital_upi_action(h uuid,op text,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare editor boolean;path text;handle text;payee text;workspace_name text;invoice_key uuid;patient uuid;balance numeric;setting kpm_private.hospital_upi_settings%rowtype;
begin
 if not kpm_private.clinical_ready(h) or not kpm_private.has_role(h,array['hospital_admin','accountant','pharmacist']::public.staff_role[]) then raise exception 'Authorized hospital payment access required' using errcode='42501';end if;
 editor:=kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]);
 select coalesce(b.display_name,x.name) into workspace_name from public.hospitals x left join kpm_private.hospital_branding b on b.hospital_id=x.id where x.id=h;
 if op='get' then return coalesce((select jsonb_build_object('enabled',enabled,'dynamic_enabled',dynamic_enabled,'upi_id',upi_id,'payee_name',payee_name,'workspace_name',workspace_name,'qr_path',case when enabled then qr_path end,'editable',editor,'verified_at',verified_at) from kpm_private.hospital_upi_settings where hospital_id=h and (enabled or editor)),jsonb_build_object('enabled',false,'dynamic_enabled',false,'workspace_name',workspace_name,'editable',editor));end if;
 if op='quote' then
  invoice_key:=(payload->>'invoice_id')::uuid;
  select i.patient_id into patient from public.invoices i where i.hospital_id=h and i.id=invoice_key and i.status='issued' and i.invoice_no not like 'DEMO-%';
  if not found then raise exception 'Authorized issued invoice unavailable' using errcode='42501';end if;
  if not kpm_private.has_role(h,array['accountant']::public.staff_role[]) then
   if not exists(select 1 from public.pharmacy_dispensations d where d.hospital_id=h and d.invoice_id=invoice_key)
    or (not editor and not kpm_private.assigned(h,patient,array['pharmacist']::public.staff_role[])) then raise exception 'Authorized pharmacy invoice unavailable' using errcode='42501';end if;
  end if;
  if exists(select 1 from kpm_private.gateway_attempts a where a.hospital_id=h and a.invoice_id=invoice_key and a.state in('opening','active','review')) then
   raise exception 'An automatic QR is unresolved. Verify or close it before opening a manual QR.';
  end if;
  select * into setting from kpm_private.hospital_upi_settings where hospital_id=h and enabled and dynamic_enabled;
  if not found then raise exception 'Ask Hospital Admin to configure and verify the hospital UPI ID for amount-specific QR';end if;
  select coalesce(sum(x.quantity::numeric*x.unit_amount_minor),0)-(select coalesce(sum(p.amount_minor),0) from public.payments p where p.hospital_id=h and p.invoice_id=invoice_key and p.status='confirmed') into balance from public.invoice_items x where x.hospital_id=h and x.invoice_id=invoice_key;
  if balance is null or balance<1 or balance>9007199254740991 or balance<>trunc(balance) then raise exception 'No valid outstanding amount for this invoice';end if;
  return jsonb_build_object('invoice_id',invoice_key,'amount_minor',balance,'upi_id',setting.upi_id,'payee_name',setting.payee_name,'workspace_name',workspace_name,'reference',replace(gen_random_uuid()::text,'-',''));
 end if;
 if not editor then raise exception 'Only Hospital Admin can change the receiving UPI account' using errcode='42501';end if;
 if op in ('save','save_dynamic') then
  if payload->>'verified' is distinct from 'true' then raise exception 'Independently verify the authorized hospital receiving account first';end if;
  path:=payload->>'qr_path';handle:=btrim(coalesce(payload->>'upi_id',''));payee:=btrim(coalesce(payload->>'payee_name',''));
  if length(payee) not between 2 and 100 or payee ~ '[[:cntrl:]]' or handle !~ '^[A-Za-z0-9._-]{2,100}@[A-Za-z0-9.-]{2,64}$' or length(handle)>128 then raise exception 'Enter valid hospital UPI ID and bank-verified payee name';end if;
  if op='save' then
   if path is null or split_part(path,'/',1)<>h::text or not kpm_private.hospital_upi_qr_access(path,true)
     or not exists(select 1 from storage.objects where bucket_id='kpm-hospital-upi-qr' and name=path and owner_id=auth.uid()::text)
     then raise exception 'Upload the verified bank-issued QR';end if;
  else
   path:=null;
  end if;
  insert into kpm_private.hospital_upi_settings(hospital_id,upi_id,payee_name,qr_path,enabled,verified_by,dynamic_enabled) values(h,handle,payee,path,true,auth.uid(),op='save_dynamic')
  on conflict(hospital_id) do update set upi_id=excluded.upi_id,payee_name=excluded.payee_name,qr_path=excluded.qr_path,enabled=true,verified_by=excluded.verified_by,verified_at=now(),dynamic_enabled=excluded.dynamic_enabled;
 elsif op='disable' then update kpm_private.hospital_upi_settings set enabled=false,verified_by=auth.uid(),verified_at=now() where hospital_id=h;
 else raise exception 'UPI action unavailable';end if;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'hospital_upi',upper(op),h::text);
 return jsonb_build_object('ok',true);
end;$f$;



-- Exceptional owner-side reconciliation. No API grant, no browser access,
-- no automatic ledger receipt or bank action. Operator must verify the exact
-- merchant provider account/QR/payment and record independent case evidence.
-- This prevents an ambiguous failed create or externally refunded duplicate
-- from permanently blocking hospital offboarding. A closed unmapped attempt
-- remains available for later signed-provider event recovery.
create function kpm_private.gateway_operator_resolve(h uuid,a_id uuid,decision text,evidence_ref text,confirmation text,external_payment_id text default null,external_rrn text default null) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare a kpm_private.gateway_attempts%rowtype; invoice uuid;
begin
 if confirmation is distinct from 'RESOLVE '||a_id::text or length(btrim(coalesce(evidence_ref,''))) not between 8 and 200 or evidence_ref ~ '[[:cntrl:]]' then
  raise exception 'Exact attempt confirmation and independent merchant reconciliation reference required';end if;
 perform 1 from public.hospitals where id=h and active for key share;
 if not found then raise exception 'Active hospital required for operator reconciliation';end if;
 select invoice_id into invoice from kpm_private.gateway_attempts where hospital_id=h and id=a_id;
 if not found then raise exception 'Attempt unavailable';end if;
 perform 1 from public.invoices where hospital_id=h and id=invoice for update;
 select * into a from kpm_private.gateway_attempts where hospital_id=h and id=a_id for update;
 if a.state not in('opening','review','active') then raise exception 'Only unresolved attempts require operator reconciliation';end if;
 if decision='verified_no_provider_payment' then
  if clock_timestamp()<a.close_by+interval '24 hours' or a.conflict_payment_id is not null or external_payment_id is not null then
   raise exception 'Wait for provider finality and independently verify no captured/authorized payment';end if;
  update kpm_private.gateway_attempts set state='closed',resolution_kind=decision,resolution_ref=btrim(evidence_ref),resolved_at=now(),updated_at=now() where hospital_id=h and id=a_id returning * into a;
 elsif decision in('verified_duplicate_already_recorded','verified_provider_refund') then
  if a.state<>'review' or external_payment_id is null or external_payment_id !~ '^pay_[A-Za-z0-9]{8,64}$' or external_rrn is null or external_rrn !~ '^[0-9]{6,30}$'
   or (a.conflict_payment_id is not null and a.conflict_payment_id<>external_payment_id)
   or (a.conflict_rrn is not null and a.conflict_rrn<>external_rrn) then raise exception 'Verified conflicting provider receipt required';end if;
  if decision='verified_duplicate_already_recorded' and not exists(select 1 from public.payments p where p.hospital_id=h and p.invoice_id=invoice and p.provider_reference=external_rrn and p.amount_minor=a.amount_minor and p.status='confirmed') then
   raise exception 'Exact already-recorded bank receipt not found';end if;
  update kpm_private.gateway_attempts set state='resolved',provider_payment_id=external_payment_id,bank_reference=external_rrn,resolution_kind=decision,resolution_ref=btrim(evidence_ref),resolved_at=now(),updated_at=now() where hospital_id=h and id=a_id returning * into a;
 else raise exception 'Unknown operator decision';end if;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,null,'hospital_payment_gateway','OPERATOR_'||upper(decision),a_id::text);
 return to_jsonb(a);
end $f$;
revoke all on function kpm_private.gateway_operator_resolve(uuid,uuid,text,text,text,text,text) from public,anon,authenticated,service_role;
