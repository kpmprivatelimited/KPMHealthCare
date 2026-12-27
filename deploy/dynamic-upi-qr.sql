-- Amount-specific UPI QR. New configuration requires Hospital Admin's independent bank-account verification.
-- Legacy verified QR records remain intact until the admin explicitly saves dynamic UPI details.
alter table kpm_private.hospital_upi_settings alter column qr_path drop not null;
alter table kpm_private.hospital_upi_settings add column dynamic_enabled boolean not null default false;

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

-- Collection decisions never count as money. Confirmed payments remain the only receipts.
create table kpm_private.invoice_collection_state (
 hospital_id uuid not null,invoice_id uuid not null,
 state text not null check(state in ('pending','hold')),
 method_name text not null check(method_name in ('cash','upi')),
 actor_id uuid not null, updated_at timestamptz not null default now(),
 primary key(hospital_id,invoice_id),
 foreign key(hospital_id,invoice_id) references public.invoices(hospital_id,id)
);
alter table kpm_private.invoice_collection_state enable row level security;
revoke all on kpm_private.invoice_collection_state from public,anon,authenticated;
create function kpm_private.billing_counter_action(h uuid,op text,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare admin boolean;accounts boolean;pharmacy boolean;term text;invoice_key uuid;patient uuid;is_pharmacy boolean;balance numeric;decision text;method_value text;rows jsonb;
begin
 if not kpm_private.clinical_ready(h) then raise exception 'Verified hospital clinical access required' using errcode='42501';end if;
 admin:=kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]);
 accounts:=kpm_private.has_role(h,array['accountant']::public.staff_role[]);
 pharmacy:=kpm_private.has_role(h,array['pharmacist']::public.staff_role[]);
 if not(admin or accounts or pharmacy) then raise exception 'Authorized billing or pharmacy staff required' using errcode='42501';end if;
 if op='list' then
  term:=lower(btrim(coalesce(payload->>'search','')));
  if length(term)>120 then raise exception 'Search too long';end if;
  select coalesce(jsonb_agg(to_jsonb(q) order by q.balance_minor desc,q.created_at desc),'[]'::jsonb) into rows from (
   select i.id,i.invoice_no,i.service_category,i.created_at,p.id as patient_id,p.full_name,p.mrn,p.phone,
    coalesce(t.total,0) as total_minor,coalesce(v.paid,0) as paid_minor,greatest(coalesce(t.total,0)-coalesce(v.paid,0),0) as balance_minor,
    case when coalesce(t.total,0)<=coalesce(v.paid,0) then 'received' else coalesce(s.state,'pending') end as collection_state,
    s.method_name,pay.pharmacy_bill,(accounts or (pay.pharmacy_bill and (admin or (pharmacy and kpm_private.assigned(h,p.id,array['pharmacist']::public.staff_role[]))))) as can_collect
   from public.invoices i join public.patients p on p.hospital_id=i.hospital_id and p.id=i.patient_id
   left join lateral(select sum(x.quantity::numeric*x.unit_amount_minor) total from public.invoice_items x where x.hospital_id=h and x.invoice_id=i.id)t on true
   left join lateral(select sum(x.amount_minor) paid from public.payments x where x.hospital_id=h and x.invoice_id=i.id and x.status='confirmed')v on true
   left join lateral(select exists(select 1 from public.pharmacy_dispensations d where d.hospital_id=h and d.invoice_id=i.id) pharmacy_bill)pay on true
   left join kpm_private.invoice_collection_state s on s.hospital_id=h and s.invoice_id=i.id
   where i.hospital_id=h and i.status='issued' and i.invoice_no not like 'DEMO-%'
   and (admin or accounts or (pharmacy and pay.pharmacy_bill and kpm_private.assigned(h,p.id,array['pharmacist']::public.staff_role[])))
   and (coalesce(payload->>'scope','all')<>'pharmacy' or pay.pharmacy_bill)
   and (term='' or position(term in lower(p.full_name))>0 or position(term in lower(p.mrn))>0
    or term=p.id::text or position(term in lower(i.invoice_no))>0 or (length(regexp_replace(term,'[^0-9]','','g'))>=4 and position(regexp_replace(term,'[^0-9]','','g') in regexp_replace(coalesce(p.phone,''),'[^0-9]','','g'))>0))
   order by greatest(coalesce(t.total,0)-coalesce(v.paid,0),0)>0 desc,i.created_at desc limit 100
  ) q;
  return rows;
 end if;
 if op<>'state' then raise exception 'Billing counter action unavailable';end if;
 invoice_key:=(payload->>'invoice_id')::uuid;decision:=payload->>'state';method_value:=payload->>'method';
 if decision is null or decision not in ('pending','hold') or method_value is null or method_value not in ('cash','upi') then raise exception 'Choose pending or hold and a payment method';end if;
 select i.patient_id,exists(select 1 from public.pharmacy_dispensations d where d.hospital_id=h and d.invoice_id=i.id) into patient,is_pharmacy from public.invoices i where i.hospital_id=h and i.id=invoice_key and i.status='issued' and i.invoice_no not like 'DEMO-%' for update;
 if not found or not(accounts or(is_pharmacy and(admin or(pharmacy and kpm_private.assigned(h,patient,array['pharmacist']::public.staff_role[]))))) then raise exception 'Authorized issued invoice unavailable' using errcode='42501';end if;
 select coalesce(sum(x.quantity::numeric*x.unit_amount_minor),0)-(select coalesce(sum(p.amount_minor),0) from public.payments p where p.hospital_id=h and p.invoice_id=invoice_key and p.status='confirmed') into balance from public.invoice_items x where x.hospital_id=h and x.invoice_id=invoice_key;
 if balance<=0 then raise exception 'Invoice has no outstanding balance';end if;
 insert into kpm_private.invoice_collection_state(hospital_id,invoice_id,state,method_name,actor_id) values(h,invoice_key,decision,method_value,auth.uid())
 on conflict(hospital_id,invoice_id) do update set state=excluded.state,method_name=excluded.method_name,actor_id=excluded.actor_id,updated_at=now();
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'invoice_collection','MARK_'||upper(decision),invoice_key::text);
 return jsonb_build_object('ok',true,'state',decision,'balance_minor',balance);
end;$f$;
revoke all on function kpm_private.billing_counter_action(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function kpm_private.billing_counter_action(uuid,text,jsonb) to authenticated;
create function public.kpm_billing_counter(h uuid,op text,payload jsonb) returns jsonb language sql security invoker set search_path='' as $f$ select kpm_private.billing_counter_action(h,op,payload) $f$;
revoke all on function public.kpm_billing_counter(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.kpm_billing_counter(uuid,text,jsonb) to authenticated;
