-- Tenant-specific portal and future PDF color preference. Existing files remain unchanged.
begin;
create table if not exists kpm_private.hospital_theme (
 hospital_id uuid primary key references public.hospitals(id),
 theme_key text not null check(theme_key in('teal','blue','forest','plum','slate','amber','custom')),
 custom_color text check(custom_color is null or custom_color ~ '^#[0-9a-f]{6}$'),
 secondary_color text check(secondary_color is null or secondary_color ~ '^#[0-9a-f]{6}$'),
 updated_by uuid not null references auth.users(id),updated_at timestamptz not null default now(),
 check((theme_key='custom')=(custom_color is not null)),check(theme_key='custom' or secondary_color is null)
);
alter table kpm_private.hospital_theme enable row level security;
revoke all on kpm_private.hospital_theme from public,anon,authenticated;
create or replace function kpm_private.hospital_theme_action(h uuid,op text,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare profile jsonb; editable boolean; v_key text; v_color text; v_secondary text; actor uuid:=auth.uid();
begin
 -- Reuse the verified hospital-profile authorization, including linked patient
 -- identity and same-hospital membership. No direct public theme table access.
 profile:=kpm_private.hospital_profile_action(h,'get','{}'::jsonb);
 -- Profile approval alone may cover onboarding administrators; theme requires
 -- a live hospital membership, not an inactive/onboarding account.
 if not exists(select 1 from public.memberships m join public.hospitals x on x.id=m.hospital_id where m.hospital_id=h and m.user_id=actor and m.active and x.active) then raise exception 'Active hospital membership required' using errcode='42501';end if;
 editable:=coalesce((profile->>'editable')::boolean,false) and exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=actor and m.role='hospital_admin' and m.active);
 if op='save' then
  if not editable or not coalesce(kpm_private.subscription_current(h),false) then raise exception 'Only the authorized Hospital Admin may change the active hospital theme' using errcode='42501';end if;
  v_key:=payload->>'theme_key';
  if v_key is null or v_key not in('teal','blue','forest','plum','slate','amber','custom') then raise exception 'Choose a valid hospital theme';end if;
  if v_key='custom' then
   v_color:=lower(btrim(coalesce(payload->>'custom_color','')));
   if v_color !~ '^#[0-9a-f]{6}$' then raise exception 'Enter a six-digit primary HEX color';end if;
   v_secondary:=nullif(lower(btrim(coalesce(payload->>'secondary_color',''))),'');
   if v_secondary is not null and v_secondary !~ '^#[0-9a-f]{6}$' then raise exception 'Enter a six-digit secondary HEX color';end if;
  else v_color:=null;v_secondary:=null;end if;
  insert into kpm_private.hospital_theme(hospital_id,theme_key,custom_color,secondary_color,updated_by)
   values(h,v_key,v_color,v_secondary,actor) on conflict(hospital_id) do update set theme_key=excluded.theme_key,custom_color=excluded.custom_color,secondary_color=excluded.secondary_color,updated_by=excluded.updated_by,updated_at=now();
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'hospital_theme','UPDATE',h::text);
 elsif op is distinct from 'get' then raise exception 'Invalid hospital theme action' using errcode='42501';
 end if;
 select t.theme_key,t.custom_color,t.secondary_color into v_key,v_color,v_secondary from kpm_private.hospital_theme t where t.hospital_id=h;
 return jsonb_build_object('theme_key',coalesce(v_key,'teal'),'custom_color',v_color,'secondary_color',v_secondary,'editable',editable and coalesce(kpm_private.subscription_current(h),false));
end;$f$;
revoke all on function kpm_private.hospital_theme_action(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function kpm_private.hospital_theme_action(uuid,text,jsonb) to authenticated;
create or replace function public.kpm_hospital_theme(h uuid,op text,payload jsonb) returns jsonb
language sql security invoker set search_path='' as $f$select kpm_private.hospital_theme_action(h,op,payload)$f$;
revoke all on function public.kpm_hospital_theme(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.kpm_hospital_theme(uuid,text,jsonb) to authenticated;
commit;
