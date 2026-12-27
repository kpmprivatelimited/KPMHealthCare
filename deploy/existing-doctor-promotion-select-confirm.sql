create table kpm_private.doctor_admin_promotion_reviews(
 id uuid primary key default gen_random_uuid(),
 hospital_id uuid not null references public.hospitals(id),
 target_user_id uuid not null references auth.users(id),
 approved_by uuid not null references auth.users(id),
 doctor_approval_audit_id bigint not null references public.audit_events(id),
 remark text check (remark is null or (char_length(remark)<=300 and remark !~ '[[:cntrl:]]')),
 approved_at timestamptz not null default now()
);
alter table kpm_private.doctor_admin_promotion_reviews enable row level security;
revoke all on kpm_private.doctor_admin_promotion_reviews from public,anon,authenticated;
create or replace function kpm_private.promote_verified_doctor(h uuid,target uuid,op text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();name_value text;reference text;result jsonb;approval_id bigint;remark_value text;
begin
 if h is null or kpm_private.release_document_actor(h) is distinct from 'super' then raise exception 'Verified Super Admin required' using errcode='42501';end if;
 if not kpm_private.patient_portal_hospital(h) then raise exception 'Active released hospital required' using errcode='42501';end if;
 if op='list' then
  select coalesce(jsonb_agg(jsonb_build_object('id',s.user_id,'name',s.display_name) order by s.display_name),'[]'::jsonb) into result from public.staff_profiles s
  where s.hospital_id=h and s.role='doctor' and s.user_id<>actor and kpm_private.active_consultation_doctor(h,s.user_id) and not exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=s.user_id and m.role='hospital_admin' and m.active)
  and not exists(select 1 from public.platform_admins a where a.user_id=s.user_id) and not exists(select 1 from public.custom_staff_roles c where c.hospital_id=h and c.user_id=s.user_id);
  return result;
 end if;
 if op<>'grant' or target is null or target=actor or (payload->>'confirmed' is distinct from 'true' or payload->>'verified_existing_record' is distinct from 'true') then raise exception 'Explicit Super Admin approval required' using errcode='42501';end if;
 perform 1 from public.hospitals where id=h for update;
 if not kpm_private.active_consultation_doctor(h,target) or exists(select 1 from public.platform_admins where user_id=target) or exists(select 1 from public.custom_staff_roles where hospital_id=h and user_id=target) then raise exception 'Select an independently verified doctor in this hospital' using errcode='42501';end if;
 if not exists(select 1 from auth.users u where u.id=target and u.email_confirmed_at is not null and coalesce(u.encrypted_password,'')<>'' and not coalesce(u.is_anonymous,false) and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now()) and coalesce(u.raw_app_meta_data->>'kpm_password_pending','false')<>'true') then raise exception 'Verified existing account required';end if;
 if exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=target and m.role='hospital_admin' and m.active) then raise exception 'Doctor already has Hospital Admin access';end if;
 select s.display_name into name_value from public.staff_profiles s where s.hospital_id=h and s.user_id=target and s.role='doctor';
 select a.id into approval_id from public.audit_events a where a.hospital_id=h and a.record_id=target::text and a.entity='staff_onboarding_doctor' and a.operation='APPROVE' and a.actor_id is not null order by a.id desc limit 1;
 if approval_id is null then raise exception 'An existing independent doctor approval record is required';end if;
 remark_value:=nullif(btrim(payload->>'remark'),'');if length(remark_value)>300 or remark_value ~ '[[:cntrl:]]' then raise exception 'Remarks must be 300 characters or fewer';end if;
 reference:='Existing KPM doctor-role approval audit #'||approval_id::text||'; Super Admin independently confirmed the doctor credential remains valid and authorized hospital administration.';
 insert into public.memberships(hospital_id,user_id,role,active) values(h,target,'hospital_admin',false) on conflict(hospital_id,user_id,role) do nothing;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'hospital_admin_onboarding','APPROVE',target::text);
 perform kpm_private.activate_clinical_admin(h,target);
 result:=kpm_private.doctor_admin_action(h,target,'enable',jsonb_build_object('roles',jsonb_build_array('doctor'),'display_name',name_value,'qualification_reference',reference,'qualification_verified',true,'all_patients',false));
 insert into kpm_private.doctor_admin_promotion_reviews(hospital_id,target_user_id,approved_by,doctor_approval_audit_id,remark) values(h,target,actor,approval_id,remark_value);
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'verified_doctor_admin_promotion','APPROVE',target::text);
 return result;
end;$$;
