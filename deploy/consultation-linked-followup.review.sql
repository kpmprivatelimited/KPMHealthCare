-- REVIEW ONLY: one explicit patient-facing follow-up task per recorded consultation.
-- No signed note, historical release, appointment or prescription is modified.
-- Private link: patient sees the normal authorized follow-up, never the raw encounter ID.
create table kpm_private.consultation_followup_links(
 hospital_id uuid not null,
 encounter_id uuid not null,
 followup_id uuid not null,
 primary key(hospital_id,encounter_id),
 unique(hospital_id,followup_id),
 foreign key(hospital_id,encounter_id) references public.encounters(hospital_id,id),
 foreign key(hospital_id,followup_id) references public.followups(hospital_id,id)
);
alter table kpm_private.consultation_followup_links enable row level security;
revoke all on kpm_private.consultation_followup_links from public,anon,authenticated;

create function kpm_private.consultation_followup(h uuid,e uuid,op text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare actor uuid:=auth.uid(); enc public.encounters%rowtype; task public.followups%rowtype;
 due timestamptz; note text; ref uuid; existing boolean:=false;
begin
 if op is null or op not in ('get','create') or actor is null
 or not coalesce(kpm_private.clinical_ready(h),false)
 or not coalesce(kpm_private.subscription_current(h),false)
 or not coalesce(kpm_private.custom_module_allowed(h,'consultation'),false)
 or not coalesce(kpm_private.custom_module_allowed(h,'followups'),false)
 or not coalesce(kpm_private.has_role(h,array['doctor']::public.staff_role[]),false)
 or not coalesce(kpm_private.active_consultation_doctor(h,actor),false)
 then raise exception 'Verified treating doctor with consultation and follow-up access required' using errcode='42501'; end if;
 -- Serialize one creation per encounter; derive patient exclusively from this hospital record.
 select * into enc from public.encounters x where x.hospital_id=h and x.id=e and x.clinician_id=actor for update;
 if not found or not coalesce(kpm_private.assigned(h,enc.patient_id,array['doctor']::public.staff_role[]),false)
 or not coalesce(length(btrim(enc.clinical_note))>0,false)
 or not exists(select 1 from public.consultation_signers s where s.hospital_id=h and s.encounter_id=e and s.clinician_id=actor and length(btrim(s.display_name))>0)
 then raise exception 'Authorized recorded consultation with original signer required' using errcode='42501'; end if;
 if op='create' then
  if payload->'confirmed' is distinct from 'true'::jsonb then raise exception 'Explicit patient-visible follow-up confirmation required'; end if;
  due:=nullif(payload->>'due_at','')::timestamptz;
  note:=btrim(coalesce(payload->>'instructions',''));
  if due is null or not isfinite(due) or due<=now() or due<=enc.occurred_at or length(note) not between 1 and 1000
  then raise exception 'Choose a future review time after the consultation and enter patient-facing instructions (1–1000 characters)'; end if;
 end if;
 select f.* into task from kpm_private.consultation_followup_links l join public.followups f on f.hospital_id=l.hospital_id and f.id=l.followup_id
 where l.hospital_id=h and l.encounter_id=e and f.patient_id=enc.patient_id;
 if found then
  existing:=true;
 elsif op='get' then
  return jsonb_build_object('linked',false);
 else
  insert into public.followups(hospital_id,patient_id,due_at,instructions,completed)
   values(h,enc.patient_id,due,note,false) returning * into task;
  insert into kpm_private.consultation_followup_links(hospital_id,encounter_id,followup_id) values(h,e,task.id);
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id)
   values(h,actor,'consultation_followup_links','CREATE',task.id::text);
 end if;
 return jsonb_build_object('linked',true,'already_linked',existing,'followup_id',task.id,'due_at',task.due_at,'instructions',task.instructions,'completed',task.completed,'cancelled',task.cancelled_at is not null);
end;$f$;
revoke all on function kpm_private.consultation_followup(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function kpm_private.consultation_followup(uuid,uuid,text,jsonb) to authenticated;
create function public.kpm_consultation_followup(h uuid,e uuid,op text,payload jsonb)
returns jsonb language sql security invoker set search_path='' as $f$
 select kpm_private.consultation_followup(h,e,op,payload)
$f$;
revoke all on function public.kpm_consultation_followup(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.kpm_consultation_followup(uuid,uuid,text,jsonb) to authenticated;
