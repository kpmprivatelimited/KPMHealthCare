-- Development workflow permissions; retain hospital and patient boundaries.
create function kpm_private.can_schedule(h uuid,p uuid,d uuid) returns boolean language sql stable security definer set search_path='' as $$
 select kpm_private.has_role(h,array['hospital_admin','receptionist']::public.staff_role[]) and exists (
 select 1 from public.care_assignments a join public.memberships m on m.hospital_id=a.hospital_id and m.user_id=a.user_id
 where a.hospital_id=h and a.patient_id=p and a.user_id=d and a.active and m.active and m.role='doctor');
$$;
revoke all on function kpm_private.can_schedule(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function kpm_private.can_schedule(uuid,uuid,uuid) to authenticated;
create function kpm_private.visible_doctor(h uuid,d uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists (select 1 from public.memberships m where m.hospital_id=h and m.user_id=d and m.role='doctor' and m.active)
 and (kpm_private.has_role(h,array['hospital_admin','receptionist']::public.staff_role[]) or exists (
 select 1 from public.appointments a where a.hospital_id=h and a.doctor_id=d and kpm_private.is_patient(h,a.patient_id)));
$$;
revoke all on function kpm_private.visible_doctor(uuid,uuid) from public,anon,authenticated;
grant execute on function kpm_private.visible_doctor(uuid,uuid) to authenticated;
create policy workflow_doctor_names on public.staff_profiles for select to authenticated using (role='doctor' and kpm_private.visible_doctor(hospital_id,user_id));
grant insert on public.appointments to authenticated;
grant update(status) on public.appointments to authenticated;
create policy workflow_schedule on public.appointments for insert to authenticated with check (status='scheduled' and kpm_private.can_schedule(hospital_id,patient_id,doctor_id));
create policy workflow_appointment_status on public.appointments for update to authenticated
 using (status='scheduled' and (kpm_private.has_role(hospital_id,array['hospital_admin','receptionist']::public.staff_role[]) or (doctor_id=auth.uid() and kpm_private.assigned(hospital_id,patient_id,array['doctor']::public.staff_role[]))))
 with check (status in ('completed','cancelled') and (kpm_private.has_role(hospital_id,array['hospital_admin','receptionist']::public.staff_role[]) or (doctor_id=auth.uid() and kpm_private.assigned(hospital_id,patient_id,array['doctor']::public.staff_role[]))));
grant update(completed) on public.followups to authenticated;
create policy workflow_followup_complete on public.followups for update to authenticated using (not completed and kpm_private.assigned(hospital_id,patient_id,array['doctor','nurse']::public.staff_role[])) with check (completed and kpm_private.assigned(hospital_id,patient_id,array['doctor','nurse']::public.staff_role[]));
grant update(released) on public.prescriptions to authenticated;
create policy workflow_prescription_release on public.prescriptions for update to authenticated using (not released and prescriber_id=auth.uid() and kpm_private.assigned(hospital_id,patient_id,array['doctor']::public.staff_role[])) with check (released and prescriber_id=auth.uid() and kpm_private.assigned(hospital_id,patient_id,array['doctor']::public.staff_role[]));
grant update(released) on public.reports to authenticated;
create policy workflow_report_release on public.reports for update to authenticated using (not released and uploaded_by=auth.uid() and kpm_private.assigned(hospital_id,patient_id,array['doctor','lab_technician']::public.staff_role[])) with check (released and uploaded_by=auth.uid() and kpm_private.assigned(hospital_id,patient_id,array['doctor','lab_technician']::public.staff_role[]) and exists(select 1 from storage.objects o where o.bucket_id='kpm-medical-reports' and o.name=object_path));
create function kpm_private.demo_invoice(h uuid,p uuid,description text,amount bigint) returns uuid language plpgsql security definer set search_path='' as $$
declare i uuid:=gen_random_uuid();
begin
 if not kpm_private.has_role(h,array['accountant']::public.staff_role[]) or not exists(select 1 from public.patients where hospital_id=h and id=p) then raise exception 'Not authorized' using errcode='42501'; end if;
 if amount is null or amount<1 or amount>100000000 or description is null or length(trim(description)) not between 1 and 150 then raise exception 'Invalid demo invoice'; end if;
 insert into public.invoices(hospital_id,id,patient_id,invoice_no,status) values(h,i,p,'DEMO-'||i::text,'issued');
 insert into public.invoice_items(hospital_id,invoice_id,description,quantity,unit_amount_minor) values(h,i,description,1,amount);
 return i;
end;$$;
create function kpm_private.demo_payment(h uuid,i uuid,amount bigint,payment_method text) returns uuid language plpgsql security definer set search_path='' as $$
declare balance numeric; payment_id uuid:=gen_random_uuid();
begin
 if not kpm_private.has_role(h,array['accountant']::public.staff_role[]) then raise exception 'Not authorized' using errcode='42501'; end if;
 perform 1 from public.invoices where hospital_id=h and id=i and status='issued' and invoice_no like 'DEMO-%' for update;
 if not found then raise exception 'Demo invoice unavailable'; end if;
 select coalesce(sum(quantity::numeric*unit_amount_minor),0) - (select coalesce(sum(amount_minor),0) from public.payments where hospital_id=h and invoice_id=i and status='confirmed') into balance from public.invoice_items where hospital_id=h and invoice_id=i;
 if amount is null or amount<1 or amount>balance or payment_method is null or payment_method not in ('cash','upi','card','bank','insurance') then raise exception 'Invalid demo payment or amount exceeds balance'; end if;
 insert into public.payments(hospital_id,id,invoice_id,amount_minor,method,provider_reference,status) values(h,payment_id,i,amount,payment_method,'DEMO-'||payment_id::text,'confirmed');
 return payment_id;
end;$$;
revoke all on function kpm_private.demo_invoice(uuid,uuid,text,bigint),kpm_private.demo_payment(uuid,uuid,bigint,text) from public,anon,authenticated;
grant execute on function kpm_private.demo_invoice(uuid,uuid,text,bigint),kpm_private.demo_payment(uuid,uuid,bigint,text) to authenticated;
create function public.create_demo_invoice(h uuid,p uuid,description text,amount bigint) returns uuid language sql security invoker set search_path='' as $$ select kpm_private.demo_invoice(h,p,description,amount) $$;
create function public.record_demo_payment(h uuid,i uuid,amount bigint,payment_method text) returns uuid language sql security invoker set search_path='' as $$ select kpm_private.demo_payment(h,i,amount,payment_method) $$;
revoke all on function public.create_demo_invoice(uuid,uuid,text,bigint),public.record_demo_payment(uuid,uuid,bigint,text) from public,anon,authenticated;
grant execute on function public.create_demo_invoice(uuid,uuid,text,bigint),public.record_demo_payment(uuid,uuid,bigint,text) to authenticated;
