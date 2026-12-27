-- Temporary opt-in MFA for confirmed, password-authenticated accounts.
-- Requiring MFA again is a single server-side policy change.
create function kpm_private.portal_mfa_required() returns boolean
language sql stable set search_path='' as $$ select false $$;
revoke all on function kpm_private.portal_mfa_required() from public,anon;
grant execute on function kpm_private.portal_mfa_required() to authenticated;

create function kpm_private.portal_session_verified() returns boolean
language sql stable security definer set search_path='' as $check$
 select case
  when auth.uid() is null then false
  when auth.jwt()->>'aal'='aal2' then true
  when kpm_private.portal_mfa_required() then false
  else coalesce(auth.jwt()->>'aal'='aal1'
   and (auth.jwt()->'amr') @> '[{"method":"password"}]'::jsonb
   and exists (
     select 1 from auth.users u join auth.sessions s on s.user_id=u.id
     where u.id=auth.uid() and s.id::text=auth.jwt()->>'session_id'
       and (s.not_after is null or s.not_after>now())
       and u.email_confirmed_at is not null and coalesce(u.encrypted_password,'')<>''
       and not coalesce(u.is_anonymous,false) and u.deleted_at is null
       and (u.banned_until is null or u.banned_until<=now())
       and coalesce(u.raw_app_meta_data->>'kpm_password_pending','false')<>'true'
       and not exists(select 1 from auth.mfa_factors f where f.user_id=u.id and f.status='verified')
   ),false) end
$check$;
revoke all on function kpm_private.portal_session_verified() from public,anon;
grant execute on function kpm_private.portal_session_verified() to authenticated;
CREATE OR REPLACE FUNCTION kpm_private.clinical_ready(h uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select kpm_private.portal_session_verified() and exists (
 select 1 from kpm_private.clinical_release_approvals a join public.hospitals x on x.id=a.hospital_id
 join public.memberships m on m.hospital_id=x.id
 where a.hospital_id=h and x.active and m.active and m.user_id=(select auth.uid()))
$function$
;
CREATE OR REPLACE FUNCTION kpm_private.review_patient_account(h uuid, p uuid, activate boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare target uuid;
begin
 if activate is null or not kpm_private.clinical_ready(h) or not kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]) then raise exception 'Not authorized' using errcode='42501'; end if;
 select user_id into target from public.patient_accounts where hospital_id=h and patient_id=p for update;
 if not found then raise exception 'Account unavailable';end if;
 if activate and (not exists(select 1 from auth.users where id=target and email_confirmed_at is not null and coalesce(encrypted_password,'')<>'' and not coalesce(is_anonymous,false)) or (kpm_private.portal_mfa_required() and not exists(select 1 from auth.mfa_factors where user_id=target and status='verified' and factor_type='totp'))) then raise exception 'Patient must verify email, password and authenticator';end if;
 update public.memberships set active=activate where hospital_id=h and user_id=target and role='patient';
 if not found then raise exception 'Account unavailable';end if;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'patient_account',case when activate then 'APPROVE' else 'REVOKE' end,p::text);
end $function$
;
CREATE OR REPLACE FUNCTION kpm_private.review_active_staff(h uuid, target uuid, r staff_role, activate boolean, display text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if activate is null or target=auth.uid() or r not in ('doctor','nurse','receptionist','accountant','pharmacist','lab_technician') or not kpm_private.clinical_ready(h) or not kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]) then raise exception 'Not authorized' using errcode='42501';end if;
 perform 1 from public.memberships where hospital_id=h and user_id=target and role=r for update;
 if not found then raise exception 'Staff account unavailable';end if;
 if activate then
 if display is null or length(btrim(display)) not between 2 and 100 or not exists(select 1 from auth.users where id=target and email_confirmed_at is not null and coalesce(encrypted_password,'')<>'' and not coalesce(is_anonymous,false) and coalesce(raw_app_meta_data->>'kpm_password_pending','false')<>'true') or (kpm_private.portal_mfa_required() and not exists(select 1 from auth.mfa_factors where user_id=target and status='verified' and factor_type='totp')) then raise exception 'Staff must verify account and authenticator, with a display name';end if;
 insert into public.staff_profiles(hospital_id,user_id,role,display_name) values(h,target,r,btrim(display)) on conflict(hospital_id,user_id,role) do update set display_name=excluded.display_name;
 end if;
 update public.memberships set active=activate where hospital_id=h and user_id=target and role=r;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'staff_onboarding_'||r::text,case when activate then 'APPROVE' else 'REVOKE' end,target::text);
end $function$
;
CREATE OR REPLACE FUNCTION kpm_private.activate_clinical_admin(h uuid, target uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid := auth.uid();
begin
  if actor is null or target is null or h is null or actor=target
     or not kpm_private.portal_session_verified()
     or not exists(select 1 from public.platform_admins p where p.user_id=actor)
     or not exists(select 1 from auth.users u where u.id=actor and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false))
  then raise exception 'Verified Super Admin required' using errcode='42501'; end if;
  perform 1 from public.hospitals x where x.id=h and x.active for share;
  if not found then raise exception 'Hospital clinical release pending' using errcode='42501'; end if;
  perform 1 from kpm_private.clinical_release_approvals a where a.hospital_id=h
    and a.security_reviewed and a.privacy_reviewed and a.recovery_tested
    and a.clinical_accepted and a.billing_reconciled for share;
  if not found then raise exception 'Clinical release evidence pending' using errcode='42501'; end if;
  perform 1 from public.memberships m where m.hospital_id=h and m.user_id=target and m.role='hospital_admin' for update;
  if not found then raise exception 'Administrator membership unavailable' using errcode='42501'; end if;
  if not coalesce((select a.operation='APPROVE' from public.audit_events a where a.hospital_id=h and a.record_id=target::text and a.entity='hospital_admin_onboarding' order by a.id desc limit 1),false)
    or not exists(select 1 from auth.users u where u.id=target and u.email_confirmed_at is not null and coalesce(u.encrypted_password,'')<>'' and not coalesce(u.is_anonymous,false) and coalesce(u.raw_app_meta_data->>'kpm_password_pending','false')<>'true')
    or (kpm_private.portal_mfa_required() and not exists(select 1 from auth.mfa_factors f where f.user_id=target and f.status='verified' and f.factor_type='totp'))
  then raise exception 'Administrator onboarding or authenticator verification pending' using errcode='42501'; end if;
  update public.memberships m set active=true where m.hospital_id=h and m.user_id=target and m.role='hospital_admin' and not m.active;
  if found then
    insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'clinical_admin_activation','APPROVE',target::text);
  end if;
end;
$function$
;
CREATE OR REPLACE FUNCTION kpm_private.is_platform_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
select kpm_private.portal_session_verified() and exists(select 1 from public.platform_admins where user_id=(select auth.uid()))
$function$
;
CREATE OR REPLACE FUNCTION kpm_private.has_role(h uuid, roles staff_role[])
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
select kpm_private.portal_session_verified() and exists(select 1 from public.memberships m join public.hospitals x on x.id=m.hospital_id
where m.hospital_id=h and m.user_id=(select auth.uid()) and m.active and x.active and m.role=any(roles))
$function$
;
alter policy require_production_mfa on public.appointments using ((select kpm_private.portal_session_verified())) with check ((select kpm_private.portal_session_verified()));
alter policy require_production_mfa on public.care_assignments using ((select kpm_private.portal_session_verified())) with check ((select kpm_private.portal_session_verified()));
alter policy require_production_mfa on public.demo_upi_claims using ((select kpm_private.portal_session_verified())) with check ((select kpm_private.portal_session_verified()));
alter policy require_production_mfa on public.demo_upi_settings using ((select kpm_private.portal_session_verified())) with check ((select kpm_private.portal_session_verified()));
alter policy require_production_mfa on public.departments using ((select kpm_private.portal_session_verified())) with check ((select kpm_private.portal_session_verified()));
alter policy require_production_mfa on public.doctor_availability using ((select kpm_private.portal_session_verified())) with check ((select kpm_private.portal_session_verified()));
alter policy require_production_mfa on public.encounters using ((select kpm_private.portal_session_verified())) with check ((select kpm_private.portal_session_verified()));
alter policy require_production_mfa on public.followups using ((select kpm_private.portal_session_verified())) with check ((select kpm_private.portal_session_verified()));
alter policy require_production_mfa on public.hospital_branches using ((select kpm_private.portal_session_verified())) with check ((select kpm_private.portal_session_verified()));
alter policy require_production_mfa on public.hospital_integration_settings using ((select kpm_private.portal_session_verified())) with check ((select kpm_private.portal_session_verified()));
alter policy require_production_mfa on public.hospitals using ((select kpm_private.portal_session_verified())) with check ((select kpm_private.portal_session_verified()));
alter policy require_production_mfa on public.integration_demo_events using ((select kpm_private.portal_session_verified())) with check ((select kpm_private.portal_session_verified()));
alter policy require_production_mfa on public.invoice_items using ((select kpm_private.portal_session_verified())) with check ((select kpm_private.portal_session_verified()));
alter policy require_production_mfa on public.invoices using ((select kpm_private.portal_session_verified())) with check ((select kpm_private.portal_session_verified()));
alter policy require_production_mfa on public.memberships using ((select kpm_private.portal_session_verified())) with check ((select kpm_private.portal_session_verified()));
alter policy require_production_mfa on public.notifications using ((select kpm_private.portal_session_verified())) with check ((select kpm_private.portal_session_verified()));
alter policy require_production_mfa on public.patient_accounts using ((select kpm_private.portal_session_verified())) with check ((select kpm_private.portal_session_verified()));
alter policy require_production_mfa on public.patients using ((select kpm_private.portal_session_verified())) with check ((select kpm_private.portal_session_verified()));
alter policy require_production_mfa on public.payments using ((select kpm_private.portal_session_verified())) with check ((select kpm_private.portal_session_verified()));
alter policy require_production_mfa on public.platform_admins using ((select kpm_private.portal_session_verified())) with check ((select kpm_private.portal_session_verified()));
alter policy require_production_mfa on public.prescriptions using ((select kpm_private.portal_session_verified())) with check ((select kpm_private.portal_session_verified()));
alter policy require_production_mfa on public.reports using ((select kpm_private.portal_session_verified())) with check ((select kpm_private.portal_session_verified()));
alter policy require_production_mfa on public.staff_profiles using ((select kpm_private.portal_session_verified())) with check ((select kpm_private.portal_session_verified()));
alter policy require_production_mfa on storage.objects using (bucket_id <> 'kpm-medical-reports' or (select kpm_private.portal_session_verified())) with check (bucket_id <> 'kpm-medical-reports' or (select kpm_private.portal_session_verified()));