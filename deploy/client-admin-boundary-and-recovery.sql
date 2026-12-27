-- Hospital-scoped staff administration and verified employee recovery. Applied/tested on production without changing any actual passwords or memberships.
create table if not exists kpm_private.doctor_admin_responsibility_reviews(id uuid primary key default gen_random_uuid(),hospital_id uuid not null references public.hospitals(id),target_user_id uuid not null references auth.users(id),approved_by uuid not null references auth.users(id),old_roles public.staff_role[] not null,new_roles public.staff_role[] not null,old_reference text,new_reference text not null,reviewed_at timestamptz not null default now());
alter table kpm_private.doctor_admin_responsibility_reviews enable row level security;
revoke all on kpm_private.doctor_admin_responsibility_reviews from public,anon,authenticated;
CREATE OR REPLACE FUNCTION kpm_private.scoped_hospital_admin(h uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select coalesce(kpm_private.clinical_ready(h) and kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]) and not exists(select 1 from public.platform_admins p where p.user_id=auth.uid()) and coalesce((select a.operation='APPROVE' from public.audit_events a where a.hospital_id=h and a.record_id=auth.uid()::text and a.entity='hospital_admin_onboarding' order by a.id desc limit 1),false),false)
$function$
;

CREATE OR REPLACE FUNCTION kpm_private.portal_session_verified()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select case
  when auth.uid() is null then false
  when exists(select 1 from auth.users u where u.id=auth.uid() and coalesce(u.raw_app_meta_data->>'kpm_password_pending','false')='true') then false
  when exists(select 1 from auth.users u where u.id=auth.uid() and u.raw_app_meta_data->>'kpm_password_reset_at' is not null and not exists(select 1 from auth.sessions s where s.user_id=u.id and s.id::text=auth.jwt()->>'session_id' and s.created_at>=(u.raw_app_meta_data->>'kpm_password_reset_at')::timestamptz and (s.not_after is null or s.not_after>now()))) then false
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
$function$
;

CREATE OR REPLACE FUNCTION kpm_private.employee_recovery_session_ready()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists(select 1 from auth.users u join auth.sessions s on s.user_id=u.id
 where u.id=auth.uid() and s.id::text=auth.jwt()->>'session_id'
 and coalesce(u.raw_app_meta_data->>'kpm_employee','false')='true' and coalesce(u.raw_app_meta_data->>'kpm_password_pending','false')='true'
 and coalesce(u.raw_app_meta_data->>'kpm_password_recovery','false')='true'
 and u.raw_app_meta_data->>'kpm_password_reset_at' is not null and s.created_at>=(u.raw_app_meta_data->>'kpm_password_reset_at')::timestamptz
 and (s.not_after is null or s.not_after>now()) and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now()) and u.email_confirmed_at is not null
 and (auth.jwt()->'amr') @> '[{"method":"password"}]'::jsonb)
$function$
;

CREATE OR REPLACE FUNCTION kpm_private.employee_recovery_allowed(h uuid, target uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select coalesce(h is not null and target is not null and target<>auth.uid() and kpm_private.clinical_ready(h) and kpm_private.has_role(h,array['hospital_admin']::public.staff_role[])
 and coalesce((select a.operation='APPROVE' from public.audit_events a where a.hospital_id=h and a.record_id=auth.uid()::text and a.entity='hospital_admin_onboarding' order by a.id desc limit 1),false)
 and exists(select 1 from auth.users u where u.id=target and coalesce(u.raw_app_meta_data->>'kpm_employee','false')='true' and u.raw_app_meta_data->>'kpm_hospital_id'=h::text and u.email=(u.raw_app_meta_data->>'kpm_username')||'@staff.kpm.invalid' and u.email_confirmed_at is not null and u.deleted_at is null and not coalesce(u.is_anonymous,false) and (u.banned_until is null or u.banned_until<=now()))
 and exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=target and m.role in ('doctor','nurse','receptionist','accountant','pharmacist','lab_technician'))
 and not exists(select 1 from public.platform_admins p where p.user_id=target)
 and not exists(select 1 from public.memberships m where m.user_id=target and m.hospital_id<>h and m.active),false)
$function$
;

CREATE OR REPLACE FUNCTION kpm_private.doctor_admin_action(h uuid, target uuid, op text, payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); old public.doctor_admin_grants%rowtype;selected public.staff_role[]; managed public.staff_role[]; role_value public.staff_role;display text;quals text; scope_all boolean;was_active boolean; existing_count integer;
begin
 if target is null or h is null or target=actor or not kpm_private.scoped_hospital_admin(h) then raise exception 'Verified Hospital Admin required' using errcode='42501';end if;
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
 if payload->>'use_existing_verified_roles'='true' and old.enabled and not exists(select 1 from unnest(selected) sr where not (sr=any(old.roles))) then quals:=old.qualification_reference;end if;
 if not ('doctor'::public.staff_role=any(selected)) or length(display) not between 2 and 100 or display ~ '[[:cntrl:]]'
 or length(quals) not between 10 and 500 or quals ~ '[[:cntrl:]]'
 or payload->>'qualification_verified' is distinct from 'true' or (scope_all and payload->>'all_patients_verified' is distinct from 'true')
 then raise exception 'Verify doctor credentials and each selected duty, provide display name and verification reference, and confirm any whole-hospital patient scope';end if;
 select count(*) into existing_count from public.memberships where hospital_id=h and role in ('doctor','nurse','receptionist','accountant','pharmacist','lab_technician');
 if existing_count+(select count(*) from unnest(selected) r where not exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=target and m.role=r))>50 then raise exception 'Staff directory limit reached';end if;
 insert into kpm_private.doctor_admin_responsibility_reviews(hospital_id,target_user_id,approved_by,old_roles,new_roles,old_reference,new_reference) values(h,target,actor,coalesce(old.roles,array[]::public.staff_role[]),selected,old.qualification_reference,quals);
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
end;$function$
;

CREATE OR REPLACE FUNCTION kpm_private.promote_verified_doctor(h uuid, target uuid, op text, payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid();name_value text;reference text;result jsonb;approval_id bigint;remark_value text;
begin
 if h is null or not kpm_private.scoped_hospital_admin(h) then raise exception 'Verified Hospital Admin required' using errcode='42501';end if;
 if not kpm_private.patient_portal_hospital(h) then raise exception 'Active released hospital required' using errcode='42501';end if;
 if op='list' then
  select coalesce(jsonb_agg(jsonb_build_object('id',s.user_id,'name',s.display_name) order by s.display_name),'[]'::jsonb) into result from public.staff_profiles s
  where s.hospital_id=h and s.role='doctor' and s.user_id<>actor and kpm_private.active_consultation_doctor(h,s.user_id) and not exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=s.user_id and m.role='hospital_admin' and m.active)
  and not exists(select 1 from public.platform_admins a where a.user_id=s.user_id) and not exists(select 1 from public.custom_staff_roles c where c.hospital_id=h and c.user_id=s.user_id);
  return result;
 end if;
 if op='revoke' then
  if target is null or target=actor or payload->>'confirmed' is distinct from 'true' or not exists(select 1 from kpm_private.doctor_admin_promotion_reviews r where r.hospital_id=h and r.target_user_id=target) then raise exception 'Only another authorized promoted employee admin can be revoked' using errcode='42501';end if;
  perform 1 from public.hospitals where id=h for update;
  perform kpm_private.doctor_admin_action(h,target,'disable','{}');
  update public.memberships set active=false where hospital_id=h and user_id=target and role='hospital_admin' and active;
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'hospital_admin_onboarding','REVOKE',target::text);
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'verified_doctor_admin_promotion','REVOKE',target::text);
  return jsonb_build_object('enabled',false);
 end if;
 if op<>'grant' or target is null or target=actor or (payload->>'confirmed' is distinct from 'true' or payload->>'verified_existing_record' is distinct from 'true') then raise exception 'Explicit Hospital Admin approval required' using errcode='42501';end if;
 perform 1 from public.hospitals where id=h for update;
 if not kpm_private.active_consultation_doctor(h,target) or exists(select 1 from public.platform_admins where user_id=target) or exists(select 1 from public.custom_staff_roles where hospital_id=h and user_id=target) then raise exception 'Select an independently verified doctor in this hospital' using errcode='42501';end if;
 if not exists(select 1 from auth.users u where u.id=target and u.email_confirmed_at is not null and coalesce(u.encrypted_password,'')<>'' and not coalesce(u.is_anonymous,false) and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now()) and coalesce(u.raw_app_meta_data->>'kpm_password_pending','false')<>'true') then raise exception 'Verified existing account required';end if;
 if exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=target and m.role='hospital_admin' and m.active) then raise exception 'Doctor already has Hospital Admin access';end if;
 select s.display_name into name_value from public.staff_profiles s where s.hospital_id=h and s.user_id=target and s.role='doctor';
 select a.id into approval_id from public.audit_events a where a.hospital_id=h and a.record_id=target::text and a.entity='staff_onboarding_doctor' and a.operation='APPROVE' and a.actor_id is not null order by a.id desc limit 1;
 if approval_id is null then raise exception 'An existing independent doctor approval record is required';end if;
 remark_value:=nullif(btrim(payload->>'remark'),'');if length(remark_value)>300 or remark_value ~ '[[:cntrl:]]' then raise exception 'Remarks must be 300 characters or fewer';end if;
 reference:='Existing KPM doctor-role approval audit #'||approval_id::text||'; Hospital Admin independently confirmed the doctor credential remains valid and authorized hospital administration.';
 insert into public.memberships(hospital_id,user_id,role,active) values(h,target,'hospital_admin',false) on conflict(hospital_id,user_id,role) do nothing;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'hospital_admin_onboarding','APPROVE',target::text);
 update public.memberships set active=true where hospital_id=h and user_id=target and role='hospital_admin';
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'clinical_admin_activation','APPROVE',target::text);
 result:=kpm_private.doctor_admin_action(h,target,'enable',jsonb_build_object('roles',jsonb_build_array('doctor'),'display_name',name_value,'qualification_reference',reference,'qualification_verified',true,'all_patients',false));
 insert into kpm_private.doctor_admin_promotion_reviews(hospital_id,target_user_id,approved_by,doctor_approval_audit_id,remark) values(h,target,actor,approval_id,remark_value);
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'verified_doctor_admin_promotion','APPROVE',target::text);
 return result;
end;$function$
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
  if exists(select 1 from auth.users u where u.id=target and u.raw_app_meta_data->>'kpm_employee'='true') then raise exception 'Employee administrator access is managed by its hospital' using errcode='42501';end if;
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

CREATE OR REPLACE FUNCTION public.kpm_employee_recovery_session_ready()
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$select kpm_private.employee_recovery_session_ready()$function$
;

CREATE OR REPLACE FUNCTION public.kpm_employee_recovery_allowed(h uuid, target uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$select kpm_private.employee_recovery_allowed(h,target)$function$
;
revoke all on function kpm_private.scoped_hospital_admin(uuid) from public,anon,authenticated;
revoke all on function public.kpm_employee_recovery_session_ready(),kpm_private.employee_recovery_session_ready(),public.kpm_employee_recovery_allowed(uuid,uuid),kpm_private.employee_recovery_allowed(uuid,uuid) from public,anon,authenticated;
grant execute on function public.kpm_employee_recovery_session_ready(),kpm_private.employee_recovery_session_ready(),public.kpm_employee_recovery_allowed(uuid,uuid),kpm_private.employee_recovery_allowed(uuid,uuid) to authenticated;
