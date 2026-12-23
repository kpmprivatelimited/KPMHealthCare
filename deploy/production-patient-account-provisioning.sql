begin;
-- Invitations are staged by the trusted edge function only. The caller's AAL2 session is verified by that function.
create function kpm_private.stage_patient_account(h uuid,p uuid,target uuid,actor uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
 if actor is null or target is null or actor=target or not exists(select 1 from public.memberships m join public.hospitals x on x.id=m.hospital_id join kpm_private.clinical_release_approvals a on a.hospital_id=x.id where m.hospital_id=h and m.user_id=actor and m.role='hospital_admin' and m.active and x.active) then raise exception 'Not authorized' using errcode='42501'; end if;
 perform 1 from public.patients where hospital_id=h and id=p for update;
 if not found or exists(select 1 from public.patient_accounts where hospital_id=h and patient_id=p) then raise exception 'Patient unavailable'; end if;
 if not exists(select 1 from auth.users where id=target and email_confirmed_at is null and not coalesce(is_anonymous,false)) or exists(select 1 from public.memberships where user_id=target) or exists(select 1 from public.platform_admins where user_id=target) or exists(select 1 from public.patient_accounts where user_id=target) then raise exception 'Account unavailable'; end if;
 insert into public.memberships(hospital_id,user_id,role,active) values(h,target,'patient',false);
 insert into public.patient_accounts(hospital_id,patient_id,user_id) values(h,p,target);
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'patient_account','INVITE',p::text);
end $$;
revoke all on function kpm_private.stage_patient_account(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function kpm_private.stage_patient_account(uuid,uuid,uuid,uuid) to service_role;
create function public.kpm_stage_patient_account(h uuid,p uuid,target uuid,actor uuid) returns void language sql security invoker set search_path='' as $$select kpm_private.stage_patient_account(h,p,target,actor)$$;
revoke all on function public.kpm_stage_patient_account(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.kpm_stage_patient_account(uuid,uuid,uuid,uuid) to service_role;
create function kpm_private.review_patient_account(h uuid,p uuid,activate boolean) returns void
language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
 if activate is null or not kpm_private.clinical_ready(h) or not kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]) then raise exception 'Not authorized' using errcode='42501'; end if;
 select user_id into target from public.patient_accounts where hospital_id=h and patient_id=p for update;
 if not found then raise exception 'Account unavailable';end if;
 if activate and (not exists(select 1 from auth.users where id=target and email_confirmed_at is not null and coalesce(encrypted_password,'')<>'' and not coalesce(is_anonymous,false)) or not exists(select 1 from auth.mfa_factors where user_id=target and status='verified' and factor_type='totp')) then raise exception 'Patient must verify email, password and authenticator';end if;
 update public.memberships set active=activate where hospital_id=h and user_id=target and role='patient';
 if not found then raise exception 'Account unavailable';end if;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'patient_account',case when activate then 'APPROVE' else 'REVOKE' end,p::text);
end $$;
revoke all on function kpm_private.review_patient_account(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function kpm_private.review_patient_account(uuid,uuid,boolean) to authenticated;
create function public.kpm_review_patient_account(h uuid,p uuid,activate boolean) returns void language sql security invoker set search_path='' as $$select kpm_private.review_patient_account(h,p,activate)$$;
revoke all on function public.kpm_review_patient_account(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.kpm_review_patient_account(uuid,uuid,boolean) to authenticated;
commit;
grant usage on schema kpm_private to service_role;