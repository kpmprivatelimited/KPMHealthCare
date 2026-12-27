-- 30-minute future consultation slots; no patient IDs or records in availability results.
alter table kpm_private.patient_booking_requests add column if not exists preferred_doctor_id uuid references auth.users(id);
create table kpm_private.appointment_emergency_overrides (
 hospital_id uuid not null,
 appointment_id uuid not null,
 actor_id uuid not null references auth.users(id),
 reason text not null check (char_length(btrim(reason)) between 5 and 500),
 created_at timestamptz not null default now(),
 primary key(hospital_id,appointment_id),
 foreign key(hospital_id,appointment_id) references public.appointments(hospital_id,id) deferrable initially deferred
);
alter table kpm_private.appointment_emergency_overrides enable row level security;
revoke all on kpm_private.appointment_emergency_overrides from public, anon, authenticated;
create or replace function kpm_private.doctor_slot_candidates(h uuid,d uuid,day_value date)
returns setof timestamptz language plpgsql stable security definer set search_path='' as $$
declare hours text; day_name text; shift text; start_time time; end_time time;
begin
 if day_value is null or day_value<(now() at time zone 'Asia/Kolkata')::date or day_value>(now() at time zone 'Asia/Kolkata')::date+180 then return;end if;
 select s.consultation_hours into hours from public.staff_profiles s where s.hospital_id=h and s.user_id=d and s.role='doctor';
 if hours is null or strpos(hours,' · ')=0 then return;end if;
 day_name:=(array['Mon','Tue','Wed','Thu','Fri','Sat','Sun'])[extract(isodow from day_value)::int];
 if not day_name=any(string_to_array(split_part(hours,' · ',1),', ')) then return;end if;
 foreach shift in array string_to_array(split_part(hours,' · ',2),'; ') loop
  if shift !~ '^[0-2][0-9]:[0-5][0-9]–[0-2][0-9]:[0-5][0-9]$' then continue;end if;
  begin start_time:=split_part(shift,'–',1)::time;end_time:=split_part(shift,'–',2)::time;exception when others then continue;end;
  if end_time<=start_time then continue;end if;
  return query select g at time zone 'Asia/Kolkata' from generate_series(day_value+start_time,day_value+end_time-interval '30 minutes',interval '30 minutes') g where (g at time zone 'Asia/Kolkata')>now();
 end loop;
end;$$;
create or replace function kpm_private.doctor_free_slots(h uuid,d uuid,day_value date)
returns setof timestamptz language sql stable security definer set search_path='' as $$
 select distinct s from kpm_private.doctor_slot_candidates(h,d,day_value) s
 where not exists(select 1 from public.appointments a where a.hospital_id=h and a.doctor_id=d and a.status='scheduled'
 and a.scheduled_at<s+interval '30 minutes' and a.scheduled_at+interval '30 minutes'>s) order by s
$$;
create or replace function kpm_private.appointment_availability(h uuid,op text,payload jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare admin boolean; staff boolean; patient_ok boolean; doctor uuid; day_value date; result jsonb;
begin
 admin:=kpm_private.clinical_ready(h) and kpm_private.custom_module_allowed(h,'appointments') and kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]);
 staff:=admin or (kpm_private.clinical_ready(h) and kpm_private.custom_module_allowed(h,'appointments') and kpm_private.has_role(h,array['receptionist','doctor']::public.staff_role[]));
 patient_ok:=kpm_private.patient_portal_session() and kpm_private.patient_portal_person(auth.uid()) and kpm_private.patient_portal_hospital(h) and kpm_private.plan_module_enabled(h,'patient-app')
 and (exists(select 1 from public.patient_accounts p join public.memberships m on m.hospital_id=p.hospital_id and m.user_id=p.user_id and m.role='patient' and m.active where p.hospital_id=h and p.user_id=auth.uid()) or exists(select 1 from kpm_private.patient_connection_requests r where r.hospital_id=h and r.user_id=auth.uid() and r.status='pending'));
 if not coalesce(staff,false) and not coalesce(patient_ok,false) then raise exception 'Appointment access required' using errcode='42501';end if;
 if op='doctors' then
  select coalesce(jsonb_agg(jsonb_build_object('id',s.user_id,'name',s.display_name) order by s.display_name),'[]'::jsonb) into result from public.staff_profiles s where s.hospital_id=h and s.role='doctor' and kpm_private.active_consultation_doctor(h,s.user_id);return result;
 end if;
 doctor:=(payload->>'doctor_id')::uuid;day_value:=(payload->>'day')::date;
 if not kpm_private.active_consultation_doctor(h,doctor) then return '[]'::jsonb;end if;
 if op='slots' then select coalesce(jsonb_agg(s order by s),'[]'::jsonb) into result from kpm_private.doctor_free_slots(h,doctor,day_value) s;return result;
 elsif op='emergency_slots' and admin then
  select coalesce(jsonb_agg(jsonb_build_object('at',s,'booked',not exists(select 1 from kpm_private.doctor_free_slots(h,doctor,day_value) f where f=s)) order by s),'[]'::jsonb) into result from (select distinct s from kpm_private.doctor_slot_candidates(h,doctor,day_value) s) q;return result;
 end if;
 raise exception 'Appointment action unavailable' using errcode='42501';
end;$$;
create or replace function public.kpm_appointment_availability(h uuid,op text,payload jsonb) returns jsonb language sql stable set search_path='' as $$select kpm_private.appointment_availability(h,op,payload)$$;
revoke all on function public.kpm_appointment_availability(uuid,text,jsonb) from public,anon;
grant execute on function public.kpm_appointment_availability(uuid,text,jsonb) to authenticated;
revoke all on function kpm_private.doctor_slot_candidates(uuid,uuid,date),kpm_private.doctor_free_slots(uuid,uuid,date),kpm_private.appointment_availability(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function kpm_private.appointment_availability(uuid,text,jsonb) to authenticated;
create or replace function kpm_private.enforce_appointment_slot() returns trigger language plpgsql security definer set search_path='' as $$
declare override_ok boolean:=false; configured text;
begin
 if new.status<>'scheduled' or (tg_op='UPDATE' and new.scheduled_at is not distinct from old.scheduled_at and new.doctor_id is not distinct from old.doctor_id and new.patient_id is not distinct from old.patient_id and old.status='scheduled') then return new;end if;
 if new.scheduled_at<=now() or new.scheduled_at>now()+interval '181 days' then raise exception 'Select a future appointment date and time';end if;
 perform 1 from public.hospitals where id=new.hospital_id for update;
 if tg_op='INSERT' then select exists(select 1 from kpm_private.appointment_emergency_overrides e where e.hospital_id=new.hospital_id and e.appointment_id=new.id and e.actor_id=auth.uid()) and kpm_private.has_role(new.hospital_id,array['hospital_admin']::public.staff_role[]) into override_ok;end if;
 select s.consultation_hours into configured from public.staff_profiles s where s.hospital_id=new.hospital_id and s.user_id=new.doctor_id and s.role='doctor';
 if configured is not null and not exists(select 1 from kpm_private.doctor_slot_candidates(new.hospital_id,new.doctor_id,(new.scheduled_at at time zone 'Asia/Kolkata')::date) s where s=new.scheduled_at) then raise exception 'Select a configured consultation time';end if;
 if exists(select 1 from public.appointments a where a.hospital_id=new.hospital_id and a.id<>new.id and a.status='scheduled' and (a.patient_id=new.patient_id or (not coalesce(override_ok,false) and a.doctor_id=new.doctor_id))
 and ((configured is null and a.scheduled_at=new.scheduled_at) or (configured is not null and a.scheduled_at<new.scheduled_at+interval '30 minutes' and a.scheduled_at+interval '30 minutes'>new.scheduled_at))) then raise exception 'This appointment time is already booked';end if;
 return new;
end;$$;
create trigger enforce_appointment_slot before insert or update of status,doctor_id,patient_id,scheduled_at on public.appointments for each row execute function kpm_private.enforce_appointment_slot();
revoke all on function kpm_private.enforce_appointment_slot() from public,anon,authenticated;
create or replace function kpm_private.book_emergency_appointment(h uuid,payload jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare p uuid:=(payload->>'patient_id')::uuid; d uuid:=(payload->>'doctor_id')::uuid; wanted timestamptz:=(payload->>'scheduled_at')::timestamptz; note text:=btrim(coalesce(payload->>'emergency_reason','')); appointment uuid:=gen_random_uuid();
begin
 if not (kpm_private.clinical_ready(h) and kpm_private.custom_module_allowed(h,'appointments') and kpm_private.has_role(h,array['hospital_admin']::public.staff_role[])) then raise exception 'Emergency override is Hospital Admin only' using errcode='42501';end if;
 if length(note) not between 5 and 500 or not kpm_private.active_consultation_doctor(h,d) then raise exception 'Select an eligible doctor and enter the emergency scheduling reason';end if;
 perform 1 from public.hospitals where id=h for update;
 if not exists(select 1 from public.patients where hospital_id=h and id=p) then raise exception 'Hospital patient required';end if;
 if not kpm_private.can_schedule(h,p,d) and payload->>'assign_doctor'='true' then
  insert into public.care_assignments(hospital_id,patient_id,user_id,active) values(h,p,d,true) on conflict(hospital_id,patient_id,user_id) do update set active=true;
 end if;
 if not kpm_private.can_schedule(h,p,d) or not exists(select 1 from kpm_private.doctor_slot_candidates(h,d,(wanted at time zone 'Asia/Kolkata')::date) s where s=wanted) then raise exception 'Verify doctor assignment and select a future consultation slot';end if;
 insert into kpm_private.appointment_emergency_overrides(hospital_id,appointment_id,actor_id,reason) values(h,appointment,auth.uid(),note);
 insert into public.appointments(hospital_id,id,patient_id,doctor_id,scheduled_at,status,reason) values(h,appointment,p,d,wanted,'scheduled','Emergency visit');
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'appointments','EMERGENCY_OVERRIDE',appointment::text);
 return appointment;
end;$$;
create or replace function public.kpm_book_emergency_appointment(h uuid,payload jsonb) returns uuid language sql set search_path='' as $$select kpm_private.book_emergency_appointment(h,payload)$$;
revoke all on function public.kpm_book_emergency_appointment(uuid,jsonb),kpm_private.book_emergency_appointment(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.kpm_book_emergency_appointment(uuid,jsonb),kpm_private.book_emergency_appointment(uuid,jsonb) to authenticated;
CREATE OR REPLACE FUNCTION kpm_private.patient_portal_action(h uuid, op text, payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); name text; phone_num text; wanted timestamptz; link_state text; booking uuid; result jsonb; preferred_doctor uuid;
begin
 if not kpm_private.patient_portal_session() or not kpm_private.patient_portal_person(actor) then raise exception 'Verified patient-only account required' using errcode='42501';end if;
 if op='directory' then
  select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'name',coalesce(b.display_name,x.name),'registered_name',x.name,
  'linked',exists(select 1 from public.patient_accounts p join public.memberships m on m.hospital_id=p.hospital_id and m.user_id=p.user_id and m.role='patient' where p.hospital_id=x.id and p.user_id=actor and m.active),
  'connection_status',coalesce((select r.status from kpm_private.patient_connection_requests r where r.hospital_id=x.id and r.user_id=actor),'not_connected')) order by x.name),'[]'::jsonb)
  into result from public.hospitals x left join kpm_private.hospital_branding b on b.hospital_id=x.id where kpm_private.patient_portal_hospital(x.id) and (kpm_private.plan_module_enabled(x.id,'patient-app') or exists(select 1 from public.patient_accounts p join public.memberships m on m.hospital_id=p.hospital_id and m.user_id=p.user_id and m.role='patient' and m.active where p.hospital_id=x.id and p.user_id=actor));
  return result;
 end if;
 if not kpm_private.patient_portal_hospital(h) then raise exception 'Hospital not available for patient access' using errcode='42501';end if;
 if op='status' then
  return jsonb_build_object(
   'linked',exists(select 1 from public.patient_accounts p join public.memberships m on m.hospital_id=p.hospital_id and m.user_id=p.user_id and m.role='patient' where p.hospital_id=h and p.user_id=actor and m.active),
   'booking_enabled',kpm_private.plan_module_enabled(h,'patient-app'), 'connection',(select jsonb_build_object('status',status,'requested_at',requested_at,'review_note',review_note) from kpm_private.patient_connection_requests where hospital_id=h and user_id=actor),
   'bookings',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'preferred_at',b.preferred_at,'preferred_doctor',(select sd.display_name from public.staff_profiles sd where sd.hospital_id=h and sd.user_id=b.preferred_doctor_id and sd.role='doctor'),'status',case when b.status='scheduled' and a.status='cancelled' then 'cancelled' when b.status='scheduled' and a.status='completed' then 'completed' else b.status end,'scheduled_at',a.scheduled_at,'review_note',b.review_note) order by b.created_at desc) from kpm_private.patient_booking_requests b left join public.appointments a on a.hospital_id=b.hospital_id and a.id=b.appointment_id and exists(select 1 from public.patient_accounts pa join public.memberships m on m.hospital_id=pa.hospital_id and m.user_id=pa.user_id and m.role='patient' and m.active where pa.hospital_id=h and pa.user_id=actor and pa.patient_id=a.patient_id) where b.hospital_id=h and b.user_id=actor),'[]'::jsonb));
 end if;
 perform 1 from public.hospitals where id=h for update; if op in ('request_link','request_booking') and not kpm_private.plan_module_enabled(h,'patient-app') then raise exception 'Online booking and new links are unavailable for this plan' using errcode='42501';end if;
 if op='request_link' then
  if exists(select 1 from public.patient_accounts p join public.memberships m on m.hospital_id=p.hospital_id and m.user_id=p.user_id and m.role='patient' where p.hospital_id=h and p.user_id=actor and m.active) then raise exception 'Already connected';end if;
  name:=btrim(coalesce(payload->>'name',''));phone_num:=btrim(coalesce(payload->>'phone',''));
  if length(name) not between 2 and 120 or length(phone_num) not between 5 and 32 or phone_num !~ '^[0-9+() .-]+$' then raise exception 'Enter your real name and valid contact phone';end if;
  insert into kpm_private.patient_connection_requests(hospital_id,user_id,requested_name,phone) values(h,actor,name,phone_num)
  on conflict(hospital_id,user_id) do update set requested_name=excluded.requested_name,phone=excluded.phone,status='pending',requested_at=now(),reviewed_by=null,reviewed_at=null,review_note=null
  where patient_connection_requests.status='declined';
  if not found then raise exception 'Connection request already pending or hospital must review previously linked account';end if;
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'patient_connection','REQUEST',actor::text);
 elsif op='request_booking' then
  if not exists(select 1 from public.patient_accounts p join public.memberships m on m.hospital_id=p.hospital_id and m.user_id=p.user_id and m.role='patient' where p.hospital_id=h and p.user_id=actor and m.active)
   and not exists(select 1 from kpm_private.patient_connection_requests where hospital_id=h and user_id=actor and status='pending') then raise exception 'Request a hospital connection before booking';end if;
  wanted:=(payload->>'preferred_at')::timestamptz;
  if wanted is null or wanted<=now() or wanted>now()+interval '180 days' then raise exception 'Choose a future date within 180 days';end if;
  preferred_doctor:=nullif(payload->>'doctor_id','')::uuid;
  if preferred_doctor is not null and (not kpm_private.active_consultation_doctor(h,preferred_doctor) or not exists(select 1 from kpm_private.doctor_free_slots(h,preferred_doctor,(wanted at time zone 'Asia/Kolkata')::date) s where s=wanted)) then raise exception 'That doctor’s slot is no longer available';end if;
  insert into kpm_private.patient_booking_requests(hospital_id,user_id,preferred_at,preferred_doctor_id) values(h,actor,wanted,preferred_doctor) returning id into booking;
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'patient_booking','REQUEST',booking::text);
 elsif op='cancel_booking' then
  update kpm_private.patient_booking_requests set status='cancelled',reviewed_at=now() where id=(payload->>'id')::uuid and hospital_id=h and user_id=actor and status='requested';
  if not found then raise exception 'Only your pending booking request can be cancelled';end if;
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'patient_booking','CANCEL',payload->>'id');
 else raise exception 'Patient action unavailable' using errcode='42501';end if;
 return jsonb_build_object('ok',true);
end;$function$;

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
    'bookings',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'user_id',b.user_id,'name',coalesce(p.full_name,r.requested_name),'preferred_at',b.preferred_at,'preferred_doctor_id',b.preferred_doctor_id,'preferred_doctor',(select sd.display_name from public.staff_profiles sd where sd.hospital_id=h and sd.user_id=b.preferred_doctor_id and sd.role='doctor'),'status',b.status,'patient_id',case when m.active then pa.patient_id end,'eligible_doctors',case when m.active then coalesce((select jsonb_agg(jsonb_build_object('id',sd.user_id,'name',sd.display_name) order by sd.display_name) from public.staff_profiles sd where sd.hospital_id=h and sd.role='doctor' and kpm_private.can_schedule(h,pa.patient_id,sd.user_id)),'[]'::jsonb) else '[]'::jsonb end) order by b.preferred_at) from kpm_private.patient_booking_requests b left join kpm_private.patient_connection_requests r on r.hospital_id=b.hospital_id and r.user_id=b.user_id left join public.patient_accounts pa on pa.hospital_id=b.hospital_id and pa.user_id=b.user_id left join public.memberships m on m.hospital_id=b.hospital_id and m.user_id=b.user_id and m.role='patient' left join public.patients p on p.hospital_id=pa.hospital_id and p.id=pa.patient_id where b.hospital_id=h and b.status='requested' and (admin or m.active)),'[]'::jsonb),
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
end;$function$;