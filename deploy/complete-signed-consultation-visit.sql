create or replace function kpm_private.complete_consultation_visit(h uuid,a uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare appt public.appointments%rowtype;
begin
 if not kpm_private.clinical_ready(h) or not kpm_private.custom_module_allowed(h,'consultation') or not kpm_private.custom_module_allowed(h,'appointments') then raise exception 'Consultation access required' using errcode='42501';end if;
 select * into appt from public.appointments where hospital_id=h and id=a for update;
 if not found or not (kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]) or (appt.doctor_id=auth.uid() and kpm_private.assigned(h,appt.patient_id,array['doctor']::public.staff_role[]))) then raise exception 'Authorized visit unavailable' using errcode='42501';end if;
 if appt.status<>'scheduled' or not exists(select 1 from public.encounters e where e.hospital_id=h and e.appointment_id=a and e.patient_id=appt.patient_id and e.clinician_id=appt.doctor_id) then raise exception 'A signed consultation must be recorded before completing this visit';end if;
 update public.appointments set status='completed' where hospital_id=h and id=a;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'appointments','COMPLETE_CONSULTATION_VISIT',a::text);
 return true;
end;$$;
create or replace function public.kpm_complete_consultation_visit(h uuid,a uuid) returns boolean language sql set search_path='' as $$select kpm_private.complete_consultation_visit(h,a)$$;
revoke all on function public.kpm_complete_consultation_visit(uuid,uuid),kpm_private.complete_consultation_visit(uuid,uuid) from public,anon,authenticated;
grant execute on function public.kpm_complete_consultation_visit(uuid,uuid),kpm_private.complete_consultation_visit(uuid,uuid) to authenticated;