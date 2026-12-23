-- Production overlay: enforce MFA without broadening grants or changing the development environment.
create or replace function kpm_private.has_role(h uuid, roles public.staff_role[])
returns boolean language sql stable security definer set search_path to '' as $$
select coalesce((select auth.jwt()->>'aal')='aal2',false) and exists(select 1 from public.memberships m join public.hospitals x on x.id=m.hospital_id
where m.hospital_id=h and m.user_id=(select auth.uid()) and m.active and x.active and m.role=any(roles))
$$;
create or replace function kpm_private.is_platform_admin()
returns boolean language sql stable security definer set search_path to '' as $$
select coalesce((select auth.jwt()->>'aal')='aal2',false) and exists(select 1 from public.platform_admins where user_id=(select auth.uid()))
$$;
create policy require_production_mfa on public.appointments as restrictive for all to authenticated using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');
create policy require_production_mfa on public.care_assignments as restrictive for all to authenticated using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');
create policy require_production_mfa on public.demo_upi_claims as restrictive for all to authenticated using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');
create policy require_production_mfa on public.demo_upi_settings as restrictive for all to authenticated using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');
create policy require_production_mfa on public.departments as restrictive for all to authenticated using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');
create policy require_production_mfa on public.doctor_availability as restrictive for all to authenticated using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');
create policy require_production_mfa on public.encounters as restrictive for all to authenticated using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');
create policy require_production_mfa on public.followups as restrictive for all to authenticated using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');
create policy require_production_mfa on public.hospital_branches as restrictive for all to authenticated using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');
create policy require_production_mfa on public.hospital_integration_settings as restrictive for all to authenticated using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');
create policy require_production_mfa on public.hospitals as restrictive for all to authenticated using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');
create policy require_production_mfa on public.integration_demo_events as restrictive for all to authenticated using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');
create policy require_production_mfa on public.invoice_items as restrictive for all to authenticated using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');
create policy require_production_mfa on public.invoices as restrictive for all to authenticated using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');
create policy require_production_mfa on public.memberships as restrictive for all to authenticated using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');
create policy require_production_mfa on public.notifications as restrictive for all to authenticated using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');
create policy require_production_mfa on public.patient_accounts as restrictive for all to authenticated using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');
create policy require_production_mfa on public.patients as restrictive for all to authenticated using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');
create policy require_production_mfa on public.payments as restrictive for all to authenticated using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');
create policy require_production_mfa on public.platform_admins as restrictive for all to authenticated using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');
create policy require_production_mfa on public.prescriptions as restrictive for all to authenticated using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');
create policy require_production_mfa on public.reports as restrictive for all to authenticated using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');
create policy require_production_mfa on public.staff_profiles as restrictive for all to authenticated using ((select auth.jwt()->>'aal')='aal2') with check ((select auth.jwt()->>'aal')='aal2');
create policy require_production_mfa on storage.objects as restrictive for all to authenticated using (bucket_id <> 'kpm-medical-reports' or (select auth.jwt()->>'aal')='aal2') with check (bucket_id <> 'kpm-medical-reports' or (select auth.jwt()->>'aal')='aal2');

-- Subsequent advisor optimization.
alter policy require_production_mfa on public.appointments using (((select auth.jwt())->>'aal')='aal2') with check (((select auth.jwt())->>'aal')='aal2');
alter policy require_production_mfa on public.care_assignments using (((select auth.jwt())->>'aal')='aal2') with check (((select auth.jwt())->>'aal')='aal2');
alter policy require_production_mfa on public.demo_upi_claims using (((select auth.jwt())->>'aal')='aal2') with check (((select auth.jwt())->>'aal')='aal2');
alter policy require_production_mfa on public.demo_upi_settings using (((select auth.jwt())->>'aal')='aal2') with check (((select auth.jwt())->>'aal')='aal2');
alter policy require_production_mfa on public.departments using (((select auth.jwt())->>'aal')='aal2') with check (((select auth.jwt())->>'aal')='aal2');
alter policy require_production_mfa on public.doctor_availability using (((select auth.jwt())->>'aal')='aal2') with check (((select auth.jwt())->>'aal')='aal2');
alter policy require_production_mfa on public.encounters using (((select auth.jwt())->>'aal')='aal2') with check (((select auth.jwt())->>'aal')='aal2');
alter policy require_production_mfa on public.followups using (((select auth.jwt())->>'aal')='aal2') with check (((select auth.jwt())->>'aal')='aal2');
alter policy require_production_mfa on public.hospital_branches using (((select auth.jwt())->>'aal')='aal2') with check (((select auth.jwt())->>'aal')='aal2');
alter policy require_production_mfa on public.hospital_integration_settings using (((select auth.jwt())->>'aal')='aal2') with check (((select auth.jwt())->>'aal')='aal2');
alter policy require_production_mfa on public.hospitals using (((select auth.jwt())->>'aal')='aal2') with check (((select auth.jwt())->>'aal')='aal2');
alter policy require_production_mfa on public.integration_demo_events using (((select auth.jwt())->>'aal')='aal2') with check (((select auth.jwt())->>'aal')='aal2');
alter policy require_production_mfa on public.invoice_items using (((select auth.jwt())->>'aal')='aal2') with check (((select auth.jwt())->>'aal')='aal2');
alter policy require_production_mfa on public.invoices using (((select auth.jwt())->>'aal')='aal2') with check (((select auth.jwt())->>'aal')='aal2');
alter policy require_production_mfa on public.memberships using (((select auth.jwt())->>'aal')='aal2') with check (((select auth.jwt())->>'aal')='aal2');
alter policy require_production_mfa on public.notifications using (((select auth.jwt())->>'aal')='aal2') with check (((select auth.jwt())->>'aal')='aal2');
alter policy require_production_mfa on public.patient_accounts using (((select auth.jwt())->>'aal')='aal2') with check (((select auth.jwt())->>'aal')='aal2');
alter policy require_production_mfa on public.patients using (((select auth.jwt())->>'aal')='aal2') with check (((select auth.jwt())->>'aal')='aal2');
alter policy require_production_mfa on public.payments using (((select auth.jwt())->>'aal')='aal2') with check (((select auth.jwt())->>'aal')='aal2');
alter policy require_production_mfa on public.platform_admins using (((select auth.jwt())->>'aal')='aal2') with check (((select auth.jwt())->>'aal')='aal2');
alter policy require_production_mfa on public.prescriptions using (((select auth.jwt())->>'aal')='aal2') with check (((select auth.jwt())->>'aal')='aal2');
alter policy require_production_mfa on public.reports using (((select auth.jwt())->>'aal')='aal2') with check (((select auth.jwt())->>'aal')='aal2');
alter policy require_production_mfa on public.staff_profiles using (((select auth.jwt())->>'aal')='aal2') with check (((select auth.jwt())->>'aal')='aal2');
alter policy require_production_mfa on storage.objects using (bucket_id <> 'kpm-medical-reports' or ((select auth.jwt())->>'aal')='aal2') with check (bucket_id <> 'kpm-medical-reports' or ((select auth.jwt())->>'aal')='aal2');
