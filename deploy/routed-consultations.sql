-- Single-hospital appointment -> consultation -> private prescription-draft linkage.
alter table public.appointments add constraint appointment_patient_scope unique(hospital_id,patient_id,id);
alter table public.encounters add column appointment_id uuid,
 add constraint encounter_appointment_scope foreign key(hospital_id,patient_id,appointment_id) references public.appointments(hospital_id,patient_id,id);
create unique index encounter_one_per_appointment on public.encounters(hospital_id,appointment_id) where appointment_id is not null;
alter table public.prescriptions add column encounter_id uuid,
 add constraint prescription_encounter_scope foreign key(hospital_id,patient_id,encounter_id) references public.encounters(hospital_id,patient_id,id);
create index prescription_encounter_idx on public.prescriptions(hospital_id,encounter_id) where encounter_id is not null;

-- Immutable link integrity is checked for privileged and direct insert paths.
create function kpm_private.validate_consultation_appointment() returns trigger
language plpgsql security definer set search_path='' as $f$
begin
 if tg_op='UPDATE' then
  if new.appointment_id is distinct from old.appointment_id or new.clinician_id is distinct from old.clinician_id or new.patient_id is distinct from old.patient_id or new.hospital_id is distinct from old.hospital_id then raise exception 'Consultation identity and appointment link are immutable';end if;
  return new;
 end if;
 if new.appointment_id is not null then
  perform 1 from public.appointments a where a.hospital_id=new.hospital_id and a.patient_id=new.patient_id and a.id=new.appointment_id and a.doctor_id=new.clinician_id and a.status in ('scheduled','completed') for update;
  if not found then raise exception 'Appointment must match the patient and treating doctor and not be cancelled' using errcode='42501';end if;
 end if;
 return new;
end;$f$;
revoke all on function kpm_private.validate_consultation_appointment() from public,anon,authenticated;
create trigger encounter_appointment_guard before insert or update of appointment_id,clinician_id,patient_id,hospital_id on public.encounters for each row execute function kpm_private.validate_consultation_appointment();
create function kpm_private.validate_prescription_encounter() returns trigger
language plpgsql security definer set search_path='' as $f$
begin
 if tg_op='UPDATE' then
  if new.encounter_id is distinct from old.encounter_id or new.prescriber_id is distinct from old.prescriber_id or new.patient_id is distinct from old.patient_id or new.hospital_id is distinct from old.hospital_id then raise exception 'Prescription identity and consultation link are immutable';end if;
  return new;
 end if;
 if new.encounter_id is not null and not exists(select 1 from public.encounters e where e.hospital_id=new.hospital_id and e.patient_id=new.patient_id and e.id=new.encounter_id and e.clinician_id=new.prescriber_id) then
  raise exception 'Linked consultation must match the patient and actual treating doctor' using errcode='42501';
 end if;
 return new;
end;$f$;
revoke all on function kpm_private.validate_prescription_encounter() from public,anon,authenticated;
create trigger prescription_encounter_guard before insert or update of encounter_id,prescriber_id,patient_id,hospital_id on public.prescriptions for each row execute function kpm_private.validate_prescription_encounter();

-- Do not cancel or rewrite the scheduled identity/time after a consultation
-- exists. The existing mark-completed action remains available.
create function kpm_private.guard_appointment_with_encounter() returns trigger
language plpgsql security definer set search_path='' as $f$
begin
 if (new.doctor_id is distinct from old.doctor_id or new.scheduled_at is distinct from old.scheduled_at or new.status='cancelled') and exists(select 1 from public.encounters e where e.hospital_id=old.hospital_id and e.appointment_id=old.id) then
  raise exception 'Consultation already recorded for this appointment; retain it and schedule a new visit';
 end if;
 return new;
end;$f$;
revoke all on function kpm_private.guard_appointment_with_encounter() from public,anon,authenticated;
create trigger routed_appointment_guard before update of doctor_id,scheduled_at,status on public.appointments for each row execute function kpm_private.guard_appointment_with_encounter();

-- An active doctor with an approved profile must be available for consultation,
-- not just a custom staff account with doctor prescription permissions.
create function kpm_private.active_consultation_doctor(h uuid,d uuid) returns boolean
language sql stable security definer set search_path='' as $f$
 select exists(select 1 from public.memberships m join public.staff_profiles s on s.hospital_id=m.hospital_id and s.user_id=m.user_id and s.role=m.role
 where m.hospital_id=h and m.user_id=d and m.role='doctor' and m.active
 and not exists(select 1 from public.custom_staff_roles c where c.hospital_id=h and c.user_id=d and not ('consultation'=any(c.modules))))
$f$;
revoke all on function kpm_private.active_consultation_doctor(uuid,uuid) from public,anon,authenticated;
create function kpm_private.appointment_doctors(h uuid) returns jsonb language sql stable security definer set search_path='' as $f$
 select case when kpm_private.clinical_ready(h) and kpm_private.custom_module_allowed(h,'appointments') and kpm_private.has_role(h,array['hospital_admin','receptionist']::public.staff_role[]) then
 coalesce((select jsonb_agg(jsonb_build_object('user_id',s.user_id,'display_name',s.display_name,'role','doctor') order by s.display_name,s.user_id)
 from public.staff_profiles s where s.hospital_id=h and s.role='doctor' and kpm_private.active_consultation_doctor(h,s.user_id)),'[]'::jsonb) else '[]'::jsonb end
$f$;
revoke all on function kpm_private.appointment_doctors(uuid) from public,anon,authenticated;
grant execute on function kpm_private.appointment_doctors(uuid) to authenticated;
create function public.kpm_appointment_doctors(h uuid) returns jsonb language sql security invoker set search_path='' as $f$ select kpm_private.appointment_doctors(h) $f$;
revoke all on function public.kpm_appointment_doctors(uuid) from public,anon,authenticated;
grant execute on function public.kpm_appointment_doctors(uuid) to authenticated;

-- Atomic new-patient registration and booking. Initial routing assigns only the
-- chosen doctor for a newly created record; existing care assignments cannot
-- be broadened by receptionists. No patient portal account is ever linked.
create function kpm_private.book_routed_appointment(h uuid,op text,payload jsonb) returns uuid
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
  if length(mrn_value) not between 1 and 100 or length(name_value) not between 2 and 150 or mrn_value ~ '[[:cntrl:]]' or name_value ~ '[[:cntrl:]]' or (dob_value is not null and dob_value>current_date) then raise exception 'Valid medical record number, patient name and date of birth required';end if;
  if exists(select 1 from public.patients p where p.hospital_id=h and lower(btrim(p.mrn))=lower(mrn_value)) then raise exception 'Medical record number already exists; select the existing patient';end if;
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
revoke all on function kpm_private.book_routed_appointment(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function kpm_private.book_routed_appointment(uuid,text,jsonb) to authenticated;
create function public.kpm_book_routed_appointment(h uuid,op text,payload jsonb) returns uuid language sql security invoker set search_path='' as $f$ select kpm_private.book_routed_appointment(h,op,payload) $f$;
revoke all on function public.kpm_book_routed_appointment(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.kpm_book_routed_appointment(uuid,text,jsonb) to authenticated;

-- Routing-only worklist: scheduling metadata and consultation existence, no
-- clinical notes, diagnoses, medicine or reports returned by this definer.
create function kpm_private.consultation_worklist(h uuid,preferred uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare actor uuid:=auth.uid();admin boolean;
begin
 if not kpm_private.clinical_ready(h) or not kpm_private.custom_module_allowed(h,'consultation') or not kpm_private.has_role(h,array['hospital_admin','doctor','nurse']::public.staff_role[]) then raise exception 'Authorized consultation worklist required' using errcode='42501';end if;
 admin:=kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]);
 return coalesce((select jsonb_agg(to_jsonb(q) order by q.scheduled_at desc) from (
  select a.id,a.patient_id,a.doctor_id,coalesce(s.display_name,'Assigned doctor') doctor_name,a.scheduled_at,a.status,p.full_name,p.mrn,
   exists(select 1 from public.encounters e where e.hospital_id=h and e.appointment_id=a.id) as recorded,
   (a.status in ('scheduled','completed') and a.doctor_id=actor and kpm_private.assigned(h,a.patient_id,array['doctor']::public.staff_role[]) and kpm_private.active_consultation_doctor(h,actor)) can_record
  from public.appointments a join public.patients p on p.hospital_id=a.hospital_id and p.id=a.patient_id
  left join public.staff_profiles s on s.hospital_id=a.hospital_id and s.user_id=a.doctor_id and s.role='doctor'
  where a.hospital_id=h and (admin or (a.doctor_id=actor and kpm_private.assigned(h,a.patient_id,array['doctor']::public.staff_role[])) or kpm_private.assigned(h,a.patient_id,array['nurse']::public.staff_role[]))
  order by (a.id=preferred) desc nulls last,a.scheduled_at desc limit 500)q),'[]'::jsonb);
end;$f$;
revoke all on function kpm_private.consultation_worklist(uuid,uuid) from public,anon,authenticated;
grant execute on function kpm_private.consultation_worklist(uuid,uuid) to authenticated;
create function public.kpm_consultation_worklist(h uuid,preferred uuid default null) returns jsonb language sql security invoker set search_path='' as $f$ select kpm_private.consultation_worklist(h,preferred) $f$;
revoke all on function public.kpm_consultation_worklist(uuid,uuid) from public,anon,authenticated;
grant execute on function public.kpm_consultation_worklist(uuid,uuid) to authenticated;

-- Record under the actual verified doctor. Optional linked Rx array is atomic;
-- a second call can append private drafts to a previously recorded encounter.
create function kpm_private.consultation_workflow(h uuid,op text,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare actor uuid:=auth.uid();p uuid;a uuid;enc uuid;rowdata jsonb;drafts jsonb;rx uuid;ids jsonb:='[]'::jsonb;visit_time timestamptz;clinical_note text;medicine_value text;instructions_value text;quantity_value integer;start_value date;end_value date;
begin
 if not kpm_private.clinical_ready(h) or not kpm_private.custom_module_allowed(h,'consultation') or not kpm_private.has_role(h,array['doctor']::public.staff_role[]) or not kpm_private.active_consultation_doctor(h,actor) then raise exception 'Verified treating doctor with consultation permission required' using errcode='42501';end if;
 if op='record' then
  a:=nullif(payload->>'appointment_id','')::uuid;p:=(payload->>'patient_id')::uuid;visit_time:=(payload->>'occurred_at')::timestamptz;clinical_note:=btrim(coalesce(payload->>'clinical_note',''));
  if p is null or not kpm_private.assigned(h,p,array['doctor']::public.staff_role[]) then raise exception 'Patient is not assigned to the actual doctor' using errcode='42501';end if;
  if a is not null then
   perform 1 from public.appointments x where x.hospital_id=h and x.id=a and x.patient_id=p and x.doctor_id=actor and x.status in ('scheduled','completed') for update;
   if not found then raise exception 'Appointment must belong to this patient and signed-in doctor' using errcode='42501';end if;
   if exists(select 1 from public.encounters e where e.hospital_id=h and e.appointment_id=a) then raise exception 'Consultation already recorded for this appointment';end if;
  end if;
  if visit_time is null or length(clinical_note) not between 1 and 5000 then raise exception 'Actual consultation date and clinical note required';end if;
  insert into public.encounters(hospital_id,patient_id,clinician_id,occurred_at,clinical_note,chief_complaint,examination,assessment,care_plan,appointment_id)
  values(h,p,actor,visit_time,clinical_note,nullif(btrim(payload->>'chief_complaint'),''),nullif(btrim(payload->>'examination'),''),nullif(btrim(payload->>'assessment'),''),nullif(btrim(payload->>'care_plan'),''),a) returning id into enc;
 elsif op='add_prescriptions' then
  enc:=(payload->>'encounter_id')::uuid;
  select e.patient_id into p from public.encounters e where e.hospital_id=h and e.id=enc and e.clinician_id=actor for update;
  if not found or not kpm_private.assigned(h,p,array['doctor']::public.staff_role[]) then raise exception 'Only the actual treating doctor can add linked prescription drafts' using errcode='42501';end if;
 else raise exception 'Consultation action unavailable';end if;
 drafts:=coalesce(payload->'drafts','[]'::jsonb);
 if jsonb_typeof(drafts)<>'array' or jsonb_array_length(drafts)>20 or (op='add_prescriptions' and jsonb_array_length(drafts)=0) then raise exception 'Choose up to 20 private prescription drafts';end if;
 if jsonb_array_length(drafts)>0 and not kpm_private.custom_module_allowed(h,'prescriptions') then raise exception 'Prescription permission required for any draft medication' using errcode='42501';end if;
 for rowdata in select value from jsonb_array_elements(drafts) loop
  medicine_value:=btrim(coalesce(rowdata->>'medicine',''));instructions_value:=btrim(coalesce(rowdata->>'instructions',''));quantity_value:=(rowdata->>'quantity')::integer;start_value:=nullif(rowdata->>'starts_on','')::date;end_value:=nullif(rowdata->>'ends_on','')::date;
  if length(medicine_value) not between 1 and 150 or length(instructions_value) not between 1 and 5000 or quantity_value is null or quantity_value not between 1 and 1000000 or (start_value is not null and end_value is not null and end_value<start_value) then raise exception 'Every draft requires medicine, actual prescriber instructions and positive quantity';end if;
  insert into public.prescriptions(hospital_id,patient_id,prescriber_id,medicine,instructions,quantity_prescribed,starts_on,ends_on,encounter_id,released)
  values(h,p,actor,medicine_value,instructions_value,quantity_value,start_value,end_value,enc,false) returning id into rx;
  ids:=ids||jsonb_build_array(rx);
 end loop;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'encounters',case when op='record' then 'RECORD_CONSULTATION' else 'LINK_PRIVATE_RX_DRAFTS' end,enc::text);
 return jsonb_build_object('encounter_id',enc,'prescription_ids',ids);
end;$f$;
revoke all on function kpm_private.consultation_workflow(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function kpm_private.consultation_workflow(uuid,text,jsonb) to authenticated;
create function public.kpm_consultation_workflow(h uuid,op text,payload jsonb) returns jsonb language sql security invoker set search_path='' as $f$ select kpm_private.consultation_workflow(h,op,payload) $f$;
revoke all on function public.kpm_consultation_workflow(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.kpm_consultation_workflow(uuid,text,jsonb) to authenticated;

-- Legacy direct releases of standalone prescriptions remain compatible; linked
-- consultation drafts require the explicit reviewed-send function below.
create policy linked_rx_explicit_send on public.prescriptions as restrictive for update to authenticated using(true) with check(encounter_id is null or not released);

-- Actual prescriber performs explicit final review and release. No pharmacy
-- exposure or stock deduction when consultation creates the private draft.
create function kpm_private.send_prescription_to_pharmacy(h uuid,i uuid) returns void language plpgsql security definer set search_path='' as $f$
declare r public.prescriptions%rowtype;
begin
 if not kpm_private.clinical_ready(h) or not kpm_private.custom_module_allowed(h,'prescriptions') then raise exception 'Verified prescription access required' using errcode='42501';end if;
 select * into r from public.prescriptions where hospital_id=h and id=i for update;
 if not found or r.prescriber_id<>auth.uid() or r.released or r.cancelled_at is not null or not kpm_private.assigned(h,r.patient_id,array['doctor']::public.staff_role[]) then raise exception 'Only the actual prescriber may send the active private draft' using errcode='42501';end if;
 if r.quantity_prescribed is null or r.quantity_prescribed<1 or length(btrim(r.medicine)) not between 1 and 150 or length(btrim(r.instructions)) not between 1 and 5000 or (r.starts_on is not null and r.ends_on is not null and r.ends_on<r.starts_on) then raise exception 'Review and complete prescription medicine, instructions and quantity before sending';end if;
 update public.prescriptions set released=true where hospital_id=h and id=i;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'prescriptions','SEND_TO_PHARMACY',i::text);
end;$f$;
revoke all on function kpm_private.send_prescription_to_pharmacy(uuid,uuid) from public,anon,authenticated;
grant execute on function kpm_private.send_prescription_to_pharmacy(uuid,uuid) to authenticated;
create function public.kpm_send_prescription_to_pharmacy(h uuid,i uuid) returns void language sql security invoker set search_path='' as $f$ select kpm_private.send_prescription_to_pharmacy(h,i) $f$;
revoke all on function public.kpm_send_prescription_to_pharmacy(uuid,uuid) from public,anon,authenticated;
grant execute on function public.kpm_send_prescription_to_pharmacy(uuid,uuid) to authenticated;

-- Only verified currently eligible clinician targets may be selected, including old booking paths.
create or replace function kpm_private.active_consultation_doctor(h uuid,d uuid) returns boolean language sql stable security definer set search_path='' as $f$
 select exists(select 1 from public.memberships m join public.hospitals ho on ho.id=m.hospital_id and ho.active join public.staff_profiles s on s.hospital_id=m.hospital_id and s.user_id=m.user_id and s.role=m.role join auth.users u on u.id=m.user_id where m.hospital_id=h and m.user_id=d and m.role='doctor' and m.active and u.email_confirmed_at is not null and coalesce(u.encrypted_password,'')<>'' and not coalesce(u.is_anonymous,false) and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now()) and coalesce(u.raw_app_meta_data->>'kpm_password_pending','false')<>'true' and (not kpm_private.portal_mfa_required() or exists(select 1 from auth.mfa_factors f where f.user_id=d and f.status='verified' and f.factor_type='totp')) and coalesce((select a.operation='APPROVE' from public.audit_events a where a.hospital_id=h and a.record_id=d::text and a.entity='staff_onboarding_doctor' order by a.id desc limit 1),false) and (not exists(select 1 from public.doctor_admin_grants g where g.hospital_id=h and g.user_id=d and m.role=any(g.managed_roles)) or exists(select 1 from public.doctor_admin_grants g where g.hospital_id=h and g.user_id=d and g.enabled and m.role=any(g.roles) and exists(select 1 from public.memberships a where a.hospital_id=h and a.user_id=d and a.role='hospital_admin' and a.active))) and not exists(select 1 from public.custom_staff_roles c where c.hospital_id=h and c.user_id=d and not ('consultation'=any(c.modules))))
$f$;
create or replace function kpm_private.can_schedule(h uuid,p uuid,d uuid) returns boolean language sql stable security definer set search_path='' as $f$ select kpm_private.has_role(h,array['hospital_admin','receptionist']::public.staff_role[]) and kpm_private.active_consultation_doctor(h,d) and exists(select 1 from public.care_assignments a where a.hospital_id=h and a.patient_id=p and a.user_id=d and a.active) $f$;

create function kpm_private.send_consultation_prescriptions(h uuid,e uuid,expected uuid[]) returns jsonb language plpgsql security definer set search_path='' as $f$
declare p uuid;ids uuid[];expected_ids uuid[];i uuid;
begin
 if not kpm_private.clinical_ready(h) or not kpm_private.custom_module_allowed(h,'prescriptions') then raise exception 'Verified prescription access required' using errcode='42501';end if;
 select patient_id into p from public.encounters where hospital_id=h and id=e and clinician_id=auth.uid() for update;
 if not found or not kpm_private.assigned(h,p,array['doctor']::public.staff_role[]) then raise exception 'Only the original treating doctor may send linked prescriptions' using errcode='42501';end if;
 if expected is null or cardinality(expected) not between 1 and 250 or array_position(expected,null) is not null then raise exception 'Review the exact active prescription drafts';end if;
 select array_agg(x order by x) into expected_ids from unnest(expected)x;
 select array_agg(q.id order by q.id) into ids from (select r.id from public.prescriptions r where r.hospital_id=h and r.encounter_id=e and r.prescriber_id=auth.uid() and not r.released and r.cancelled_at is null order by r.id for update)q;
 if ids is distinct from expected_ids then raise exception 'The active draft list changed; refresh and review every prescription before sending';end if;
 foreach i in array ids loop perform kpm_private.send_prescription_to_pharmacy(h,i);end loop;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'encounters','SEND_LINKED_PRESCRIPTIONS_TO_PHARMACY',e::text);
 return jsonb_build_object('count',cardinality(ids),'prescription_ids',to_jsonb(ids));end;$f$;
revoke all on function kpm_private.send_consultation_prescriptions(uuid,uuid,uuid[]) from public,anon,authenticated;
grant execute on function kpm_private.send_consultation_prescriptions(uuid,uuid,uuid[]) to authenticated;
create function public.kpm_send_consultation_prescriptions(h uuid,e uuid,expected uuid[]) returns jsonb language sql security invoker set search_path='' as $f$ select kpm_private.send_consultation_prescriptions(h,e,expected) $f$;
revoke all on function public.kpm_send_consultation_prescriptions(uuid,uuid,uuid[]) from public,anon,authenticated;
grant execute on function public.kpm_send_consultation_prescriptions(uuid,uuid,uuid[]) to authenticated;
