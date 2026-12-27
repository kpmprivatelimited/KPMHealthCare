CREATE OR REPLACE FUNCTION kpm_private.correct_clinical_record(h uuid, entity text, i uuid, op text, payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 actor uuid:=auth.uid(); reason_value text; before_value jsonb; after_value jsonb; allowed boolean:=false;
 patient_row public.patients%rowtype; appt public.appointments%rowtype; encounter public.encounters%rowtype;
 lab public.lab_orders%rowtype; report public.reports%rowtype; rx public.prescriptions%rowtype; follow_col public.followups%rowtype;
 next_at timestamptz; next_date date; doctor_value uuid; name_value text; phone_value text; email_value text; notes text;
begin
 if h is null or i is null or not kpm_private.clinical_ready(h) or op is null or op not in ('amend','cancel','history') or entity is null or entity not in ('patients','appointments','encounters','lab_orders','reports','prescriptions','followups')
 then raise exception 'Verified clinical access and valid correction required' using errcode='42501';end if;
 if op<>'history' then
  reason_value:=btrim(coalesce(payload->>'reason',''));
  if length(reason_value) not between 5 and 500 or reason_value ~ '[[:cntrl:]]' then raise exception 'Enter a meaningful correction reason (5–500 characters)';end if;
 end if;
 -- Each branch validates existing ownership/assigned role and module before data can be returned or changed.
 if entity='patients' then
  select * into patient_row from public.patients x where x.hospital_id=h and x.id=i for update;
  allowed:=found and kpm_private.custom_module_allowed(h,'patients') and kpm_private.has_role(h,array['hospital_admin','receptionist']::public.staff_role[]);
  if allowed then before_value:=to_jsonb(patient_row);end if;
  if allowed and op='amend' then
   name_value:=btrim(coalesce(payload->>'full_name',''));next_date:=nullif(payload->>'date_of_birth','')::date;
   if length(name_value) not between 2 and 150 or name_value ~ '[[:cntrl:]]' or (next_date is not null and next_date>current_date) then raise exception 'Enter a valid patient name and date of birth';end if;
   phone_value:=nullif(btrim(payload->>'phone'),'');email_value:=nullif(btrim(payload->>'email'),'');
   if length(phone_value)>64 or length(email_value)>254 then raise exception 'Invalid contact details';end if;
   -- MRN, patient id, account ownership, and hospital never change.
   update public.patients x set full_name=name_value,date_of_birth=next_date,phone=phone_value,email=email_value where x.hospital_id=h and x.id=i returning to_jsonb(x) into after_value;
  end if;
 elsif entity='appointments' then
  perform 1 from public.hospitals where id=h for update;
  select * into appt from public.appointments x where x.hospital_id=h and x.id=i for update;
  allowed:=found and kpm_private.custom_module_allowed(h,'appointments') and (kpm_private.has_role(h,array['hospital_admin','receptionist']::public.staff_role[]) or (appt.doctor_id=actor and kpm_private.assigned(h,appt.patient_id,array['doctor']::public.staff_role[])));
  if allowed then before_value:=to_jsonb(appt);end if;
  if allowed and op<>'history' then
   if appt.status<>'scheduled' then raise exception 'Only scheduled appointments can be rescheduled or cancelled';end if;
   if op='amend' then
    next_at:=(payload->>'scheduled_at')::timestamptz;doctor_value:=coalesce(nullif(payload->>'doctor_id','')::uuid,appt.doctor_id);
    if next_at is null or next_at<=now() then raise exception 'Choose a future appointment time';end if;
    if payload->>'assign_doctor'='true' and not kpm_private.can_schedule(h,appt.patient_id,doctor_value) and kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]) and kpm_private.active_consultation_doctor(h,doctor_value) then
     insert into public.care_assignments(hospital_id,patient_id,user_id,active) values(h,appt.patient_id,doctor_value,true) on conflict(hospital_id,patient_id,user_id) do update set active=true;
     insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'care_assignments','RESCHEDULE_DOCTOR_ASSIGNMENT',appt.patient_id::text);
    end if;
    if not (kpm_private.can_schedule(h,appt.patient_id,doctor_value) or (doctor_value=actor and appt.doctor_id=actor and kpm_private.assigned(h,appt.patient_id,array['doctor']::public.staff_role[]))) then raise exception 'Verified assigned doctor required' using errcode='42501';end if;
    if exists(select 1 from public.appointments x where x.hospital_id=h and x.id<>i and x.status='scheduled' and x.scheduled_at=next_at and (x.doctor_id=doctor_value or x.patient_id=appt.patient_id)) then raise exception 'Appointment time already booked';end if;
    update public.appointments x set scheduled_at=next_at,doctor_id=doctor_value where x.hospital_id=h and x.id=i returning to_jsonb(x) into after_value;
   else
    update public.appointments x set status='cancelled' where x.hospital_id=h and x.id=i returning to_jsonb(x) into after_value;
   end if;
  end if;
 elsif entity='encounters' then
  select * into encounter from public.encounters x where x.hospital_id=h and x.id=i for update;
  allowed:=found and kpm_private.custom_module_allowed(h,'consultation') and encounter.clinician_id=actor and kpm_private.assigned(h,encounter.patient_id,array['doctor']::public.staff_role[]);
  if allowed then before_value:=to_jsonb(encounter);end if;
  if allowed and op='amend' then
   notes:=btrim(coalesce(payload->>'clinical_note',''));
   if length(notes) not between 1 and 5000 then raise exception 'Provide an amended clinical note';end if;
   -- The treating doctor records a dated amendment; original values remain in the ledger.
   update public.encounters x set clinical_note=notes,chief_complaint=nullif(btrim(payload->>'chief_complaint'),''),examination=nullif(btrim(payload->>'examination'),''),assessment=nullif(btrim(payload->>'assessment'),''),care_plan=nullif(btrim(payload->>'care_plan'),'') where x.hospital_id=h and x.id=i returning to_jsonb(x) into after_value;
  end if;
 elsif entity='lab_orders' then
  select * into lab from public.lab_orders x where x.hospital_id=h and x.id=i for update;
  allowed:=found and kpm_private.custom_module_allowed(h,'lab') and lab.ordered_by=actor and kpm_private.assigned(h,lab.patient_id,array['doctor']::public.staff_role[]);
  if allowed then before_value:=to_jsonb(lab);end if;
  if allowed and op<>'history' then
   if lab.status<>'ordered' or lab.result_by is not null or lab.result_at is not null then raise exception 'Only unperformed orders may be corrected or cancelled; retain received results';end if;
   if op='amend' then
    name_value:=btrim(coalesce(payload->>'test_name',''));notes:=btrim(coalesce(payload->>'test_category',''));
    if length(name_value) not between 1 and 150 or length(notes) not between 1 and 80 then raise exception 'Enter an appropriate test and category';end if;
    update public.lab_orders x set test_name=name_value,test_category=notes where x.hospital_id=h and x.id=i returning to_jsonb(x) into after_value;
   else
    update public.lab_orders x set status='cancelled' where x.hospital_id=h and x.id=i returning to_jsonb(x) into after_value;
   end if;
  end if;
 elsif entity='reports' then
  select * into report from public.reports x where x.hospital_id=h and x.id=i for update;
  allowed:=found and report.uploaded_by=actor and (kpm_private.custom_module_allowed(h,'reports') or (report.report_category='consultation' and kpm_private.custom_module_allowed(h,'consultation')) or (report.report_category='laboratory' and kpm_private.custom_module_allowed(h,'lab'))) and
   ((report.encounter_id is not null and kpm_private.assigned(h,report.patient_id,array['doctor']::public.staff_role[])) or (report.encounter_id is null and kpm_private.assigned(h,report.patient_id,array['doctor','lab_technician']::public.staff_role[])));
  if allowed then before_value:=to_jsonb(report);end if;
  if allowed and op<>'history' then
   if report.released or report.cancelled_at is not null then raise exception 'Only private, active draft reports can be corrected or cancelled';end if;
   if op='amend' then
    name_value:=btrim(coalesce(payload->>'title',''));next_date:=nullif(payload->>'report_date','')::date;
    if length(name_value) not between 2 and 150 then raise exception 'Enter report title';end if;
    update public.reports x set title=name_value,report_date=next_date where x.hospital_id=h and x.id=i returning to_jsonb(x) into after_value;
   else
    update public.reports x set cancelled_at=now(),cancelled_by=actor where x.hospital_id=h and x.id=i returning to_jsonb(x) into after_value;
   end if;
  end if;
 elsif entity='prescriptions' then
  select * into rx from public.prescriptions x where x.hospital_id=h and x.id=i for update;
  allowed:=found and kpm_private.custom_module_allowed(h,'prescriptions') and rx.prescriber_id=actor and kpm_private.assigned(h,rx.patient_id,array['doctor']::public.staff_role[]);
  if allowed then before_value:=to_jsonb(rx);end if;
  if allowed and op<>'history' then
   if rx.released or rx.cancelled_at is not null then raise exception 'Only active private prescription drafts may be edited or cancelled' using errcode='42501';end if;
   if op='amend' then
    perform kpm_private.edit_prescription_draft(h,i,payload->>'medicine',payload->>'instructions',nullif(payload->>'starts_on','')::date,nullif(payload->>'ends_on','')::date,(payload->>'quantity_prescribed')::integer);
    select to_jsonb(x) into after_value from public.prescriptions x where x.hospital_id=h and x.id=i;
   else
    update public.prescriptions x set cancelled_at=now(),cancelled_by=actor where x.hospital_id=h and x.id=i returning to_jsonb(x) into after_value;
   end if;
  end if;
 elsif entity='followups' then
  select * into follow_col from public.followups x where x.hospital_id=h and x.id=i for update;
  allowed:=found and kpm_private.custom_module_allowed(h,'followups') and kpm_private.assigned(h,follow_col.patient_id,array['doctor','nurse']::public.staff_role[]);
  if allowed then before_value:=to_jsonb(follow_col);end if;
  if allowed and op<>'history' then
   if follow_col.completed or follow_col.cancelled_at is not null then raise exception 'Only open follow-ups can be corrected or cancelled';end if;
   if op='amend' then
    next_at:=(payload->>'due_at')::timestamptz;notes:=nullif(btrim(payload->>'instructions'),'');
    if next_at is null or next_at<=now() or length(notes)>5000 then raise exception 'Choose a future follow-up time and valid instructions';end if;
    update public.followups x set due_at=next_at,instructions=notes where x.hospital_id=h and x.id=i returning to_jsonb(x) into after_value;
   else
    update public.followups x set cancelled_at=now(),cancelled_by=actor where x.hospital_id=h and x.id=i returning to_jsonb(x) into after_value;
   end if;
  end if;
 end if;
 if not allowed then raise exception 'Authorized record unavailable' using errcode='42501';end if;
 if op='history' then return coalesce((select jsonb_agg(jsonb_build_object('operation',c.operation,'reason',c.reason,'before',c.before_state,'after',c.after_state,'at',c.created_at,'actor_id',c.actor_id) order by c.id desc) from (select * from kpm_private.clinical_corrections c where c.hospital_id=h and c.entity=correct_clinical_record.entity and c.record_id=i order by c.id desc limit 50)c),'[]'::jsonb);end if;
 if after_value is null or after_value=before_value then raise exception 'No permitted correction made; finalized records cannot be erased';end if;
 insert into kpm_private.clinical_corrections(hospital_id,entity,record_id,operation,actor_id,reason,before_state,after_state) values(h,entity,i,op,actor,reason_value,before_value,after_value);
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,entity,upper(op)||'_CORRECTION',i::text);
 return jsonb_build_object('ok',true);
end;$function$;