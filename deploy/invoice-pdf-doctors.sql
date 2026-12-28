-- Paid patient invoice copy: include verified real doctor names only for billed records.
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
 -- Doctor names only from records actually billed on this invoice, and only
 -- same hospital/patient. Never infer a treating doctor from the patient roster.
 return out_data || jsonb_build_object('availability',kpm_private.billing_invoice_items(h,i,scope)->'availability',
 'doctor_names',coalesce((
 select jsonb_agg(names.display_name order by names.display_name)
 from (
 select distinct sp.display_name
 from (
  select en.clinician_id user_id from kpm_private.clinical_bill_sources src
  join public.encounters en on en.hospital_id=src.hospital_id and en.id=src.source_id and en.patient_id=patient
  where src.hospital_id=h and src.invoice_id=i and src.source_type='consultation'
  union
  select lo.ordered_by from kpm_private.clinical_bill_sources src
  join public.lab_orders lo on lo.hospital_id=src.hospital_id and lo.id=src.source_id and lo.patient_id=patient
  where src.hospital_id=h and src.invoice_id=i and src.source_type='laboratory'
  union
  select rx.prescriber_id from public.pharmacy_dispensations d
  join public.prescriptions rx on rx.hospital_id=d.hospital_id and rx.id=d.prescription_id and rx.patient_id=patient
  where d.hospital_id=h and d.invoice_id=i
 ) linked
 join public.staff_profiles sp on sp.hospital_id=h and sp.user_id=linked.user_id and sp.role='doctor'
 where nullif(btrim(sp.display_name),'') is not null
 ) names
 ),'[]'::jsonb));
end;$function$
;
