-- Itemized invoice data for local PDF generation, only after a confirmed
-- receipt. No document is stored or sent by this RPC. No financial writes.
create function kpm_private.paid_invoice_copy(h uuid,i uuid,scope text) returns jsonb
language plpgsql stable security definer set search_path='' as $f$
declare admin boolean;accounts boolean;pharmacy boolean; patient uuid; ph_bill boolean; out_data jsonb; 
begin
 if scope is null or scope not in('all','pharmacy') or not kpm_private.clinical_ready(h) then raise exception 'Authorized invoice copy unavailable' using errcode='42501';end if;
 admin:=kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]) and kpm_private.custom_module_allowed(h,'pharmacy');
 accounts:=kpm_private.has_role(h,array['accountant']::public.staff_role[]) and kpm_private.custom_module_allowed(h,'billing');
 pharmacy:=kpm_private.has_role(h,array['pharmacist']::public.staff_role[]) and kpm_private.custom_module_allowed(h,'pharmacy');
 select inv.patient_id,exists(select 1 from public.pharmacy_dispensations d where d.hospital_id=h and d.invoice_id=inv.id) into patient,ph_bill
 from public.invoices inv where inv.hospital_id=h and inv.id=i and inv.status='issued' and inv.invoice_no not like 'DEMO-%';
 if not found or (scope='pharmacy' and not ph_bill)
 or not (accounts or (ph_bill and (admin or (pharmacy and kpm_private.assigned(h,patient,array['pharmacist']::public.staff_role[])))))
 then raise exception 'Authorized invoice copy unavailable' using errcode='42501';end if;
 -- A cap avoids silently omitting items or producing an incomplete invoice.
 if (select count(*) from public.invoice_items where hospital_id=h and invoice_id=i)>500
 or (select count(*) from public.payments where hospital_id=h and invoice_id=i and status='confirmed')>500
 then raise exception 'Invoice exceeds local PDF size limit; ask billing administrator to review';end if;
 select jsonb_build_object(
 'invoice_id',inv.id,'invoice_no',inv.invoice_no,'hospital',coalesce(b.display_name,x.name),'registered_hospital',x.name,
 'issued_at',inv.created_at,'service_category',inv.service_category,'currency',inv.currency,
 'patient_name',p.full_name,'patient_id',p.id,'mrn',p.mrn,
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
 return out_data;
end;$f$;
revoke all on function kpm_private.paid_invoice_copy(uuid,uuid,text) from public,anon,authenticated;
grant execute on function kpm_private.paid_invoice_copy(uuid,uuid,text) to authenticated;
create function public.kpm_paid_invoice_copy(h uuid,i uuid,scope text) returns jsonb language sql stable security invoker set search_path='' as $f$
 select kpm_private.paid_invoice_copy(h,i,scope)
$f$;
revoke all on function public.kpm_paid_invoice_copy(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.kpm_paid_invoice_copy(uuid,uuid,text) to authenticated;
