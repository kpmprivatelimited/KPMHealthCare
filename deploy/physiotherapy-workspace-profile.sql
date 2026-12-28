-- A reusable navigation/workspace profile, independent of commercial subscriptions.
-- No prices, license limits, expirations, permissions, clinical or financial rows change.
create table kpm_private.hospital_workspace_profiles(
 hospital_id uuid primary key references public.hospitals(id),
 workspace_key text not null check(workspace_key in('standard','physiotherapy')),
 revision integer not null default 1,
 updated_at timestamptz not null default now(),
 updated_by uuid references auth.users(id),
 updated_source text not null default 'super_admin' check(updated_source in('super_admin','deployment_operator')),
 check((updated_source='super_admin' and updated_by is not null) or (updated_source='deployment_operator' and updated_by is null))
);
alter table kpm_private.hospital_workspace_profiles enable row level security;
revoke all on kpm_private.hospital_workspace_profiles from public,anon,authenticated;
create function kpm_private.hospital_workspace_profile(h uuid,op text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $f$
declare actor uuid:=auth.uid();platform boolean;key text;profile kpm_private.hospital_workspace_profiles%rowtype;old_key text;
begin
 if h is null or actor is null or not coalesce(kpm_private.portal_session_verified(),false) then raise exception 'Authorized workspace unavailable' using errcode='42501';end if;
 platform:=coalesce(kpm_private.is_platform_admin(),false);
 if not platform and not exists(select 1 from public.memberships m join public.hospitals x on x.id=m.hospital_id where m.hospital_id=h and m.user_id=actor and m.active and x.active) then raise exception 'Authorized workspace unavailable' using errcode='42501';end if;
 if not exists(select 1 from public.hospitals where id=h) then raise exception 'Authorized workspace unavailable' using errcode='42501';end if;
 if op='get' then
  select * into profile from kpm_private.hospital_workspace_profiles x where x.hospital_id=h;
  return jsonb_build_object('workspace_key',coalesce(profile.workspace_key,'standard'),'revision',coalesce(profile.revision,0),'updated_at',profile.updated_at);
 elsif op='set' then
  if not platform or payload->>'confirmed' is distinct from 'true' then raise exception 'Explicit Super Admin workspace assignment required' using errcode='42501';end if;
  key:=payload->>'workspace_key';if key is null or key not in('standard','physiotherapy') then raise exception 'Select an available workspace profile';end if;
  perform 1 from public.hospitals where id=h for update;
  select x.workspace_key into old_key from kpm_private.hospital_workspace_profiles x where x.hospital_id=h;
  if coalesce(old_key,'standard')=key then return jsonb_build_object('workspace_key',key,'unchanged',true);end if;
  insert into kpm_private.hospital_workspace_profiles(hospital_id,workspace_key,updated_by) values(h,key,actor)
  on conflict(hospital_id) do update set workspace_key=excluded.workspace_key,revision=kpm_private.hospital_workspace_profiles.revision+1,updated_at=now(),updated_by=actor,updated_source='super_admin' returning * into profile;
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'hospital_workspace_profiles','WORKSPACE_PROFILE_'||upper(key),h::text);
  return jsonb_build_object('workspace_key',profile.workspace_key,'revision',profile.revision,'updated_at',profile.updated_at);
 end if;
 raise exception 'Unknown workspace profile operation';
end;$f$;
revoke all on function kpm_private.hospital_workspace_profile(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function kpm_private.hospital_workspace_profile(uuid,text,jsonb) to authenticated;
create function public.kpm_hospital_workspace_profile(h uuid,op text,payload jsonb) returns jsonb language sql security invoker set search_path='' as $f$ select kpm_private.hospital_workspace_profile(h,op,payload) $f$;
revoke all on function public.kpm_hospital_workspace_profile(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.kpm_hospital_workspace_profile(uuid,text,jsonb) to authenticated;
