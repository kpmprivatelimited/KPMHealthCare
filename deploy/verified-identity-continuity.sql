-- Exceptional authenticated identity-continuity workflow. Review and test in an isolated database before production.
-- This migration creates capabilities only, never changes any real hospital records by itself.
begin;
-- Fail closed if the reviewed deployed functions have changed since this migration was authored.
do $guard$ begin
 if md5(pg_get_functiondef('kpm_private.enforce_appointment_slot()'::regprocedure))<>'510b8e000c1567e8b5d4053fde928b74'
 or md5(pg_get_functiondef('kpm_private.consultation_handoff(uuid,uuid,text,text)'::regprocedure))<>'11a96adaef760ac92595d6b6c5355d92'
 then raise exception 'Reviewed appointment or handoff baseline changed; re-review identity continuity migration';end if;
end $guard$;
create table kpm_private.verified_identity_continuities (
 id uuid primary key default gen_random_uuid(),
 hospital_id uuid not null references public.hospitals(id),
 source_user_id uuid not null references auth.users(id),
 canonical_user_id uuid not null references auth.users(id),
 appointment_id uuid not null,
 patient_id uuid not null,
 original_scheduled_at timestamptz not null,
 approved_by uuid not null references auth.users(id),
 old_doctor_approval_audit_id bigint not null references public.audit_events(id),
 identity_reference text not null check(length(identity_reference) between 10 and 240),
 credential_reference text not null check(length(credential_reference) between 10 and 240),
 designation_key text not null check(designation_key='physiotherapist'),
 verified_qualification text not null check(verified_qualification='BPT'),
 continued_patient_ids uuid[] not null,
 prior_assignment_fingerprint text not null,
 state text not null check(state in ('applying','applied')),
 application_tx bigint not null,
 created_at timestamptz not null default now(),
 applied_at timestamptz,
 check(source_user_id<>canonical_user_id and approved_by<>source_user_id and approved_by<>canonical_user_id),
 check((state='applying' and applied_at is null) or (state='applied' and applied_at is not null)),
 unique(hospital_id,source_user_id),unique(hospital_id,canonical_user_id),unique(hospital_id,appointment_id),
 foreign key(hospital_id,appointment_id) references public.appointments(hospital_id,id),
 foreign key(hospital_id,patient_id) references public.patients(hospital_id,id)
);
alter table kpm_private.verified_identity_continuities enable row level security;
revoke all on kpm_private.verified_identity_continuities from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION kpm_private.enforce_appointment_slot()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare override_ok boolean:=false; configured text; continuity_allowed boolean:=false;
begin
 if new.status<>'scheduled' or (tg_op='UPDATE' and new.scheduled_at is not distinct from old.scheduled_at and new.doctor_id is not distinct from old.doctor_id and new.patient_id is not distinct from old.patient_id and old.status='scheduled') then return new;end if;
 -- This exception applies only inside the reviewed, transaction-bound identity-continuity operation.
 if tg_op='UPDATE' then
  select exists(select 1 from kpm_private.verified_identity_continuities x
   where x.hospital_id=old.hospital_id and x.appointment_id=old.id
     and x.source_user_id=old.doctor_id and x.canonical_user_id=new.doctor_id
     and x.patient_id=old.patient_id and x.original_scheduled_at=old.scheduled_at
     and x.state='applying' and x.application_tx=txid_current() and x.approved_by=auth.uid()
     and coalesce(kpm_private.release_document_actor(old.hospital_id),'')='super'
     and old.status='scheduled' and new.status='scheduled'
     and new.id=old.id and new.hospital_id=old.hospital_id and new.patient_id=old.patient_id
     and new.created_at=old.created_at and new.scheduled_at=old.scheduled_at
     and new.reason is not distinct from old.reason
     and kpm_private.active_consultation_doctor(old.hospital_id,new.doctor_id)
     and not exists(select 1 from public.encounters e where e.hospital_id=old.hospital_id and e.appointment_id=old.id))
   into continuity_allowed;
 end if;
 if not continuity_allowed and (new.scheduled_at<=now() or new.scheduled_at>now()+interval '181 days') then raise exception 'Select a future appointment date and time';end if;
 perform 1 from public.hospitals where id=new.hospital_id for update;
 if tg_op='INSERT' then select exists(select 1 from kpm_private.appointment_emergency_overrides e where e.hospital_id=new.hospital_id and e.appointment_id=new.id and e.actor_id=auth.uid()) and kpm_private.has_role(new.hospital_id,array['hospital_admin']::public.staff_role[]) into override_ok;end if;
 select s.consultation_hours into configured from public.staff_profiles s where s.hospital_id=new.hospital_id and s.user_id=new.doctor_id and s.role='doctor';
 if not continuity_allowed and configured is not null and not exists(select 1 from kpm_private.doctor_slot_candidates(new.hospital_id,new.doctor_id,(new.scheduled_at at time zone 'Asia/Kolkata')::date) s where s=new.scheduled_at) then raise exception 'Select a configured consultation time';end if;
 if exists(select 1 from public.appointments a where a.hospital_id=new.hospital_id and a.id<>new.id and a.status='scheduled' and (a.patient_id=new.patient_id or (not coalesce(override_ok,false) and a.doctor_id=new.doctor_id))
 and ((configured is null and a.scheduled_at=new.scheduled_at) or (configured is not null and a.scheduled_at<new.scheduled_at+interval '30 minutes' and a.scheduled_at+interval '30 minutes'>new.scheduled_at))) then raise exception 'This appointment time is already booked';end if;
 return new;
end;$function$
;
CREATE OR REPLACE FUNCTION kpm_private.consultation_handoff(h uuid, a uuid, op text, note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare visit public.appointments%rowtype; actor uuid:=auth.uid(); admin boolean; item jsonb; n text;
begin
 if not coalesce(kpm_private.clinical_ready(h),false) or not coalesce(kpm_private.custom_module_allowed(h,'consultation'),false) or not coalesce(kpm_private.subscription_read_allowed(h),false) then raise exception 'Authorized consultation unavailable' using errcode='42501';end if;
 admin:=coalesce(kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]),false);
 select * into visit from public.appointments x where x.hospital_id=h and x.id=a;
 if not found or not (admin or (visit.doctor_id=actor and kpm_private.active_consultation_doctor(h,actor) and kpm_private.assigned(h,visit.patient_id,array['doctor']::public.staff_role[]))) then raise exception 'Authorized consultation unavailable' using errcode='42501';end if;
 if op='read' then
  return coalesce((select jsonb_build_object('note',x.intake_note,'created_at',x.created_at,
    'prior_verified_identity',x.doctor_id<>visit.doctor_id,
    'original_author_retained',true)
   from kpm_private.consultation_handoffs x
   where x.hospital_id=h and x.appointment_id=a
   and (x.doctor_id=visit.doctor_id or exists(select 1 from kpm_private.verified_identity_continuities v
     where v.state='applied' and v.hospital_id=h and v.appointment_id=a and v.patient_id=visit.patient_id
       and v.source_user_id=x.doctor_id and v.canonical_user_id=visit.doctor_id))
   order by x.id desc limit 1),'{}'::jsonb);
 elsif op='save' then
  if not admin or not coalesce(kpm_private.subscription_current(h),false) then raise exception 'Authorized Hospital Admin required' using errcode='42501';end if;
  select * into visit from public.appointments x where x.hospital_id=h and x.id=a for update;
  n:=btrim(coalesce(note,''));
  if visit.status<>'scheduled' or not kpm_private.active_consultation_doctor(h,visit.doctor_id) or exists(select 1 from public.encounters e where e.hospital_id=h and e.appointment_id=a) or length(n) not between 1 and 2000 then raise exception 'Choose an open appointment with an eligible doctor and provide intake details';end if;
  insert into kpm_private.consultation_handoffs(hospital_id,appointment_id,doctor_id,actor_id,intake_note) values(h,a,visit.doctor_id,actor,n) returning jsonb_build_object('note',intake_note,'created_at',created_at) into item;
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'consultation_handoffs','ADMIN_INTAKE',a::text);
  return item;
 end if;
 raise exception 'Consultation handoff option unavailable';
end;$function$
;

create function public.kpm_identity_continuity_review(h uuid, source_id uuid, target_id uuid, appointment_id uuid, op text, payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); hid uuid:=h; sid uuid:=source_id; tid uuid:=target_id; aid uuid:=appointment_id; action text:=op; input jsonb:=payload;
 oldp public.staff_profiles%rowtype; oldg public.doctor_admin_grants%rowtype; ap public.appointments%rowtype;
 after_ap jsonb; old_approval bigint; case_ref uuid; assigned_patients uuid[]; count_before bigint; count_after bigint;
 assignment_count integer; assignment_fingerprint text; credential text; identity_ref text; reference_text text; source_login text; target_login text;
begin
 -- No service-role caller, no SQL-console actor spoofing, no same-human account self-grant.
 if actor is null or auth.jwt()->>'role' is distinct from 'authenticated'
 or hid is null or sid is null or tid is null or aid is null or sid=tid or actor in (sid,tid)
 or coalesce(kpm_private.release_document_actor(hid),'')<>'super'
 or action is null or action not in ('preview','execute')
 then raise exception 'Independent authenticated KPM platform operator required' using errcode='42501';end if;
 if action='execute' then
  -- One-off maintenance only, conflict rather than wait or race an in-flight clinical write.
  -- These locks are released at transaction end. No other tenant's records are changed.
  lock table public.memberships,public.staff_profiles,public.doctor_admin_grants,public.doctor_professional_profiles,
   public.appointments,public.care_assignments,public.encounters,public.prescriptions,public.lab_orders,public.reports,
   public.clinical_signature_attestations,public.report_lab_signature_bindings,public.consultation_signers,
   public.doctor_availability,kpm_private.consultation_handoffs,kpm_private.consultation_release_snapshots,
   kpm_private.doctor_signature_versions in share row exclusive mode nowait;
  perform 1 from public.hospitals x where x.id=hid for update;
  perform 1 from auth.users u where u.id in (sid,tid) order by u.id for update;
  if coalesce(kpm_private.release_document_actor(hid),'')<>'super' then
   raise exception 'Independent authenticated KPM platform operator required' using errcode='42501';end if;
 end if;
 if not coalesce(kpm_private.patient_portal_hospital(hid),false) or not coalesce(kpm_private.subscription_current(hid),false)
 then raise exception 'Active released hospital and paid subscription required' using errcode='42501';end if;
 if exists(select 1 from public.platform_admins u where u.user_id in (sid,tid))
 or exists(select 1 from public.memberships m where m.user_id in (sid,tid) and m.hospital_id<>hid)
 or exists(select 1 from public.custom_staff_roles x where x.user_id in (sid,tid))
 or exists(select 1 from kpm_private.verified_identity_continuities v where v.hospital_id=hid
   and (v.source_user_id in (sid,tid) or v.canonical_user_id in (sid,tid) or v.appointment_id=aid))
 then raise exception 'Identity case is ineligible or already reconciled';end if;
 -- Strict role shape, including inactive rows: do not absorb any unreviewed responsibilities.
 if (select count(*) from public.memberships m where m.hospital_id=hid and m.user_id=sid)<>2
 or (select count(*) from public.memberships m where m.hospital_id=hid and m.user_id=sid and m.active and m.role in ('doctor','hospital_admin'))<>2
 or (select count(*) from public.memberships m where m.hospital_id=hid and m.user_id=tid)<>1
 or not exists(select 1 from public.memberships m where m.hospital_id=hid and m.user_id=tid and m.role='hospital_admin' and m.active)
 or not kpm_private.active_consultation_doctor(hid,sid)
 or not coalesce((select e.operation='APPROVE' from public.audit_events e where e.hospital_id=hid and e.record_id=tid::text and e.entity='hospital_admin_onboarding' order by e.id desc limit 1),false)
 or not coalesce((select e.operation='APPROVE' from public.audit_events e where e.hospital_id=hid and e.record_id=sid::text and e.entity='hospital_admin_onboarding' order by e.id desc limit 1),false)
 then raise exception 'Select one existing verified Doctor + Hospital Admin and one existing approved Hospital Admin in this hospital';end if;
 if not exists(select 1 from auth.users u where u.id=tid and u.email_confirmed_at is not null and coalesce(u.encrypted_password,'')<>''
 and not coalesce(u.is_anonymous,false) and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now()) and coalesce(u.raw_app_meta_data->>'kpm_password_pending','false')<>'true')
 or (kpm_private.portal_mfa_required() and not exists(select 1 from auth.mfa_factors f where f.user_id=tid and f.status='verified' and f.factor_type='totp'))
 then raise exception 'Canonical account must be an existing verified sign-in';end if;
 select * into oldp from public.staff_profiles x where x.hospital_id=hid and x.user_id=sid and x.role='doctor';
 if not found then raise exception 'Original verified clinician profile missing';end if;
 select * into oldg from public.doctor_admin_grants g where g.hospital_id=hid and g.user_id=sid and g.enabled;
 if not found or oldg.roles<>array['doctor']::public.staff_role[] or not(oldg.managed_roles<@array['doctor']::public.staff_role[])
 or exists(select 1 from public.doctor_admin_grants g where g.user_id=tid or (g.user_id=sid and g.hospital_id<>hid))
 or exists(select 1 from public.doctor_professional_profiles x where x.user_id in (sid,tid))
 or exists(select 1 from public.doctor_availability x where x.doctor_id in (sid,tid))
 then raise exception 'Additional identity, qualification or availability records require a separate reviewed case';end if;
 select e.id into old_approval from public.audit_events e where e.hospital_id=hid and e.record_id=sid::text and e.entity='staff_onboarding_doctor' and e.operation='APPROVE' order by e.id desc limit 1;
 if old_approval is null or not exists(select 1 from kpm_private.doctor_admin_promotion_reviews r where r.hospital_id=hid and r.target_user_id=sid)
 then raise exception 'Existing original clinician approval and promotion provenance required';end if;
 select * into ap from public.appointments x where x.hospital_id=hid and x.id=aid;
 if not found or ap.doctor_id is distinct from sid or ap.status<>'scheduled'
 or (select count(*) from public.appointments x where x.hospital_id=hid and x.doctor_id=sid and x.status='scheduled')<>1
 or exists(select 1 from public.appointments x where x.doctor_id=tid)
 or exists(select 1 from public.encounters e where e.hospital_id=hid and e.appointment_id=aid)
 then raise exception 'Exactly one unsigned pending source appointment is required; existing signed or other appointments are not changed';end if;
 -- Refuse a case with any former clinician signature, prescription, performed lab or clinical record.
 if exists(select 1 from public.encounters x where x.clinician_id=sid)
 or exists(select 1 from public.prescriptions x where x.prescriber_id=sid)
 or exists(select 1 from public.consultation_signers x where x.clinician_id=sid)
 or exists(select 1 from public.clinical_signature_attestations x where x.doctor_id=sid)
 or exists(select 1 from public.report_lab_signature_bindings x where x.doctor_id=sid)
 or exists(select 1 from kpm_private.consultation_release_snapshots x where x.clinician_id=sid)
 or exists(select 1 from kpm_private.doctor_signature_versions x where x.doctor_id=sid)
 or exists(select 1 from public.lab_orders x where sid in (x.ordered_by,x.result_by,x.verified_by))
 or exists(select 1 from public.reports x where x.uploaded_by=sid)
 or exists(select 1 from kpm_private.consultation_handoffs x where x.doctor_id=sid and (x.hospital_id<>hid or x.appointment_id<>aid))
 or exists(select 1 from public.care_assignments x where x.user_id in (sid,tid) and x.hospital_id<>hid)
 then raise exception 'Historical clinician-authored or additional routing records require independent individual review';end if;
 select coalesce(array_agg(x.patient_id order by x.patient_id),array[]::uuid[]),count(*)::integer,
  md5(coalesce(string_agg(x.patient_id::text,',' order by x.patient_id),''))
 into assigned_patients,assignment_count,assignment_fingerprint
 from public.care_assignments x where x.hospital_id=hid and x.user_id=sid and x.active;
 if assignment_count<1 or not(ap.patient_id=any(assigned_patients)) then raise exception 'Active original patient assignments required';end if;
 if exists(select 1 from public.care_assignments x where x.hospital_id=hid and x.user_id=tid and x.active and not(x.patient_id=any(assigned_patients)))
 then raise exception 'Canonical account has additional active care assignments requiring independent review';end if;
 -- Even the unchanged slot cannot collide with another canonical doctor or same-patient appointment.
 if exists(select 1 from public.appointments x where x.hospital_id=hid and x.id<>aid and x.status='scheduled'
 and (x.doctor_id=tid or x.patient_id=ap.patient_id)
 and ((oldp.consultation_hours is null and x.scheduled_at=ap.scheduled_at)
  or (oldp.consultation_hours is not null and x.scheduled_at<ap.scheduled_at+interval '30 minutes' and x.scheduled_at+interval '30 minutes'>ap.scheduled_at)))
 then raise exception 'Appointment time conflict; continuity cannot proceed';end if;
 count_before:=kpm_private.licensed_users(hid);
 select coalesce(nullif(u.raw_app_meta_data->>'kpm_username',''),u.email) into source_login from auth.users u where u.id=sid;
 select coalesce(nullif(u.raw_app_meta_data->>'kpm_username',''),u.email) into target_login from auth.users u where u.id=tid;
 if action='preview' then
  return jsonb_build_object('eligible',true,'source_display_name',oldp.display_name,'source_username_or_email',source_login,
   'target_username_or_email',target_login,'appointment_id',aid,'scheduled_at',ap.scheduled_at,
   'assignment_count',assignment_count,'assignment_fingerprint',assignment_fingerprint,'licensed_users',count_before,
   'qualification_required','BPT','designation_required','Physiotherapist');
 end if;
 credential:=btrim(coalesce(input->>'evidence_reference',''));identity_ref:=btrim(coalesce(input->>'identity_reference',''));
 if input->>'same_person_verified' is distinct from 'true' or input->>'credentials_verified' is distinct from 'true'
 or input->>'existing_clinical_role_authorized' is distinct from 'true' or input->>'continue_all_active_assignments' is distinct from 'true'
 or input->>'retire_source_confirmed' is distinct from 'true' or input->>'designation_key' is distinct from 'physiotherapist'
 or input->>'qualification' is distinct from 'BPT'
 or length(credential) not between 10 and 240 or credential ~ '[[:cntrl:]]'
 or length(identity_ref) not between 10 and 240 or identity_ref ~ '[[:cntrl:]]'
 or input->>'expected_assignment_count' is distinct from assignment_count::text
 or input->>'expected_assignment_fingerprint' is distinct from assignment_fingerprint
 or input->>'expected_licensed_users' is distinct from count_before::text
 then raise exception 'Explicit independent identity, credential, clinical-duty, care-continuity, and retirement approval for the current preview required';end if;
 -- No fabricated actor or credential. Original approval is evidence of prior role only.
 insert into kpm_private.verified_identity_continuities(hospital_id,source_user_id,canonical_user_id,appointment_id,patient_id,
  original_scheduled_at,approved_by,old_doctor_approval_audit_id,identity_reference,credential_reference,designation_key,
  verified_qualification,continued_patient_ids,prior_assignment_fingerprint,state,application_tx)
 values(hid,sid,tid,aid,ap.patient_id,ap.scheduled_at,actor,old_approval,identity_ref,credential,'physiotherapist','BPT',
  assigned_patients,assignment_fingerprint,'applying',txid_current()) returning id into case_ref;
 reference_text:='Verified identity continuity case '||case_ref::text||'; independent BPT review, prior doctor approval audit #'||old_approval::text;
 insert into public.memberships(hospital_id,user_id,role,active) values(hid,tid,'doctor',true);
 insert into public.staff_profiles(hospital_id,user_id,role,display_name,specialty,consultation_hours)
 values(hid,tid,'doctor',oldp.display_name,oldp.specialty,oldp.consultation_hours);
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(hid,actor,'staff_onboarding_doctor','APPROVE',tid::text);
 insert into public.doctor_admin_grants(hospital_id,user_id,enabled,roles,managed_roles,all_patients,display_name,qualification_reference,verified_by)
 values(hid,tid,true,array['doctor']::public.staff_role[],array['doctor']::public.staff_role[],false,oldp.display_name,reference_text,actor);
 insert into kpm_private.doctor_admin_responsibility_reviews(hospital_id,target_user_id,approved_by,old_roles,new_roles,old_reference,new_reference)
 values(hid,tid,actor,array[]::public.staff_role[],array['doctor']::public.staff_role[],null,reference_text);
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(hid,actor,'doctor_admin_grant','APPROVE',tid::text);
 insert into public.doctor_professional_profiles(hospital_id,user_id,designation_key,professional_designation,professional_qualification)
 values(hid,tid,'physiotherapist','Physiotherapist','BPT');
 insert into kpm_private.doctor_professional_reviews(hospital_id,user_id,verified_by,action,designation_key,professional_designation,professional_qualification,evidence_reference)
 values(hid,tid,actor,'VERIFY','physiotherapist','Physiotherapist','BPT',credential);
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(hid,actor,'doctor_professional_profile','VERIFY',tid::text);
 if not kpm_private.active_consultation_doctor(hid,tid) then raise exception 'Canonical verified doctor activation failed';end if;
 -- Explicitly continued assignments only; original assignment rows remain historical.
 insert into public.care_assignments(hospital_id,patient_id,user_id,active)
 select hid,pid,tid,true from unnest(assigned_patients) p(pid)
 on conflict(hospital_id,patient_id,user_id) do update set active=true;
 update public.care_assignments x set active=false where x.hospital_id=hid and x.user_id=sid and x.patient_id=any(assigned_patients) and x.active;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id)
 select hid,actor,'care_assignments','IDENTITY_CONTINUITY',pid::text from unnest(assigned_patients) p(pid);
 -- Exact existing appointment identity correction; patient, timestamp, ID and status stay unchanged.
 update public.appointments x set doctor_id=tid where x.hospital_id=hid and x.id=aid and x.doctor_id=sid and x.status='scheduled'
 returning to_jsonb(x) into after_ap;
 if not found or after_ap - 'doctor_id' <> to_jsonb(ap) - 'doctor_id' then raise exception 'Appointment continuity verification failed';end if;
 insert into kpm_private.clinical_corrections(hospital_id,entity,record_id,operation,actor_id,reason,before_state,after_state)
 values(hid,'appointments',aid,'amend',actor,'Independently verified same-person identity continuity case '||case_ref::text,to_jsonb(ap),after_ap);
 -- Do not rewrite any old intake, signed record, completed appointment, or auth identity.
 update public.doctor_admin_grants x set enabled=false where x.hospital_id=hid and x.user_id=sid and x.enabled;
 update public.memberships x set active=false where x.hospital_id=hid and x.user_id=sid and x.role in ('doctor','hospital_admin') and x.active;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values
 (hid,actor,'staff_onboarding_doctor','REVOKE',sid::text),(hid,actor,'hospital_admin_onboarding','REVOKE',sid::text),
 (hid,actor,'doctor_admin_grant','REVOKE',sid::text),(hid,actor,'verified_doctor_admin_promotion','REVOKE',sid::text);
 count_after:=kpm_private.licensed_users(hid);
 if count_after<>count_before-1 or kpm_private.active_consultation_doctor(hid,sid)
 or exists(select 1 from public.memberships x where x.hospital_id=hid and x.user_id=sid and x.active)
 or exists(select 1 from public.care_assignments x where x.hospital_id=hid and x.user_id=sid and x.active)
 then raise exception 'Source retirement or licensed-user reconciliation failed';end if;
 update kpm_private.verified_identity_continuities x set state='applied',applied_at=now() where x.id=case_ref and x.state='applying' and x.application_tx=txid_current();
 if not found then raise exception 'Identity continuity case could not be finalized';end if;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(hid,actor,'verified_identity_continuity','APPLY',case_ref::text);
 return jsonb_build_object('applied',true,'case_id',case_ref,'appointment_id',aid,'canonical_user_id',tid,
  'retired_user_id',sid,'assignments_continued',assignment_count,'licensed_users',count_after);
end;
$$;
revoke all on function public.kpm_identity_continuity_review(uuid,uuid,uuid,uuid,text,jsonb) from public,anon,service_role;
grant execute on function public.kpm_identity_continuity_review(uuid,uuid,uuid,uuid,text,jsonb) to authenticated;
commit;
