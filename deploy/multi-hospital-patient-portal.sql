-- Staged release: do not apply to production until owner acceptance.
-- No hospital, patient, or existing account is linked by installation.
create table kpm_private.patient_connection_requests (
 hospital_id uuid not null references public.hospitals(id),
 user_id uuid not null references auth.users(id),
 requested_name text not null check(length(btrim(requested_name)) between 2 and 120),
 phone text not null check(length(btrim(phone)) between 5 and 32),
 status text not null default 'pending' check(status in ('pending','linked','declined')),
 requested_at timestamptz not null default now(),reviewed_at timestamptz,reviewed_by uuid,review_note text,
 primary key(hospital_id,user_id)
);
create table kpm_private.patient_booking_requests (
 id uuid primary key default gen_random_uuid(),
 hospital_id uuid not null references public.hospitals(id),
 user_id uuid not null references auth.users(id),
 preferred_at timestamptz not null,
 status text not null default 'requested' check(status in ('requested','scheduled','declined','cancelled')),
 appointment_id uuid, created_at timestamptz not null default now(), reviewed_at timestamptz,reviewed_by uuid,review_note text,
 foreign key(hospital_id,appointment_id) references public.appointments(hospital_id,id),
 check((status='scheduled')=(appointment_id is not null))
);
create unique index patient_one_open_booking on kpm_private.patient_booking_requests(hospital_id,user_id) where status='requested';
create index patient_booking_hospital on kpm_private.patient_booking_requests(hospital_id,status);
create index patient_connection_hospital on kpm_private.patient_connection_requests(hospital_id,status);
alter table kpm_private.patient_connection_requests enable row level security;
alter table kpm_private.patient_booking_requests enable row level security;
revoke all on kpm_private.patient_connection_requests,kpm_private.patient_booking_requests from public,anon,authenticated;

create function kpm_private.patient_portal_session() returns boolean language sql stable security definer set search_path='' as $f$
 select coalesce(kpm_private.portal_session_verified(),false) and exists(
  select 1 from auth.users u join auth.sessions s on s.user_id=u.id where u.id=auth.uid()
  and s.id::text=auth.jwt()->>'session_id' and (s.not_after is null or s.not_after>now())
  and u.email_confirmed_at is not null and u.deleted_at is null and not coalesce(u.is_anonymous,false)
  and (u.banned_until is null or u.banned_until<=now()) and coalesce(u.raw_app_meta_data->>'kpm_password_pending','false')<>'true'
 );
$f$;
revoke all on function kpm_private.patient_portal_session() from public,anon,authenticated;
create function kpm_private.patient_portal_person(u uuid) returns boolean language sql stable security definer set search_path='' as $f$
 select u is not null and not exists(select 1 from public.platform_admins p where p.user_id=u)
 and not exists(select 1 from public.memberships m where m.user_id=u and m.role<>'patient')
 and exists(select 1 from auth.users a where a.id=u and a.email_confirmed_at is not null and a.deleted_at is null
  and not coalesce(a.is_anonymous,false) and coalesce(a.encrypted_password,'')<>'' and (a.banned_until is null or a.banned_until<=now())
  and coalesce(a.raw_app_meta_data->>'kpm_password_pending','false')<>'true');
$f$;
revoke all on function kpm_private.patient_portal_person(uuid) from public,anon,authenticated;
create function kpm_private.patient_portal_hospital(h uuid) returns boolean language sql stable security definer set search_path='' as $f$
 select exists(select 1 from public.hospitals x join kpm_private.clinical_release_approvals a on a.hospital_id=x.id where x.id=h and x.active and a.security_reviewed and a.privacy_reviewed and a.recovery_tested and a.clinical_accepted and a.billing_reconciled);
$f$;
revoke all on function kpm_private.patient_portal_hospital(uuid) from public,anon,authenticated;
create function kpm_private.patient_portal_action(h uuid,op text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $f$
declare actor uuid:=auth.uid(); name text; phone_num text; wanted timestamptz; link_state text; booking uuid; result jsonb;
begin
 if not kpm_private.patient_portal_session() or not kpm_private.patient_portal_person(actor) then raise exception 'Verified patient-only account required' using errcode='42501';end if;
 if op='directory' then
  select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'name',coalesce(b.display_name,x.name),'registered_name',x.name,
  'linked',exists(select 1 from public.patient_accounts p join public.memberships m on m.hospital_id=p.hospital_id and m.user_id=p.user_id and m.role='patient' where p.hospital_id=x.id and p.user_id=actor and m.active),
  'connection_status',coalesce((select r.status from kpm_private.patient_connection_requests r where r.hospital_id=x.id and r.user_id=actor),'not_connected')) order by x.name),'[]'::jsonb)
  into result from public.hospitals x left join kpm_private.hospital_branding b on b.hospital_id=x.id where kpm_private.patient_portal_hospital(x.id);
  return result;
 end if;
 if not kpm_private.patient_portal_hospital(h) then raise exception 'Hospital not available for patient access' using errcode='42501';end if;
 if op='status' then
  return jsonb_build_object(
   'linked',exists(select 1 from public.patient_accounts p join public.memberships m on m.hospital_id=p.hospital_id and m.user_id=p.user_id and m.role='patient' where p.hospital_id=h and p.user_id=actor and m.active),
   'connection',(select jsonb_build_object('status',status,'requested_at',requested_at,'review_note',review_note) from kpm_private.patient_connection_requests where hospital_id=h and user_id=actor),
   'bookings',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'preferred_at',b.preferred_at,'status',case when b.status='scheduled' and a.status='cancelled' then 'cancelled' when b.status='scheduled' and a.status='completed' then 'completed' else b.status end,'scheduled_at',a.scheduled_at,'review_note',b.review_note) order by b.created_at desc) from kpm_private.patient_booking_requests b left join public.appointments a on a.hospital_id=b.hospital_id and a.id=b.appointment_id and exists(select 1 from public.patient_accounts pa join public.memberships m on m.hospital_id=pa.hospital_id and m.user_id=pa.user_id and m.role='patient' and m.active where pa.hospital_id=h and pa.user_id=actor and pa.patient_id=a.patient_id) where b.hospital_id=h and b.user_id=actor),'[]'::jsonb));
 end if;
 perform 1 from public.hospitals where id=h for update;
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
  insert into kpm_private.patient_booking_requests(hospital_id,user_id,preferred_at) values(h,actor,wanted) returning id into booking;
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'patient_booking','REQUEST',booking::text);
 elsif op='cancel_booking' then
  update kpm_private.patient_booking_requests set status='cancelled',reviewed_at=now() where id=(payload->>'id')::uuid and hospital_id=h and user_id=actor and status='requested';
  if not found then raise exception 'Only your pending booking request can be cancelled';end if;
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'patient_booking','CANCEL',payload->>'id');
 else raise exception 'Patient action unavailable' using errcode='42501';end if;
 return jsonb_build_object('ok',true);
end;$f$;
revoke all on function kpm_private.patient_portal_action(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function kpm_private.patient_portal_action(uuid,text,jsonb) to authenticated;
create function public.kpm_patient_portal(h uuid,op text,payload jsonb) returns jsonb language sql security invoker set search_path='' as $f$
 select kpm_private.patient_portal_action(h,op,payload);
$f$;
revoke all on function public.kpm_patient_portal(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.kpm_patient_portal(uuid,text,jsonb) to authenticated;

create function kpm_private.patient_portal_hospital_action(h uuid,op text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $f$
declare actor uuid:=auth.uid(); admin boolean; reception boolean; target uuid; patient uuid; doctor uuid; wanted timestamptz; note text; req kpm_private.patient_booking_requests%rowtype; appointment uuid; result jsonb;
begin
 if not kpm_private.patient_portal_session() or not kpm_private.patient_portal_hospital(h) or not kpm_private.clinical_ready(h) then raise exception 'Active verified hospital staff required' using errcode='42501';end if;
 admin:=kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]);reception:=kpm_private.has_role(h,array['receptionist']::public.staff_role[]);
 if not admin and not reception then raise exception 'Hospital administrator or receptionist required' using errcode='42501';end if;
 if op='list' then
  return jsonb_build_object('can_link',admin,
    'connections',case when admin then coalesce((select jsonb_agg(jsonb_build_object('user_id',r.user_id,'name',r.requested_name,'phone',r.phone,'email',u.email,'status',r.status,'requested_at',r.requested_at) order by r.requested_at) from kpm_private.patient_connection_requests r join auth.users u on u.id=r.user_id where r.hospital_id=h and r.status='pending'),'[]'::jsonb) else '[]'::jsonb end,
    'bookings',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'user_id',b.user_id,'name',coalesce(p.full_name,r.requested_name),'preferred_at',b.preferred_at,'status',b.status,'patient_id',case when m.active then pa.patient_id end) order by b.preferred_at) from kpm_private.patient_booking_requests b left join kpm_private.patient_connection_requests r on r.hospital_id=b.hospital_id and r.user_id=b.user_id left join public.patient_accounts pa on pa.hospital_id=b.hospital_id and pa.user_id=b.user_id left join public.memberships m on m.hospital_id=b.hospital_id and m.user_id=b.user_id and m.role='patient' left join public.patients p on p.hospital_id=pa.hospital_id and p.id=pa.patient_id where b.hospital_id=h and b.status='requested' and (admin or m.active)),'[]'::jsonb),
    'patients',case when admin then coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name,'mrn',p.mrn) order by p.full_name) from public.patients p where p.hospital_id=h),'[]'::jsonb) else '[]'::jsonb end,
    'doctors',coalesce((select jsonb_agg(jsonb_build_object('id',s.user_id,'name',s.display_name) order by s.display_name) from public.staff_profiles s join public.memberships m on m.hospital_id=s.hospital_id and m.user_id=s.user_id and m.role='doctor' and m.active where s.hospital_id=h),'[]'::jsonb));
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
end;$f$;
revoke all on function kpm_private.patient_portal_hospital_action(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function kpm_private.patient_portal_hospital_action(uuid,text,jsonb) to authenticated;
create function public.kpm_patient_portal_hospital(h uuid,op text,payload jsonb) returns jsonb language sql security invoker set search_path='' as $f$
 select kpm_private.patient_portal_hospital_action(h,op,payload);
$f$;
revoke all on function public.kpm_patient_portal_hospital(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.kpm_patient_portal_hospital(uuid,text,jsonb) to authenticated;
