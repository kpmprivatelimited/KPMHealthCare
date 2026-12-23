-- Preserve existing policy semantics; cache the authenticated user ID per statement.

alter policy workflow_appointment_status on public.appointments
using (status='scheduled' and (kpm_private.has_role(hospital_id,array['hospital_admin','receptionist']::public.staff_role[]) or (doctor_id=(select auth.uid()) and kpm_private.assigned(hospital_id,patient_id,array['doctor']::public.staff_role[]))))
with check (status in ('completed','cancelled') and (kpm_private.has_role(hospital_id,array['hospital_admin','receptionist']::public.staff_role[]) or (doctor_id=(select auth.uid()) and kpm_private.assigned(hospital_id,patient_id,array['doctor']::public.staff_role[]))));
alter policy demo_upi_claim_submit on public.demo_upi_claims
with check (submitted_by=(select auth.uid()) and status='pending' and reviewed_by is null and reviewed_at is null and kpm_private.invoice_read(hospital_id,invoice_id) and exists (select 1 from public.invoices i where i.hospital_id=demo_upi_claims.hospital_id and i.id=demo_upi_claims.invoice_id and i.status='issued' and i.invoice_no like 'DEMO-%'));
alter policy availability_read on public.doctor_availability
using (kpm_private.has_role(hospital_id,array['hospital_admin','receptionist']::public.staff_role[]) or (doctor_id=(select auth.uid()) and kpm_private.has_role(hospital_id,array['doctor']::public.staff_role[])));
alter policy integration_events_admin_insert on public.integration_demo_events
with check (actor_id=(select auth.uid()) and outcome='simulated_only' and kpm_private.has_role(hospital_id,array['hospital_admin']::public.staff_role[]) and exists (select 1 from public.hospital_integration_settings s where s.hospital_id=integration_demo_events.hospital_id and s.channel=integration_demo_events.channel and s.provider=integration_demo_events.provider));
alter policy workflow_prescription_release on public.prescriptions
using (not released and prescriber_id=(select auth.uid()) and kpm_private.assigned(hospital_id,patient_id,array['doctor']::public.staff_role[]))
with check (released and prescriber_id=(select auth.uid()) and kpm_private.assigned(hospital_id,patient_id,array['doctor']::public.staff_role[]));
alter policy workflow_report_release on public.reports
using (not released and uploaded_by=(select auth.uid()) and kpm_private.assigned(hospital_id,patient_id,array['doctor','lab_technician']::public.staff_role[]))
with check (released and uploaded_by=(select auth.uid()) and kpm_private.assigned(hospital_id,patient_id,array['doctor','lab_technician']::public.staff_role[]) and exists (select 1 from storage.objects o where o.bucket_id='kpm-medical-reports' and o.name=reports.object_path));
alter policy staff_profiles_read on public.staff_profiles
using (kpm_private.has_role(hospital_id,array['hospital_admin']::public.staff_role[]) or (user_id=(select auth.uid()) and kpm_private.has_role(hospital_id,array[role])) or (role='doctor' and kpm_private.visible_doctor(hospital_id,user_id)));
drop policy workflow_doctor_names on public.staff_profiles;
