-- A prescriber release is the explicit Pharmacy handoff. Scope access to the
-- released prescription, its basic patient identity and resulting pharmacy bill,
-- rather than creating a general care-team assignment for multi-role employees.
create table kpm_private.pharmacy_prescription_routes(
 hospital_id uuid not null,
 prescription_id uuid not null,
 patient_id uuid not null,
 routed_by uuid not null references auth.users(id),
 routed_at timestamptz not null default now(),
 primary key(hospital_id,prescription_id),
 foreign key(hospital_id,prescription_id) references public.prescriptions(hospital_id,id),
 foreign key(hospital_id,patient_id) references public.patients(hospital_id,id)
);
create index pharmacy_route_patient_idx on kpm_private.pharmacy_prescription_routes(hospital_id,patient_id);
alter table kpm_private.pharmacy_prescription_routes enable row level security;
revoke all on kpm_private.pharmacy_prescription_routes from public,anon,authenticated;

-- Existing released, undispensed orders have already been expressly released by their prescriber.
insert into kpm_private.pharmacy_prescription_routes(hospital_id,prescription_id,patient_id,routed_by)
select r.hospital_id,r.id,r.patient_id,r.prescriber_id from public.prescriptions r where r.released and r.cancelled_at is null
and not exists(select 1 from public.pharmacy_dispensations d where d.hospital_id=r.hospital_id and d.prescription_id=r.id);

create function kpm_private.route_released_prescription() returns trigger language plpgsql security definer set search_path='' as $f$
begin
 if new.released and new.cancelled_at is null and (tg_op='INSERT' or not old.released) then
  insert into kpm_private.pharmacy_prescription_routes(hospital_id,prescription_id,patient_id,routed_by)
  values(new.hospital_id,new.id,new.patient_id,coalesce(auth.uid(),new.prescriber_id)) on conflict(hospital_id,prescription_id) do nothing;
  if found then insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(new.hospital_id,coalesce(auth.uid(),new.prescriber_id),'prescriptions','ROUTE_TO_PHARMACY',new.id::text);end if;
 end if;
 return new;
end;$f$;
revoke all on function kpm_private.route_released_prescription() from public,anon,authenticated;
create trigger route_released_prescription after insert or update of released on public.prescriptions for each row execute function kpm_private.route_released_prescription();

create function kpm_private.pharmacy_patient_route_access(h uuid,p uuid) returns boolean
language sql stable security definer set search_path='' as $f$
select kpm_private.clinical_ready(h) and kpm_private.custom_module_allowed(h,'pharmacy') and kpm_private.has_role(h,array['pharmacist']::public.staff_role[])
 and exists(select 1 from kpm_private.pharmacy_prescription_routes q join public.prescriptions r on r.hospital_id=q.hospital_id and r.id=q.prescription_id and r.patient_id=q.patient_id and r.released and r.cancelled_at is null where q.hospital_id=h and q.patient_id=p)
$f$;
create function kpm_private.pharmacy_prescription_allowed(h uuid,rid uuid,p uuid) returns boolean
language sql stable security definer set search_path='' as $f$
select kpm_private.clinical_ready(h) and kpm_private.custom_module_allowed(h,'pharmacy') and kpm_private.has_role(h,array['pharmacist']::public.staff_role[])
 and exists(select 1 from public.prescriptions r where r.hospital_id=h and r.id=rid and r.patient_id=p and r.released and r.cancelled_at is null)
 and (kpm_private.assigned(h,p,array['pharmacist']::public.staff_role[]) or exists(select 1 from kpm_private.pharmacy_prescription_routes q where q.hospital_id=h and q.prescription_id=rid and q.patient_id=p))
$f$;
create function kpm_private.pharmacy_invoice_allowed(h uuid,i uuid,p uuid) returns boolean
language sql stable security definer set search_path='' as $f$
select kpm_private.clinical_ready(h) and kpm_private.custom_module_allowed(h,'pharmacy') and kpm_private.has_role(h,array['pharmacist']::public.staff_role[])
 and exists(select 1 from public.invoices v where v.hospital_id=h and v.id=i and v.patient_id=p)
 and (kpm_private.assigned(h,p,array['pharmacist']::public.staff_role[]) or exists(select 1 from public.pharmacy_dispensations d join kpm_private.pharmacy_prescription_routes q on q.hospital_id=d.hospital_id and q.prescription_id=d.prescription_id and q.patient_id=p where d.hospital_id=h and d.invoice_id=i))
$f$;
revoke all on function kpm_private.pharmacy_patient_route_access(uuid,uuid),kpm_private.pharmacy_prescription_allowed(uuid,uuid,uuid),kpm_private.pharmacy_invoice_allowed(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function kpm_private.pharmacy_patient_route_access(uuid,uuid),kpm_private.pharmacy_prescription_allowed(uuid,uuid,uuid),kpm_private.pharmacy_invoice_allowed(uuid,uuid,uuid) to authenticated;

create policy pharmacy_routed_patient on public.patients for select to authenticated using(kpm_private.pharmacy_patient_route_access(hospital_id,id));
create policy pharmacy_routed_prescription on public.prescriptions for select to authenticated using(kpm_private.pharmacy_prescription_allowed(hospital_id,id,patient_id));
create policy pharmacy_routed_dispensation on public.pharmacy_dispensations for select to authenticated using(exists(select 1 from public.prescriptions r where r.hospital_id=pharmacy_dispensations.hospital_id and r.id=pharmacy_dispensations.prescription_id and kpm_private.pharmacy_prescription_allowed(r.hospital_id,r.id,r.patient_id)));

-- Existing scoped definer transaction rules remain, except the explicit
-- prescription or invoice route is now an additional pharmacy-only permission.
do $guard$
declare d text;old text;replacement text;f text;
begin
 for f in select unnest(array['kpm_private.pharmacy_bill(uuid,uuid,jsonb)','kpm_private.dispense(uuid,uuid,uuid,integer)']) loop
  d:=pg_get_functiondef(f::regprocedure);
  old:='kpm_private.assigned(h,rx.patient_id,array[''pharmacist'']::public.staff_role[])';
  replacement:='kpm_private.pharmacy_prescription_allowed(h,rx.id,rx.patient_id)';
  if strpos(d,old)=0 then raise exception 'Prescription route guard unavailable %',f;end if;
  execute replace(d,old,replacement);
 end loop;
 for f in select unnest(array['kpm_private.pharmacy_payment(uuid,uuid,bigint,text,text)','kpm_private.hospital_upi_action(uuid,text,jsonb)','kpm_private.paid_invoice_copy(uuid,uuid,text)']) loop
  d:=pg_get_functiondef(f::regprocedure);
  old:='kpm_private.assigned(h,patient,array[''pharmacist'']::public.staff_role[])';
  replacement:=case when f like '%hospital_upi_action%' then 'kpm_private.pharmacy_invoice_allowed(h,invoice_key,patient)' else 'kpm_private.pharmacy_invoice_allowed(h,i,patient)' end;
  if strpos(d,old)=0 then raise exception 'Invoice route guard unavailable %',f;end if;
  execute replace(d,old,replacement);
 end loop;
 d:=pg_get_functiondef('kpm_private.billing_counter_action(uuid,text,jsonb)'::regprocedure);
 old:='kpm_private.assigned(h,p.id,array[''pharmacist'']::public.staff_role[])';if strpos(d,old)=0 then raise exception 'Billing counter list route guard unavailable';end if;
 d:=replace(d,old,'kpm_private.pharmacy_invoice_allowed(h,i.id,p.id)');
 old:='kpm_private.assigned(h,patient,array[''pharmacist'']::public.staff_role[])';if strpos(d,old)=0 then raise exception 'Billing counter state route guard unavailable';end if;
 execute replace(d,old,'kpm_private.pharmacy_invoice_allowed(h,invoice_key,patient)');
 d:=pg_get_functiondef('kpm_private.pharmacy_inventory_action(uuid,text,jsonb)'::regprocedure);
 old:='kpm_private.assigned(h,m.patient_id,array[''pharmacist'']::public.staff_role[])';if strpos(d,old)=0 then raise exception 'Stock ledger route guard unavailable';end if;
 d:=replace(d,old,'(kpm_private.assigned(h,m.patient_id,array[''pharmacist'']::public.staff_role[]) or kpm_private.pharmacy_invoice_allowed(h,m.invoice_id,m.patient_id))');
 old:='kpm_private.assigned(h,i.patient_id,array[''pharmacist'']::public.staff_role[])';if strpos(d,old)=0 then raise exception 'Pharmacy history route guard unavailable';end if;
 execute replace(d,old,'kpm_private.pharmacy_invoice_allowed(h,i.id,i.patient_id)');
end;$guard$;
