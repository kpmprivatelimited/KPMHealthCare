-- Keep the atomic scheduling route and delegate blank MRN generation to patient_mrn_on_insert.
create or replace function kpm_private.book_routed_appointment(h uuid,op text,payload jsonb) returns uuid
language plpgsql security definer set search_path='' as $f$
declare actor uuid:=auth.uid();doctor_value uuid;patient_value uuid;now_at timestamptz;mrn_value text;name_value text;dob_value date;phone_value text;email_value text;reason_value text;result uuid;
begin
 if not kpm_private.clinical_ready(h) or not kpm_private.custom_module_allowed(h,'appointments') or not kpm_private.has_role(h,array['hospital_admin','receptionist']::public.staff_role[]) then raise exception 'Authorized appointment scheduler required' using errcode='42501';end if;
 doctor_value:=(payload->>'doctor_id')::uuid;now_at:=(payload->>'scheduled_at')::timestamptz;
 phone_value:=nullif(btrim(payload->>'phone'),'');email_value:=nullif(btrim(payload->>'email'),'');reason_value:=nullif(btrim(payload->>'reason'),'');
 if now_at is null or not kpm_private.active_consultation_doctor(h,doctor_value) then raise exception 'Select an active, verified consultation doctor and visit time' using errcode='42501';end if;
 if length(phone_value)>64 or length(email_value)>254 or length(reason_value)>1000 then raise exception 'Appointment contact/reason too long';end if;
 perform 1 from public.hospitals where id=h for update;
 if op='new' then
  if not kpm_private.custom_module_allowed(h,'patients') then raise exception 'Patient registration permission required' using errcode='42501';end if;
  mrn_value:=btrim(coalesce(payload->>'mrn',''));name_value:=btrim(coalesce(payload->>'full_name',''));dob_value:=nullif(payload->>'date_of_birth','')::date;
  if length(mrn_value)>100 or length(name_value) not between 2 and 150 or mrn_value ~ '[[:cntrl:]]' or name_value ~ '[[:cntrl:]]' or (dob_value is not null and dob_value>current_date) then raise exception 'Valid patient name, optional medical record number and date of birth required';end if;
  if mrn_value<>'' and exists(select 1 from public.patients p where p.hospital_id=h and lower(btrim(p.mrn))=lower(mrn_value)) then raise exception 'Medical record number already exists; select the existing patient';end if;
  insert into public.patients(hospital_id,mrn,full_name,date_of_birth,phone,email) values(h,mrn_value,name_value,dob_value,phone_value,email_value) returning id into patient_value;
  insert into public.care_assignments(hospital_id,patient_id,user_id,active) values(h,patient_value,doctor_value,true);
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'care_assignments','INITIAL_APPOINTMENT_ROUTE',patient_value::text);
 elsif op='existing' then
  patient_value:=(payload->>'patient_id')::uuid;
  perform 1 from public.patients where hospital_id=h and id=patient_value for update;
  if not found then raise exception 'Hospital patient unavailable' using errcode='42501';end if;
  -- Hospital Admin may explicitly authorize assignment using its existing care-team permission.
  if not kpm_private.can_schedule(h,patient_value,doctor_value) and payload->>'assign_doctor'='true' and kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]) then
   insert into public.care_assignments(hospital_id,patient_id,user_id,active) values(h,patient_value,doctor_value,true) on conflict(hospital_id,patient_id,user_id) do update set active=true;
   insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'care_assignments','ADMIN_APPOINTMENT_ROUTE',patient_value::text);
  end if;
 else raise exception 'Appointment option unavailable';end if;
 -- Existing scheduling procedure checks assignment, conflicts and updates
 -- contacts, and the hospital lock serializes concurrent booking attempts.
 result:=kpm_private.book_appointment_contact(h,patient_value,doctor_value,now_at,reason_value,phone_value,email_value);
 return result;
end;$f$;
