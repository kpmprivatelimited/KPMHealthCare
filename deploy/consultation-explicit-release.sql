-- Explicit patient release of an immutable signed consultation snapshot.
-- No existing consultations are automatically released; no raw encounters exposed.
create table kpm_private.consultation_release_snapshots(
 id bigint generated always as identity primary key,
 hospital_id uuid not null,
 encounter_id uuid not null,
 patient_id uuid not null,
 clinician_id uuid not null references auth.users(id),
 snapshot jsonb not null,
 released_at timestamptz not null default now(),
 released_by uuid not null references auth.users(id),
 foreign key(hospital_id,encounter_id) references public.encounters(hospital_id,id),
 foreign key(hospital_id,patient_id) references public.patients(hospital_id,id),
 check(clinician_id=released_by)
);
create index consultation_release_patient_idx on kpm_private.consultation_release_snapshots(hospital_id,patient_id,id desc);
create index consultation_release_encounter_idx on kpm_private.consultation_release_snapshots(hospital_id,encounter_id,id desc);
alter table kpm_private.consultation_release_snapshots enable row level security;
revoke all on kpm_private.consultation_release_snapshots from public,anon,authenticated;
create function kpm_private.release_consultation_snapshot(h uuid,e uuid) returns jsonb language plpgsql security definer set search_path='' as $f$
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
 select * into previous from kpm_private.consultation_release_snapshots x where x.hospital_id=h and x.encounter_id=e order by x.id desc limit 1;
 if found and previous.snapshot=value then return jsonb_build_object('release_id',previous.id,'released_at',previous.released_at,'already_released',true);end if;
 insert into kpm_private.consultation_release_snapshots(hospital_id,encounter_id,patient_id,clinician_id,snapshot,released_by) values(h,e,enc.patient_id,actor,value,actor) returning id,released_at into out_id,out_at;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'consultation_release_snapshots','RELEASE',out_id::text);
 return jsonb_build_object('release_id',out_id,'released_at',out_at,'already_released',false);
end;$f$;
revoke all on function kpm_private.release_consultation_snapshot(uuid,uuid) from public,anon,authenticated;
grant execute on function kpm_private.release_consultation_snapshot(uuid,uuid) to authenticated;
create function public.kpm_release_consultation(h uuid,e uuid) returns jsonb language sql security invoker set search_path='' as $f$ select kpm_private.release_consultation_snapshot(h,e) $f$;
revoke all on function public.kpm_release_consultation(uuid,uuid) from public,anon,authenticated;
grant execute on function public.kpm_release_consultation(uuid,uuid) to authenticated;
create function kpm_private.my_released_consultations(h uuid) returns jsonb language plpgsql stable security definer set search_path='' as $f$
begin
 if not coalesce(kpm_private.clinical_ready(h),false) or not coalesce(kpm_private.subscription_read_allowed(h),false) or not coalesce(kpm_private.has_role(h,array['patient']::public.staff_role[]),false) then raise exception 'Authorized patient records unavailable' using errcode='42501';end if;
 return coalesce((select jsonb_agg(q.snapshot||jsonb_build_object('release_id',q.id,'released_at',q.released_at) order by q.id desc) from (select x.id,x.snapshot,x.released_at from kpm_private.consultation_release_snapshots x where x.hospital_id=h and kpm_private.is_patient(h,x.patient_id) order by x.id desc limit 250) q),'[]'::jsonb);
end;$f$;
revoke all on function kpm_private.my_released_consultations(uuid) from public,anon,authenticated;
grant execute on function kpm_private.my_released_consultations(uuid) to authenticated;
create function public.kpm_my_released_consultations(h uuid) returns jsonb language sql stable security invoker set search_path='' as $f$ select kpm_private.my_released_consultations(h) $f$;
revoke all on function public.kpm_my_released_consultations(uuid) from public,anon,authenticated;
grant execute on function public.kpm_my_released_consultations(uuid) to authenticated;
