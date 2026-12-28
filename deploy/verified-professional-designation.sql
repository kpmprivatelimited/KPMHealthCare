-- Independently verified professional identity; this never grants clinical scope.
begin;
create table if not exists public.doctor_professional_profiles(
 hospital_id uuid not null references public.hospitals(id),user_id uuid not null references auth.users(id),
 designation_key text not null check(designation_key in('medical_doctor','physiotherapist','dentist','other')),
 professional_designation text not null check(length(btrim(professional_designation)) between 2 and 100 and professional_designation !~ '[[:cntrl:]]'),
 professional_qualification text check(professional_qualification is null or (length(btrim(professional_qualification)) between 2 and 120 and professional_qualification !~ '[[:cntrl:]]')),
 verified_at timestamptz not null default now(),
 primary key(hospital_id,user_id)
);
alter table public.doctor_professional_profiles enable row level security;
revoke all on public.doctor_professional_profiles from public,anon,authenticated;
grant select on public.doctor_professional_profiles to authenticated;
drop policy if exists professional_profile_visible on public.doctor_professional_profiles;
create policy professional_profile_visible on public.doctor_professional_profiles for select to authenticated using(
 exists(select 1 from public.staff_profiles s where s.hospital_id=doctor_professional_profiles.hospital_id and s.user_id=doctor_professional_profiles.user_id and s.role='doctor')
);
-- Private audit evidence is not a printable degree, title or registration number.
create table if not exists kpm_private.doctor_professional_reviews(
 id bigint generated always as identity primary key,
 hospital_id uuid not null references public.hospitals(id),user_id uuid not null references auth.users(id),verified_by uuid not null references auth.users(id),
 action text not null check(action in('VERIFY','CLEAR')),designation_key text,professional_designation text,professional_qualification text,evidence_reference text,recorded_at timestamptz not null default now()
);
alter table kpm_private.doctor_professional_reviews enable row level security;
revoke all on kpm_private.doctor_professional_reviews from public,anon,authenticated;
create or replace function kpm_private.manage_doctor_professional(h uuid,target uuid,op text,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare actor uuid:=auth.uid();k text;d text;q text;ref text;oldrow public.doctor_professional_profiles%rowtype;outrow public.doctor_professional_profiles%rowtype;
begin
 if actor is null or h is null or target is null or coalesce(kpm_private.release_document_actor(h),'')<>'hospital' or not coalesce(kpm_private.subscription_current(h),false)
 or not exists(select 1 from public.memberships m join public.hospitals x on x.id=m.hospital_id and x.active where m.hospital_id=h and m.user_id=actor and m.role='hospital_admin' and m.active)
 then raise exception 'Only the active approved Hospital Admin may verify professional credentials in this hospital' using errcode='42501';end if;
 if not coalesce(kpm_private.verified_signature_doctor(h,target),false) then raise exception 'Select an existing independently verified active clinician in this hospital' using errcode='42501';end if;
 if op='save' then
  if payload->>'verified' is distinct from 'true' then raise exception 'Independently verify the actual professional credential before saving';end if;
  k:=payload->>'designation_key';
  d:=case k when 'medical_doctor' then 'Medical Doctor' when 'physiotherapist' then 'Physiotherapist' when 'dentist' then 'Dentist' when 'other' then nullif(btrim(payload->>'other_designation'),'') else null end;
  q:=nullif(btrim(payload->>'qualification'),'');ref:=nullif(btrim(payload->>'evidence_reference'),'');
  if d is null or length(d) not between 2 and 100 or d ~ '[[:cntrl:]]' or (q is not null and (length(q) not between 2 and 120 or q ~ '[[:cntrl:]]')) or (ref is not null and (length(ref)>240 or ref ~ '[[:cntrl:]]')) then raise exception 'Choose an actual verified professional designation and valid qualification';end if;
  -- Record separately from memberships/clinical capability. No role changes.
  insert into public.doctor_professional_profiles(hospital_id,user_id,designation_key,professional_designation,professional_qualification)
   values(h,target,k,d,q) on conflict(hospital_id,user_id) do update set designation_key=excluded.designation_key,professional_designation=excluded.professional_designation,professional_qualification=excluded.professional_qualification,verified_at=now() returning * into outrow;
  insert into kpm_private.doctor_professional_reviews(hospital_id,user_id,verified_by,action,designation_key,professional_designation,professional_qualification,evidence_reference) values(h,target,actor,'VERIFY',k,d,q,ref);
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'doctor_professional_profile','VERIFY',target::text);
  return to_jsonb(outrow);
 elsif op='clear' then
  delete from public.doctor_professional_profiles where hospital_id=h and user_id=target returning * into oldrow;
  if found then
   insert into kpm_private.doctor_professional_reviews(hospital_id,user_id,verified_by,action,designation_key,professional_designation,professional_qualification) values(h,target,actor,'CLEAR',oldrow.designation_key,oldrow.professional_designation,oldrow.professional_qualification);
   insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'doctor_professional_profile','CLEAR',target::text);
  end if;
  return jsonb_build_object('cleared',true);
 else raise exception 'Professional credential action unavailable';end if;
end;$f$;
revoke all on function kpm_private.manage_doctor_professional(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function kpm_private.manage_doctor_professional(uuid,uuid,text,jsonb) to authenticated;
create or replace function public.kpm_doctor_professional(h uuid,target uuid,op text,payload jsonb) returns jsonb language sql security invoker set search_path='' as $f$select kpm_private.manage_doctor_professional(h,target,op,payload)$f$;
revoke all on function public.kpm_doctor_professional(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.kpm_doctor_professional(uuid,uuid,text,jsonb) to authenticated;
-- Existing clinical records and historical signer rows are deliberately NOT backfilled.
alter table public.consultation_signers add column if not exists professional_designation text,add column if not exists professional_qualification text;
alter table public.prescription_signers add column if not exists professional_designation text,add column if not exists professional_qualification text;
alter table public.clinical_signature_attestations add column if not exists professional_designation text,add column if not exists professional_qualification text;
create or replace function kpm_private.snapshot_record_professional() returns trigger
language plpgsql security definer set search_path='' as $f$
declare target uuid;
begin
 new.professional_designation:=null;new.professional_qualification:=null;
 if new.source is distinct from 'at_creation' then return new;end if;
 if tg_table_name='consultation_signers' then target:=new.clinician_id;else target:=new.prescriber_id;end if;
 select d.professional_designation,d.professional_qualification into new.professional_designation,new.professional_qualification
 from public.doctor_professional_profiles d where d.hospital_id=new.hospital_id and d.user_id=target;
 return new;
end;$f$;
revoke all on function kpm_private.snapshot_record_professional() from public,anon,authenticated;
drop trigger if exists snapshot_professional on public.consultation_signers;
create trigger snapshot_professional before insert on public.consultation_signers for each row execute function kpm_private.snapshot_record_professional();
drop trigger if exists snapshot_professional on public.prescription_signers;
create trigger snapshot_professional before insert on public.prescription_signers for each row execute function kpm_private.snapshot_record_professional();
-- Dedicated ordering/author snapshots avoid altering underlying clinical record hashes.
create table if not exists public.lab_order_professional_signers(
 hospital_id uuid not null,lab_order_id uuid not null,doctor_id uuid not null,display_name text not null,specialty text,professional_designation text,professional_qualification text,
 primary key(hospital_id,lab_order_id),foreign key(hospital_id,lab_order_id) references public.lab_orders(hospital_id,id) on delete cascade
);
alter table public.lab_order_professional_signers enable row level security;
revoke all on public.lab_order_professional_signers from public,anon,authenticated;
grant select on public.lab_order_professional_signers to authenticated;
drop policy if exists lab_professional_visible on public.lab_order_professional_signers;
create policy lab_professional_visible on public.lab_order_professional_signers for select to authenticated using(exists(select 1 from public.lab_orders e where e.hospital_id=lab_order_professional_signers.hospital_id and e.id=lab_order_professional_signers.lab_order_id and e.ordered_by=lab_order_professional_signers.doctor_id));
create table if not exists public.report_professional_signers(
 hospital_id uuid not null,report_id uuid not null,doctor_id uuid not null,display_name text not null,specialty text,professional_designation text,professional_qualification text,
 primary key(hospital_id,report_id),foreign key(hospital_id,report_id) references public.reports(hospital_id,id) on delete cascade
);
alter table public.report_professional_signers enable row level security;
revoke all on public.report_professional_signers from public,anon,authenticated;
grant select on public.report_professional_signers to authenticated;
drop policy if exists report_professional_visible on public.report_professional_signers;
create policy report_professional_visible on public.report_professional_signers for select to authenticated using(exists(select 1 from public.reports e where e.hospital_id=report_professional_signers.hospital_id and e.id=report_professional_signers.report_id and e.uploaded_by=report_professional_signers.doctor_id));
create or replace function kpm_private.capture_report_order_professional() returns trigger
language plpgsql security definer set search_path='' as $f$
begin
 if tg_table_name='lab_orders' then
  insert into public.lab_order_professional_signers(hospital_id,lab_order_id,doctor_id,display_name,specialty,professional_designation,professional_qualification)
  select new.hospital_id,new.id,new.ordered_by,s.display_name,s.specialty,p.professional_designation,p.professional_qualification from public.staff_profiles s left join public.doctor_professional_profiles p on p.hospital_id=s.hospital_id and p.user_id=s.user_id where s.hospital_id=new.hospital_id and s.user_id=new.ordered_by and s.role='doctor' on conflict do nothing;
 else
  insert into public.report_professional_signers(hospital_id,report_id,doctor_id,display_name,specialty,professional_designation,professional_qualification)
  select new.hospital_id,new.id,new.uploaded_by,s.display_name,s.specialty,p.professional_designation,p.professional_qualification from public.staff_profiles s left join public.doctor_professional_profiles p on p.hospital_id=s.hospital_id and p.user_id=s.user_id where s.hospital_id=new.hospital_id and s.user_id=new.uploaded_by and s.role='doctor' on conflict do nothing;
 end if;
 return new;
end;$f$;
revoke all on function kpm_private.capture_report_order_professional() from public,anon,authenticated;
drop trigger if exists capture_professional on public.lab_orders;
create trigger capture_professional after insert on public.lab_orders for each row execute function kpm_private.capture_report_order_professional();
drop trigger if exists capture_professional on public.reports;
create trigger capture_professional after insert on public.reports for each row execute function kpm_private.capture_report_order_professional();
-- An attestation on an earlier prescription/encounter must not borrow a newly
-- verified profile. Laboratory verification and report release are new events.
create or replace function kpm_private.snapshot_attestation_professional() returns trigger
language plpgsql security definer set search_path='' as $f$
begin
 new.professional_designation:=null;new.professional_qualification:=null;
 if new.kind='consultation' then
  select s.professional_designation,s.professional_qualification into new.professional_designation,new.professional_qualification from public.consultation_signers s where s.hospital_id=new.hospital_id and s.encounter_id::text=new.record_ref and s.clinician_id=new.doctor_id;
 elsif new.kind='prescription' then
  select s.professional_designation,s.professional_qualification into new.professional_designation,new.professional_qualification from public.prescription_signers s where s.hospital_id=new.hospital_id and s.prescription_id::text=new.record_ref and s.prescriber_id=new.doctor_id;
 elsif new.kind='consultation_release' then
  select s.snapshot->>'professional_designation',s.snapshot->>'professional_qualification' into new.professional_designation,new.professional_qualification from kpm_private.consultation_release_snapshots s where s.hospital_id=new.hospital_id and s.id::text=new.record_ref and s.clinician_id=new.doctor_id;
 elsif new.kind in('lab','report') then
  select p.professional_designation,p.professional_qualification into new.professional_designation,new.professional_qualification from public.doctor_professional_profiles p where p.hospital_id=new.hospital_id and p.user_id=new.doctor_id;
 end if;
 return new;
end;$f$;
revoke all on function kpm_private.snapshot_attestation_professional() from public,anon,authenticated;
drop trigger if exists snapshot_professional on public.clinical_signature_attestations;
create trigger snapshot_professional before insert on public.clinical_signature_attestations for each row execute function kpm_private.snapshot_attestation_professional();
CREATE OR REPLACE FUNCTION kpm_private.release_consultation_snapshot(h uuid, e uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid();enc public.encounters%rowtype;sg public.consultation_signers%rowtype;p public.patients%rowtype; brand text; value jsonb; previous kpm_private.consultation_release_snapshots%rowtype;out_id bigint;out_at timestamptz;
begin
 if not coalesce(kpm_private.clinical_ready(h),false) or not coalesce(kpm_private.subscription_current(h),false) or not coalesce(kpm_private.custom_module_allowed(h,'consultation'),false) or not coalesce(kpm_private.plan_module_enabled(h,'patient-app'),false) or not coalesce(kpm_private.has_role(h,array['doctor']::public.staff_role[]),false) or not coalesce(kpm_private.active_consultation_doctor(h,actor),false) then raise exception 'Verified treating doctor and enabled patient portal required' using errcode='42501';end if;
 select * into enc from public.encounters x where x.hospital_id=h and x.id=e and x.clinician_id=actor for update;
 if not found or not coalesce(kpm_private.assigned(h,enc.patient_id,array['doctor']::public.staff_role[]),false) then raise exception 'Authorized original consultation unavailable' using errcode='42501';end if;
 select * into sg from public.consultation_signers x where x.hospital_id=h and x.encounter_id=e and x.clinician_id=actor;
 if not found or not coalesce(length(btrim(sg.display_name))>0,false) or not coalesce(length(btrim(enc.clinical_note))>0,false) then raise exception 'Verified original signer and recorded consultation required';end if;
 select * into p from public.patients x where x.hospital_id=h and x.id=enc.patient_id;
 if not found then raise exception 'Authorized patient unavailable';end if;
 select coalesce(b.display_name,x.name) into brand from public.hospitals x left join kpm_private.hospital_branding b on b.hospital_id=x.id where x.id=h;
 value:=jsonb_build_object('encounter_id',enc.id,'patient_id',enc.patient_id,'patient_name',p.full_name,'mrn',p.mrn,'hospital_name',brand,'clinician_id',sg.clinician_id,'signer_name',sg.display_name,'specialty',sg.specialty,'signer_source',sg.source,'occurred_at',enc.occurred_at,'chief_complaint',enc.chief_complaint,'examination',enc.examination,'assessment',enc.assessment,'care_plan',enc.care_plan,'clinical_note',enc.clinical_note);
 -- Only snapshot the professional identity captured on the original record.
 if sg.professional_designation is not null then value:=value||jsonb_build_object('professional_designation',sg.professional_designation,'professional_qualification',sg.professional_qualification);end if;
 select * into previous from kpm_private.consultation_release_snapshots x where x.hospital_id=h and x.encounter_id=e order by x.id desc limit 1;
 if found and previous.snapshot=value then return jsonb_build_object('release_id',previous.id,'released_at',previous.released_at,'already_released',true);end if;
 insert into kpm_private.consultation_release_snapshots(hospital_id,encounter_id,patient_id,clinician_id,snapshot,released_by) values(h,e,enc.patient_id,actor,value,actor) returning id,released_at into out_id,out_at;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'consultation_release_snapshots','RELEASE',out_id::text);
 return jsonb_build_object('release_id',out_id,'released_at',out_at,'already_released',false);
end;$function$;

commit;
