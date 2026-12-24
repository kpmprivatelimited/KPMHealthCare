
-- Production-only clinical release foundation. No hospital is activated by this migration.
begin;
create table kpm_private.clinical_release_approvals (
 hospital_id uuid primary key references public.hospitals(id),
 approved_by uuid not null references auth.users(id),
 approved_at timestamptz not null default now(),
 security_reviewed boolean not null check(security_reviewed),
 privacy_reviewed boolean not null check(privacy_reviewed),
 recovery_tested boolean not null check(recovery_tested),
 clinical_accepted boolean not null check(clinical_accepted),
 billing_reconciled boolean not null check(billing_reconciled)
);
revoke all on kpm_private.clinical_release_approvals from public,anon,authenticated;
alter table kpm_private.clinical_release_approvals enable row level security;
create function kpm_private.clinical_ready(h uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((select auth.jwt()->>'aal')='aal2',false) and exists (
 select 1 from kpm_private.clinical_release_approvals a join public.hospitals x on x.id=a.hospital_id
 join public.memberships m on m.hospital_id=x.id
 where a.hospital_id=h and x.active and m.active and m.user_id=(select auth.uid()))
$$;
revoke all on function kpm_private.clinical_ready(uuid) from public,anon,authenticated;
grant execute on function kpm_private.clinical_ready(uuid) to authenticated;
create function public.kpm_clinical_ready(h uuid) returns boolean language sql stable security invoker set search_path='' as $$ select kpm_private.clinical_ready(h) $$;
revoke all on function public.kpm_clinical_ready(uuid) from public,anon,authenticated;
grant execute on function public.kpm_clinical_ready(uuid) to authenticated;
create policy clinical_release_gate on public.patients as restrictive for all to authenticated using (kpm_private.clinical_ready(hospital_id)) with check (kpm_private.clinical_ready(hospital_id));
create policy clinical_release_gate on public.care_assignments as restrictive for all to authenticated using (kpm_private.clinical_ready(hospital_id)) with check (kpm_private.clinical_ready(hospital_id));
create policy clinical_release_gate on public.appointments as restrictive for all to authenticated using (kpm_private.clinical_ready(hospital_id)) with check (kpm_private.clinical_ready(hospital_id));
create policy clinical_release_gate on public.encounters as restrictive for all to authenticated using (kpm_private.clinical_ready(hospital_id)) with check (kpm_private.clinical_ready(hospital_id));
create policy clinical_release_gate on public.prescriptions as restrictive for all to authenticated using (kpm_private.clinical_ready(hospital_id)) with check (kpm_private.clinical_ready(hospital_id));
create policy clinical_release_gate on public.followups as restrictive for all to authenticated using (kpm_private.clinical_ready(hospital_id)) with check (kpm_private.clinical_ready(hospital_id));
create policy clinical_release_gate on public.reports as restrictive for all to authenticated using (kpm_private.clinical_ready(hospital_id)) with check (kpm_private.clinical_ready(hospital_id));
create policy clinical_release_gate on public.invoices as restrictive for all to authenticated using (kpm_private.clinical_ready(hospital_id)) with check (kpm_private.clinical_ready(hospital_id));
create policy clinical_release_gate on public.invoice_items as restrictive for all to authenticated using (kpm_private.clinical_ready(hospital_id)) with check (kpm_private.clinical_ready(hospital_id));
create policy clinical_release_gate on public.payments as restrictive for all to authenticated using (kpm_private.clinical_ready(hospital_id)) with check (kpm_private.clinical_ready(hospital_id));
create policy clinical_release_gate on public.notifications as restrictive for all to authenticated using (kpm_private.clinical_ready(hospital_id)) with check (kpm_private.clinical_ready(hospital_id));
create policy clinical_release_gate on public.patient_accounts as restrictive for all to authenticated using (kpm_private.clinical_ready(hospital_id)) with check (kpm_private.clinical_ready(hospital_id));
create policy clinical_release_gate on storage.objects as restrictive for all to authenticated
using (bucket_id <> 'kpm-medical-reports' or (
  kpm_private.report_access(name,false) and
  case when split_part(name,'/',1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}
-- Existing transition policies already restrict exact actors, dates and released state.
grant update(status) on public.appointments to authenticated;
grant update(completed) on public.followups to authenticated;
grant update(released) on public.prescriptions,public.reports to authenticated;

create table public.lab_orders (
 hospital_id uuid not null references public.hospitals(id), id uuid default gen_random_uuid(), patient_id uuid not null,
 ordered_by uuid not null references auth.users(id), test_name text not null check(length(btrim(test_name)) between 1 and 150),
 status text not null default 'ordered' check(status in ('ordered','result_entered','verified')),
 specimen_ref text, result_text text, result_by uuid references auth.users(id), verified_by uuid references auth.users(id),
 created_at timestamptz not null default now(), result_at timestamptz, verified_at timestamptz,
 primary key(hospital_id,id),foreign key(hospital_id,patient_id) references public.patients(hospital_id,id)
);
create index lab_orders_patient on public.lab_orders(hospital_id,patient_id);
create index lab_orders_ordered_by on public.lab_orders(ordered_by);
create index lab_orders_result_by on public.lab_orders(result_by);
create index lab_orders_verified_by on public.lab_orders(verified_by);
alter table public.lab_orders enable row level security;
revoke all on public.lab_orders from public,anon,authenticated;
grant select on public.lab_orders to authenticated;
grant insert(hospital_id,patient_id,ordered_by,test_name) on public.lab_orders to authenticated;
create policy lab_read on public.lab_orders for select to authenticated using (kpm_private.clinical_ready(hospital_id) and kpm_private.assigned(hospital_id,patient_id,array['doctor','lab_technician']::public.staff_role[]));
create policy lab_order on public.lab_orders for insert to authenticated with check (kpm_private.clinical_ready(hospital_id) and ordered_by=(select auth.uid()) and status='ordered' and kpm_private.assigned(hospital_id,patient_id,array['doctor']::public.staff_role[]));
create function kpm_private.lab_transition(h uuid,i uuid,action text,specimen text,result text) returns void language plpgsql security definer set search_path='' as $$
declare row_data public.lab_orders%rowtype;
begin
 if not kpm_private.clinical_ready(h) then raise exception 'Clinical release unavailable' using errcode='42501';end if;
 select * into row_data from public.lab_orders where hospital_id=h and id=i for update;
 if not found then raise exception 'Order unavailable';end if;
 if action='result' and row_data.status='ordered' and kpm_private.assigned(h,row_data.patient_id,array['lab_technician']::public.staff_role[]) and length(btrim(specimen)) between 1 and 100 and length(btrim(result)) between 1 and 5000 then
 update public.lab_orders set status='result_entered',specimen_ref=btrim(specimen),result_text=btrim(result),result_by=auth.uid(),result_at=now() where hospital_id=h and id=i;
 elsif action='verify' and row_data.status='result_entered' and kpm_private.assigned(h,row_data.patient_id,array['doctor']::public.staff_role[]) then
 update public.lab_orders set status='verified',verified_by=auth.uid(),verified_at=now() where hospital_id=h and id=i;
 else raise exception 'Order transition not authorized' using errcode='42501';end if;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'lab_orders',upper(action),i::text);
end $$;
revoke all on function kpm_private.lab_transition(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function kpm_private.lab_transition(uuid,uuid,text,text,text) to authenticated;
create function public.kpm_lab_transition(h uuid,i uuid,action text,specimen text,result text) returns void language sql security invoker set search_path='' as $$ select kpm_private.lab_transition(h,i,action,specimen,result) $$;
revoke all on function public.kpm_lab_transition(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.kpm_lab_transition(uuid,uuid,text,text,text) to authenticated;

create table public.pharmacy_batches (
 hospital_id uuid references public.hospitals(id) not null,id uuid default gen_random_uuid(),medicine text not null check(length(btrim(medicine)) between 1 and 150),
 batch_no text not null check(length(btrim(batch_no)) between 1 and 100),expiry_date date not null,quantity integer not null check(quantity between 0 and 1000000),
 received_by uuid not null references auth.users(id),created_at timestamptz not null default now(),
 primary key(hospital_id,id),unique(hospital_id,medicine,batch_no)
);
create index pharmacy_batches_received_by on public.pharmacy_batches(received_by);
create table public.pharmacy_dispensations (
 hospital_id uuid not null,id uuid default gen_random_uuid(),batch_id uuid not null,prescription_id uuid not null,quantity integer not null check(quantity>0),
 dispensed_by uuid not null references auth.users(id),created_at timestamptz not null default now(),
 primary key(hospital_id,id),unique(hospital_id,prescription_id),
 foreign key(hospital_id,batch_id) references public.pharmacy_batches(hospital_id,id),
 foreign key(hospital_id,prescription_id) references public.prescriptions(hospital_id,id)
);
create index pharmacy_dispensations_batch on public.pharmacy_dispensations(hospital_id,batch_id);
create index pharmacy_dispensations_actor on public.pharmacy_dispensations(dispensed_by);
alter table public.pharmacy_batches enable row level security;
alter table public.pharmacy_dispensations enable row level security;
revoke all on public.pharmacy_batches,public.pharmacy_dispensations from public,anon,authenticated;
grant select on public.pharmacy_batches,public.pharmacy_dispensations to authenticated;
grant insert(hospital_id,medicine,batch_no,expiry_date,quantity,received_by) on public.pharmacy_batches to authenticated;
create policy pharmacy_batch_read on public.pharmacy_batches for select to authenticated using (kpm_private.clinical_ready(hospital_id) and kpm_private.has_role(hospital_id,array['hospital_admin','pharmacist']::public.staff_role[]));
create policy pharmacy_batch_insert on public.pharmacy_batches for insert to authenticated with check (kpm_private.clinical_ready(hospital_id) and kpm_private.has_role(hospital_id,array['pharmacist']::public.staff_role[]) and received_by=(select auth.uid()) and quantity>0 and expiry_date>=current_date);
create policy pharmacy_dispensation_read on public.pharmacy_dispensations for select to authenticated using (kpm_private.clinical_ready(hospital_id) and kpm_private.has_role(hospital_id,array['pharmacist']::public.staff_role[]) and exists(select 1 from public.prescriptions p where p.hospital_id=pharmacy_dispensations.hospital_id and p.id=prescription_id and kpm_private.assigned(p.hospital_id,p.patient_id,array['pharmacist']::public.staff_role[])));
create function kpm_private.dispense(h uuid,b uuid,p uuid,q integer) returns uuid language plpgsql security definer set search_path='' as $$
declare rx public.prescriptions%rowtype; batch public.pharmacy_batches%rowtype; rid uuid:=gen_random_uuid();
begin
 if not kpm_private.clinical_ready(h) or not kpm_private.has_role(h,array['pharmacist']::public.staff_role[]) then raise exception 'Not authorized' using errcode='42501';end if;
 select * into rx from public.prescriptions where hospital_id=h and id=p and released for update;
 if not found or not kpm_private.assigned(h,rx.patient_id,array['pharmacist']::public.staff_role[]) then raise exception 'Prescription unavailable';end if;
 select * into batch from public.pharmacy_batches where hospital_id=h and id=b for update;
 if not found or q is null or q<1 or q>batch.quantity or batch.expiry_date<current_date or lower(btrim(batch.medicine))<>lower(btrim(rx.medicine)) then raise exception 'Invalid batch or quantity';end if;
 insert into public.pharmacy_dispensations(hospital_id,id,batch_id,prescription_id,quantity,dispensed_by) values(h,rid,b,p,q,auth.uid());
 update public.pharmacy_batches set quantity=quantity-q where hospital_id=h and id=b;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'pharmacy_dispensations','INSERT',rid::text);
 return rid;
end $$;
revoke all on function kpm_private.dispense(uuid,uuid,uuid,integer) from public,anon,authenticated;
grant execute on function kpm_private.dispense(uuid,uuid,uuid,integer) to authenticated;
create function public.kpm_dispense(h uuid,b uuid,p uuid,q integer) returns uuid language sql security invoker set search_path='' as $$ select kpm_private.dispense(h,b,p,q) $$;
revoke all on function public.kpm_dispense(uuid,uuid,uuid,integer) from public,anon,authenticated;
grant execute on function public.kpm_dispense(uuid,uuid,uuid,integer) to authenticated;
-- Production invoice creation and manual payment reconciliation. No external transfer is made.
create function kpm_private.issue_invoice(h uuid,p uuid,description text,amount bigint) returns uuid language plpgsql security definer set search_path='' as $$
declare i uuid:=gen_random_uuid();
begin
 if not kpm_private.clinical_ready(h) or not kpm_private.has_role(h,array['accountant']::public.staff_role[]) or not exists(select 1 from public.patients where hospital_id=h and id=p) then raise exception 'Not authorized' using errcode='42501';end if;
 if amount is null or amount<1 or amount>100000000 or description is null or length(btrim(description)) not between 1 and 150 then raise exception 'Invalid invoice';end if;
 insert into public.invoices(hospital_id,id,patient_id,invoice_no,status) values(h,i,p,'KPM-'||i::text,'issued');
 insert into public.invoice_items(hospital_id,invoice_id,description,quantity,unit_amount_minor) values(h,i,btrim(description),1,amount);
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'invoices','ISSUE',i::text);
 return i;
end $$;
create function kpm_private.confirm_payment(h uuid,i uuid,amount bigint,method_name text,bank_reference text) returns uuid language plpgsql security definer set search_path='' as $$
declare balance numeric; pay_id uuid:=gen_random_uuid(); ref text;
begin
 if not kpm_private.clinical_ready(h) or not kpm_private.has_role(h,array['accountant']::public.staff_role[]) then raise exception 'Not authorized' using errcode='42501';end if;
 perform 1 from public.invoices where hospital_id=h and id=i and status='issued' and invoice_no not like 'DEMO-%' for update;
 if not found then raise exception 'Invoice unavailable';end if;
 select coalesce(sum(quantity::numeric*unit_amount_minor),0) - (select coalesce(sum(amount_minor),0) from public.payments where hospital_id=h and invoice_id=i and status='confirmed') into balance from public.invoice_items where hospital_id=h and invoice_id=i;
 if amount is null or amount<1 or amount>balance or method_name is null or method_name not in ('cash','upi','card','bank','insurance') then raise exception 'Invalid amount or method';end if;
 if method_name='cash' then ref:='CASH-'||pay_id::text;else
 ref:=upper(btrim(bank_reference));if ref is null or ref !~ '^[A-Z0-9-]{6,100}$' or ref like 'DEMO-%' then raise exception 'Verified transaction reference required';end if;
 end if;
 insert into public.payments(hospital_id,id,invoice_id,amount_minor,method,provider_reference,status) values(h,pay_id,i,amount,method_name,ref,'confirmed');
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'payments','MANUAL_CONFIRM',pay_id::text);
 return pay_id;
end $$;
revoke all on function kpm_private.issue_invoice(uuid,uuid,text,bigint),kpm_private.confirm_payment(uuid,uuid,bigint,text,text) from public,anon,authenticated;
grant execute on function kpm_private.issue_invoice(uuid,uuid,text,bigint),kpm_private.confirm_payment(uuid,uuid,bigint,text,text) to authenticated;
create function public.kpm_issue_invoice(h uuid,p uuid,description text,amount bigint) returns uuid language sql security invoker set search_path='' as $$ select kpm_private.issue_invoice(h,p,description,amount) $$;
create function public.kpm_confirm_payment(h uuid,i uuid,amount bigint,method_name text,bank_reference text) returns uuid language sql security invoker set search_path='' as $$ select kpm_private.confirm_payment(h,i,amount,method_name,bank_reference) $$;
revoke all on function public.kpm_issue_invoice(uuid,uuid,text,bigint),public.kpm_confirm_payment(uuid,uuid,bigint,text,text) from public,anon,authenticated;
grant execute on function public.kpm_issue_invoice(uuid,uuid,text,bigint),public.kpm_confirm_payment(uuid,uuid,bigint,text,text) to authenticated;
create trigger lab_order_audit after insert on public.lab_orders for each row execute function kpm_private.audit_write();
create trigger pharmacy_batch_audit after insert on public.pharmacy_batches for each row execute function kpm_private.audit_write();
revoke execute on function public.create_demo_invoice(uuid,uuid,text,bigint),public.record_demo_payment(uuid,uuid,bigint,text),public.review_demo_upi(uuid,uuid,boolean),kpm_private.demo_invoice(uuid,uuid,text,bigint),kpm_private.demo_payment(uuid,uuid,bigint,text),kpm_private.review_demo_upi(uuid,uuid,boolean) from public,anon,authenticated;
commit;

  then kpm_private.clinical_ready(split_part(name,'/',1)::uuid) else false end))
with check (bucket_id <> 'kpm-medical-reports' or (
  kpm_private.report_access(name,false) and
  case when split_part(name,'/',1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}
-- Existing transition policies already restrict exact actors, dates and released state.
grant update(status) on public.appointments to authenticated;
grant update(completed) on public.followups to authenticated;
grant update(released) on public.prescriptions,public.reports to authenticated;

create table public.lab_orders (
 hospital_id uuid not null references public.hospitals(id), id uuid default gen_random_uuid(), patient_id uuid not null,
 ordered_by uuid not null references auth.users(id), test_name text not null check(length(btrim(test_name)) between 1 and 150),
 status text not null default 'ordered' check(status in ('ordered','result_entered','verified')),
 specimen_ref text, result_text text, result_by uuid references auth.users(id), verified_by uuid references auth.users(id),
 created_at timestamptz not null default now(), result_at timestamptz, verified_at timestamptz,
 primary key(hospital_id,id),foreign key(hospital_id,patient_id) references public.patients(hospital_id,id)
);
create index lab_orders_patient on public.lab_orders(hospital_id,patient_id);
create index lab_orders_ordered_by on public.lab_orders(ordered_by);
create index lab_orders_result_by on public.lab_orders(result_by);
create index lab_orders_verified_by on public.lab_orders(verified_by);
alter table public.lab_orders enable row level security;
revoke all on public.lab_orders from public,anon,authenticated;
grant select on public.lab_orders to authenticated;
grant insert(hospital_id,patient_id,ordered_by,test_name) on public.lab_orders to authenticated;
create policy lab_read on public.lab_orders for select to authenticated using (kpm_private.clinical_ready(hospital_id) and kpm_private.assigned(hospital_id,patient_id,array['doctor','lab_technician']::public.staff_role[]));
create policy lab_order on public.lab_orders for insert to authenticated with check (kpm_private.clinical_ready(hospital_id) and ordered_by=(select auth.uid()) and status='ordered' and kpm_private.assigned(hospital_id,patient_id,array['doctor']::public.staff_role[]));
create function kpm_private.lab_transition(h uuid,i uuid,action text,specimen text,result text) returns void language plpgsql security definer set search_path='' as $$
declare row_data public.lab_orders%rowtype;
begin
 if not kpm_private.clinical_ready(h) then raise exception 'Clinical release unavailable' using errcode='42501';end if;
 select * into row_data from public.lab_orders where hospital_id=h and id=i for update;
 if not found then raise exception 'Order unavailable';end if;
 if action='result' and row_data.status='ordered' and kpm_private.assigned(h,row_data.patient_id,array['lab_technician']::public.staff_role[]) and length(btrim(specimen)) between 1 and 100 and length(btrim(result)) between 1 and 5000 then
 update public.lab_orders set status='result_entered',specimen_ref=btrim(specimen),result_text=btrim(result),result_by=auth.uid(),result_at=now() where hospital_id=h and id=i;
 elsif action='verify' and row_data.status='result_entered' and kpm_private.assigned(h,row_data.patient_id,array['doctor']::public.staff_role[]) then
 update public.lab_orders set status='verified',verified_by=auth.uid(),verified_at=now() where hospital_id=h and id=i;
 else raise exception 'Order transition not authorized' using errcode='42501';end if;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'lab_orders',upper(action),i::text);
end $$;
revoke all on function kpm_private.lab_transition(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function kpm_private.lab_transition(uuid,uuid,text,text,text) to authenticated;
create function public.kpm_lab_transition(h uuid,i uuid,action text,specimen text,result text) returns void language sql security invoker set search_path='' as $$ select kpm_private.lab_transition(h,i,action,specimen,result) $$;
revoke all on function public.kpm_lab_transition(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.kpm_lab_transition(uuid,uuid,text,text,text) to authenticated;

create table public.pharmacy_batches (
 hospital_id uuid references public.hospitals(id) not null,id uuid default gen_random_uuid(),medicine text not null check(length(btrim(medicine)) between 1 and 150),
 batch_no text not null check(length(btrim(batch_no)) between 1 and 100),expiry_date date not null,quantity integer not null check(quantity between 0 and 1000000),
 received_by uuid not null references auth.users(id),created_at timestamptz not null default now(),
 primary key(hospital_id,id),unique(hospital_id,medicine,batch_no)
);
create index pharmacy_batches_received_by on public.pharmacy_batches(received_by);
create table public.pharmacy_dispensations (
 hospital_id uuid not null,id uuid default gen_random_uuid(),batch_id uuid not null,prescription_id uuid not null,quantity integer not null check(quantity>0),
 dispensed_by uuid not null references auth.users(id),created_at timestamptz not null default now(),
 primary key(hospital_id,id),unique(hospital_id,prescription_id),
 foreign key(hospital_id,batch_id) references public.pharmacy_batches(hospital_id,id),
 foreign key(hospital_id,prescription_id) references public.prescriptions(hospital_id,id)
);
create index pharmacy_dispensations_batch on public.pharmacy_dispensations(hospital_id,batch_id);
create index pharmacy_dispensations_actor on public.pharmacy_dispensations(dispensed_by);
alter table public.pharmacy_batches enable row level security;
alter table public.pharmacy_dispensations enable row level security;
revoke all on public.pharmacy_batches,public.pharmacy_dispensations from public,anon,authenticated;
grant select on public.pharmacy_batches,public.pharmacy_dispensations to authenticated;
grant insert(hospital_id,medicine,batch_no,expiry_date,quantity,received_by) on public.pharmacy_batches to authenticated;
create policy pharmacy_batch_read on public.pharmacy_batches for select to authenticated using (kpm_private.clinical_ready(hospital_id) and kpm_private.has_role(hospital_id,array['hospital_admin','pharmacist']::public.staff_role[]));
create policy pharmacy_batch_insert on public.pharmacy_batches for insert to authenticated with check (kpm_private.clinical_ready(hospital_id) and kpm_private.has_role(hospital_id,array['pharmacist']::public.staff_role[]) and received_by=(select auth.uid()) and quantity>0 and expiry_date>=current_date);
create policy pharmacy_dispensation_read on public.pharmacy_dispensations for select to authenticated using (kpm_private.clinical_ready(hospital_id) and kpm_private.has_role(hospital_id,array['pharmacist']::public.staff_role[]) and exists(select 1 from public.prescriptions p where p.hospital_id=pharmacy_dispensations.hospital_id and p.id=prescription_id and kpm_private.assigned(p.hospital_id,p.patient_id,array['pharmacist']::public.staff_role[])));
create function kpm_private.dispense(h uuid,b uuid,p uuid,q integer) returns uuid language plpgsql security definer set search_path='' as $$
declare rx public.prescriptions%rowtype; batch public.pharmacy_batches%rowtype; rid uuid:=gen_random_uuid();
begin
 if not kpm_private.clinical_ready(h) or not kpm_private.has_role(h,array['pharmacist']::public.staff_role[]) then raise exception 'Not authorized' using errcode='42501';end if;
 select * into rx from public.prescriptions where hospital_id=h and id=p and released for update;
 if not found or not kpm_private.assigned(h,rx.patient_id,array['pharmacist']::public.staff_role[]) then raise exception 'Prescription unavailable';end if;
 select * into batch from public.pharmacy_batches where hospital_id=h and id=b for update;
 if not found or q is null or q<1 or q>batch.quantity or batch.expiry_date<current_date or lower(btrim(batch.medicine))<>lower(btrim(rx.medicine)) then raise exception 'Invalid batch or quantity';end if;
 insert into public.pharmacy_dispensations(hospital_id,id,batch_id,prescription_id,quantity,dispensed_by) values(h,rid,b,p,q,auth.uid());
 update public.pharmacy_batches set quantity=quantity-q where hospital_id=h and id=b;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'pharmacy_dispensations','INSERT',rid::text);
 return rid;
end $$;
revoke all on function kpm_private.dispense(uuid,uuid,uuid,integer) from public,anon,authenticated;
grant execute on function kpm_private.dispense(uuid,uuid,uuid,integer) to authenticated;
create function public.kpm_dispense(h uuid,b uuid,p uuid,q integer) returns uuid language sql security invoker set search_path='' as $$ select kpm_private.dispense(h,b,p,q) $$;
revoke all on function public.kpm_dispense(uuid,uuid,uuid,integer) from public,anon,authenticated;
grant execute on function public.kpm_dispense(uuid,uuid,uuid,integer) to authenticated;
-- Production invoice creation and manual payment reconciliation. No external transfer is made.
create function kpm_private.issue_invoice(h uuid,p uuid,description text,amount bigint) returns uuid language plpgsql security definer set search_path='' as $$
declare i uuid:=gen_random_uuid();
begin
 if not kpm_private.clinical_ready(h) or not kpm_private.has_role(h,array['accountant']::public.staff_role[]) or not exists(select 1 from public.patients where hospital_id=h and id=p) then raise exception 'Not authorized' using errcode='42501';end if;
 if amount is null or amount<1 or amount>100000000 or description is null or length(btrim(description)) not between 1 and 150 then raise exception 'Invalid invoice';end if;
 insert into public.invoices(hospital_id,id,patient_id,invoice_no,status) values(h,i,p,'KPM-'||i::text,'issued');
 insert into public.invoice_items(hospital_id,invoice_id,description,quantity,unit_amount_minor) values(h,i,btrim(description),1,amount);
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'invoices','ISSUE',i::text);
 return i;
end $$;
create function kpm_private.confirm_payment(h uuid,i uuid,amount bigint,method_name text,bank_reference text) returns uuid language plpgsql security definer set search_path='' as $$
declare balance numeric; pay_id uuid:=gen_random_uuid(); ref text;
begin
 if not kpm_private.clinical_ready(h) or not kpm_private.has_role(h,array['accountant']::public.staff_role[]) then raise exception 'Not authorized' using errcode='42501';end if;
 perform 1 from public.invoices where hospital_id=h and id=i and status='issued' and invoice_no not like 'DEMO-%' for update;
 if not found then raise exception 'Invoice unavailable';end if;
 select coalesce(sum(quantity::numeric*unit_amount_minor),0) - (select coalesce(sum(amount_minor),0) from public.payments where hospital_id=h and invoice_id=i and status='confirmed') into balance from public.invoice_items where hospital_id=h and invoice_id=i;
 if amount is null or amount<1 or amount>balance or method_name is null or method_name not in ('cash','upi','card','bank','insurance') then raise exception 'Invalid amount or method';end if;
 if method_name='cash' then ref:='CASH-'||pay_id::text;else
 ref:=upper(btrim(bank_reference));if ref is null or ref !~ '^[A-Z0-9-]{6,100}$' or ref like 'DEMO-%' then raise exception 'Verified transaction reference required';end if;
 end if;
 insert into public.payments(hospital_id,id,invoice_id,amount_minor,method,provider_reference,status) values(h,pay_id,i,amount,method_name,ref,'confirmed');
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'payments','MANUAL_CONFIRM',pay_id::text);
 return pay_id;
end $$;
revoke all on function kpm_private.issue_invoice(uuid,uuid,text,bigint),kpm_private.confirm_payment(uuid,uuid,bigint,text,text) from public,anon,authenticated;
grant execute on function kpm_private.issue_invoice(uuid,uuid,text,bigint),kpm_private.confirm_payment(uuid,uuid,bigint,text,text) to authenticated;
create function public.kpm_issue_invoice(h uuid,p uuid,description text,amount bigint) returns uuid language sql security invoker set search_path='' as $$ select kpm_private.issue_invoice(h,p,description,amount) $$;
create function public.kpm_confirm_payment(h uuid,i uuid,amount bigint,method_name text,bank_reference text) returns uuid language sql security invoker set search_path='' as $$ select kpm_private.confirm_payment(h,i,amount,method_name,bank_reference) $$;
revoke all on function public.kpm_issue_invoice(uuid,uuid,text,bigint),public.kpm_confirm_payment(uuid,uuid,bigint,text,text) from public,anon,authenticated;
grant execute on function public.kpm_issue_invoice(uuid,uuid,text,bigint),public.kpm_confirm_payment(uuid,uuid,bigint,text,text) to authenticated;
create trigger lab_order_audit after insert on public.lab_orders for each row execute function kpm_private.audit_write();
create trigger pharmacy_batch_audit after insert on public.pharmacy_batches for each row execute function kpm_private.audit_write();
revoke execute on function public.create_demo_invoice(uuid,uuid,text,bigint),public.record_demo_payment(uuid,uuid,bigint,text),public.review_demo_upi(uuid,uuid,boolean),kpm_private.demo_invoice(uuid,uuid,text,bigint),kpm_private.demo_payment(uuid,uuid,bigint,text),kpm_private.review_demo_upi(uuid,uuid,boolean) from public,anon,authenticated;
commit;

  then kpm_private.clinical_ready(split_part(name,'/',1)::uuid) else false end));
-- Existing transition policies already restrict exact actors, dates and released state.
grant update(status) on public.appointments to authenticated;
grant update(completed) on public.followups to authenticated;
grant update(released) on public.prescriptions,public.reports to authenticated;

create table public.lab_orders (
 hospital_id uuid not null references public.hospitals(id), id uuid default gen_random_uuid(), patient_id uuid not null,
 ordered_by uuid not null references auth.users(id), test_name text not null check(length(btrim(test_name)) between 1 and 150),
 status text not null default 'ordered' check(status in ('ordered','result_entered','verified')),
 specimen_ref text, result_text text, result_by uuid references auth.users(id), verified_by uuid references auth.users(id),
 created_at timestamptz not null default now(), result_at timestamptz, verified_at timestamptz,
 primary key(hospital_id,id),foreign key(hospital_id,patient_id) references public.patients(hospital_id,id)
);
create index lab_orders_patient on public.lab_orders(hospital_id,patient_id);
create index lab_orders_ordered_by on public.lab_orders(ordered_by);
create index lab_orders_result_by on public.lab_orders(result_by);
create index lab_orders_verified_by on public.lab_orders(verified_by);
alter table public.lab_orders enable row level security;
revoke all on public.lab_orders from public,anon,authenticated;
grant select on public.lab_orders to authenticated;
grant insert(hospital_id,patient_id,ordered_by,test_name) on public.lab_orders to authenticated;
create policy lab_read on public.lab_orders for select to authenticated using (kpm_private.clinical_ready(hospital_id) and kpm_private.assigned(hospital_id,patient_id,array['doctor','lab_technician']::public.staff_role[]));
create policy lab_order on public.lab_orders for insert to authenticated with check (kpm_private.clinical_ready(hospital_id) and ordered_by=(select auth.uid()) and status='ordered' and kpm_private.assigned(hospital_id,patient_id,array['doctor']::public.staff_role[]));
create function kpm_private.lab_transition(h uuid,i uuid,action text,specimen text,result text) returns void language plpgsql security definer set search_path='' as $$
declare row_data public.lab_orders%rowtype;
begin
 if not kpm_private.clinical_ready(h) then raise exception 'Clinical release unavailable' using errcode='42501';end if;
 select * into row_data from public.lab_orders where hospital_id=h and id=i for update;
 if not found then raise exception 'Order unavailable';end if;
 if action='result' and row_data.status='ordered' and kpm_private.assigned(h,row_data.patient_id,array['lab_technician']::public.staff_role[]) and length(btrim(specimen)) between 1 and 100 and length(btrim(result)) between 1 and 5000 then
 update public.lab_orders set status='result_entered',specimen_ref=btrim(specimen),result_text=btrim(result),result_by=auth.uid(),result_at=now() where hospital_id=h and id=i;
 elsif action='verify' and row_data.status='result_entered' and kpm_private.assigned(h,row_data.patient_id,array['doctor']::public.staff_role[]) then
 update public.lab_orders set status='verified',verified_by=auth.uid(),verified_at=now() where hospital_id=h and id=i;
 else raise exception 'Order transition not authorized' using errcode='42501';end if;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'lab_orders',upper(action),i::text);
end $$;
revoke all on function kpm_private.lab_transition(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function kpm_private.lab_transition(uuid,uuid,text,text,text) to authenticated;
create function public.kpm_lab_transition(h uuid,i uuid,action text,specimen text,result text) returns void language sql security invoker set search_path='' as $$ select kpm_private.lab_transition(h,i,action,specimen,result) $$;
revoke all on function public.kpm_lab_transition(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.kpm_lab_transition(uuid,uuid,text,text,text) to authenticated;

create table public.pharmacy_batches (
 hospital_id uuid references public.hospitals(id) not null,id uuid default gen_random_uuid(),medicine text not null check(length(btrim(medicine)) between 1 and 150),
 batch_no text not null check(length(btrim(batch_no)) between 1 and 100),expiry_date date not null,quantity integer not null check(quantity between 0 and 1000000),
 received_by uuid not null references auth.users(id),created_at timestamptz not null default now(),
 primary key(hospital_id,id),unique(hospital_id,medicine,batch_no)
);
create index pharmacy_batches_received_by on public.pharmacy_batches(received_by);
create table public.pharmacy_dispensations (
 hospital_id uuid not null,id uuid default gen_random_uuid(),batch_id uuid not null,prescription_id uuid not null,quantity integer not null check(quantity>0),
 dispensed_by uuid not null references auth.users(id),created_at timestamptz not null default now(),
 primary key(hospital_id,id),unique(hospital_id,prescription_id),
 foreign key(hospital_id,batch_id) references public.pharmacy_batches(hospital_id,id),
 foreign key(hospital_id,prescription_id) references public.prescriptions(hospital_id,id)
);
create index pharmacy_dispensations_batch on public.pharmacy_dispensations(hospital_id,batch_id);
create index pharmacy_dispensations_actor on public.pharmacy_dispensations(dispensed_by);
alter table public.pharmacy_batches enable row level security;
alter table public.pharmacy_dispensations enable row level security;
revoke all on public.pharmacy_batches,public.pharmacy_dispensations from public,anon,authenticated;
grant select on public.pharmacy_batches,public.pharmacy_dispensations to authenticated;
grant insert(hospital_id,medicine,batch_no,expiry_date,quantity,received_by) on public.pharmacy_batches to authenticated;
create policy pharmacy_batch_read on public.pharmacy_batches for select to authenticated using (kpm_private.clinical_ready(hospital_id) and kpm_private.has_role(hospital_id,array['hospital_admin','pharmacist']::public.staff_role[]));
create policy pharmacy_batch_insert on public.pharmacy_batches for insert to authenticated with check (kpm_private.clinical_ready(hospital_id) and kpm_private.has_role(hospital_id,array['pharmacist']::public.staff_role[]) and received_by=(select auth.uid()) and quantity>0 and expiry_date>=current_date);
create policy pharmacy_dispensation_read on public.pharmacy_dispensations for select to authenticated using (kpm_private.clinical_ready(hospital_id) and kpm_private.has_role(hospital_id,array['pharmacist']::public.staff_role[]) and exists(select 1 from public.prescriptions p where p.hospital_id=pharmacy_dispensations.hospital_id and p.id=prescription_id and kpm_private.assigned(p.hospital_id,p.patient_id,array['pharmacist']::public.staff_role[])));
create function kpm_private.dispense(h uuid,b uuid,p uuid,q integer) returns uuid language plpgsql security definer set search_path='' as $$
declare rx public.prescriptions%rowtype; batch public.pharmacy_batches%rowtype; rid uuid:=gen_random_uuid();
begin
 if not kpm_private.clinical_ready(h) or not kpm_private.has_role(h,array['pharmacist']::public.staff_role[]) then raise exception 'Not authorized' using errcode='42501';end if;
 select * into rx from public.prescriptions where hospital_id=h and id=p and released for update;
 if not found or not kpm_private.assigned(h,rx.patient_id,array['pharmacist']::public.staff_role[]) then raise exception 'Prescription unavailable';end if;
 select * into batch from public.pharmacy_batches where hospital_id=h and id=b for update;
 if not found or q is null or q<1 or q>batch.quantity or batch.expiry_date<current_date or lower(btrim(batch.medicine))<>lower(btrim(rx.medicine)) then raise exception 'Invalid batch or quantity';end if;
 insert into public.pharmacy_dispensations(hospital_id,id,batch_id,prescription_id,quantity,dispensed_by) values(h,rid,b,p,q,auth.uid());
 update public.pharmacy_batches set quantity=quantity-q where hospital_id=h and id=b;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'pharmacy_dispensations','INSERT',rid::text);
 return rid;
end $$;
revoke all on function kpm_private.dispense(uuid,uuid,uuid,integer) from public,anon,authenticated;
grant execute on function kpm_private.dispense(uuid,uuid,uuid,integer) to authenticated;
create function public.kpm_dispense(h uuid,b uuid,p uuid,q integer) returns uuid language sql security invoker set search_path='' as $$ select kpm_private.dispense(h,b,p,q) $$;
revoke all on function public.kpm_dispense(uuid,uuid,uuid,integer) from public,anon,authenticated;
grant execute on function public.kpm_dispense(uuid,uuid,uuid,integer) to authenticated;
-- Production invoice creation and manual payment reconciliation. No external transfer is made.
create function kpm_private.issue_invoice(h uuid,p uuid,description text,amount bigint) returns uuid language plpgsql security definer set search_path='' as $$
declare i uuid:=gen_random_uuid();
begin
 if not kpm_private.clinical_ready(h) or not kpm_private.has_role(h,array['accountant']::public.staff_role[]) or not exists(select 1 from public.patients where hospital_id=h and id=p) then raise exception 'Not authorized' using errcode='42501';end if;
 if amount is null or amount<1 or amount>100000000 or description is null or length(btrim(description)) not between 1 and 150 then raise exception 'Invalid invoice';end if;
 insert into public.invoices(hospital_id,id,patient_id,invoice_no,status) values(h,i,p,'KPM-'||i::text,'issued');
 insert into public.invoice_items(hospital_id,invoice_id,description,quantity,unit_amount_minor) values(h,i,btrim(description),1,amount);
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'invoices','ISSUE',i::text);
 return i;
end $$;
create function kpm_private.confirm_payment(h uuid,i uuid,amount bigint,method_name text,bank_reference text) returns uuid language plpgsql security definer set search_path='' as $$
declare balance numeric; pay_id uuid:=gen_random_uuid(); ref text;
begin
 if not kpm_private.clinical_ready(h) or not kpm_private.has_role(h,array['accountant']::public.staff_role[]) then raise exception 'Not authorized' using errcode='42501';end if;
 perform 1 from public.invoices where hospital_id=h and id=i and status='issued' and invoice_no not like 'DEMO-%' for update;
 if not found then raise exception 'Invoice unavailable';end if;
 select coalesce(sum(quantity::numeric*unit_amount_minor),0) - (select coalesce(sum(amount_minor),0) from public.payments where hospital_id=h and invoice_id=i and status='confirmed') into balance from public.invoice_items where hospital_id=h and invoice_id=i;
 if amount is null or amount<1 or amount>balance or method_name is null or method_name not in ('cash','upi','card','bank','insurance') then raise exception 'Invalid amount or method';end if;
 if method_name='cash' then ref:='CASH-'||pay_id::text;else
 ref:=upper(btrim(bank_reference));if ref is null or ref !~ '^[A-Z0-9-]{6,100}$' or ref like 'DEMO-%' then raise exception 'Verified transaction reference required';end if;
 end if;
 insert into public.payments(hospital_id,id,invoice_id,amount_minor,method,provider_reference,status) values(h,pay_id,i,amount,method_name,ref,'confirmed');
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'payments','MANUAL_CONFIRM',pay_id::text);
 return pay_id;
end $$;
revoke all on function kpm_private.issue_invoice(uuid,uuid,text,bigint),kpm_private.confirm_payment(uuid,uuid,bigint,text,text) from public,anon,authenticated;
grant execute on function kpm_private.issue_invoice(uuid,uuid,text,bigint),kpm_private.confirm_payment(uuid,uuid,bigint,text,text) to authenticated;
create function public.kpm_issue_invoice(h uuid,p uuid,description text,amount bigint) returns uuid language sql security invoker set search_path='' as $$ select kpm_private.issue_invoice(h,p,description,amount) $$;
create function public.kpm_confirm_payment(h uuid,i uuid,amount bigint,method_name text,bank_reference text) returns uuid language sql security invoker set search_path='' as $$ select kpm_private.confirm_payment(h,i,amount,method_name,bank_reference) $$;
revoke all on function public.kpm_issue_invoice(uuid,uuid,text,bigint),public.kpm_confirm_payment(uuid,uuid,bigint,text,text) from public,anon,authenticated;
grant execute on function public.kpm_issue_invoice(uuid,uuid,text,bigint),public.kpm_confirm_payment(uuid,uuid,bigint,text,text) to authenticated;
create trigger lab_order_audit after insert on public.lab_orders for each row execute function kpm_private.audit_write();
create trigger pharmacy_batch_audit after insert on public.pharmacy_batches for each row execute function kpm_private.audit_write();
revoke execute on function public.create_demo_invoice(uuid,uuid,text,bigint),public.record_demo_payment(uuid,uuid,bigint,text),public.review_demo_upi(uuid,uuid,boolean),kpm_private.demo_invoice(uuid,uuid,text,bigint),kpm_private.demo_payment(uuid,uuid,bigint,text),kpm_private.review_demo_upi(uuid,uuid,boolean) from public,anon,authenticated;
commit;
