-- Durable, private physiotherapy care courses and append-only session records.
-- Existing reports, clinical notes and signed records are not altered.
begin;
create table kpm_private.physio_courses(
 hospital_id uuid not null references public.hospitals(id),
 id uuid not null default gen_random_uuid(),
 patient_id uuid not null,
 doctor_id uuid not null references auth.users(id),
 request_key uuid not null,
 started_on date not null,
 assessment text not null check(length(assessment) between 2 and 2000),
 functional_goal text not null check(length(functional_goal) between 2 and 600),
 care_plan text not null check(length(care_plan) between 2 and 2000),
 planned_visits integer not null check(planned_visits between 1 and 120),
 referring_doctor text check(referring_doctor is null or length(referring_doctor) between 2 and 120),
 recorded_sex text check(recorded_sex is null or recorded_sex in ('Female','Male','Intersex','Other recorded')),
 status text not null default 'active' check(status in ('active','closed')),
 created_at timestamptz not null default now(),
 closed_at timestamptz,
 close_note text,
 primary key(hospital_id,id),
 unique(hospital_id,doctor_id,request_key),
 foreign key(hospital_id,patient_id) references public.patients(hospital_id,id)
);
create unique index physio_active_course_per_doctor_patient on kpm_private.physio_courses(hospital_id,patient_id,doctor_id) where status='active';
create table kpm_private.physio_sessions(
 hospital_id uuid not null,
 course_id uuid not null,
 id uuid not null default gen_random_uuid(),
 doctor_id uuid not null references auth.users(id),
 request_key uuid not null,
 session_date date not null,
 minutes integer not null check(minutes between 1 and 1440),
 treatments text[] not null check(cardinality(treatments) between 1 and 10),
 response text not null check(length(response) between 2 and 600),
 next_session date,
 pain_score integer check(pain_score between 0 and 10),
 home_care text check(length(home_care)<=600),
 appointment_id uuid,
 created_at timestamptz not null default now(),
 primary key(hospital_id,id),
 unique(hospital_id,course_id,request_key),
 unique(hospital_id,course_id,session_date),
 foreign key(hospital_id,course_id) references kpm_private.physio_courses(hospital_id,id),
 foreign key(hospital_id,appointment_id) references public.appointments(hospital_id,id),
 check(next_session is null or next_session>session_date)
);
create unique index physio_session_appointment_once on kpm_private.physio_sessions(hospital_id,appointment_id) where appointment_id is not null;
create table kpm_private.physio_course_report_bindings(
 hospital_id uuid not null,
 report_id uuid not null,
 course_id uuid not null,
 doctor_id uuid not null references auth.users(id),
 session_count integer not null check(session_count>=0),
 snapshot_fingerprint text not null,
 created_at timestamptz not null default now(),
 primary key(hospital_id,report_id),
 unique(hospital_id,course_id,snapshot_fingerprint),
 foreign key(hospital_id,report_id) references public.reports(hospital_id,id),
 foreign key(hospital_id,course_id) references kpm_private.physio_courses(hospital_id,id)
);
alter table kpm_private.physio_courses enable row level security;
alter table kpm_private.physio_sessions enable row level security;
alter table kpm_private.physio_course_report_bindings enable row level security;
revoke all on kpm_private.physio_courses,kpm_private.physio_sessions,kpm_private.physio_course_report_bindings from public,anon,authenticated;

create or replace function kpm_private.physio_course_workflow(h uuid,op text,payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare actor uuid:=auth.uid(); c kpm_private.physio_courses%rowtype; s kpm_private.physio_sessions%rowtype;
 patient uuid; course uuid; request uuid; appointment uuid; report uuid; day date; nextday date; today date:=(now() at time zone 'Asia/Kolkata')::date;
 assessment text; goal text; plan text; ref text; sex text; response text; home text; closed_note text;
 planned integer; duration integer; pain integer; treatments text[]; value text; canonical_name text; normalized text;
 sessions jsonb; snapshot jsonb; fingerprint text; total integer; report_day date; path text; existing_report uuid; existing_path text; existing_released boolean; existing_cancelled timestamptz;
begin
 if actor is null or h is null or not coalesce(kpm_private.clinical_ready(h),false)
 or not coalesce(kpm_private.verified_signature_doctor(h,actor),false)
 or not coalesce(kpm_private.plan_module_enabled(h,'reports'),false)
 or not coalesce(kpm_private.custom_module_allowed(h,'reports'),false)
 then raise exception 'Verified treating doctor access to medical reports is required' using errcode='42501';end if;

 if op in ('list','visits','create') then
  patient:=(payload->>'patient_id')::uuid;
 elsif op in ('get','add_session','close','create_report') then
  course:=(payload->>'course_id')::uuid;
  select * into c from kpm_private.physio_courses x where x.hospital_id=h and x.id=course and x.doctor_id=actor for update;
  if not found then raise exception 'Authorized physiotherapy course unavailable' using errcode='42501';end if;
  patient:=c.patient_id;
 else raise exception 'Unsupported physiotherapy course action';end if;
 if patient is null or not exists(select 1 from public.patients p join public.care_assignments a on a.hospital_id=p.hospital_id and a.patient_id=p.id where p.hospital_id=h and p.id=patient and a.user_id=actor and a.active)
 then raise exception 'Active assignment to this patient in this hospital is required' using errcode='42501';end if;

 if op='list' then
  return coalesce((select jsonb_agg(z.row order by z.started_on desc,z.created_at desc) from(
   select x.started_on,x.created_at,to_jsonb(x)||jsonb_build_object('completed_count',(select count(*)::int from kpm_private.physio_sessions t where t.hospital_id=h and t.course_id=x.id)) as row
   from kpm_private.physio_courses x where x.hospital_id=h and x.patient_id=patient and x.doctor_id=actor order by x.started_on desc,x.created_at desc limit 100) z),'[]'::jsonb);
 elsif op='visits' then
  return coalesce((select jsonb_agg(to_jsonb(z) order by z.scheduled_at desc) from(
   select a.id,a.scheduled_at,a.status from public.appointments a where a.hospital_id=h and a.patient_id=patient and a.doctor_id=actor and a.status in ('scheduled','completed') order by a.scheduled_at desc limit 100) z),'[]'::jsonb);
 elsif op='create' then
  if payload->>'confirmed' is distinct from 'true' then raise exception 'Confirm the actual initial assessment and treatment plan';end if;
  request:=(payload->>'request_key')::uuid;day:=(payload->>'started_on')::date;planned:=(payload->>'planned_visits')::integer;
  assessment:=btrim(payload->>'assessment');goal:=btrim(payload->>'functional_goal');plan:=btrim(payload->>'care_plan');ref:=nullif(btrim(payload->>'referring_doctor'),'');sex:=nullif(btrim(payload->>'recorded_sex'),'');
  if request is null or day is null or day>today or planned is null or planned not between 1 and 120 or assessment is null or length(assessment) not between 2 and 2000 or goal is null or length(goal) not between 2 and 600 or plan is null or length(plan) not between 2 and 2000 or (ref is not null and length(ref) not between 2 and 120) or (sex is not null and sex not in ('Female','Male','Intersex','Other recorded'))
  then raise exception 'Enter the actual assessment, functional goal, plan and planned visits';end if;
  perform pg_advisory_xact_lock(hashtextextended('physio-course:'||h::text||':'||patient::text||':'||actor::text,0));
  select * into c from kpm_private.physio_courses x where x.hospital_id=h and x.doctor_id=actor and x.request_key=request;
  if found then
   if c.patient_id=patient and c.started_on=day and c.planned_visits=planned and c.assessment=assessment and c.functional_goal=goal and c.care_plan=plan and c.referring_doctor is not distinct from ref and c.recorded_sex is not distinct from sex then return jsonb_build_object('course_id',c.id,'already_saved',true);end if;
   raise exception 'Request was already used for a different course';
  end if;
  if exists(select 1 from kpm_private.physio_courses x where x.hospital_id=h and x.patient_id=patient and x.doctor_id=actor and x.status='active') then raise exception 'An active course already exists. Open that course instead of creating a duplicate';end if;
  insert into kpm_private.physio_courses(hospital_id,patient_id,doctor_id,request_key,started_on,assessment,functional_goal,care_plan,planned_visits,referring_doctor,recorded_sex)
   values(h,patient,actor,request,day,assessment,goal,plan,planned,ref,sex) returning * into c;
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'physio_course','INSERT',c.id::text);
  return jsonb_build_object('course_id',c.id,'already_saved',false);
 end if;

 if op='add_session' then
  if payload->>'confirmed' is distinct from 'true' then raise exception 'Confirm the actual completed treatment session';end if;
  request:=(payload->>'request_key')::uuid;day:=(payload->>'session_date')::date;nextday:=nullif(payload->>'next_session','')::date;
  duration:=(payload->>'minutes')::integer;pain:=nullif(payload->>'pain_score','')::integer;appointment:=nullif(payload->>'appointment_id','')::uuid;
  response:=btrim(payload->>'response');home:=nullif(btrim(payload->>'home_care'),'');
  if request is null or day is null or day<c.started_on or day>today or duration is null or duration not between 1 and 1440 or (nextday is not null and nextday<=day) or (pain is not null and pain not between 0 and 10) or response is null or length(response) not between 2 and 600 or length(coalesce(home,''))>600 then raise exception 'Enter actual completed session details and valid follow-up date';end if;
  if jsonb_typeof(payload->'treatments') is distinct from 'array' then raise exception 'Select 1–10 actual treatment names';end if;
  if jsonb_array_length(payload->'treatments') not between 1 and 10 or exists(select 1 from jsonb_array_elements(payload->'treatments') q(v) where jsonb_typeof(q.v)<>'string') then raise exception 'Select 1–10 actual treatments';end if;
  treatments:=array[]::text[];
  for value in select jsonb_array_elements_text(payload->'treatments') loop
   normalized:=btrim(regexp_replace(value,'[[:space:]]+',' ','g'));
   if value is null or length(normalized) not between 2 and 100 or value ~ '[[:cntrl:]]' then raise exception 'Invalid treatment name';end if;
   if exists(select 1 from unnest(treatments) t(name) where lower(t.name)=lower(normalized)) then raise exception 'Duplicate treatment within this session';end if;
   select t.treatment_name into canonical_name from kpm_private.physio_treatments t where t.hospital_id=h and t.name_key=lower(normalized);
   treatments:=array_append(treatments,coalesce(canonical_name,normalized));
  end loop;
  select * into s from kpm_private.physio_sessions t where t.hospital_id=h and t.course_id=course and t.request_key=request;
  if found then
   if s.session_date=day and s.minutes=duration and s.treatments=treatments and s.response=response and s.next_session is not distinct from nextday and s.pain_score is not distinct from pain and s.home_care is not distinct from home and s.appointment_id is not distinct from appointment then return jsonb_build_object('session_id',s.id,'already_saved',true);end if;
   raise exception 'Request was already used for a different session';
  end if;
  if c.status<>'active' then raise exception 'This course is closed. Historical sessions are read-only';end if;
  if appointment is not null and not exists(select 1 from public.appointments a where a.hospital_id=h and a.id=appointment and a.patient_id=patient and a.doctor_id=actor and a.status in ('scheduled','completed') and (a.scheduled_at at time zone 'Asia/Kolkata')::date=day)
  then raise exception 'Select the actual authorized visit for this patient and session date';end if;
  if exists(select 1 from kpm_private.physio_sessions t where t.hospital_id=h and t.course_id=course and t.session_date=day) then raise exception 'A completed session for this date already exists';end if;
  if (select count(*) from kpm_private.physio_sessions t where t.hospital_id=h and t.course_id=course)>=120 then raise exception 'This course contains 120 sessions. Close and create a new course if treatment continues';end if;
  insert into kpm_private.physio_sessions(hospital_id,course_id,doctor_id,request_key,session_date,minutes,treatments,response,next_session,pain_score,home_care,appointment_id)
   values(h,course,actor,request,day,duration,treatments,response,nextday,pain,home,appointment) returning * into s;
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'physio_session','INSERT',s.id::text);
  return jsonb_build_object('session_id',s.id,'already_saved',false);
 elsif op='close' then
  closed_note:=btrim(payload->>'close_note');
  if payload->>'confirmed' is distinct from 'true' or closed_note is null or length(closed_note) not between 2 and 600 then raise exception 'Confirm the actual closure decision and reason';end if;
  if c.status<>'active' then raise exception 'This course is already closed';end if;
  update kpm_private.physio_courses x set status='closed',closed_at=now(),close_note=closed_note where x.hospital_id=h and x.id=course;
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'physio_course','CLOSE',course::text);
  return jsonb_build_object('closed',true);
 end if;

 select coalesce(jsonb_agg(to_jsonb(t) order by t.session_date,t.created_at,t.id),'[]'::jsonb),count(*)::int,max(t.session_date) into sessions,total,report_day from kpm_private.physio_sessions t where t.hospital_id=h and t.course_id=course;
 snapshot:=jsonb_build_object('course',to_jsonb(c),'sessions',sessions,'completed_count',total);
 fingerprint:=md5(snapshot::text);
 if op='get' then return snapshot||jsonb_build_object('fingerprint',fingerprint);end if;
 if op='create_report' then
  if payload->>'confirmed' is distinct from 'true' or payload->>'expected_fingerprint' is distinct from fingerprint or total=0 then raise exception 'Refresh the exact saved course and sessions before generating a private report';end if;
  report:=(payload->>'report_id')::uuid;
  if report is null then raise exception 'Report reference required';end if;
  path:=h::text||'/'||patient::text||'/'||report::text||'.pdf';
  select b.report_id,r.object_path,r.released,r.cancelled_at into existing_report,existing_path,existing_released,existing_cancelled from kpm_private.physio_course_report_bindings b join public.reports r on r.hospital_id=b.hospital_id and r.id=b.report_id where b.hospital_id=h and b.course_id=course and b.doctor_id=actor and b.snapshot_fingerprint=fingerprint;
  if found then return jsonb_build_object('report_id',existing_report,'object_path',existing_path,'already_saved',true,'released',existing_released,'cancelled',existing_cancelled is not null);end if;
  insert into public.reports(hospital_id,id,patient_id,title,object_path,uploaded_by,report_date,report_category)
   values(h,report,patient,'Physiotherapy course report',path,actor,report_day,'general');
  insert into kpm_private.physio_course_report_bindings(hospital_id,report_id,course_id,doctor_id,session_count,snapshot_fingerprint)
   values(h,report,course,actor,total,fingerprint);
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'physio_course_report','INSERT',report::text);
  return jsonb_build_object('report_id',report,'object_path',path,'already_saved',false,'released',false,'cancelled',false);
 end if;
 raise exception 'Unsupported physiotherapy course action';
end;$f$;
revoke all on function kpm_private.physio_course_workflow(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function kpm_private.physio_course_workflow(uuid,text,jsonb) to authenticated;
create or replace function public.kpm_physio_course_workflow(h uuid,op text,payload jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $f$select kpm_private.physio_course_workflow(h,op,payload)$f$;
revoke all on function public.kpm_physio_course_workflow(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.kpm_physio_course_workflow(uuid,text,jsonb) to authenticated;
commit;
