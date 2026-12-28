-- Per-hospital invoice address book and immutable invoice issue-time snapshots.
create table if not exists kpm_private.hospital_invoice_addresses(
 id uuid primary key default gen_random_uuid(),hospital_id uuid not null references public.hospitals(id),name text not null check(char_length(name) between 1 and 120),address text not null check(char_length(address) between 1 and 500),is_main boolean not null default false,active boolean not null default true,revision integer not null default 1,updated_at timestamptz not null default now(),updated_by uuid not null,check(not is_main or active)
);
alter table kpm_private.hospital_invoice_addresses enable row level security;
revoke all on kpm_private.hospital_invoice_addresses from public,anon,authenticated;
create unique index if not exists hospital_invoice_main_one on kpm_private.hospital_invoice_addresses(hospital_id) where is_main;
create unique index if not exists hospital_active_invoice_address_name on kpm_private.hospital_invoice_addresses(hospital_id,lower(name)) where active;
alter table public.invoices add column if not exists invoice_branch_id uuid,add column if not exists invoice_branch_name text,add column if not exists invoice_address text;
-- Existing invoices are intentionally not filled with current addresses.
create or replace function kpm_private.invoice_address_action(h uuid,op text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); editor boolean;issuer boolean; row_data kpm_private.hospital_invoice_addresses%rowtype; addr text; nm text; expected integer; b uuid;
begin
 if h is null or a is null or not coalesce(kpm_private.portal_session_verified(),false) then raise exception 'Verified account required' using errcode='42501';end if;
 editor:=exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=a and m.role='hospital_admin' and m.active) and kpm_private.subscription_current(h);
 issuer:=kpm_private.clinical_ready(h) and kpm_private.subscription_current(h) and ((kpm_private.has_role(h,array['accountant']::public.staff_role[]) and kpm_private.custom_module_allowed(h,'billing')) or (kpm_private.has_role(h,array['pharmacist']::public.staff_role[]) and kpm_private.custom_module_allowed(h,'pharmacy')));
 if op='options' then if not (coalesce(editor,false) or coalesce(issuer,false)) then raise exception 'Authorized invoice issuer required' using errcode='42501';end if;
 elsif not coalesce(editor,false) then raise exception 'Active Hospital Admin required' using errcode='42501';end if;
 if op in ('list','options') then return jsonb_build_object('addresses',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'name',x.name,'address',x.address,'is_main',x.is_main,'revision',x.revision) order by x.is_main desc,lower(x.name),x.id) from kpm_private.hospital_invoice_addresses x where x.hospital_id=h and x.active),'[]'::jsonb));end if;
 perform 1 from public.hospitals where id=h for update;if not found then raise exception 'Hospital unavailable';end if;
 expected:=(payload->>'expected_revision')::integer;addr:=btrim(coalesce(payload->>'address',''));nm:=btrim(coalesce(payload->>'name',''));
 if op='save_main' then
  if char_length(addr) not between 1 and 500 then raise exception 'Enter a main invoice address, maximum 500 characters';end if;
  select * into row_data from kpm_private.hospital_invoice_addresses x where x.hospital_id=h and x.is_main for update;
  if coalesce(row_data.revision,0) is distinct from expected then raise exception 'Address changed; refresh and review';end if;
  if not found then insert into kpm_private.hospital_invoice_addresses(hospital_id,name,address,is_main,updated_by) values(h,'Main branch',addr,true,a) returning * into row_data;
  else update kpm_private.hospital_invoice_addresses set address=addr,revision=revision+1,updated_by=a,updated_at=now() where id=row_data.id returning * into row_data;end if;
 elsif op='create' then
  if char_length(nm) not between 1 and 120 or char_length(addr) not between 1 and 500 or lower(nm)='main branch' then raise exception 'Enter a distinct branch name and address';end if;
  insert into kpm_private.hospital_invoice_addresses(hospital_id,name,address,updated_by) values(h,nm,addr,a) returning * into row_data;
 elsif op in ('edit','archive') then
  b:=(payload->>'id')::uuid;select * into row_data from kpm_private.hospital_invoice_addresses x where x.hospital_id=h and x.id=b and not x.is_main and x.active for update;
  if not found or row_data.revision is distinct from expected then raise exception 'Branch unavailable or changed; refresh and review';end if;
  if op='edit' then
   if char_length(nm) not between 1 and 120 or char_length(addr) not between 1 and 500 or lower(nm)='main branch' then raise exception 'Enter a distinct branch name and address';end if;
   update kpm_private.hospital_invoice_addresses set name=nm,address=addr,revision=revision+1,updated_by=a,updated_at=now() where id=b returning * into row_data;
  else update kpm_private.hospital_invoice_addresses set active=false,revision=revision+1,updated_by=a,updated_at=now() where id=b returning * into row_data;end if;
 else raise exception 'Unknown invoice address operation';end if;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,a,'hospital_invoice_address',upper(op),row_data.id::text);
 return jsonb_build_object('id',row_data.id,'name',row_data.name,'address',row_data.address,'revision',row_data.revision,'active',row_data.active,'is_main',row_data.is_main);
end $$;
create or replace function public.kpm_invoice_addresses(h uuid,op text,payload jsonb) returns jsonb language sql set search_path='' as $$select kpm_private.invoice_address_action(h,op,payload)$$;
-- Snapshot is selected in the same transaction as issuance; no per-user/global
-- branch preference that could race another tab. The existing issuance RPCs
-- retain their actual role, tenant, clinical and payment authorization checks.
create or replace function kpm_private.prepare_invoice_branch(h uuid,branch uuid,branch_revision integer) returns void language plpgsql security definer set search_path='' as $$
declare chosen kpm_private.hospital_invoice_addresses%rowtype;
begin
 perform kpm_private.invoice_address_action(h,'options','{}');
 perform 1 from public.hospitals where id=h for update;if not found then raise exception 'Hospital unavailable';end if;
 if branch is not null then
  select * into chosen from kpm_private.hospital_invoice_addresses x where x.hospital_id=h and x.id=branch and x.active for share;
  if not found or chosen.revision is distinct from branch_revision then raise exception 'Invoice address changed or unavailable. Refresh and choose the branch again';end if;
 end if;
 perform set_config('kpm.invoice_branch_selection',jsonb_build_object('hospital',h,'branch',branch)::text,true);
end $$;
create or replace function kpm_private.snapshot_invoice_address() returns trigger language plpgsql security definer set search_path='' as $$
declare selection jsonb;chosen kpm_private.hospital_invoice_addresses%rowtype;
begin
 -- Do not accept caller-supplied address facts; only server-managed rows.
 new.invoice_branch_id:=null;new.invoice_branch_name:=null;new.invoice_address:=null;
 selection:=nullif(current_setting('kpm.invoice_branch_selection',true),'')::jsonb;
 if selection->>'hospital'=new.hospital_id::text and selection->>'branch' is not null then
  select * into chosen from kpm_private.hospital_invoice_addresses x where x.hospital_id=new.hospital_id and x.id=(selection->>'branch')::uuid and x.active for share;
  if not found then raise exception 'Invoice branch unavailable';end if;
 else select * into chosen from kpm_private.hospital_invoice_addresses x where x.hospital_id=new.hospital_id and x.is_main and x.active for share;end if;
 if found then new.invoice_branch_id:=chosen.id;new.invoice_branch_name:=chosen.name;new.invoice_address:=chosen.address;end if;
 return new;
end $$;
create trigger snapshot_invoice_address before insert on public.invoices for each row execute function kpm_private.snapshot_invoice_address();
create or replace function kpm_private.protect_invoice_address() returns trigger language plpgsql set search_path='' as $$begin
 if (new.invoice_branch_id,new.invoice_branch_name,new.invoice_address) is distinct from (old.invoice_branch_id,old.invoice_branch_name,old.invoice_address) then raise exception 'Issued invoice address is immutable';end if;return new;end $$;
create trigger protect_invoice_address before update of invoice_branch_id,invoice_branch_name,invoice_address on public.invoices for each row execute function kpm_private.protect_invoice_address();
create or replace function public.kpm_issue_service_invoice_branch(h uuid,p uuid,description text,amount bigint,category text,branch uuid,branch_revision integer) returns uuid language plpgsql set search_path='' as $$declare result uuid;begin perform kpm_private.prepare_invoice_branch(h,branch,branch_revision);result:=public.kpm_issue_service_invoice(h,p,description,amount,category);perform set_config('kpm.invoice_branch_selection','',true);return result;end $$;
create or replace function public.kpm_clinical_charges_branch(h uuid,payload jsonb,branch uuid,branch_revision integer) returns jsonb language plpgsql set search_path='' as $$declare result jsonb;begin perform kpm_private.prepare_invoice_branch(h,branch,branch_revision);result:=public.kpm_clinical_charges(h,'issue',payload);perform set_config('kpm.invoice_branch_selection','',true);return result;end $$;
create or replace function public.kpm_pharmacy_bill_branch(h uuid,request_key uuid,lines jsonb,branch uuid,branch_revision integer) returns uuid language plpgsql set search_path='' as $$declare result uuid;begin perform kpm_private.prepare_invoice_branch(h,branch,branch_revision);result:=public.kpm_pharmacy_bill(h,request_key,lines);perform set_config('kpm.invoice_branch_selection','',true);return result;end $$;
revoke all on function kpm_private.invoice_address_action(uuid,text,jsonb),kpm_private.prepare_invoice_branch(uuid,uuid,integer),kpm_private.snapshot_invoice_address(),kpm_private.protect_invoice_address(),public.kpm_invoice_addresses(uuid,text,jsonb),public.kpm_issue_service_invoice_branch(uuid,uuid,text,bigint,text,uuid,integer),public.kpm_clinical_charges_branch(uuid,jsonb,uuid,integer),public.kpm_pharmacy_bill_branch(uuid,uuid,jsonb,uuid,integer) from public,anon,authenticated;
grant execute on function kpm_private.invoice_address_action(uuid,text,jsonb),kpm_private.prepare_invoice_branch(uuid,uuid,integer),public.kpm_invoice_addresses(uuid,text,jsonb),public.kpm_issue_service_invoice_branch(uuid,uuid,text,bigint,text,uuid,integer),public.kpm_clinical_charges_branch(uuid,jsonb,uuid,integer),public.kpm_pharmacy_bill_branch(uuid,uuid,jsonb,uuid,integer) to authenticated;
-- Only extend the existing authorized paid-invoice-copy payload; all checks unchanged.
CREATE OR REPLACE FUNCTION kpm_private.paid_invoice_copy(h uuid, i uuid, scope text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare admin boolean;accounts boolean;pharmacy boolean; patient uuid; ph_bill boolean; out_data jsonb; 
begin
 if scope is null or scope not in('all','pharmacy') or not kpm_private.clinical_ready(h) then raise exception 'Authorized invoice copy unavailable' using errcode='42501';end if;
 admin:=kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]) and kpm_private.custom_module_allowed(h,'pharmacy');
 accounts:=kpm_private.has_role(h,array['accountant']::public.staff_role[]) and kpm_private.custom_module_allowed(h,'billing');
 pharmacy:=kpm_private.has_role(h,array['pharmacist']::public.staff_role[]) and kpm_private.custom_module_allowed(h,'pharmacy');
 select inv.patient_id,exists(select 1 from public.pharmacy_dispensations d where d.hospital_id=h and d.invoice_id=inv.id) into patient,ph_bill
 from public.invoices inv where inv.hospital_id=h and inv.id=i and inv.status='issued' and inv.invoice_no not like 'DEMO-%';
 if not found or (scope='pharmacy' and not ph_bill)
 or not (accounts or (ph_bill and (admin or (pharmacy and kpm_private.pharmacy_invoice_allowed(h,i,patient)))))
 then raise exception 'Authorized invoice copy unavailable' using errcode='42501';end if;
 -- A cap avoids silently omitting items or producing an incomplete invoice.
 if (select count(*) from public.invoice_items where hospital_id=h and invoice_id=i)>500
 or (select count(*) from public.payments where hospital_id=h and invoice_id=i and status='confirmed')>500
 then raise exception 'Invoice exceeds local PDF size limit; ask billing administrator to review';end if;
 select jsonb_build_object(
 'invoice_id',inv.id,'invoice_no',inv.invoice_no,'hospital',coalesce(b.display_name,x.name),'registered_hospital',x.name,
 'issued_at',inv.created_at,'service_category',inv.service_category,'currency',inv.currency,
 'patient_name',p.full_name,'patient_id',p.id,'mrn',p.mrn,
 'invoice_branch_name',inv.invoice_branch_name,'invoice_address',inv.invoice_address,
 'items',item.rows,'payments',paid.rows,'total_minor',item.total,'paid_minor',paid.total,'balance_minor',greatest(item.total-paid.total,0))
 into out_data
 from public.invoices inv join public.hospitals x on x.id=inv.hospital_id
 left join kpm_private.hospital_branding b on b.hospital_id=inv.hospital_id
 join public.patients p on p.hospital_id=inv.hospital_id and p.id=inv.patient_id
 cross join lateral(select coalesce(jsonb_agg(jsonb_build_object('description',q.description,'quantity',q.quantity,'unit_minor',q.unit_amount_minor,'line_minor',q.quantity::numeric*q.unit_amount_minor) order by q.description,q.id),'[]'::jsonb) rows,
 coalesce(sum(q.quantity::numeric*q.unit_amount_minor),0) total from public.invoice_items q where q.hospital_id=h and q.invoice_id=i)item
 cross join lateral(select coalesce(jsonb_agg(jsonb_build_object('method',py.method,'amount_minor',py.amount_minor,'recorded_at',py.recorded_at) order by py.recorded_at,py.id),'[]'::jsonb) rows,
 coalesce(sum(py.amount_minor),0) total from public.payments py where py.hospital_id=h and py.invoice_id=i and py.status='confirmed')paid
 where inv.hospital_id=h and inv.id=i and inv.status='issued' and paid.total>0;
 if out_data is null then raise exception 'Invoice copy is available after a confirmed receipt';end if;
 return out_data || jsonb_build_object('availability',kpm_private.billing_invoice_items(h,i,scope)->'availability');
end;$function$
;
