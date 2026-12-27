-- Existing Super Admin authorization and release requirements remain unchanged.
create function kpm_private.hospital_access_control(h uuid, desired boolean, expected boolean)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare
  current_state boolean;
  released boolean;
  actor uuid := auth.uid();
  permitted boolean;
begin
  if h is null or actor is null or not exists(
    select 1 from public.platform_admins p join auth.users u on u.id=p.user_id
    where p.user_id=actor and u.email_confirmed_at is not null
    and not coalesce(u.is_anonymous,false) and (u.banned_until is null or u.banned_until<=now())
  ) then raise exception 'Super Admin required' using errcode='42501'; end if;
  permitted := coalesce(kpm_private.is_platform_admin(),false);
  if desired is null then
    select active into current_state from public.hospitals where id=h;
  else
    if not permitted then raise exception 'Verified Super Admin session required' using errcode='42501'; end if;
    select active into current_state from public.hospitals where id=h for update;
  end if;
  if current_state is null then raise exception 'Hospital unavailable' using errcode='42501'; end if;
  perform 1 from kpm_private.clinical_release_approvals a where a.hospital_id=h
    and a.security_reviewed and a.privacy_reviewed and a.recovery_tested
    and a.clinical_accepted and a.billing_reconciled and a.approved_by is not null
    and a.approved_at<=now() for share;
  released := found;
  if desired is not null then
    if expected is distinct from current_state then raise exception 'Refresh hospital status' using errcode='40001'; end if;
    if desired and not released then raise exception 'Hospital release not recorded' using errcode='42501'; end if;
    if desired<>current_state then
      update public.hospitals set active=desired where id=h;
      insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id)
        values(h,actor,'hospital_clinical_access',case when desired then 'ENABLE' else 'DISABLE' end,h::text);
      current_state:=desired;
    end if;
  end if;
  return jsonb_build_object('active',current_state,'released',released,'permitted',permitted);
end;
$fn$;
revoke all on function kpm_private.hospital_access_control(uuid,boolean,boolean) from public,anon;
grant execute on function kpm_private.hospital_access_control(uuid,boolean,boolean) to authenticated;
create function public.kpm_hospital_access_control(h uuid,desired boolean,expected boolean)
returns jsonb language sql security invoker set search_path='' as $fn$
 select kpm_private.hospital_access_control(h,desired,expected);
$fn$;
revoke all on function public.kpm_hospital_access_control(uuid,boolean,boolean) from public,anon;
grant execute on function public.kpm_hospital_access_control(uuid,boolean,boolean) to authenticated;