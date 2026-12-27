-- Explicit, independently verified Super Admin grant for an existing Hospital Admin.
-- Additional roles never grant platform privileges or cross-tenant access.
create table public.doctor_admin_grants (
 hospital_id uuid not null references public.hospitals(id),
 user_id uuid not null references auth.users(id),
 enabled boolean not null default true,
 roles public.staff_role[] not null,
 managed_roles public.staff_role[] not null,
 all_patients boolean not null default false,
 display_name text not null,
 qualification_reference text not null,
 verified_by uuid not null references auth.users(id),
 verified_at timestamptz not null default now(),
 primary key(hospital_id,user_id),
 check(roles <@ array['doctor','nurse','receptionist','accountant','pharmacist','lab_technician']::public.staff_role[]),
 check(managed_roles <@ array['doctor','nurse','receptionist','accountant','pharmacist','lab_technician']::public.staff_role[]),
 check('doctor'::public.staff_role=any(roles)),
 check(length(btrim(display_name)) between 2 and 100),
 check(length(btrim(qualification_reference)) between 10 and 500)
);
alter table public.doctor_admin_grants enable row level security;
revoke all on public.doctor_admin_grants from public,anon,authenticated;
grant select on public.doctor_admin_grants to service_role;

-- Existing independently granted memberships remain independent. Managed roles
-- become ineffective when the combined grant or its Hospital Admin membership is inactive.
create or replace function kpm_private.has_role(h uuid, roles public.staff_role[]) returns boolean language sql stable security definer set search_path='' as $f$
select kpm_private.portal_session_verified() and exists(select 1 from public.memberships m join public.hospitals x on x.id=m.hospital_id
where m.hospital_id=h and m.user_id=(select auth.uid()) and m.active and x.active and m.role=any($2)
 and (not exists(select 1 from public.doctor_admin_grants g where g.hospital_id=h and g.user_id=m.user_id and m.role=any(g.managed_roles))
 or exists(select 1 from public.doctor_admin_grants g where g.hospital_id=h and g.user_id=m.user_id and g.enabled and m.role=any(g.roles)
  and exists(select 1 from public.memberships a where a.hospital_id=h and a.user_id=m.user_id and a.role='hospital_admin' and a.active))))
$f$;
create or replace function kpm_private.assigned(h uuid,p uuid,roles public.staff_role[]) returns boolean language sql stable security definer set search_path='' as $f$
select kpm_private.has_role(h,$3) and (
 exists(select 1 from public.care_assignments where hospital_id=h and patient_id=p and user_id=(select auth.uid()) and active)
 or exists(select 1 from public.doctor_admin_grants g where g.hospital_id=h and g.user_id=(select auth.uid()) and g.enabled and g.all_patients
 and kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]) 
 and kpm_private.has_role(h,array(select r from unnest($3) r where r=any(g.roles)))
 and exists(select 1 from public.patients q where q.hospital_id=h and q.id=p))
)
$f$;

create function kpm_private.doctor_admin_action(h uuid,target uuid,op text,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare actor uuid:=auth.uid(); old public.doctor_admin_grants%rowtype;selected public.staff_role[]; managed public.staff_role[]; role_value public.staff_role;display text;quals text; scope_all boolean;was_active boolean; existing_count integer;
begin
 if target is null or h is null or target=actor or kpm_private.release_document_actor(h) is distinct from 'super' then raise exception 'Verified Super Admin required' using errcode='42501';end if;
 if not exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=target and m.role='hospital_admin') then raise exception 'Existing Hospital Admin required' using errcode='42501';end if;
 select * into old from public.doctor_admin_grants g where g.hospital_id=h and g.user_id=target;
 if op='get' then
  return jsonb_build_object('enabled',coalesce(old.enabled,false),'roles',coalesce(old.roles,array[]::public.staff_role[]),'all_patients',coalesce(old.all_patients,false),'display_name',old.display_name,'verified_at',old.verified_at);
 end if;
 perform 1 from public.hospitals x where x.id=h for update;
 perform 1 from public.memberships m where m.hospital_id=h and m.user_id=target and m.role='hospital_admin' for update;
 select * into old from public.doctor_admin_grants g where g.hospital_id=h and g.user_id=target for update;
 if op='disable' then
  if not found or not old.enabled then return jsonb_build_object('enabled',false);end if;
  for role_value in select unnest(old.managed_roles) loop
   update public.memberships set active=false where hospital_id=h and user_id=target and role=role_value and active;
   if found then insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'staff_onboarding_'||role_value::text,'REVOKE',target::text);end if;
  end loop;
  update public.doctor_admin_grants set enabled=false,verified_by=actor,verified_at=now() where hospital_id=h and user_id=target;
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'doctor_admin_grant','REVOKE',target::text);
  return jsonb_build_object('enabled',false);
 end if;
 if op<>'enable' then raise exception 'Combined role action unavailable';end if;
 if not exists(select 1 from public.hospitals where id=h and active)
 or not exists(select 1 from kpm_private.clinical_release_approvals a where a.hospital_id=h and a.security_reviewed and a.privacy_reviewed and a.recovery_tested and a.clinical_accepted and a.billing_reconciled)
 or not exists(select 1 from public.memberships where hospital_id=h and user_id=target and role='hospital_admin' and active)
 or not coalesce((select a.operation='APPROVE' from public.audit_events a where a.hospital_id=h and a.record_id=target::text and a.entity='hospital_admin_onboarding' order by a.id desc limit 1),false)
 or exists(select 1 from public.platform_admins p where p.user_id=target)
 or exists(select 1 from public.custom_staff_roles c where c.hospital_id=h and c.user_id=target)
 or not exists(select 1 from auth.users u where u.id=target and u.email_confirmed_at is not null and coalesce(u.encrypted_password,'')<>'' and not coalesce(u.is_anonymous,false) and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now()) and coalesce(u.raw_app_meta_data->>'kpm_password_pending','false')<>'true')
 or (kpm_private.portal_mfa_required() and not exists(select 1 from auth.mfa_factors where user_id=target and status='verified' and factor_type='totp'))
 then raise exception 'Active released hospital and independently approved, verified Hospital Admin required' using errcode='42501';end if;
 if jsonb_typeof(payload->'roles') is distinct from 'array' or jsonb_array_length(payload->'roles') not between 1 and 6 then raise exception 'Select approved clinical and operational roles';end if;
 if exists(select 1 from jsonb_array_elements_text(payload->'roles') v where v not in ('doctor','nurse','receptionist','accountant','pharmacist','lab_technician')) then raise exception 'Invalid additional responsibility';end if;
 select array_agg(distinct v::public.staff_role order by v::public.staff_role) into selected from jsonb_array_elements_text(payload->'roles') v;
 display:=btrim(coalesce(payload->>'display_name',''));quals:=btrim(coalesce(payload->>'qualification_reference',''));
 scope_all:=coalesce(payload->>'all_patients'='true',false);
 if not ('doctor'::public.staff_role=any(selected)) or length(display) not between 2 and 100 or display ~ '[[:cntrl:]]'
 or length(quals) not between 10 and 500 or quals ~ '[[:cntrl:]]'
 or payload->>'qualification_verified' is distinct from 'true' or (scope_all and payload->>'all_patients_verified' is distinct from 'true')
 then raise exception 'Verify doctor credentials and each selected duty, provide display name and verification reference, and confirm any whole-hospital patient scope';end if;
 select count(*) into existing_count from public.memberships where hospital_id=h and role in ('doctor','nurse','receptionist','accountant','pharmacist','lab_technician');
 if existing_count+(select count(*) from unnest(selected) r where not exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=target and m.role=r))>50 then raise exception 'Staff directory limit reached';end if;
 managed:=coalesce(old.managed_roles,array[]::public.staff_role[]);
 -- Remove only responsibilities previously managed by this grant, never independent roles.
 for role_value in select unnest(managed) loop
  if not(role_value=any(selected)) then
   update public.memberships set active=false where hospital_id=h and user_id=target and role=role_value and active;
   if found then insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'staff_onboarding_'||role_value::text,'REVOKE',target::text);end if;
  end if;
 end loop;
 for role_value in select unnest(selected) loop
  select m.active into was_active from public.memberships m where m.hospital_id=h and m.user_id=target and m.role=role_value for update;
  if not coalesce(was_active,false) and not(role_value=any(managed)) then managed:=array_append(managed,role_value);end if;
  insert into public.memberships(hospital_id,user_id,role,active) values(h,target,role_value,true) on conflict(hospital_id,user_id,role) do update set active=true;
  insert into public.staff_profiles(hospital_id,user_id,role,display_name) values(h,target,role_value,display) on conflict(hospital_id,user_id,role) do update set display_name=excluded.display_name;
  if not coalesce(was_active,false) then insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'staff_onboarding_'||role_value::text,'APPROVE',target::text);end if;
 end loop;
 insert into public.doctor_admin_grants(hospital_id,user_id,enabled,roles,managed_roles,all_patients,display_name,qualification_reference,verified_by) values(h,target,true,selected,managed,scope_all,display,quals,actor)
 on conflict(hospital_id,user_id) do update set enabled=true,roles=excluded.roles,managed_roles=excluded.managed_roles,all_patients=excluded.all_patients,display_name=excluded.display_name,qualification_reference=excluded.qualification_reference,verified_by=excluded.verified_by,verified_at=now();
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'doctor_admin_grant','APPROVE',target::text);
 return jsonb_build_object('enabled',true,'roles',selected,'all_patients',scope_all);
end;$f$;
revoke all on function kpm_private.doctor_admin_action(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function kpm_private.doctor_admin_action(uuid,uuid,text,jsonb) to authenticated;
create function public.kpm_doctor_admin_access(h uuid,target uuid,op text,payload jsonb) returns jsonb language sql security invoker set search_path='' as $f$ select kpm_private.doctor_admin_action(h,target,op,payload) $f$;
revoke all on function public.kpm_doctor_admin_access(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.kpm_doctor_admin_access(uuid,uuid,text,jsonb) to authenticated;

-- The ordinary Hospital Admin reviewer cannot activate/revoke roles managed by Super Admin.
do $guard$
declare definition text;
begin
 definition:=pg_get_functiondef('kpm_private.review_active_staff(uuid,uuid,public.staff_role,boolean,text)'::regprocedure);
 if strpos(lower(definition),E'\nbegin\n')=0 then raise exception 'Staff reviewer guard unavailable';end if;
 definition:=regexp_replace(definition,E'\nbegin\n',E'\nbegin\n if exists(select 1 from public.doctor_admin_grants g where g.hospital_id=h and g.user_id=target and r=any(g.managed_roles)) then raise exception ''Combined doctor-admin roles require Super Admin review'' using errcode=''42501'';end if;\n','i');
 execute definition;
end;$guard$;

-- One operator may perform several duties; independent laboratory verification must
-- still come from a different qualified doctor than the result-entering user.
do $guard$
declare definition text;fragment text;
begin
 definition:=pg_get_functiondef('kpm_private.lab_transition(uuid,uuid,text,text,text)'::regprocedure);
 fragment:='action=''verify'' and row_data.status=''result_entered'' and';
 if strpos(definition,fragment)=0 then raise exception 'Lab independent verification guard unavailable';end if;
 definition:=replace(definition,fragment,fragment||' row_data.result_by is not null and row_data.result_by is distinct from auth.uid() and');
 execute definition;
end;$guard$;
