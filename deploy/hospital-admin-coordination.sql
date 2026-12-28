-- Hospital Admin clinical workflow coordination, not clinical signing.
create table kpm_private.consultation_handoffs(
 id bigint generated always as identity primary key,
 hospital_id uuid not null,
 appointment_id uuid not null,
 doctor_id uuid not null references auth.users(id),
 actor_id uuid not null references auth.users(id),
 intake_note text not null check(length(intake_note) between 1 and 2000),
 created_at timestamptz not null default now(),
 foreign key(hospital_id,appointment_id) references public.appointments(hospital_id,id)
);
create index consultation_handoffs_visit_idx on kpm_private.consultation_handoffs(hospital_id,appointment_id,id desc);
alter table kpm_private.consultation_handoffs enable row level security;
revoke all on kpm_private.consultation_handoffs from public,anon,authenticated;
create function kpm_private.consultation_handoff(h uuid,a uuid,op text,note text default null) returns jsonb language plpgsql security definer set search_path='' as $f$
declare visit public.appointments%rowtype; actor uuid:=auth.uid(); admin boolean; item jsonb; n text;
begin
 if not coalesce(kpm_private.clinical_ready(h),false) or not coalesce(kpm_private.custom_module_allowed(h,'consultation'),false) or not coalesce(kpm_private.subscription_read_allowed(h),false) then raise exception 'Authorized consultation unavailable' using errcode='42501';end if;
 admin:=coalesce(kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]),false);
 select * into visit from public.appointments x where x.hospital_id=h and x.id=a;
 if not found or not (admin or (visit.doctor_id=actor and kpm_private.active_consultation_doctor(h,actor) and kpm_private.assigned(h,visit.patient_id,array['doctor']::public.staff_role[]))) then raise exception 'Authorized consultation unavailable' using errcode='42501';end if;
 if op='read' then
  return coalesce((select jsonb_build_object('note',x.intake_note,'created_at',x.created_at) from kpm_private.consultation_handoffs x where x.hospital_id=h and x.appointment_id=a and x.doctor_id=visit.doctor_id order by x.id desc limit 1),'{}'::jsonb);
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
end;$f$;
revoke all on function kpm_private.consultation_handoff(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function kpm_private.consultation_handoff(uuid,uuid,text,text) to authenticated;
create function public.kpm_consultation_handoff(h uuid,a uuid,op text,note text default null) returns jsonb language sql security invoker set search_path='' as $f$ select kpm_private.consultation_handoff(h,a,op,note) $f$;
revoke all on function public.kpm_consultation_handoff(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.kpm_consultation_handoff(uuid,uuid,text,text) to authenticated;
-- These existing records are clinician-authored; read only. Other restrictive
-- policies enforce the plan, subscription, verified session and release gate.
create policy hospital_admin_encounter_read on public.encounters for select to authenticated using(kpm_private.has_role(hospital_id,array['hospital_admin']::public.staff_role[]));
create policy hospital_admin_lab_order_read on public.lab_orders for select to authenticated using(kpm_private.clinical_ready(hospital_id) and kpm_private.has_role(hospital_id,array['hospital_admin']::public.staff_role[]) and kpm_private.custom_module_allowed(hospital_id,'lab'));
create policy hospital_admin_followup_read on public.followups for select to authenticated using(kpm_private.has_role(hospital_id,array['hospital_admin']::public.staff_role[]));

create policy hospital_admin_released_reports on public.reports for select to authenticated using(released and kpm_private.has_role(hospital_id,array['hospital_admin']::public.staff_role[]));
alter policy consultation_report_private on public.reports using(encounter_id is null or kpm_private.assigned(hospital_id,patient_id,array['doctor','nurse']::public.staff_role[]) or (released and (kpm_private.is_patient(hospital_id,patient_id) or kpm_private.has_role(hospital_id,array['hospital_admin']::public.staff_role[]))));
do $m$ declare d text;begin d:=pg_get_functiondef('kpm_private.report_access(text,boolean)'::regprocedure);if strpos(d,'end));')=0 then raise exception 'Unexpected report access definition';end if;execute replace(d,'end));','end or (not writing and r.released and kpm_private.clinical_ready(r.hospital_id) and kpm_private.subscription_read_allowed(r.hospital_id) and kpm_private.has_role(r.hospital_id,array[''hospital_admin'']::public.staff_role[]))));');end;$m$;