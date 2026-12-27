CREATE OR REPLACE FUNCTION kpm_private.patient_portal_hospital_action(h uuid, op text, payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); admin boolean; reception boolean; target uuid; patient uuid; doctor uuid; wanted timestamptz; note text; req kpm_private.patient_booking_requests%rowtype; appointment uuid; result jsonb;
begin
 if not (kpm_private.custom_module_allowed(h,'appointments') and kpm_private.plan_module_enabled(h,'patient-app')) then raise exception 'Module not authorized' using errcode='42501';end if;
 if not kpm_private.patient_portal_session() or not kpm_private.patient_portal_hospital(h) or not kpm_private.clinical_ready(h) then raise exception 'Active verified hospital staff required' using errcode='42501';end if;
 admin:=kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]);reception:=kpm_private.has_role(h,array['receptionist']::public.staff_role[]);
 if not admin and not reception then raise exception 'Hospital administrator or receptionist required' using errcode='42501';end if;
 if op='list' then
  return jsonb_build_object('can_link',admin,
    'connections',case when admin then coalesce((select jsonb_agg(jsonb_build_object('user_id',r.user_id,'name',r.requested_name,'phone',r.phone,'email',u.email,'status',r.status,'requested_at',r.requested_at) order by r.requested_at) from kpm_private.patient_connection_requests r join auth.users u on u.id=r.user_id where r.hospital_id=h and r.status='pending'),'[]'::jsonb) else '[]'::jsonb end,
    'bookings',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'user_id',b.user_id,'name',coalesce(p.full_name,r.requested_name),'preferred_at',b.preferred_at,'status',b.status,'patient_id',case when m.active then pa.patient_id end,'eligible_doctors',case when m.active then coalesce((select jsonb_agg(jsonb_build_object('id',sd.user_id,'name',sd.display_name) order by sd.display_name) from public.staff_profiles sd where sd.hospital_id=h and sd.role='doctor' and kpm_private.can_schedule(h,pa.patient_id,sd.user_id)),'[]'::jsonb) else '[]'::jsonb end) order by b.preferred_at) from kpm_private.patient_booking_requests b left join kpm_private.patient_connection_requests r on r.hospital_id=b.hospital_id and r.user_id=b.user_id left join public.patient_accounts pa on pa.hospital_id=b.hospital_id and pa.user_id=b.user_id left join public.memberships m on m.hospital_id=b.hospital_id and m.user_id=b.user_id and m.role='patient' left join public.patients p on p.hospital_id=pa.hospital_id and p.id=pa.patient_id where b.hospital_id=h and b.status='requested' and (admin or m.active)),'[]'::jsonb),
    'patients',case when admin then coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name,'mrn',p.mrn) order by p.full_name) from public.patients p where p.hospital_id=h),'[]'::jsonb) else '[]'::jsonb end,
    'doctors',coalesce((select jsonb_agg(jsonb_build_object('id',s.user_id,'name',s.display_name) order by s.display_name) from public.staff_profiles s join public.memberships m on m.hospital_id=s.hospital_id and m.user_id=s.user_id and m.role='doctor' and m.active where s.hospital_id=h and s.role='doctor' and kpm_private.active_consultation_doctor(h,s.user_id)),'[]'::jsonb));
 end if;
 perform 1 from public.hospitals where id=h for update;
 note:=btrim(coalesce(payload->>'note',''));
 if length(note) not between 10 and 1000 then raise exception 'Record the actual verification or scheduling decision';end if;
 if op in ('link','decline_link') then
  if not admin then raise exception 'Hospital Admin must verify the patient identity' using errcode='42501';end if;
  target:=(payload->>'user_id')::uuid;
  perform 1 from kpm_private.patient_connection_requests where hospital_id=h and user_id=target and status='pending' for update;
  if not found or target=actor or not kpm_private.patient_portal_person(target) then raise exception 'Verified patient request unavailable' using errcode='42501';end if;
  if op='link' then
   if payload->>'verified' is distinct from 'true' then raise exception 'Independently verify the identity before linking';end if;
   patient:=(payload->>'patient_id')::uuid;
   perform 1 from public.patients where hospital_id=h and id=patient for update;
   if not found then raise exception 'Select a patient record in this hospital' using errcode='42501';end if;
   if exists(select 1 from public.patient_accounts where hospital_id=h and ((patient_id=patient and user_id<>target) or (user_id=target and patient_id<>patient))) then raise exception 'Record already linked; use secure account recovery instead';end if;
   insert into public.patient_accounts(hospital_id,patient_id,user_id) values(h,patient,target) on conflict(hospital_id,patient_id) do nothing;
   insert into public.memberships(hospital_id,user_id,role,active) values(h,target,'patient',true) on conflict(hospital_id,user_id,role) do update set active=true;
   update kpm_private.patient_connection_requests set status='linked',reviewed_by=actor,reviewed_at=now(),review_note=note where hospital_id=h and user_id=target;
   insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'patient_account','APPROVE_LINK',patient::text);
  else
   update kpm_private.patient_connection_requests set status='declined',reviewed_by=actor,reviewed_at=now(),review_note=note where hospital_id=h and user_id=target;
   update kpm_private.patient_booking_requests set status='declined',reviewed_by=actor,reviewed_at=now(),review_note='Hospital connection declined' where hospital_id=h and user_id=target and status='requested';
   insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'patient_connection','DECLINE',target::text);
  end if;
 elsif op in ('schedule','decline_booking') then
  select * into req from kpm_private.patient_booking_requests where hospital_id=h and id=(payload->>'id')::uuid and status='requested' for update;
  if not found then raise exception 'Pending booking unavailable';end if;
  select p.patient_id into patient from public.patient_accounts p join public.memberships m on m.hospital_id=p.hospital_id and m.user_id=p.user_id and m.role='patient' and m.active where p.hospital_id=h and p.user_id=req.user_id;
  if not admin and patient is null then raise exception 'Connection verification required' using errcode='42501';end if;
  if op='schedule' then
   doctor:=(payload->>'doctor_id')::uuid;wanted:=(payload->>'scheduled_at')::timestamptz;
   if patient is null or wanted is null or wanted<=now() or wanted>now()+interval '180 days'
    or not kpm_private.can_schedule(h,patient,doctor) then raise exception 'Verify patient connection, doctor assignment and future visit time';end if;
   if exists(select 1 from public.appointments where hospital_id=h and scheduled_at=wanted and status='scheduled' and (doctor_id=doctor or patient_id=patient)) then raise exception 'Slot already booked';end if;
   insert into public.appointments(hospital_id,patient_id,doctor_id,scheduled_at,status) values(h,patient,doctor,wanted,'scheduled') returning id into appointment;
   update kpm_private.patient_booking_requests set status='scheduled',appointment_id=appointment,reviewed_by=actor,reviewed_at=now(),review_note=note where id=req.id;
   insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'patient_booking','SCHEDULE',req.id::text);
  else
   update kpm_private.patient_booking_requests set status='declined',reviewed_by=actor,reviewed_at=now(),review_note=note where id=req.id;
   insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'patient_booking','DECLINE',req.id::text);
  end if;
 else raise exception 'Hospital action unavailable' using errcode='42501';end if;
 return jsonb_build_object('ok',true);
end;$function$
;
