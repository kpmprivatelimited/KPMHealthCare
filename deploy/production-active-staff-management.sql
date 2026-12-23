begin;
create function kpm_private.review_active_staff(h uuid,target uuid,r public.staff_role,activate boolean,display text) returns void language plpgsql security definer set search_path='' as $$
begin
 if activate is null or target=auth.uid() or r not in ('doctor','nurse','receptionist','accountant','pharmacist','lab_technician') or not kpm_private.clinical_ready(h) or not kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]) then raise exception 'Not authorized' using errcode='42501';end if;
 perform 1 from public.memberships where hospital_id=h and user_id=target and role=r for update;
 if not found then raise exception 'Staff account unavailable';end if;
 if activate then
 if display is null or length(btrim(display)) not between 2 and 100 or not exists(select 1 from auth.users where id=target and email_confirmed_at is not null and coalesce(encrypted_password,'')<>'' and not coalesce(is_anonymous,false) and coalesce(raw_app_meta_data->>'kpm_password_pending','false')<>'true') or not exists(select 1 from auth.mfa_factors where user_id=target and status='verified' and factor_type='totp') then raise exception 'Staff must verify account and authenticator, with a display name';end if;
 insert into public.staff_profiles(hospital_id,user_id,role,display_name) values(h,target,r,btrim(display)) on conflict(hospital_id,user_id,role) do update set display_name=excluded.display_name;
 end if;
 update public.memberships set active=activate where hospital_id=h and user_id=target and role=r;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'staff_onboarding_'||r::text,case when activate then 'APPROVE' else 'REVOKE' end,target::text);
end $$;
revoke all on function kpm_private.review_active_staff(uuid,uuid,public.staff_role,boolean,text) from public,anon,authenticated;
grant execute on function kpm_private.review_active_staff(uuid,uuid,public.staff_role,boolean,text) to authenticated;
create function public.kpm_review_active_staff(h uuid,target uuid,r public.staff_role,activate boolean,display text) returns void language sql security invoker set search_path='' as $$select kpm_private.review_active_staff(h,target,r,activate,display)$$;
revoke all on function public.kpm_review_active_staff(uuid,uuid,public.staff_role,boolean,text) from public,anon,authenticated;
grant execute on function public.kpm_review_active_staff(uuid,uuid,public.staff_role,boolean,text) to authenticated;
commit;