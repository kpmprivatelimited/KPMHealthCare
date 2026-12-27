-- Record actual supply separately from the immutable doctor's order.
-- Zero quantities create an availability record, never a stock movement or charge.
create table kpm_private.pharmacy_availability (
 hospital_id uuid not null,
 request_id uuid not null,
 prescription_id uuid not null,
 invoice_id uuid,
 patient_id uuid not null,
 medicine text not null,
 prescribed integer,
 dispensed integer not null check(dispensed>=0),
 reason text not null check(length(reason) between 5 and 500),
 actor_id uuid not null references auth.users(id),
 recorded_at timestamptz not null default now(),
 primary key(hospital_id,request_id,prescription_id),
 foreign key(hospital_id,prescription_id) references public.prescriptions(hospital_id,id),
 foreign key(hospital_id,patient_id) references public.patients(hospital_id,id),
 foreign key(hospital_id,invoice_id) references public.invoices(hospital_id,id)
);
create index pharmacy_availability_invoice_idx on kpm_private.pharmacy_availability(hospital_id,invoice_id);
alter table kpm_private.pharmacy_availability enable row level security;
revoke all on kpm_private.pharmacy_availability from public,anon,authenticated;

create or replace function kpm_private.pharmacy_bill(h uuid,request_key uuid,lines jsonb) returns uuid language plpgsql security definer set search_path='' as $f$
declare actor uuid:=auth.uid();entry jsonb;rx public.prescriptions%rowtype;batch public.pharmacy_batches%rowtype;patient uuid;invoice uuid:=gen_random_uuid();disp uuid;qty integer;previous uuid;prior integer;has_supply boolean;short_reason text;seen uuid[]:='{}';
begin
 if not kpm_private.custom_module_allowed(h,'pharmacy') or not kpm_private.clinical_ready(h) or not kpm_private.has_role(h,array['hospital_admin','pharmacist']::public.staff_role[]) then raise exception 'Pharmacy staff or Hospital Admin required' using errcode='42501';end if;
 if request_key is null or jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines) not between 1 and 30 then raise exception 'Choose 1–30 prescription lines';end if;
 perform 1 from public.hospitals where id=h for update;
 select result_id into previous from kpm_private.pharmacy_orchestrated_requests where hospital_id=h and request_id=request_key and actor_id=actor and kind='BILL';
 if found then return previous;end if;
 insert into kpm_private.pharmacy_orchestrated_requests(hospital_id,request_id,actor_id,kind) values(h,request_key,actor,'BILL');
 select exists(select 1 from jsonb_array_elements(lines) e where (e->>'quantity')::integer>0) into has_supply;
 if not has_supply then invoice:=null;end if;
 for entry in select * from jsonb_array_elements(lines) loop
  select * into rx from public.prescriptions where hospital_id=h and id=(entry->>'prescription_id')::uuid and released and cancelled_at is null for update;
  if not found or (not kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]) and not kpm_private.pharmacy_prescription_allowed(h,rx.id,rx.patient_id)) then raise exception 'Released assigned prescription unavailable';end if;
  if rx.id=any(seen) or exists(select 1 from public.pharmacy_dispensations d where d.hospital_id=h and d.prescription_id=rx.id) then raise exception 'Prescription already supplied or duplicated';end if;
  seen:=array_append(seen,rx.id);
  if patient is null then patient:=rx.patient_id;if has_supply then insert into public.invoices(hospital_id,id,patient_id,invoice_no,status,service_category) values(h,invoice,patient,'PHARM-'||invoice::text,'issued','pharmacy');end if;
  elsif patient<>rx.patient_id then raise exception 'One pharmacy bill must belong to one patient only';end if;
  qty:=(entry->>'quantity')::integer;
  if qty is null or qty<0 or qty>1000000 or (rx.quantity_prescribed is not null and qty>rx.quantity_prescribed) then raise exception 'Supply must not exceed the prescribed quantity';end if;
  if qty=0 or (rx.quantity_prescribed is not null and qty<rx.quantity_prescribed) then
   short_reason:=btrim(coalesce(entry->>'reason',''));
   if length(short_reason) not between 5 and 500 then raise exception 'Record a reason for unavailable or partially supplied medicine';end if;
   insert into kpm_private.pharmacy_availability(hospital_id,request_id,prescription_id,invoice_id,patient_id,medicine,prescribed,dispensed,reason,actor_id)
    values(h,request_key,rx.id,invoice,patient,rx.medicine,rx.quantity_prescribed,qty,short_reason,actor);
   insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'prescriptions',case when qty=0 then 'UNAVAILABLE' else 'PARTIAL_SUPPLY' end,rx.id::text);
  end if;
  if qty=0 then continue;end if;
  select * into batch from public.pharmacy_batches where hospital_id=h and id=(entry->>'batch_id')::uuid for update;
  if not found or batch.unit_sale_minor is null or batch.quantity<qty or batch.expiry_date<current_date or lower(btrim(batch.medicine))<>lower(btrim(rx.medicine)) then raise exception 'Select a priced, non-expired matching batch with enough stock';end if;
  prior:=batch.quantity;
  disp:=kpm_private.dispense(h,batch.id,rx.id,qty);
  update public.pharmacy_dispensations set invoice_id=invoice where hospital_id=h and id=disp;
  insert into public.invoice_items(hospital_id,invoice_id,description,quantity,unit_amount_minor) values(h,invoice,batch.medicine||' ('||batch.unit_label||')',qty,batch.unit_sale_minor);
  insert into kpm_private.pharmacy_stock_movements(hospital_id,batch_id,event_type,quantity_delta,before_qty,after_qty,unit_cost_minor,unit_sale_minor,patient_id,invoice_id,actor_id,details)
   values(h,batch.id,'DISPENSE',-qty,prior,prior-qty,batch.unit_cost_minor,batch.unit_sale_minor,patient,invoice,actor,'Confirmed pharmacy dispensing and invoice');
 end loop;
 update kpm_private.pharmacy_orchestrated_requests set result_id=invoice where hospital_id=h and request_id=request_key;
 if has_supply then insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'invoices','PHARMACY_ISSUE',invoice::text);end if;
 return invoice;
end;$f$;
-- Read-only itemization before payment, without access to clinical notes.
create function kpm_private.billing_invoice_items(h uuid,i uuid,scope text) returns jsonb
language plpgsql stable security definer set search_path='' as $f$
declare patient uuid;ph_bill boolean;admin boolean;accounts boolean;pharmacy boolean;
begin
 if scope is null or scope not in('all','pharmacy') or not kpm_private.clinical_ready(h) then raise exception 'Authorized invoice unavailable' using errcode='42501';end if;
 admin:=kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]) and kpm_private.custom_module_allowed(h,'pharmacy');
 accounts:=kpm_private.has_role(h,array['accountant']::public.staff_role[]) and kpm_private.custom_module_allowed(h,'billing');
 pharmacy:=kpm_private.has_role(h,array['pharmacist']::public.staff_role[]) and kpm_private.custom_module_allowed(h,'pharmacy');
 select inv.patient_id,exists(select 1 from public.pharmacy_dispensations d where d.hospital_id=h and d.invoice_id=inv.id) into patient,ph_bill
 from public.invoices inv where inv.hospital_id=h and inv.id=i and inv.status='issued' and inv.invoice_no not like 'DEMO-%';
 if not found or (scope='pharmacy' and not ph_bill) or not(accounts or(ph_bill and(admin or(pharmacy and kpm_private.pharmacy_invoice_allowed(h,i,patient))))) then raise exception 'Authorized invoice unavailable' using errcode='42501';end if;
 return jsonb_build_object('invoice_id',i,'items',coalesce((select jsonb_agg(jsonb_build_object('description',description,'quantity',quantity,'unit_minor',unit_amount_minor,'line_minor',quantity::numeric*unit_amount_minor) order by description,id) from public.invoice_items where hospital_id=h and invoice_id=i),'[]'::jsonb),
 'availability',coalesce((select jsonb_agg(jsonb_build_object('medicine',medicine,'prescribed',prescribed,'dispensed',dispensed,'reason',reason) order by medicine,prescription_id) from kpm_private.pharmacy_availability where hospital_id=h and invoice_id=i),'[]'::jsonb));
end;$f$;
revoke all on function kpm_private.billing_invoice_items(uuid,uuid,text) from public,anon,authenticated;
grant execute on function kpm_private.billing_invoice_items(uuid,uuid,text) to authenticated;
create function public.kpm_billing_invoice_items(h uuid,i uuid,scope text) returns jsonb language sql stable security invoker set search_path='' as $f$ select kpm_private.billing_invoice_items(h,i,scope) $f$;
revoke all on function public.kpm_billing_invoice_items(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.kpm_billing_invoice_items(uuid,uuid,text) to authenticated;
-- Include availability notes in paid copy without changing financial totals.
do $guard$ declare d text;begin
 d:=pg_get_functiondef('kpm_private.paid_invoice_copy(uuid,uuid,text)'::regprocedure);
 if strpos(d,'return out_data;')=0 then raise exception 'Paid invoice copy definition changed';end if;
 execute replace(d,'return out_data;', 'return out_data || jsonb_build_object(''availability'',kpm_private.billing_invoice_items(h,i,scope)->''availability'');');
end;$guard$;
-- Expose recent shortage records only to the same authorized pharmacy scope.
do $guard$ declare d text;old text:='return jsonb_build_object(''can_manage'',manager,';begin
 d:=pg_get_functiondef('kpm_private.pharmacy_inventory_action(uuid,text,jsonb)'::regprocedure);
 if strpos(d,old)=0 then raise exception 'Pharmacy inventory definition changed';end if;
 execute replace(d,old,old||'
 ''availability_history'',coalesce((select jsonb_agg(to_jsonb(q) order by q.recorded_at desc) from (select a.medicine,a.prescribed,a.dispensed,a.reason,a.recorded_at,p.full_name as patient,i.invoice_no from kpm_private.pharmacy_availability a join public.patients p on p.hospital_id=a.hospital_id and p.id=a.patient_id left join public.invoices i on i.hospital_id=a.hospital_id and i.id=a.invoice_id where a.hospital_id=h and (admin or kpm_private.pharmacy_prescription_allowed(h,a.prescription_id,a.patient_id)) order by a.recorded_at desc limit 200) q),''[]''::jsonb),');
end;$guard$;
