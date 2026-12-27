-- Additive clinical workspace refinements. Existing records and hospital release status stay unchanged.
alter table public.patients add column email text;
alter table public.patients add constraint patient_email_format check(email is null or (email=btrim(email) and length(email)<=254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'));
create function kpm_private.update_patient_contact(h uuid,p uuid,phone_value text,email_value text) returns void
language plpgsql security definer set search_path='' as $f$
declare ph text:=nullif(btrim(phone_value),'');em text:=nullif(btrim(email_value),'');
begin
 if not kpm_private.clinical_ready(h) or not kpm_private.has_role(h,array['hospital_admin','receptionist']::public.staff_role[]) then raise exception 'Authorized hospital registration staff required' using errcode='42501';end if;
 if ph is not null and length(ph)>64 then raise exception 'Phone number too long';end if;
 update public.patients set phone=ph,email=em where hospital_id=h and id=p;
 if not found then raise exception 'Patient unavailable' using errcode='42501';end if;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'patients','CONTACT_UPDATE',p::text);
end;$f$;
revoke all on function kpm_private.update_patient_contact(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function kpm_private.update_patient_contact(uuid,uuid,text,text) to authenticated;
create function public.kpm_update_patient_contact(h uuid,p uuid,phone_value text,email_value text) returns void language sql security invoker set search_path='' as $f$ select kpm_private.update_patient_contact(h,p,phone_value,email_value) $f$;
revoke all on function public.kpm_update_patient_contact(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.kpm_update_patient_contact(uuid,uuid,text,text) to authenticated;
create function kpm_private.book_appointment_contact(h uuid,p uuid,d uuid,at_time timestamptz,reason_value text,phone_value text,email_value text) returns uuid
language plpgsql security definer set search_path='' as $f$
declare result uuid;
begin
 if not kpm_private.clinical_ready(h) or not kpm_private.can_schedule(h,p,d) then raise exception 'Authorized scheduler and assigned doctor required' using errcode='42501';end if;
 if at_time is null then raise exception 'Choose visit date and time';end if;
 perform 1 from public.hospitals where id=h for update;
 if exists(select 1 from public.appointments where hospital_id=h and scheduled_at=at_time and status='scheduled' and (doctor_id=d or patient_id=p)) then raise exception 'This appointment time is already booked';end if;
 perform kpm_private.update_patient_contact(h,p,phone_value,email_value);
 insert into public.appointments(hospital_id,patient_id,doctor_id,scheduled_at,status,reason) values(h,p,d,at_time,'scheduled',nullif(btrim(reason_value),'')) returning id into result;
 return result;
end;$f$;
revoke all on function kpm_private.book_appointment_contact(uuid,uuid,uuid,timestamptz,text,text,text) from public,anon,authenticated;
grant execute on function kpm_private.book_appointment_contact(uuid,uuid,uuid,timestamptz,text,text,text) to authenticated;
create function public.kpm_book_appointment_contact(h uuid,p uuid,d uuid,at_time timestamptz,reason_value text,phone_value text,email_value text) returns uuid language sql security invoker set search_path='' as $f$ select kpm_private.book_appointment_contact(h,p,d,at_time,reason_value,phone_value,email_value) $f$;
revoke all on function public.kpm_book_appointment_contact(uuid,uuid,uuid,timestamptz,text,text,text) from public,anon,authenticated;
grant execute on function public.kpm_book_appointment_contact(uuid,uuid,uuid,timestamptz,text,text,text) to authenticated;

-- Structured clinician-entered documentation and laboratory result metadata.
alter table public.encounters add column chief_complaint text check(length(chief_complaint)<=2000),
 add column examination text check(length(examination)<=5000),
 add column assessment text check(length(assessment)<=5000),
 add column care_plan text check(length(care_plan)<=5000);
alter table public.lab_orders add column test_category text check(length(test_category)<=80),
 add column performed_test_name text check(length(performed_test_name)<=150),
 add column performed_test_category text check(length(performed_test_category)<=80),
 add column specimen_type text check(length(specimen_type)<=100),
 add column result_unit text check(length(result_unit)<=100),
 add column reference_range text check(length(reference_range)<=500),
 add column result_remarks text check(length(result_remarks)<=2000);
grant insert(test_category) on public.lab_orders to authenticated;

create function kpm_private.lab_result_details(h uuid,i uuid,specimen text,result text,performed_name text,performed_category text,specimen_kind text,unit_value text,range_value text,remarks text) returns void
language plpgsql security definer set search_path='' as $f$
declare row_data public.lab_orders%rowtype;
begin
 if not kpm_private.clinical_ready(h) then raise exception 'Clinical release unavailable' using errcode='42501';end if;
 select * into row_data from public.lab_orders where hospital_id=h and id=i for update;
 if not found or row_data.status<>'ordered' or not kpm_private.assigned(h,row_data.patient_id,array['lab_technician']::public.staff_role[])
  or not coalesce(length(btrim(specimen)) between 1 and 100,false) or not coalesce(length(btrim(result)) between 1 and 5000,false)
  or not coalesce(length(btrim(performed_name)) between 1 and 150,false) or not coalesce(length(btrim(performed_category)) between 1 and 80,false)
 then raise exception 'Authorized test order, specimen, performed test and recorded result required' using errcode='42501';end if;
 update public.lab_orders set status='result_entered',specimen_ref=btrim(specimen),result_text=btrim(result),
  performed_test_name=btrim(performed_name),performed_test_category=btrim(performed_category),specimen_type=nullif(btrim(specimen_kind),''),
  result_unit=nullif(btrim(unit_value),''),reference_range=nullif(btrim(range_value),''),result_remarks=nullif(btrim(remarks),''),
  result_by=auth.uid(),result_at=now() where hospital_id=h and id=i;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'lab_orders','RESULT',i::text);
end;$f$;
revoke all on function kpm_private.lab_result_details(uuid,uuid,text,text,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function kpm_private.lab_result_details(uuid,uuid,text,text,text,text,text,text,text,text) to authenticated;
create function public.kpm_lab_result_details(h uuid,i uuid,specimen text,result text,performed_name text,performed_category text,specimen_kind text,unit_value text,range_value text,remarks text) returns void language sql security invoker set search_path='' as $f$ select kpm_private.lab_result_details(h,i,specimen,result,performed_name,performed_category,specimen_kind,unit_value,range_value,remarks) $f$;
revoke all on function public.kpm_lab_result_details(uuid,uuid,text,text,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.kpm_lab_result_details(uuid,uuid,text,text,text,text,text,text,text,text) to authenticated;

-- Hospital-specific catalog; only the hospital administrator can save reusable items.
create table kpm_private.hospital_lab_catalog (
 hospital_id uuid not null references public.hospitals(id),
 id uuid not null default gen_random_uuid(), category text not null check(length(btrim(category)) between 1 and 80),
 test_name text not null check(length(btrim(test_name)) between 1 and 150),
 active boolean not null default true, created_by uuid not null,created_at timestamptz not null default now(),
 primary key(hospital_id,id)
);
create unique index hospital_lab_catalog_unique on kpm_private.hospital_lab_catalog(hospital_id,lower(category),lower(test_name));
alter table kpm_private.hospital_lab_catalog enable row level security;
revoke all on kpm_private.hospital_lab_catalog from public,anon,authenticated;
create function kpm_private.lab_catalog_action(h uuid,op text,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare editor boolean;category_value text;test_value text;item uuid;
begin
 if not kpm_private.clinical_ready(h) or not kpm_private.has_role(h,array['hospital_admin','doctor','lab_technician']::public.staff_role[]) then raise exception 'Authorized hospital lab catalog access required' using errcode='42501';end if;
 editor:=kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]);
 if op='list' then return coalesce((select jsonb_agg(jsonb_build_object('id',id,'category',category,'test_name',test_name,'active',active) order by category,test_name) from kpm_private.hospital_lab_catalog where hospital_id=h and (active or editor)),'[]'::jsonb);end if;
 if not editor then raise exception 'Only the Hospital Admin can change catalog categories or tests' using errcode='42501';end if;
 if op='add' then
  category_value:=btrim(coalesce(payload->>'category',''));test_value:=btrim(coalesce(payload->>'test_name',''));
  if length(category_value) not between 1 and 80 or length(test_value) not between 1 and 150 then raise exception 'Enter a lab category and test name';end if;
  insert into kpm_private.hospital_lab_catalog(hospital_id,category,test_name,created_by) values(h,category_value,test_value,auth.uid()) returning id into item;
 elsif op='set_active' then
  item:=(payload->>'id')::uuid;
  update kpm_private.hospital_lab_catalog set active=(payload->>'active')::boolean where hospital_id=h and id=item;
  if not found then raise exception 'Catalog item unavailable' using errcode='42501';end if;
 else raise exception 'Catalog action unavailable';end if;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'lab_catalog',upper(op),item::text);
 return jsonb_build_object('ok',true);
end;$f$;
revoke all on function kpm_private.lab_catalog_action(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function kpm_private.lab_catalog_action(uuid,text,jsonb) to authenticated;
create function public.kpm_lab_catalog(h uuid,op text,payload jsonb) returns jsonb language sql security invoker set search_path='' as $f$ select kpm_private.lab_catalog_action(h,op,payload) $f$;
revoke all on function public.kpm_lab_catalog(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.kpm_lab_catalog(uuid,text,jsonb) to authenticated;

-- Unified, patient- and hospital-bound reports; linked reports cannot cross a patient or hospital.
alter table public.encounters add constraint encounter_patient_scope unique(hospital_id,patient_id,id);
alter table public.lab_orders add constraint lab_order_patient_scope unique(hospital_id,patient_id,id);
alter table public.reports add column encounter_id uuid,add column lab_order_id uuid,
 add column report_category text not null default 'general' check(report_category in ('general','consultation','laboratory','radiology','discharge','referral','other')),
 add column report_date date;
alter table public.reports add constraint report_visit_fk foreign key(hospital_id,patient_id,encounter_id) references public.encounters(hospital_id,patient_id,id),
 add constraint report_lab_fk foreign key(hospital_id,patient_id,lab_order_id) references public.lab_orders(hospital_id,patient_id,id),
 add constraint report_category_link check((report_category='consultation' and encounter_id is not null and lab_order_id is null)
  or (report_category='laboratory' and lab_order_id is not null and encounter_id is null)
  or (report_category not in ('consultation','laboratory') and encounter_id is null and lab_order_id is null));
create policy report_linked_insert on public.reports as restrictive for insert to authenticated with check(
 (encounter_id is null or (kpm_private.assigned(hospital_id,patient_id,array['doctor']::public.staff_role[]) and exists(select 1 from public.encounters e where e.hospital_id=reports.hospital_id and e.patient_id=reports.patient_id and e.id=reports.encounter_id and e.clinician_id=auth.uid())))
 and (lab_order_id is null or exists(select 1 from public.lab_orders l where l.hospital_id=reports.hospital_id and l.patient_id=reports.patient_id and l.id=reports.lab_order_id and l.status in('result_entered','verified'))));
create policy consultation_report_private on public.reports as restrictive for select to authenticated using(
 encounter_id is null or kpm_private.assigned(hospital_id,patient_id,array['doctor','nurse']::public.staff_role[]) or (released and kpm_private.is_patient(hospital_id,patient_id)));
create policy lab_report_verified_release on public.reports as restrictive for update to authenticated using(true) with check(
 lab_order_id is null or not released or exists(select 1 from public.lab_orders l where l.hospital_id=reports.hospital_id and l.patient_id=reports.patient_id and l.id=reports.lab_order_id and l.status='verified'));
-- Match Storage read policy to metadata restrictions; no public links.
create or replace function kpm_private.report_access(path text, writing boolean) returns boolean
language sql stable security definer set search_path='' as $f$
 select exists(select 1 from public.reports r where r.object_path=path and
 (not writing or (not r.released and r.uploaded_by=auth.uid())) and
 (case when r.encounter_id is not null then
  kpm_private.assigned(r.hospital_id,r.patient_id,array['doctor']::public.staff_role[])
  or (not writing and (kpm_private.assigned(r.hospital_id,r.patient_id,array['nurse']::public.staff_role[]) or (r.released and kpm_private.is_patient(r.hospital_id,r.patient_id))))
 else
  kpm_private.assigned(r.hospital_id,r.patient_id,array['doctor','lab_technician']::public.staff_role[])
  or (not writing and (kpm_private.assigned(r.hospital_id,r.patient_id,array['nurse']::public.staff_role[]) or (r.released and kpm_private.is_patient(r.hospital_id,r.patient_id))))
 end));
$f$;

-- Doctors alone can edit their own unreleased prescription. Released records are immutable.
alter table public.prescriptions add column quantity_prescribed integer check(quantity_prescribed between 1 and 1000000);
create policy prescription_draft_doctors_only on public.prescriptions as restrictive for select to authenticated using(
 released or kpm_private.assigned(hospital_id,patient_id,array['doctor']::public.staff_role[]));
create function kpm_private.edit_prescription_draft(h uuid,i uuid,medicine_value text,instructions_value text,start_value date,end_value date,quantity_value integer) returns void
language plpgsql security definer set search_path='' as $f$
declare r public.prescriptions%rowtype;
begin
 if not kpm_private.clinical_ready(h) then raise exception 'Clinical access unavailable' using errcode='42501';end if;
 select * into r from public.prescriptions where hospital_id=h and id=i for update;
 if not found or r.released or r.prescriber_id<>auth.uid() or not kpm_private.assigned(h,r.patient_id,array['doctor']::public.staff_role[]) then raise exception 'Only the original doctor can edit an unreleased prescription' using errcode='42501';end if;
 if not coalesce(length(btrim(medicine_value)) between 1 and 150,false) or not coalesce(length(btrim(instructions_value)) between 1 and 5000,false) or quantity_value is null or quantity_value not between 1 and 1000000 or (start_value is not null and end_value is not null and end_value<start_value) then raise exception 'Complete medicine and instructions; check dates';end if;
 update public.prescriptions set medicine=btrim(medicine_value),instructions=btrim(instructions_value),starts_on=start_value,ends_on=end_value,quantity_prescribed=quantity_value where hospital_id=h and id=i;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'prescriptions','EDIT_DRAFT',i::text);
end;$f$;
revoke all on function kpm_private.edit_prescription_draft(uuid,uuid,text,text,date,date,integer) from public,anon,authenticated;
grant execute on function kpm_private.edit_prescription_draft(uuid,uuid,text,text,date,date,integer) to authenticated;
create function public.kpm_edit_prescription_draft(h uuid,i uuid,medicine_value text,instructions_value text,start_value date,end_value date,quantity_value integer) returns void language sql security invoker set search_path='' as $f$ select kpm_private.edit_prescription_draft(h,i,medicine_value,instructions_value,start_value,end_value,quantity_value) $f$;
revoke all on function public.kpm_edit_prescription_draft(uuid,uuid,text,text,date,date,integer) from public,anon,authenticated;
grant execute on function public.kpm_edit_prescription_draft(uuid,uuid,text,text,date,date,integer) to authenticated;

-- Service-specific billing classification; historical unclassified invoices remain General.
alter table public.invoices add column service_category text not null default 'general' check(service_category in ('general','consultation','laboratory','medical_reports','pharmacy','other'));
create index invoices_service_hospital on public.invoices(hospital_id,service_category);
-- Pharmacy inventory, receipts, monetary and patient-linked audit ledger, atomic sale and dispensing.
alter table public.pharmacy_batches add column item_category text not null default 'Medicine' check(length(btrim(item_category)) between 1 and 80),
 add column unit_label text not null default 'unit' check(length(btrim(unit_label)) between 1 and 40),
 add column unit_cost_minor bigint check(unit_cost_minor between 0 and 100000000),
 add column unit_sale_minor bigint check(unit_sale_minor between 0 and 100000000),
 add column reorder_level integer not null default 0 check(reorder_level between 0 and 1000000);
alter table public.pharmacy_dispensations add column invoice_id uuid,
 add constraint pharmacy_sale_invoice_fk foreign key(hospital_id,invoice_id) references public.invoices(hospital_id,id);
create table kpm_private.pharmacy_stock_movements(
 hospital_id uuid not null references public.hospitals(id),id uuid default gen_random_uuid(),
 batch_id uuid not null, event_type text not null check(event_type in ('OPENING','RECEIPT','DISPENSE','PRICE_UPDATE')),
 quantity_delta integer not null, before_qty integer not null, after_qty integer not null,
 unit_cost_minor bigint, unit_sale_minor bigint, patient_id uuid, invoice_id uuid,
 actor_id uuid, event_at timestamptz not null default now(), details text,
 primary key(hospital_id,id),
 foreign key(hospital_id,batch_id) references public.pharmacy_batches(hospital_id,id),
 foreign key(hospital_id,patient_id) references public.patients(hospital_id,id),
 foreign key(hospital_id,invoice_id) references public.invoices(hospital_id,id),
 check(after_qty=before_qty+quantity_delta and after_qty>=0 and before_qty>=0)
);
create index pharmacy_movement_hospital on kpm_private.pharmacy_stock_movements(hospital_id,event_at desc);
alter table kpm_private.pharmacy_stock_movements enable row level security;
revoke all on kpm_private.pharmacy_stock_movements from public,anon,authenticated;
-- An opening balance is explicitly a snapshot, not a reconstructed historical receipt.
insert into kpm_private.pharmacy_stock_movements(hospital_id,batch_id,event_type,quantity_delta,before_qty,after_qty,unit_cost_minor,unit_sale_minor,actor_id,details)
select hospital_id,id,'OPENING',quantity,0,quantity,unit_cost_minor,unit_sale_minor,null,'Opening stock when detailed ledger was enabled' from public.pharmacy_batches;
create table kpm_private.pharmacy_orchestrated_requests(hospital_id uuid not null references public.hospitals(id),request_id uuid not null,actor_id uuid not null,kind text not null,result_id uuid,primary key(hospital_id,request_id));
alter table kpm_private.pharmacy_orchestrated_requests enable row level security;
revoke all on kpm_private.pharmacy_orchestrated_requests from public,anon,authenticated;
create function kpm_private.pharmacy_inventory_action(h uuid,op text,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare actor uuid:=auth.uid();manager boolean;admin boolean;row jsonb;batch public.pharmacy_batches%rowtype;rid uuid;name text;batch_name text;category_value text;unit_value text;expiry date;qty integer;cost bigint;sale bigint;reorder integer;prior integer;request_key uuid;
begin
 if not kpm_private.clinical_ready(h) then raise exception 'Active verified clinical access required' using errcode='42501';end if;
 manager:=kpm_private.has_role(h,array['pharmacist']::public.staff_role[]);admin:=kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]);
 if op='catalog' then
  if not manager and not kpm_private.has_role(h,array['doctor']::public.staff_role[]) then raise exception 'Authorized pharmacy or doctor required' using errcode='42501';end if;
  return coalesce((select jsonb_agg(jsonb_build_object('medicine',medicine,'category',item_category,'unit',unit_label) order by medicine) from (select distinct medicine,item_category,unit_label from public.pharmacy_batches where hospital_id=h) x),'[]'::jsonb);
 end if;
 if not manager and not admin then raise exception 'Authorized pharmacy staff or Hospital Admin required' using errcode='42501';end if;
 if op='summary' then
  return jsonb_build_object('can_manage',manager,
  'batches',coalesce((select jsonb_agg(to_jsonb(x) order by medicine,expiry_date) from public.pharmacy_batches x where hospital_id=h),'[]'::jsonb),
  'movements',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'event',m.event_type,'medicine',b.medicine,'unit',b.unit_label,'batch',b.batch_no,'delta',m.quantity_delta,'before',m.before_qty,'after',m.after_qty,'cost',m.unit_cost_minor,'price',m.unit_sale_minor,'patient',p.full_name,'mrn',p.mrn,'invoice',i.invoice_no,'actor',coalesce(sp.display_name,case when m.actor_id is null then 'Opening snapshot' else 'Staff '||left(m.actor_id::text,8) end),'at',m.event_at,'details',m.details) order by m.event_at desc) from (select * from kpm_private.pharmacy_stock_movements where hospital_id=h order by event_at desc limit 500) m join public.pharmacy_batches b on b.hospital_id=m.hospital_id and b.id=m.batch_id left join public.patients p on p.hospital_id=m.hospital_id and p.id=m.patient_id left join public.invoices i on i.hospital_id=m.hospital_id and i.id=m.invoice_id left join public.staff_profiles sp on sp.hospital_id=m.hospital_id and sp.user_id=m.actor_id where admin or m.patient_id is null or kpm_private.assigned(h,m.patient_id,array['pharmacist']::public.staff_role[])),'[]'::jsonb),
  'bills',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'number',i.invoice_no,'patient',p.full_name,'mrn',p.mrn,'date',i.created_at,'total',(select coalesce(sum(x.quantity::numeric*x.unit_amount_minor),0) from public.invoice_items x where x.hospital_id=h and x.invoice_id=i.id),'paid',(select coalesce(sum(x.amount_minor),0) from public.payments x where x.hospital_id=h and x.invoice_id=i.id and x.status='confirmed')) order by i.created_at desc) from public.invoices i join public.patients p on p.hospital_id=i.hospital_id and p.id=i.patient_id where i.hospital_id=h and exists(select 1 from public.pharmacy_dispensations d where d.hospital_id=h and d.invoice_id=i.id) and (admin or kpm_private.assigned(h,i.patient_id,array['pharmacist']::public.staff_role[]))),'[]'::jsonb),
  'payment_history',coalesce((select jsonb_agg(jsonb_build_object('invoice',i.invoice_no,'patient',p.full_name,'method',pay.method,'amount',pay.amount_minor,'reference',pay.provider_reference,'at',pay.recorded_at) order by pay.recorded_at desc) from public.payments pay join public.invoices i on i.hospital_id=pay.hospital_id and i.id=pay.invoice_id join public.patients p on p.hospital_id=i.hospital_id and p.id=i.patient_id where pay.hospital_id=h and pay.status='confirmed' and exists(select 1 from public.pharmacy_dispensations d where d.hospital_id=h and d.invoice_id=i.id) and (admin or kpm_private.assigned(h,i.patient_id,array['pharmacist']::public.staff_role[]))),'[]'::jsonb),
  'legacy_dispensing',coalesce((select jsonb_agg(jsonb_build_object('medicine',b.medicine,'batch',b.batch_no,'qty',d.quantity,'patient',p.full_name,'at',d.created_at) order by d.created_at desc) from public.pharmacy_dispensations d join public.pharmacy_batches b on b.hospital_id=d.hospital_id and b.id=d.batch_id join public.prescriptions r on r.hospital_id=d.hospital_id and r.id=d.prescription_id join public.patients p on p.hospital_id=r.hospital_id and p.id=r.patient_id where d.hospital_id=h and d.invoice_id is null and (admin or kpm_private.assigned(h,p.id,array['pharmacist']::public.staff_role[]))),'[]'::jsonb));
 end if;
 if not manager then raise exception 'Hospital Admin is read-only for pharmacy inventory' using errcode='42501';end if;
 perform 1 from public.hospitals where id=h for update;
 if op='receive' then
  request_key:=(payload->>'request_id')::uuid;
  if request_key is null or jsonb_typeof(payload->'rows') is distinct from 'array' or jsonb_array_length(payload->'rows') not between 1 and 100 then raise exception 'Provide 1–100 stock receipt rows';end if;
  if exists(select 1 from kpm_private.pharmacy_orchestrated_requests where hospital_id=h and request_id=request_key and actor_id=actor and kind='RECEIPT') then return jsonb_build_object('ok',true,'already_recorded',true);end if;
  insert into kpm_private.pharmacy_orchestrated_requests(hospital_id,request_id,actor_id,kind) values(h,request_key,actor,'RECEIPT');
  for row in select * from jsonb_array_elements(payload->'rows') loop
   name:=btrim(coalesce(row->>'medicine',''));batch_name:=btrim(coalesce(row->>'batch_no',''));category_value:=btrim(coalesce(row->>'category',''));unit_value:=btrim(coalesce(row->>'unit',''));
   expiry:=(row->>'expiry_date')::date;qty:=(row->>'quantity')::integer;cost:=(row->>'cost_minor')::bigint;sale:=(row->>'sale_minor')::bigint;reorder:=coalesce((row->>'reorder_level')::integer,0);
   if length(name) not between 1 and 150 or length(batch_name) not between 1 and 100 or length(category_value) not between 1 and 80 or length(unit_value) not between 1 and 40
    or expiry is null or expiry<current_date or qty is null or qty not between 1 and 1000000 or cost is null or sale is null or cost not between 0 and 100000000 or sale not between 0 and 100000000 or reorder not between 0 and 1000000 then raise exception 'Invalid stock receipt row; check batch, expiry, quantity and INR prices';end if;
   select * into batch from public.pharmacy_batches where hospital_id=h and medicine=name and batch_no=batch_name for update;
   if found then
    if batch.expiry_date<>expiry or (batch.unit_label<>unit_value and batch.unit_label<>'unit') or batch.quantity+qty>1000000 then raise exception 'Existing batch expiry, unit or total quantity does not match';end if;
    prior:=batch.quantity;rid:=batch.id;
    update public.pharmacy_batches set quantity=quantity+qty,item_category=category_value,unit_label=unit_value,unit_cost_minor=cost,unit_sale_minor=sale,reorder_level=reorder where hospital_id=h and id=rid;
   else
    prior:=0;
    insert into public.pharmacy_batches(hospital_id,medicine,batch_no,expiry_date,quantity,received_by,item_category,unit_label,unit_cost_minor,unit_sale_minor,reorder_level)
    values(h,name,batch_name,expiry,qty,actor,category_value,unit_value,cost,sale,reorder) returning id into rid;
   end if;
   insert into kpm_private.pharmacy_stock_movements(hospital_id,batch_id,event_type,quantity_delta,before_qty,after_qty,unit_cost_minor,unit_sale_minor,actor_id,details) values(h,rid,'RECEIPT',qty,prior,prior+qty,cost,sale,actor,'Stock receipt');
  end loop;
 elsif op='set_price' then
  rid:=(payload->>'id')::uuid;cost:=(payload->>'cost_minor')::bigint;sale:=(payload->>'sale_minor')::bigint;reorder:=coalesce((payload->>'reorder_level')::integer,0);
  if cost is null or cost not between 0 and 100000000 or sale is null or sale not between 0 and 100000000 or reorder not between 0 and 1000000 then raise exception 'Invalid stock price or reorder level';end if;
  select * into batch from public.pharmacy_batches where hospital_id=h and id=rid for update;if not found then raise exception 'Stock batch unavailable';end if;
  update public.pharmacy_batches set unit_cost_minor=cost,unit_sale_minor=sale,reorder_level=reorder where hospital_id=h and id=rid;
  insert into kpm_private.pharmacy_stock_movements(hospital_id,batch_id,event_type,quantity_delta,before_qty,after_qty,unit_cost_minor,unit_sale_minor,actor_id,details) values(h,rid,'PRICE_UPDATE',0,batch.quantity,batch.quantity,cost,sale,actor,'Price or reorder level updated');
 else raise exception 'Inventory action unavailable';end if;
 return jsonb_build_object('ok',true);
end;$f$;
revoke all on function kpm_private.pharmacy_inventory_action(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function kpm_private.pharmacy_inventory_action(uuid,text,jsonb) to authenticated;
create function public.kpm_pharmacy_inventory(h uuid,op text,payload jsonb) returns jsonb language sql security invoker set search_path='' as $f$ select kpm_private.pharmacy_inventory_action(h,op,payload) $f$;
revoke all on function public.kpm_pharmacy_inventory(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.kpm_pharmacy_inventory(uuid,text,jsonb) to authenticated;

create function kpm_private.pharmacy_bill(h uuid,request_key uuid,lines jsonb) returns uuid language plpgsql security definer set search_path='' as $f$
declare actor uuid:=auth.uid();entry jsonb;rx public.prescriptions%rowtype;batch public.pharmacy_batches%rowtype;patient uuid;invoice uuid:=gen_random_uuid();disp uuid;qty integer;previous uuid;prior integer;
begin
 if not kpm_private.clinical_ready(h) or not kpm_private.has_role(h,array['pharmacist']::public.staff_role[]) then raise exception 'Pharmacy staff required' using errcode='42501';end if;
 if request_key is null or jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines) not between 1 and 30 then raise exception 'Choose 1–30 prescription lines';end if;
 perform 1 from public.hospitals where id=h for update;
 select result_id into previous from kpm_private.pharmacy_orchestrated_requests where hospital_id=h and request_id=request_key and actor_id=actor and kind='BILL';
 if found then return previous;end if;
 insert into kpm_private.pharmacy_orchestrated_requests(hospital_id,request_id,actor_id,kind) values(h,request_key,actor,'BILL');
 -- All lines must belong to one verified patient and released assigned prescriptions.
 for entry in select * from jsonb_array_elements(lines) loop
  select * into rx from public.prescriptions where hospital_id=h and id=(entry->>'prescription_id')::uuid and released for update;
  if not found or not kpm_private.assigned(h,rx.patient_id,array['pharmacist']::public.staff_role[]) then raise exception 'Released assigned prescription unavailable';end if;
  if patient is null then patient:=rx.patient_id;insert into public.invoices(hospital_id,id,patient_id,invoice_no,status,service_category) values(h,invoice,patient,'PHARM-'||invoice::text,'issued','pharmacy');
  elsif patient<>rx.patient_id then raise exception 'One pharmacy bill must belong to one patient only';end if;
  qty:=(entry->>'quantity')::integer;
  if qty is null or qty<1 or (rx.quantity_prescribed is not null and qty<>rx.quantity_prescribed) then raise exception 'Dispense the exact prescribed quantity; request doctor correction if needed';end if;
  select * into batch from public.pharmacy_batches where hospital_id=h and id=(entry->>'batch_id')::uuid for update;
  if not found or batch.unit_sale_minor is null or batch.quantity<qty or batch.expiry_date<current_date or lower(btrim(batch.medicine))<>lower(btrim(rx.medicine)) then raise exception 'Select a priced, non-expired matching batch with enough stock';end if;
  prior:=batch.quantity;
  -- Existing internal dispense locks and enforces one dispense per prescription.
  disp:=kpm_private.dispense(h,batch.id,rx.id,qty);
  update public.pharmacy_dispensations set invoice_id=invoice where hospital_id=h and id=disp;
  insert into public.invoice_items(hospital_id,invoice_id,description,quantity,unit_amount_minor) values(h,invoice,batch.medicine||' ('||batch.unit_label||')',qty,batch.unit_sale_minor);
  insert into kpm_private.pharmacy_stock_movements(hospital_id,batch_id,event_type,quantity_delta,before_qty,after_qty,unit_cost_minor,unit_sale_minor,patient_id,invoice_id,actor_id,details)
   values(h,batch.id,'DISPENSE',-qty,prior,prior-qty,batch.unit_cost_minor,batch.unit_sale_minor,patient,invoice,actor,'Confirmed pharmacy dispensing and invoice');
 end loop;
 update kpm_private.pharmacy_orchestrated_requests set result_id=invoice where hospital_id=h and request_id=request_key;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'invoices','PHARMACY_ISSUE',invoice::text);
 return invoice;
end;$f$;
revoke all on function kpm_private.pharmacy_bill(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function kpm_private.pharmacy_bill(uuid,uuid,jsonb) to authenticated;
create function public.kpm_pharmacy_bill(h uuid,request_key uuid,lines jsonb) returns uuid language sql security invoker set search_path='' as $f$ select kpm_private.pharmacy_bill(h,request_key,lines) $f$;
revoke all on function public.kpm_pharmacy_bill(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.kpm_pharmacy_bill(uuid,uuid,jsonb) to authenticated;

-- Pharmacy staff can record receipt of funds for their authorized pharmacy invoices only. No gateway.
create function kpm_private.pharmacy_payment(h uuid,i uuid,amount bigint,method_name text,bank_reference text) returns uuid
language plpgsql security definer set search_path='' as $f$
declare balance numeric;pay_id uuid:=gen_random_uuid();ref text;patient uuid;
begin
 if not kpm_private.clinical_ready(h) or not kpm_private.has_role(h,array['pharmacist']::public.staff_role[]) then raise exception 'Pharmacy staff required' using errcode='42501';end if;
 select patient_id into patient from public.invoices where hospital_id=h and id=i and status='issued' and exists(select 1 from public.pharmacy_dispensations d where d.hospital_id=h and d.invoice_id=i) for update;
 if not found or not kpm_private.assigned(h,patient,array['pharmacist']::public.staff_role[]) then raise exception 'Authorized pharmacy invoice unavailable' using errcode='42501';end if;
 select coalesce(sum(quantity::numeric*unit_amount_minor),0)-(select coalesce(sum(amount_minor),0) from public.payments where hospital_id=h and invoice_id=i and status='confirmed') into balance from public.invoice_items where hospital_id=h and invoice_id=i;
 if amount is null or amount<1 or amount>balance or method_name is null or method_name not in('cash','upi','bank','card','insurance') then raise exception 'Invalid payment amount or method';end if;
 if method_name='cash' then ref:='CASH-'||pay_id::text;else ref:=upper(btrim(bank_reference));if ref is null or ref !~ '^[A-Z0-9-]{6,100}$' or ref like 'DEMO-%' then raise exception 'Verified receipt reference required';end if;end if;
 insert into public.payments(hospital_id,id,invoice_id,amount_minor,method,provider_reference,status) values(h,pay_id,i,amount,method_name,ref,'confirmed');
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'payments','PHARMACY_MANUAL_CONFIRM',pay_id::text);
 return pay_id;
end;$f$;
revoke all on function kpm_private.pharmacy_payment(uuid,uuid,bigint,text,text) from public,anon,authenticated;
grant execute on function kpm_private.pharmacy_payment(uuid,uuid,bigint,text,text) to authenticated;
create function public.kpm_pharmacy_payment(h uuid,i uuid,amount bigint,method_name text,bank_reference text) returns uuid language sql security invoker set search_path='' as $f$ select kpm_private.pharmacy_payment(h,i,amount,method_name,bank_reference) $f$;
revoke all on function public.kpm_pharmacy_payment(uuid,uuid,bigint,text,text) from public,anon,authenticated;
grant execute on function public.kpm_pharmacy_payment(uuid,uuid,bigint,text,text) to authenticated;

-- Bank-issued UPI QR is displayed only in the staff payment view, never embedded in invoices.
create table kpm_private.hospital_upi_settings(
 hospital_id uuid primary key references public.hospitals(id),
 upi_id text not null check(length(upi_id)<=128 and upi_id ~ '^[A-Za-z0-9._-]{2,100}@[A-Za-z0-9.-]{2,64}$'),
 payee_name text not null check(length(btrim(payee_name)) between 2 and 100),
 qr_path text not null unique, enabled boolean not null default true,
 verified_by uuid not null, verified_at timestamptz not null default now()
);
alter table kpm_private.hospital_upi_settings enable row level security;
revoke all on kpm_private.hospital_upi_settings from public,anon,authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('kpm-hospital-upi-qr','kpm-hospital-upi-qr',false,1048576,array['image/png','image/jpeg']);
create function kpm_private.hospital_upi_qr_access(path text,writing boolean) returns boolean
language plpgsql stable security definer set search_path='' as $f$
declare h uuid;
begin
 if path is null or path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}[.](png|jpg)$' then return false;end if;
 begin h:=split_part(path,'/',1)::uuid;exception when invalid_text_representation then return false;end;
 if not kpm_private.clinical_ready(h) then return false;end if;
 if writing then return kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]);end if;
 return kpm_private.has_role(h,array['hospital_admin','accountant','pharmacist']::public.staff_role[]) and exists(select 1 from kpm_private.hospital_upi_settings where hospital_id=h and qr_path=path and enabled);
end;$f$;
revoke all on function kpm_private.hospital_upi_qr_access(text,boolean) from public,anon,authenticated;
grant execute on function kpm_private.hospital_upi_qr_access(text,boolean) to authenticated;
create policy hospital_upi_qr_insert on storage.objects for insert to authenticated with check(bucket_id='kpm-hospital-upi-qr' and kpm_private.hospital_upi_qr_access(name,true));
create policy hospital_upi_qr_read on storage.objects for select to authenticated using(bucket_id='kpm-hospital-upi-qr' and kpm_private.hospital_upi_qr_access(name,false));
create policy hospital_upi_qr_insert_guard on storage.objects as restrictive for insert to authenticated with check(bucket_id<>'kpm-hospital-upi-qr' or kpm_private.hospital_upi_qr_access(name,true));
create policy hospital_upi_qr_read_guard on storage.objects as restrictive for select to authenticated using(bucket_id<>'kpm-hospital-upi-qr' or kpm_private.hospital_upi_qr_access(name,false));
create policy hospital_upi_qr_no_update on storage.objects as restrictive for update to authenticated using(bucket_id<>'kpm-hospital-upi-qr') with check(bucket_id<>'kpm-hospital-upi-qr');
create policy hospital_upi_qr_no_delete on storage.objects as restrictive for delete to authenticated using(bucket_id<>'kpm-hospital-upi-qr');
create function kpm_private.hospital_upi_action(h uuid,op text,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare editor boolean;path text;handle text;payee text;
begin
 if not kpm_private.clinical_ready(h) or not kpm_private.has_role(h,array['hospital_admin','accountant','pharmacist']::public.staff_role[]) then raise exception 'Authorized hospital payment access required' using errcode='42501';end if;
 editor:=kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]);
 if op='get' then return coalesce((select jsonb_build_object('enabled',enabled,'upi_id',upi_id,'payee_name',payee_name,'qr_path',case when enabled then qr_path end,'editable',editor,'verified_at',verified_at) from kpm_private.hospital_upi_settings where hospital_id=h and (enabled or editor)),jsonb_build_object('enabled',false,'editable',editor));end if;
 if not editor then raise exception 'Only Hospital Admin can change the receiving UPI account' using errcode='42501';end if;
 if op='save' then
  if payload->>'verified' is distinct from 'true' then raise exception 'Verify the bank-issued QR and hospital payee account before enabling UPI';end if;
  path:=payload->>'qr_path';handle:=btrim(coalesce(payload->>'upi_id',''));payee:=btrim(coalesce(payload->>'payee_name',''));
  if path is null or split_part(path,'/',1)<>h::text or not kpm_private.hospital_upi_qr_access(path,true)
   or not exists(select 1 from storage.objects where bucket_id='kpm-hospital-upi-qr' and name=path and owner_id=auth.uid()::text)
   or length(payee) not between 2 and 100 or payee ~ '[[:cntrl:]]' or handle !~ '^[A-Za-z0-9._-]{2,100}@[A-Za-z0-9.-]{2,64}$' or length(handle)>128
  then raise exception 'Upload the verified bank-issued QR and enter the hospital payee details';end if;
  insert into kpm_private.hospital_upi_settings(hospital_id,upi_id,payee_name,qr_path,enabled,verified_by) values(h,handle,payee,path,true,auth.uid())
  on conflict(hospital_id) do update set upi_id=excluded.upi_id,payee_name=excluded.payee_name,qr_path=excluded.qr_path,enabled=true,verified_by=excluded.verified_by,verified_at=now();
 elsif op='disable' then update kpm_private.hospital_upi_settings set enabled=false,verified_by=auth.uid(),verified_at=now() where hospital_id=h;
 else raise exception 'UPI action unavailable';end if;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'hospital_upi',upper(op),h::text);
 return jsonb_build_object('ok',true);
end;$f$;
revoke all on function kpm_private.hospital_upi_action(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function kpm_private.hospital_upi_action(uuid,text,jsonb) to authenticated;
create function public.kpm_hospital_upi(h uuid,op text,payload jsonb) returns jsonb language sql security invoker set search_path='' as $f$ select kpm_private.hospital_upi_action(h,op,payload) $f$;
revoke all on function public.kpm_hospital_upi(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.kpm_hospital_upi(uuid,text,jsonb) to authenticated;

-- Read-only admin dashboard. Amounts are integer paise; never count unconfirmed receipts.
create function kpm_private.hospital_dashboard_metrics(h uuid) returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare day_start timestamptz:=date_trunc('day',now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata';result jsonb;
begin
 if not kpm_private.clinical_ready(h) or not kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]) then raise exception 'Authorized Hospital Admin required' using errcode='42501';end if;
 select jsonb_build_object(
 'cash_today',coalesce((select sum(amount_minor) from public.payments where hospital_id=h and status='confirmed' and method='cash' and recorded_at>=day_start),0),
 'upi_today',coalesce((select sum(amount_minor) from public.payments where hospital_id=h and status='confirmed' and method='upi' and recorded_at>=day_start),0),
 'other_today',coalesce((select sum(amount_minor) from public.payments where hospital_id=h and status='confirmed' and method not in('cash','upi') and recorded_at>=day_start),0),
 'cash_total',coalesce((select sum(amount_minor) from public.payments where hospital_id=h and status='confirmed' and method='cash'),0),
 'upi_total',coalesce((select sum(amount_minor) from public.payments where hospital_id=h and status='confirmed' and method='upi'),0),
 'total_received',coalesce((select sum(amount_minor) from public.payments where hospital_id=h and status='confirmed'),0),
 'outstanding',coalesce((select sum(greatest(0,coalesce((select sum(quantity::numeric*unit_amount_minor) from public.invoice_items x where x.hospital_id=i.hospital_id and x.invoice_id=i.id),0)-coalesce((select sum(amount_minor) from public.payments p where p.hospital_id=i.hospital_id and p.invoice_id=i.id and p.status='confirmed'),0))) from public.invoices i where i.hospital_id=h and i.status='issued'),0),
 'stock_batches',(select count(*) from public.pharmacy_batches where hospital_id=h and quantity>0 and expiry_date>=current_date),
 'low_stock',(select count(*) from public.pharmacy_batches where hospital_id=h and quantity<=reorder_level and expiry_date>=current_date),
 'expired_batches',(select count(*) from public.pharmacy_batches where hospital_id=h and quantity>0 and expiry_date<current_date),
 'unpriced_batches',(select count(*) from public.pharmacy_batches where hospital_id=h and quantity>0 and (unit_cost_minor is null or unit_sale_minor is null)),
 'stock_cost_known',coalesce((select sum(quantity::numeric*unit_cost_minor) from public.pharmacy_batches where hospital_id=h and quantity>0 and expiry_date>=current_date),0),
 'stock_sale_known',coalesce((select sum(quantity::numeric*unit_sale_minor) from public.pharmacy_batches where hospital_id=h and quantity>0 and expiry_date>=current_date),0),
 'pharmacy_billed',coalesce((select sum(x.quantity::numeric*x.unit_amount_minor) from public.invoice_items x join public.invoices i on i.hospital_id=x.hospital_id and i.id=x.invoice_id and i.status='issued' where x.hospital_id=h and exists(select 1 from public.pharmacy_dispensations d where d.hospital_id=h and d.invoice_id=i.id)),0),
 'service_totals',coalesce((select jsonb_agg(jsonb_build_object('category',cat,
 'billed',coalesce((select sum(x.quantity::numeric*x.unit_amount_minor) from public.invoices i join public.invoice_items x on x.hospital_id=i.hospital_id and x.invoice_id=i.id where i.hospital_id=h and i.status='issued' and i.service_category=cat),0),
 'cash',coalesce((select sum(p.amount_minor) from public.payments p join public.invoices i on i.hospital_id=p.hospital_id and i.id=p.invoice_id where i.hospital_id=h and i.service_category=cat and p.method='cash' and p.status='confirmed'),0),
 'upi',coalesce((select sum(p.amount_minor) from public.payments p join public.invoices i on i.hospital_id=p.hospital_id and i.id=p.invoice_id where i.hospital_id=h and i.service_category=cat and p.method='upi' and p.status='confirmed'),0),
 'other',coalesce((select sum(p.amount_minor) from public.payments p join public.invoices i on i.hospital_id=p.hospital_id and i.id=p.invoice_id where i.hospital_id=h and i.service_category=cat and p.method not in('cash','upi') and p.status='confirmed'),0),
 'cash_today',coalesce((select sum(p.amount_minor) from public.payments p join public.invoices i on i.hospital_id=p.hospital_id and i.id=p.invoice_id where i.hospital_id=h and i.service_category=cat and p.method='cash' and p.status='confirmed' and p.recorded_at>=day_start),0),
 'upi_today',coalesce((select sum(p.amount_minor) from public.payments p join public.invoices i on i.hospital_id=p.hospital_id and i.id=p.invoice_id where i.hospital_id=h and i.service_category=cat and p.method='upi' and p.status='confirmed' and p.recorded_at>=day_start),0),
 'outstanding',coalesce((select sum(greatest(0,coalesce((select sum(quantity::numeric*unit_amount_minor) from public.invoice_items x where x.hospital_id=i.hospital_id and x.invoice_id=i.id),0)-coalesce((select sum(amount_minor) from public.payments p where p.hospital_id=i.hospital_id and p.invoice_id=i.id and p.status='confirmed'),0))) from public.invoices i where i.hospital_id=h and i.status='issued' and i.service_category=cat),0)
 ) order by cat) from unnest(array['pharmacy','laboratory','consultation','medical_reports','general','other']) cat),'[]'::jsonb)
 ) into result;
 return result;
end;$f$;
revoke all on function kpm_private.hospital_dashboard_metrics(uuid) from public,anon,authenticated;
grant execute on function kpm_private.hospital_dashboard_metrics(uuid) to authenticated;
create function public.kpm_hospital_dashboard_metrics(h uuid) returns jsonb language sql security invoker set search_path='' as $f$ select kpm_private.hospital_dashboard_metrics(h) $f$;
revoke all on function public.kpm_hospital_dashboard_metrics(uuid) from public,anon,authenticated;
grant execute on function public.kpm_hospital_dashboard_metrics(uuid) to authenticated;

-- Billing staff specify service classification for non-pharmacy service charges.
create function kpm_private.issue_service_invoice(h uuid,p uuid,description text,amount bigint,category text) returns uuid language plpgsql security definer set search_path='' as $f$
declare i uuid;
begin
 if category is null or category not in('general','consultation','laboratory','medical_reports','other') then raise exception 'Choose a service category; pharmacy invoices originate in Pharmacy';end if;
 i:=kpm_private.issue_invoice(h,p,description,amount);
 update public.invoices set service_category=category where hospital_id=h and id=i;
 return i;
end;$f$;
revoke all on function kpm_private.issue_service_invoice(uuid,uuid,text,bigint,text) from public,anon,authenticated;
grant execute on function kpm_private.issue_service_invoice(uuid,uuid,text,bigint,text) to authenticated;
create function public.kpm_issue_service_invoice(h uuid,p uuid,description text,amount bigint,category text) returns uuid language sql security invoker set search_path='' as $f$ select kpm_private.issue_service_invoice(h,p,description,amount,category) $f$;
revoke all on function public.kpm_issue_service_invoice(uuid,uuid,text,bigint,text) from public,anon,authenticated;
grant execute on function public.kpm_issue_service_invoice(uuid,uuid,text,bigint,text) to authenticated;

-- Prevent clients with stale cached UI from making new unaudited stock/dispense changes.
-- The private dispense helper remains callable by the atomic pharmacy bill function (function owner).
revoke insert on public.pharmacy_batches from authenticated;
revoke insert(hospital_id,medicine,batch_no,expiry_date,quantity,received_by) on public.pharmacy_batches from authenticated;
revoke execute on function public.kpm_dispense(uuid,uuid,uuid,integer) from authenticated;
revoke execute on function kpm_private.dispense(uuid,uuid,uuid,integer) from authenticated;

-- Automatically surface billable clinical service records without inventing fees or double-charging reports linked to visits/orders.
create table kpm_private.clinical_bill_sources(
 hospital_id uuid not null references public.hospitals(id),source_type text not null check(source_type in('consultation','laboratory','medical_reports')),
 source_id uuid not null,invoice_id uuid not null,primary key(hospital_id,source_type,source_id),
 foreign key(hospital_id,invoice_id) references public.invoices(hospital_id,id)
);
alter table kpm_private.clinical_bill_sources enable row level security;
revoke all on kpm_private.clinical_bill_sources from public,anon,authenticated;
create table kpm_private.clinical_billing_cutover(enabled_at timestamptz not null);
insert into kpm_private.clinical_billing_cutover values(now());
alter table kpm_private.clinical_billing_cutover enable row level security;
revoke all on kpm_private.clinical_billing_cutover from public,anon,authenticated;
create function kpm_private.clinical_charge_candidates(h uuid) returns table(source_type text,source_id uuid,patient_id uuid,service_label text,service_at timestamptz)
 language sql stable security definer set search_path='' as $f$
 select 'consultation',e.id,e.patient_id,'Consultation',e.occurred_at from public.encounters e where e.hospital_id=h and e.created_at>=(select min(enabled_at) from kpm_private.clinical_billing_cutover)
 union all select 'laboratory',l.id,l.patient_id,left('Lab: '||l.test_name,150),l.verified_at from public.lab_orders l where l.hospital_id=h and l.status='verified' and l.created_at>=(select min(enabled_at) from kpm_private.clinical_billing_cutover)
 union all select 'medical_reports',r.id,r.patient_id,left('Report: '||r.title,150),r.created_at from public.reports r where r.hospital_id=h and r.released and r.encounter_id is null and r.lab_order_id is null and r.created_at>=(select min(enabled_at) from kpm_private.clinical_billing_cutover);
$f$;
revoke all on function kpm_private.clinical_charge_candidates(uuid) from public,anon,authenticated;
create function kpm_private.clinical_charges(h uuid,op text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $f$
declare editor boolean;kind text;source uuid;candidate record;i uuid;amount bigint;
begin
 if not kpm_private.clinical_ready(h) or not kpm_private.has_role(h,array['hospital_admin','accountant']::public.staff_role[]) then raise exception 'Authorized billing access required' using errcode='42501';end if;
 editor:=kpm_private.has_role(h,array['accountant']::public.staff_role[]);
 if op='list' then return coalesce((select jsonb_agg(jsonb_build_object('source_type',x.source_type,'source_id',x.source_id,'patient',p.full_name,'mrn',p.mrn,'label',x.service_label,'service_at',x.service_at) order by x.service_at desc) from (select a.* from kpm_private.clinical_charge_candidates(h) a where not exists(select 1 from kpm_private.clinical_bill_sources b where b.hospital_id=h and b.source_type=a.source_type and b.source_id=a.source_id) order by service_at desc limit 250) x join public.patients p on p.hospital_id=h and p.id=x.patient_id),'[]'::jsonb);end if;
 if op<>'issue' or not editor then raise exception 'Only authorized Billing staff issue service invoices' using errcode='42501';end if;
 kind:=payload->>'source_type';source:=(payload->>'source_id')::uuid;amount:=(payload->>'amount_minor')::bigint;
 perform 1 from public.hospitals where id=h for update;
 select * into candidate from kpm_private.clinical_charge_candidates(h) x where x.source_type=kind and x.source_id=source;
 if not found or exists(select 1 from kpm_private.clinical_bill_sources where hospital_id=h and source_type=kind and source_id=source) then raise exception 'Service unavailable or already billed';end if;
 i:=kpm_private.issue_service_invoice(h,candidate.patient_id,candidate.service_label,amount,kind);
 insert into kpm_private.clinical_bill_sources(hospital_id,source_type,source_id,invoice_id) values(h,kind,source,i);
 return jsonb_build_object('invoice_id',i);
end;$f$;
revoke all on function kpm_private.clinical_charges(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function kpm_private.clinical_charges(uuid,text,jsonb) to authenticated;
create function public.kpm_clinical_charges(h uuid,op text,payload jsonb) returns jsonb language sql security invoker set search_path='' as $f$ select kpm_private.clinical_charges(h,op,payload) $f$;
revoke all on function public.kpm_clinical_charges(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.kpm_clinical_charges(uuid,text,jsonb) to authenticated;
