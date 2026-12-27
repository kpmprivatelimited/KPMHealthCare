alter table kpm_private.pharmacy_stock_movements drop constraint pharmacy_stock_movements_event_type_check;
alter table kpm_private.pharmacy_stock_movements add constraint pharmacy_stock_movements_event_type_check check(event_type in ('OPENING','RECEIPT','DISPENSE','PRICE_UPDATE','ADJUSTMENT'));

-- Extend existing audited pharmacy operations to clinical-ready Hospital Admins only within their hospital.
create or replace function kpm_private.dispense(h uuid,b uuid,p uuid,q integer) returns uuid language plpgsql security definer set search_path='' as $$
declare rx public.prescriptions%rowtype; batch public.pharmacy_batches%rowtype; rid uuid:=gen_random_uuid();
begin
 if not kpm_private.clinical_ready(h) or not kpm_private.has_role(h,array['hospital_admin','pharmacist']::public.staff_role[]) then raise exception 'Not authorized' using errcode='42501';end if;
 select * into rx from public.prescriptions where hospital_id=h and id=p and released for update;
 if not found or (not kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]) and not kpm_private.assigned(h,rx.patient_id,array['pharmacist']::public.staff_role[])) then raise exception 'Prescription unavailable';end if;
 select * into batch from public.pharmacy_batches where hospital_id=h and id=b for update;
 if not found or q is null or q<1 or q>batch.quantity or batch.expiry_date<current_date or lower(btrim(batch.medicine))<>lower(btrim(rx.medicine)) then raise exception 'Invalid batch or quantity';end if;
 insert into public.pharmacy_dispensations(hospital_id,id,batch_id,prescription_id,quantity,dispensed_by) values(h,rid,b,p,q,auth.uid());
 update public.pharmacy_batches set quantity=quantity-q where hospital_id=h and id=b;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'pharmacy_dispensations','INSERT',rid::text);
 return rid;
end $$;

create or replace function kpm_private.pharmacy_inventory_action(h uuid,op text,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare actor uuid:=auth.uid();manager boolean;admin boolean;row jsonb;reason text;batch public.pharmacy_batches%rowtype;rid uuid;name text;batch_name text;category_value text;unit_value text;expiry date;qty integer;cost bigint;sale bigint;reorder integer;prior integer;request_key uuid;
begin
 if not kpm_private.clinical_ready(h) then raise exception 'Active verified clinical access required' using errcode='42501';end if;
 manager:=kpm_private.has_role(h,array['hospital_admin','pharmacist']::public.staff_role[]);admin:=kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]);
 if op='catalog' then
  if not manager and not kpm_private.has_role(h,array['doctor']::public.staff_role[]) then raise exception 'Authorized pharmacy or doctor required' using errcode='42501';end if;
  return coalesce((select jsonb_agg(jsonb_build_object('medicine',medicine,'category',item_category,'unit',unit_label) order by medicine) from (select distinct medicine,item_category,unit_label from public.pharmacy_batches where hospital_id=h) x),'[]'::jsonb);
 end if;
 if not manager and not admin then raise exception 'Authorized pharmacy staff or Hospital Admin required' using errcode='42501';end if;
 if op='summary' then
  return jsonb_build_object('can_manage',manager,
  'eligible_prescriptions',case when admin then coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'patient_id',r.patient_id,'medicine',r.medicine,'released',r.released,'quantity_prescribed',r.quantity_prescribed) order by r.id) from public.prescriptions r where r.hospital_id=h and r.released and not exists(select 1 from public.pharmacy_dispensations d where d.hospital_id=h and d.prescription_id=r.id)),'[]'::jsonb) else null end,
  'batches',coalesce((select jsonb_agg(to_jsonb(x) order by medicine,expiry_date) from public.pharmacy_batches x where hospital_id=h),'[]'::jsonb),
  'movements',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'event',m.event_type,'medicine',b.medicine,'unit',b.unit_label,'batch',b.batch_no,'delta',m.quantity_delta,'before',m.before_qty,'after',m.after_qty,'cost',m.unit_cost_minor,'price',m.unit_sale_minor,'patient',p.full_name,'mrn',p.mrn,'invoice',i.invoice_no,'actor',coalesce(sp.display_name,case when m.actor_id is null then 'Opening snapshot' else 'Staff '||left(m.actor_id::text,8) end),'at',m.event_at,'details',m.details) order by m.event_at desc) from (select * from kpm_private.pharmacy_stock_movements where hospital_id=h order by event_at desc limit 500) m join public.pharmacy_batches b on b.hospital_id=m.hospital_id and b.id=m.batch_id left join public.patients p on p.hospital_id=m.hospital_id and p.id=m.patient_id left join public.invoices i on i.hospital_id=m.hospital_id and i.id=m.invoice_id left join public.staff_profiles sp on sp.hospital_id=m.hospital_id and sp.user_id=m.actor_id where admin or m.patient_id is null or kpm_private.assigned(h,m.patient_id,array['pharmacist']::public.staff_role[])),'[]'::jsonb),
  'bills',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'number',i.invoice_no,'patient',p.full_name,'mrn',p.mrn,'date',i.created_at,'total',(select coalesce(sum(x.quantity::numeric*x.unit_amount_minor),0) from public.invoice_items x where x.hospital_id=h and x.invoice_id=i.id),'paid',(select coalesce(sum(x.amount_minor),0) from public.payments x where x.hospital_id=h and x.invoice_id=i.id and x.status='confirmed')) order by i.created_at desc) from public.invoices i join public.patients p on p.hospital_id=i.hospital_id and p.id=i.patient_id where i.hospital_id=h and exists(select 1 from public.pharmacy_dispensations d where d.hospital_id=h and d.invoice_id=i.id) and (admin or kpm_private.assigned(h,i.patient_id,array['pharmacist']::public.staff_role[]))),'[]'::jsonb),
  'payment_history',coalesce((select jsonb_agg(jsonb_build_object('invoice',i.invoice_no,'patient',p.full_name,'method',pay.method,'amount',pay.amount_minor,'reference',pay.provider_reference,'at',pay.recorded_at) order by pay.recorded_at desc) from public.payments pay join public.invoices i on i.hospital_id=pay.hospital_id and i.id=pay.invoice_id join public.patients p on p.hospital_id=i.hospital_id and p.id=i.patient_id where pay.hospital_id=h and pay.status='confirmed' and exists(select 1 from public.pharmacy_dispensations d where d.hospital_id=h and d.invoice_id=i.id) and (admin or kpm_private.assigned(h,i.patient_id,array['pharmacist']::public.staff_role[]))),'[]'::jsonb),
  'legacy_dispensing',coalesce((select jsonb_agg(jsonb_build_object('medicine',b.medicine,'batch',b.batch_no,'qty',d.quantity,'patient',p.full_name,'at',d.created_at) order by d.created_at desc) from public.pharmacy_dispensations d join public.pharmacy_batches b on b.hospital_id=d.hospital_id and b.id=d.batch_id join public.prescriptions r on r.hospital_id=d.hospital_id and r.id=d.prescription_id join public.patients p on p.hospital_id=r.hospital_id and p.id=r.patient_id where d.hospital_id=h and d.invoice_id is null and (admin or kpm_private.assigned(h,p.id,array['pharmacist']::public.staff_role[]))),'[]'::jsonb));
 end if;
 if not manager then raise exception 'Authorized pharmacy management role required' using errcode='42501';end if;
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
 elsif op='adjust_quantity' then
  request_key:=(payload->>'request_id')::uuid;rid:=(payload->>'id')::uuid;qty:=(payload->>'new_quantity')::integer;prior:=(payload->>'expected_quantity')::integer;reason:=btrim(coalesce(payload->>'reason',''));
  if request_key is null or qty is null or qty not between 0 and 1000000 or prior is null or length(reason) not between 5 and 500 then raise exception 'Enter a valid quantity and correction reason (5–500 characters)';end if;
  if exists(select 1 from kpm_private.pharmacy_orchestrated_requests where hospital_id=h and request_id=request_key and actor_id=actor and kind='ADJUSTMENT') then return jsonb_build_object('ok',true,'already_recorded',true);end if;
  select * into batch from public.pharmacy_batches where hospital_id=h and id=rid for update;
  if not found or batch.quantity<>prior then raise exception 'Batch unavailable or stock changed; refresh and review the physical count';end if;
  if qty=prior then raise exception 'New quantity must differ from current quantity';end if;
  insert into kpm_private.pharmacy_orchestrated_requests(hospital_id,request_id,actor_id,kind,result_id) values(h,request_key,actor,'ADJUSTMENT',rid);
  update public.pharmacy_batches set quantity=qty where hospital_id=h and id=rid;
  insert into kpm_private.pharmacy_stock_movements(hospital_id,batch_id,event_type,quantity_delta,before_qty,after_qty,unit_cost_minor,unit_sale_minor,actor_id,details) values(h,rid,'ADJUSTMENT',qty-prior,prior,qty,batch.unit_cost_minor,batch.unit_sale_minor,actor,reason);
 elsif op='set_price' then
  rid:=(payload->>'id')::uuid;cost:=(payload->>'cost_minor')::bigint;sale:=(payload->>'sale_minor')::bigint;reorder:=coalesce((payload->>'reorder_level')::integer,0);
  if cost is null or cost not between 0 and 100000000 or sale is null or sale not between 0 and 100000000 or reorder not between 0 and 1000000 then raise exception 'Invalid stock price or reorder level';end if;
  select * into batch from public.pharmacy_batches where hospital_id=h and id=rid for update;if not found then raise exception 'Stock batch unavailable';end if;
  update public.pharmacy_batches set unit_cost_minor=cost,unit_sale_minor=sale,reorder_level=reorder where hospital_id=h and id=rid;
  insert into kpm_private.pharmacy_stock_movements(hospital_id,batch_id,event_type,quantity_delta,before_qty,after_qty,unit_cost_minor,unit_sale_minor,actor_id,details) values(h,rid,'PRICE_UPDATE',0,batch.quantity,batch.quantity,cost,sale,actor,'Price or reorder level updated');
 else raise exception 'Inventory action unavailable';end if;
 return jsonb_build_object('ok',true);
end;$f$;

create or replace function kpm_private.pharmacy_bill(h uuid,request_key uuid,lines jsonb) returns uuid language plpgsql security definer set search_path='' as $f$
declare actor uuid:=auth.uid();entry jsonb;rx public.prescriptions%rowtype;batch public.pharmacy_batches%rowtype;patient uuid;invoice uuid:=gen_random_uuid();disp uuid;qty integer;previous uuid;prior integer;
begin
 if not kpm_private.clinical_ready(h) or not kpm_private.has_role(h,array['hospital_admin','pharmacist']::public.staff_role[]) then raise exception 'Pharmacy staff or Hospital Admin required' using errcode='42501';end if;
 if request_key is null or jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines) not between 1 and 30 then raise exception 'Choose 1–30 prescription lines';end if;
 perform 1 from public.hospitals where id=h for update;
 select result_id into previous from kpm_private.pharmacy_orchestrated_requests where hospital_id=h and request_id=request_key and actor_id=actor and kind='BILL';
 if found then return previous;end if;
 insert into kpm_private.pharmacy_orchestrated_requests(hospital_id,request_id,actor_id,kind) values(h,request_key,actor,'BILL');
 -- All lines must belong to one verified patient and released assigned prescriptions.
 for entry in select * from jsonb_array_elements(lines) loop
  select * into rx from public.prescriptions where hospital_id=h and id=(entry->>'prescription_id')::uuid and released for update;
  if not found or (not kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]) and not kpm_private.assigned(h,rx.patient_id,array['pharmacist']::public.staff_role[])) then raise exception 'Released assigned prescription unavailable';end if;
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

create or replace function kpm_private.pharmacy_payment(h uuid,i uuid,amount bigint,method_name text,bank_reference text) returns uuid
language plpgsql security definer set search_path='' as $f$
declare balance numeric;pay_id uuid:=gen_random_uuid();ref text;patient uuid;
begin
 if not kpm_private.clinical_ready(h) or not kpm_private.has_role(h,array['hospital_admin','pharmacist']::public.staff_role[]) then raise exception 'Pharmacy staff or Hospital Admin required' using errcode='42501';end if;
 select patient_id into patient from public.invoices where hospital_id=h and id=i and status='issued' and exists(select 1 from public.pharmacy_dispensations d where d.hospital_id=h and d.invoice_id=i) for update;
 if not found or (not kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]) and not kpm_private.assigned(h,patient,array['pharmacist']::public.staff_role[])) then raise exception 'Authorized pharmacy invoice unavailable' using errcode='42501';end if;
 select coalesce(sum(quantity::numeric*unit_amount_minor),0)-(select coalesce(sum(amount_minor),0) from public.payments where hospital_id=h and invoice_id=i and status='confirmed') into balance from public.invoice_items where hospital_id=h and invoice_id=i;
 if amount is null or amount<1 or amount>balance or method_name is null or method_name not in('cash','upi','bank','card','insurance') then raise exception 'Invalid payment amount or method';end if;
 if method_name='cash' then ref:='CASH-'||pay_id::text;else ref:=upper(btrim(bank_reference));if ref is null or ref !~ '^[A-Z0-9-]{6,100}$' or ref like 'DEMO-%' then raise exception 'Verified receipt reference required';end if;end if;
 insert into public.payments(hospital_id,id,invoice_id,amount_minor,method,provider_reference,status) values(h,pay_id,i,amount,method_name,ref,'confirmed');
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'payments','PHARMACY_MANUAL_CONFIRM',pay_id::text);
 return pay_id;
end;$f$;

-- Hospital Admin may read released prescriptions only; existing restrictive
-- clinical release and session verification policies remain in force.
create policy hospital_admin_released_prescriptions on public.prescriptions for select to authenticated
using (released and kpm_private.clinical_ready(hospital_id) and kpm_private.has_role(hospital_id,array['hospital_admin']::public.staff_role[]));
