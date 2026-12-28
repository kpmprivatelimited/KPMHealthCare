-- Same-hospital staff account identity reservations. No existing accounts or records are changed.
begin;
create table kpm_private.staff_identity_reservations (
 reservation_id uuid primary key default gen_random_uuid(),
 hospital_id uuid not null references public.hospitals(id),
 actor_id uuid not null,
 display_name text not null check (length(display_name) between 2 and 120),
 name_key text not null,
 staff_reference text,
 login_label text not null,
 role_label text not null,
 distinct_person_verified boolean not null default false,
 credential_reference text,
 user_id uuid,
 state text not null default 'pending' check (state in ('pending','linked')),
 created_at timestamptz not null default now(),
 linked_at timestamptz
);
alter table kpm_private.staff_identity_reservations enable row level security;
revoke all on kpm_private.staff_identity_reservations from public,anon,authenticated;
create unique index staff_identity_reference_unique on kpm_private.staff_identity_reservations(hospital_id,staff_reference) where staff_reference is not null;
create unique index staff_identity_login_unique on kpm_private.staff_identity_reservations(hospital_id,login_label);
create index staff_identity_name_lookup on kpm_private.staff_identity_reservations(hospital_id,name_key);
create or replace function kpm_private.staff_identity_name_key(value text) returns text
language sql immutable set search_path='' as $f$
 select btrim(regexp_replace(regexp_replace(lower(btrim(coalesce(value,''))),'[[:space:][:punct:]]+',' ','g'),'^(dr|doctor|mr|mrs|ms) +',''))
$f$;
revoke all on function kpm_private.staff_identity_name_key(text) from public,anon,authenticated;
create or replace function public.kpm_staff_identity_reservation(h uuid,actor uuid,op text,payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare
 n text;nk text;ref text;login text;role_name text;credential text;match_rows jsonb;match_token text;
 hard_match boolean;pending_match boolean;token uuid;target uuid;claim kpm_private.staff_identity_reservations%rowtype;
begin
 -- Service-role-only RPC used after the Edge's own verified tenant/clinical/plan gate.
 -- Independently ensure actor is the actual approved hospital admin of this tenant.
 if not exists(select 1 from public.memberships m join public.hospitals x on x.id=m.hospital_id
  join auth.users u on u.id=m.user_id where m.hospital_id=h and m.user_id=actor and m.role='hospital_admin'
  and m.active=x.active and u.email_confirmed_at is not null and coalesce(u.raw_app_meta_data->>'kpm_password_pending','false')<>'true')
  or (select a.operation from public.audit_events a where a.hospital_id=h and a.record_id=actor::text and a.entity='hospital_admin_onboarding' order by a.id desc limit 1) is distinct from 'APPROVE'
 then raise exception 'Approved hospital administrator required' using errcode='42501';end if;
 -- Same-hospital reservation checks serialize, including the first same-name request.
 perform pg_advisory_xact_lock(hashtextextended('kpm-staff-identity:'||h::text,0));
 if op in ('release','finalize') then
  token:=(payload->>'reservation_id')::uuid;
  select * into claim from kpm_private.staff_identity_reservations r where r.hospital_id=h and r.reservation_id=token and r.actor_id=actor and r.state='pending' for update;
  if not found then raise exception 'Pending staff identity reservation unavailable';end if;
  if op='release' then
   -- Edge calls this only when no Auth account was created or cleanup was confirmed.
   delete from kpm_private.staff_identity_reservations r where r.reservation_id=token;
   return jsonb_build_object('released',true);
  end if;
  target:=(payload->>'user_id')::uuid;
  if not exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=target and m.role<>'patient') then raise exception 'Staged staff membership missing';end if;
  update kpm_private.staff_identity_reservations r set state='linked',user_id=target,linked_at=now() where r.reservation_id=token;
  return jsonb_build_object('linked',true);
 elsif op='list_names' then
  return coalesce((select jsonb_object_agg(r.user_id::text,r.display_name) from kpm_private.staff_identity_reservations r where r.hospital_id=h and r.state='linked' and r.user_id is not null),'{}'::jsonb);
 elsif op='approval_name' then
  -- A newly reserved identity cannot be silently relabelled during clinical approval.
  -- Accounts predating this feature retain their ordinary verified-name workflow.
  target:=(payload->>'user_id')::uuid;
  select * into claim from kpm_private.staff_identity_reservations r where r.hospital_id=h and r.user_id=target and r.state='linked' limit 1;
  if not found then return jsonb_build_object('allowed',true);end if;
  return jsonb_build_object('allowed',claim.name_key=kpm_private.staff_identity_name_key(payload->>'display_name'),'recorded_name',claim.display_name);
 elsif op<>'reserve' then raise exception 'Staff identity action unavailable';end if;
 n:=btrim(payload->>'display_name');nk:=kpm_private.staff_identity_name_key(n);
 ref:=nullif(lower(btrim(coalesce(payload->>'staff_reference',''))),'');
 login:=nullif(lower(btrim(payload->>'login_label')),'');
 role_name:=payload->>'role';
 credential:=nullif(btrim(payload->>'credential_reference'),'');
 if n is null or length(n) not between 2 and 120 or n ~ '[[:cntrl:]]' or length(nk)<2 or login is null or length(login)>254 or login ~ '[[:cntrl:]]'
  or role_name is null or role_name not in ('doctor','nurse','receptionist','accountant','pharmacist','lab_technician','custom')
  or (ref is not null and ref !~ '^[a-z0-9][a-z0-9._/-]{2,79}$')
  or (credential is not null and (length(credential) not between 5 and 240 or credential ~ '[[:cntrl:]]'))
 then raise exception 'Enter the actual staff display name and valid identity reference when applicable';end if;
 -- Compare existing staff only within this hospital. The user's public login
 -- and submitted/profile name are warning signals, not proofs of identity.
 with existing as (
  select u.id,
    coalesce(c.display_name,p.display_name,nullif(u.raw_user_meta_data->>'full_name',''),nullif(u.raw_app_meta_data->>'kpm_username',''),split_part(u.email,'@',1),'Name not recorded') as display_name,
    coalesce(nullif(u.raw_app_meta_data->>'kpm_username',''),u.email,'Account') as login_label,
    coalesce(c.staff_reference,case when u.raw_app_meta_data->>'kpm_login_type'='employee_id' then lower(u.raw_app_meta_data->>'kpm_username') end) as staff_reference,
    c.name_key as claim_key,
    u.raw_user_meta_data->>'full_name' as metadata_name,
    u.raw_app_meta_data->>'kpm_username' as username,
    u.email as email,
    array(select distinct m.role from public.memberships m where m.hospital_id=h and m.user_id=u.id and m.role<>'patient' order by m.role) as roles
  from auth.users u
  left join lateral (select s.display_name from public.staff_profiles s where s.hospital_id=h and s.user_id=u.id order by (s.role='doctor') desc,s.role limit 1) p on true
  left join lateral (select r.display_name,r.staff_reference,r.name_key from kpm_private.staff_identity_reservations r where r.hospital_id=h and r.user_id=u.id and r.state='linked' limit 1) c on true
  where exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=u.id and m.role<>'patient')
 ), matches as (
  select e.id::text as identity_key,e.display_name,e.login_label,array_to_string(e.roles,' / ') as role_label,false as pending,
   (login=lower(e.login_label) or login=lower(e.email) or (ref is not null and ref=e.staff_reference)) as hard
  from existing e where nk=kpm_private.staff_identity_name_key(e.display_name) or nk=e.claim_key or nk=kpm_private.staff_identity_name_key(e.metadata_name)
   or exists(select 1 from public.staff_profiles s where s.hospital_id=h and s.user_id=e.id and kpm_private.staff_identity_name_key(s.display_name)=nk)
   or nk=kpm_private.staff_identity_name_key(e.username) or nk=kpm_private.staff_identity_name_key(split_part(coalesce(e.email,''),'@',1))
   or login=lower(e.login_label) or login=lower(e.email) or (ref is not null and ref=e.staff_reference)
  union all
  select r.reservation_id::text,r.display_name,r.login_label,r.role_label,r.state='pending',
   (r.login_label=login or (ref is not null and r.staff_reference=ref))
  from kpm_private.staff_identity_reservations r where r.hospital_id=h and (r.state='pending' or not exists(select 1 from existing e where e.id=r.user_id))
   and (r.name_key=nk or r.login_label=login or (ref is not null and r.staff_reference=ref))
 )
 select coalesce(jsonb_agg(jsonb_build_object('identity_key',identity_key,'name',display_name,'login',login_label,'role',role_label,'pending',pending) order by identity_key),'[]'::jsonb),
  coalesce(bool_or(hard),false),coalesce(bool_or(pending),false) into match_rows,hard_match,pending_match from matches;
 match_token:=md5(match_rows::text);
 if jsonb_array_length(match_rows)>0 and (
   hard_match or pending_match or ref is null or payload->>'distinct_person_verified' is distinct from 'true'
   or payload->>'match_token' is distinct from match_token
   or (payload->>'clinical_identity'='true' and credential is null)
 ) then
  return jsonb_build_object('reserved',false,'matches',match_rows,'match_token',match_token,'can_disambiguate',not (hard_match or pending_match),'pending',pending_match);
 end if;
 insert into kpm_private.staff_identity_reservations(hospital_id,actor_id,display_name,name_key,staff_reference,login_label,role_label,distinct_person_verified,credential_reference)
 values(h,actor,n,nk,ref,login,role_name,jsonb_array_length(match_rows)>0,case when jsonb_array_length(match_rows)>0 then credential else null end)
 returning reservation_id into token;
 return jsonb_build_object('reserved',true,'reservation_id',token);
end;$f$;
revoke all on function public.kpm_staff_identity_reservation(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.kpm_staff_identity_reservation(uuid,uuid,text,jsonb) to service_role;
commit;
