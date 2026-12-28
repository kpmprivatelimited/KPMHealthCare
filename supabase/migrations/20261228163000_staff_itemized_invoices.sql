-- New manual service bills only. Historical and pharmacy invoices are unchanged.
set local lock_timeout = '4s';
alter table public.invoices add column staff_breakdown jsonb, add column staff_request uuid;
create unique index invoices_staff_request_idx on public.invoices(hospital_id,staff_request)
 where staff_request is not null;

create function kpm_private.issue_itemized_invoice(
 h uuid, p uuid, category text, branch uuid, branch_revision integer,
 lines jsonb, discount_minor bigint, request_key uuid
) returns uuid language plpgsql security definer set search_path='' as $$
declare
 entry jsonb; qty integer; rate bigint; subtotal bigint:=0; remaining bigint;
 line_due bigint; first_qty integer; invoice uuid; normalized jsonb:='[]'::jsonb;
 snapshot jsonb; prior public.invoices%rowtype; is_first boolean:=true;
begin
 if auth.uid() is null or h is null or p is null or request_key is null
    or kpm_private.custom_module_allowed(h,'billing') is not true
    or kpm_private.clinical_ready(h) is not true
    or kpm_private.has_role(h,array['accountant']::public.staff_role[]) is not true
 then raise exception 'Billing access required' using errcode='42501'; end if;
 if jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines) not between 1 and 30
    or discount_minor is null or discount_minor < 0
 then raise exception 'Check the service list and discount'; end if;
 for entry in select value from jsonb_array_elements(lines) loop
   if jsonb_typeof(entry->'description') is distinct from 'string'
     or length(btrim(entry->>'description')) not between 1 and 150
     or entry->>'description' ~ '[[:cntrl:]]'
     or coalesce(entry->>'quantity','') !~ '^[1-9][0-9]{0,4}$'
     or coalesce(entry->>'unit_minor','') !~ '^[1-9][0-9]{0,8}$'
   then raise exception 'Invalid service line'; end if;
   qty:=(entry->>'quantity')::int; rate:=(entry->>'unit_minor')::bigint;
   subtotal:=subtotal+qty*rate;
   if subtotal>100000000 then raise exception 'Invoice exceeds the service limit'; end if;
   normalized:=normalized||jsonb_build_array(jsonb_build_object('description',btrim(entry->>'description'),
     'quantity',qty,'unit_minor',rate,'line_minor',qty*rate));
 end loop;
 if discount_minor>=subtotal then raise exception 'Discount must be below subtotal'; end if;
 snapshot:=jsonb_build_object('items',normalized,'subtotal_minor',subtotal,'discount_minor',discount_minor);
 -- Serialize retries for the same request. Do not reissue if the response was lost.
 perform pg_advisory_xact_lock(hashtextextended(h::text||request_key::text,0));
 select * into prior from public.invoices x where x.hospital_id=h and x.staff_request=request_key;
 if found then
   if prior.patient_id is distinct from p or prior.staff_breakdown is distinct from snapshot
      or prior.service_category is distinct from category or prior.invoice_branch_id is distinct from branch
      or prior.status <> 'issued' then raise exception 'Invoice request already used. Check the invoice list.'; end if;
   return prior.id;
 end if;
 -- Existing checks, branch snapshot, subscription and audit triggers run normally.
 invoice:=public.kpm_issue_service_invoice_branch(h,p,normalized->0->>'description',
      subtotal-discount_minor,category,branch,branch_revision);
 update public.invoices set staff_breakdown=snapshot, staff_request=request_key
 where hospital_id=h and id=invoice and patient_id=p and status='issued';
 if not found then raise exception 'Invoice unavailable'; end if;
 -- Keep ledger lines non-negative. Allocate the discount from the last service
 -- backwards, splitting units by one paise only when division is uneven.
 remaining:=subtotal-discount_minor;
 for entry in select value from jsonb_array_elements(normalized) loop
   qty:=(entry->>'quantity')::int;
   line_due:=least(remaining,(entry->>'line_minor')::bigint);
   remaining:=remaining-line_due;
   rate:=line_due/qty;
   first_qty:=qty-(line_due%qty)::integer;
   if is_first then
     update public.invoice_items set quantity=first_qty,unit_amount_minor=rate
     where hospital_id=h and invoice_id=invoice;
     if not found then raise exception 'Missing first invoice line'; end if;
     is_first:=false;
   else
     insert into public.invoice_items(hospital_id,invoice_id,description,quantity,unit_amount_minor)
     values(h,invoice,entry->>'description',first_qty,rate);
   end if;
   if qty>first_qty then
     insert into public.invoice_items(hospital_id,invoice_id,description,quantity,unit_amount_minor)
     values(h,invoice,entry->>'description',qty-first_qty,rate+1);
   end if;
 end loop;
 if remaining<>0 or (select sum(quantity::bigint*unit_amount_minor) from public.invoice_items
   where hospital_id=h and invoice_id=invoice) is distinct from (subtotal-discount_minor)::numeric
 then raise exception 'Invoice did not reconcile'; end if;
 return invoice;
end $$;
create function public.kpm_issue_itemized_invoice(h uuid,p uuid,category text,branch uuid,branch_revision integer,
 lines jsonb,discount_minor bigint,request_key uuid)
 returns uuid language sql security invoker set search_path='' as $$
 select kpm_private.issue_itemized_invoice(h,p,category,branch,branch_revision,lines,discount_minor,request_key)
$$;
revoke all on function kpm_private.issue_itemized_invoice(uuid,uuid,text,uuid,integer,jsonb,bigint,uuid) from public,anon,authenticated;
revoke all on function public.kpm_issue_itemized_invoice(uuid,uuid,text,uuid,integer,jsonb,bigint,uuid) from public,anon,authenticated;
grant execute on function kpm_private.issue_itemized_invoice(uuid,uuid,text,uuid,integer,jsonb,bigint,uuid) to authenticated;
grant execute on function public.kpm_issue_itemized_invoice(uuid,uuid,text,uuid,integer,jsonb,bigint,uuid) to authenticated;
notify pgrst,'reload schema';
