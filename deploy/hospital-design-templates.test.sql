-- Run only on an isolated local/staging database AFTER the additive migration.
-- Synthetic fixtures, all changes rolled back. No real hospital records are selected.
begin;
insert into auth.users(id,email,email_confirmed_at,encrypted_password) values
 ('00000000-0000-4d20-8a00-000000000021','design-test-super@example.invalid',now(),'!'),
 ('00000000-0000-4d20-8a00-000000000022','design-test-admin@example.invalid',now(),'!'),
 ('00000000-0000-4d20-8a00-000000000023','design-test-doctor@example.invalid',now(),'!'),
 ('00000000-0000-4d20-8a00-000000000024','design-test-patient@example.invalid',now(),'!'),
 ('00000000-0000-4d20-8a00-000000000025','design-test-other-admin@example.invalid',now(),'!');
insert into auth.sessions(id,user_id)
 select id,id from auth.users where id in(
 '00000000-0000-4d20-8a00-000000000021','00000000-0000-4d20-8a00-000000000022',
 '00000000-0000-4d20-8a00-000000000023','00000000-0000-4d20-8a00-000000000024',
 '00000000-0000-4d20-8a00-000000000025');
insert into public.platform_admins(user_id) values('00000000-0000-4d20-8a00-000000000021');
insert into public.hospitals(id,name,code,active) values
 ('00000000-0000-4d20-8a00-000000000011','Design test A','DESIGN-TEST-A',true),
 ('00000000-0000-4d20-8a00-000000000012','Design test B','DESIGN-TEST-B',true),
 ('00000000-0000-4d20-8a00-000000000013','Design test inactive','DESIGN-TEST-C',false);
insert into public.memberships(hospital_id,user_id,role,active) values
 ('00000000-0000-4d20-8a00-000000000011','00000000-0000-4d20-8a00-000000000022','hospital_admin',true),
 ('00000000-0000-4d20-8a00-000000000011','00000000-0000-4d20-8a00-000000000023','doctor',true),
 ('00000000-0000-4d20-8a00-000000000011','00000000-0000-4d20-8a00-000000000024','patient',true),
 ('00000000-0000-4d20-8a00-000000000012','00000000-0000-4d20-8a00-000000000025','hospital_admin',true),
 ('00000000-0000-4d20-8a00-000000000012','00000000-0000-4d20-8a00-000000000023','doctor',false),
 ('00000000-0000-4d20-8a00-000000000013','00000000-0000-4d20-8a00-000000000025','hospital_admin',true);
insert into public.patients(hospital_id,id,mrn,full_name,email)
 values('00000000-0000-4d20-8a00-000000000011','00000000-0000-4d20-8a00-000000000014',
 'DESIGN-MRN-A','Synthetic patient','design-test-patient@example.invalid');
insert into public.patient_accounts(hospital_id,patient_id,user_id)
 values('00000000-0000-4d20-8a00-000000000011','00000000-0000-4d20-8a00-000000000014',
 '00000000-0000-4d20-8a00-000000000024');
insert into kpm_private.hospital_plan_assignments(hospital_id,plan_key,monthly_minor,modules,template_revision,assigned_by,starts_on)
 select '00000000-0000-4d20-8a00-000000000011',plan_key,monthly_minor,modules,revision,
 '00000000-0000-4d20-8a00-000000000021',(now() at time zone 'Asia/Kolkata')::date
 from kpm_private.subscription_plans where plan_key='enterprise';
insert into kpm_private.hospital_workspace_profiles(hospital_id,workspace_key,updated_by)
 values('00000000-0000-4d20-8a00-000000000011','physiotherapy','00000000-0000-4d20-8a00-000000000021');

select set_config('design.test.plan',(select coalesce(to_jsonb(a)::text,'null')
 from kpm_private.hospital_plan_assignments a where a.hospital_id='00000000-0000-4d20-8a00-000000000011'),true);
select set_config('design.test.profile',(select to_jsonb(a)::text
 from kpm_private.hospital_workspace_profiles a where a.hospital_id='00000000-0000-4d20-8a00-000000000011'),true);
select set_config('design.test.patient',(select to_jsonb(a)::text
 from public.patients a where a.hospital_id='00000000-0000-4d20-8a00-000000000011'),true);
select set_config('design.test.memberships',(select jsonb_agg(to_jsonb(a) order by a.user_id,a.role)::text
 from public.memberships a where a.hospital_id='00000000-0000-4d20-8a00-000000000011'),true);

do $t$ begin
 if exists(select 1 from kpm_private.hospital_design_catalog where approved) or
  (select count(*) from kpm_private.hospital_design_catalog)<>20 then
  raise exception 'Expected a clean catalog of exactly 20 unapproved designs';
 end if;
 if exists(select 1 from kpm_private.hospital_design_catalog where concept_review_source is not null) then
  raise exception 'Base migration must not silently review concepts';end if;
 if has_table_privilege('authenticated','kpm_private.hospital_design_catalog','SELECT')
    or has_table_privilege('authenticated','kpm_private.hospital_design_assignments','SELECT')
    or has_table_privilege('authenticated','kpm_private.hospital_design_catalog','UPDATE')
    or has_table_privilege('authenticated','kpm_private.hospital_design_assignments','INSERT')
    or has_table_privilege('anon','kpm_private.hospital_design_catalog','SELECT')
    or has_table_privilege('anon','kpm_private.hospital_design_assignments','SELECT')
    or has_function_privilege('anon','public.kpm_hospital_design_template(uuid,text,jsonb)','EXECUTE')
    or has_function_privilege('anon','kpm_private.hospital_design_template(uuid,text,jsonb)','EXECUTE')
 then raise exception 'Unexpected direct table or anonymous RPC privilege';end if;
 if not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='kpm_private' and c.relname='hospital_design_catalog' and c.relrowsecurity)
 or not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='kpm_private' and c.relname='hospital_design_assignments' and c.relrowsecurity)
 then raise exception 'RLS missing';end if;
end;$t$;

-- Verified platform identity. With no explicit assignment, legacy remains.
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4d20-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4d20-8a00-000000000021"}',true);
do $t$ declare
 h uuid:='00000000-0000-4d20-8a00-000000000011';
 other uuid:='00000000-0000-4d20-8a00-000000000012';
 r jsonb;
begin
 r:=public.kpm_hospital_design_template(null,'list','{}');
 if jsonb_array_length(r->'templates')<>20 or
  exists(select 1 from jsonb_array_elements(r->'templates') t where (t->>'approved')::boolean) then
   raise exception 'Default catalog is not safely unapproved';
 end if;
 r:=public.kpm_hospital_design_template(h,'get','{}');
 if r->>'template_key' is not null or r->>'design_version' is not null or (r->>'revision')::int<>0 then
  raise exception 'Existing tenant design unexpectedly changed';end if;
 if r->>'plan_status'<>'active' or not (r->>'plan_eligible')::boolean or
    (r->>'plan_revision')::int<>1 or r->>'plan_key'<>'enterprise' or
    jsonb_array_length(r->'plan_modules')<>11 then raise exception 'Current active plan metadata wrong';end if;
 r:=public.kpm_hospital_design_template(other,'get','{}');
 if r->>'plan_status'<>'missing' or (r->>'plan_eligible')::boolean
    or (r->>'plan_revision')::int<>0 then raise exception 'Missing plan reported eligible';end if;
 begin
  perform public.kpm_hospital_design_template(h,'set','{"template_key":"physiotherapy","design_version":1,"expected_revision":0,"expected_plan_revision":1,"confirmed":true}');
  raise exception 'Unapproved design assignment accepted';exception when insufficient_privilege then null;end;
 begin
  perform public.kpm_hospital_design_template(null,'approve','{"template_key":"physiotherapy","design_version":1,"confirmed":"true"}');
  raise exception 'Nonboolean approval accepted';exception when insufficient_privilege then null;end;
 begin
  perform public.kpm_hospital_design_template(null,'approve','{"template_key":"physiotherapy","design_version":2,"confirmed":true}');
  raise exception 'Unreviewed/stale design version accepted';exception when serialization_failure then null;end;
 begin
  perform public.kpm_hospital_design_template(null,'approve','{"template_key":"unknown","design_version":1,"confirmed":true}');
  raise exception 'Unknown design approved';exception when invalid_parameter_value then null;end;
 r:=public.kpm_hospital_design_template(null,'approve','{"template_key":"physiotherapy","design_version":1,"confirmed":true}');
 if not (r->>'approved')::boolean or (r->>'unchanged')::boolean then raise exception 'Explicit approval failed';end if;
 r:=public.kpm_hospital_design_template(null,'approve','{"template_key":"physiotherapy","design_version":1,"confirmed":true}');
 if not (r->>'unchanged')::boolean then raise exception 'Approval retry was not idempotent';end if;
 if public.kpm_hospital_design_template(h,'get','{}')->>'template_key' is not null
  or public.kpm_hospital_design_template(other,'get','{}')->>'template_key' is not null then
   raise exception 'Approval changed tenant assignment';end if;
 begin
  perform public.kpm_hospital_design_template(other,'set','{"template_key":"physiotherapy","design_version":1,"expected_revision":0,"expected_plan_revision":1,"confirmed":true}');
  raise exception 'Missing plan allowed assignment';exception when insufficient_privilege then null;end;
 begin
  perform public.kpm_hospital_design_template(h,'set','{"template_key":"physiotherapy","design_version":1,"expected_revision":0,"confirmed":true}');
  raise exception 'Missing expected plan revision allowed assignment';exception when invalid_parameter_value then null;end;
 begin
  perform public.kpm_hospital_design_template(h,'set','{"template_key":"physiotherapy","design_version":1,"expected_revision":0,"expected_plan_revision":2,"confirmed":true}');
  raise exception 'Stale commercial plan revision accepted';exception when serialization_failure then null;end;
 begin
  perform public.kpm_hospital_design_template(h,'set','{"template_key":"physiotherapy","design_version":1,"expected_revision":0,"expected_plan_revision":1}');
  raise exception 'Unconfirmed assignment accepted';exception when insufficient_privilege then null;end;
 begin
  perform public.kpm_hospital_design_template(h,'set','{"template_key":"physiotherapy","design_version":1,"confirmed":true}');
  raise exception 'Missing revision accepted';exception when invalid_parameter_value then null;end;
 r:=public.kpm_hospital_design_template(h,'set','{"template_key":"physiotherapy","design_version":1,"expected_revision":0,"expected_plan_revision":1,"confirmed":true}');
 if r->>'template_key'<>'physiotherapy' or (r->>'revision')::int<>1 or (r->>'unchanged')::boolean then
  raise exception 'Explicit assignment failed';end if;
 if r->>'assigned_plan_key'<>'enterprise' or (r->>'assigned_plan_revision')::int<>1 then
  raise exception 'Assignment plan provenance missing';end if;
 r:=public.kpm_hospital_design_template(h,'set','{"template_key":"physiotherapy","design_version":1,"expected_revision":1,"expected_plan_revision":1,"confirmed":true}');
 if not (r->>'unchanged')::boolean or (r->>'revision')::int<>1 then raise exception 'Assignment retry was not idempotent';end if;
 begin
  perform public.kpm_hospital_design_template(h,'clear','{"expected_revision":0,"confirmed":true}');
  raise exception 'Stale assignment revision accepted';exception when serialization_failure then null;end;
 if public.kpm_hospital_design_template(other,'get','{}')->>'template_key' is not null then
  raise exception 'Other tenant changed';end if;
end;$t$;

-- Clinical role can read its active tenant design only.
select set_config('request.jwt.claims','{"sub":"00000000-0000-4d20-8a00-000000000023","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4d20-8a00-000000000023"}',true);
do $t$ declare h uuid:='00000000-0000-4d20-8a00-000000000011';other uuid:='00000000-0000-4d20-8a00-000000000012';
begin
 if public.kpm_hospital_design_template(h,'get','{}')->>'template_key'<>'physiotherapy' then raise exception 'Own design not visible';end if;
 if public.kpm_hospital_design_template(h,'get','{}')?'plan_key' or
    public.kpm_hospital_design_template(h,'get','{}')?'assigned_plan_key' then
  raise exception 'Nonplatform caller received plan metadata';end if;
 begin perform public.kpm_hospital_design_template(other,'get','{}');raise exception 'Inactive/cross tenant membership read allowed';exception when insufficient_privilege then null;end;
 begin perform public.kpm_hospital_design_template(null,'list','{}');raise exception 'Doctor accessed platform catalog';exception when insufficient_privilege then null;end;
 begin perform public.kpm_hospital_design_template(null,'approve','{"template_key":"dental","design_version":1,"confirmed":true}');raise exception 'Doctor approved design';exception when insufficient_privilege then null;end;
 begin perform public.kpm_hospital_design_template(h,'clear','{"expected_revision":1,"confirmed":true}');raise exception 'Doctor cleared assignment';exception when insufficient_privilege then null;end;
end;$t$;

-- Hospital Admin cannot mutate an assignment or approve a design.
select set_config('request.jwt.claims','{"sub":"00000000-0000-4d20-8a00-000000000022","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4d20-8a00-000000000022"}',true);
do $t$ declare h uuid:='00000000-0000-4d20-8a00-000000000011';other uuid:='00000000-0000-4d20-8a00-000000000012';
begin
 if public.kpm_hospital_design_template(h,'get','{}')->>'template_key'<>'physiotherapy' then raise exception 'Own admin design unavailable';end if;
 begin perform public.kpm_hospital_design_template(h,'set','{"template_key":"physiotherapy","design_version":1,"expected_revision":1,"expected_plan_revision":1,"confirmed":true}');raise exception 'Hospital Admin could assign';exception when insufficient_privilege then null;end;
 begin perform public.kpm_hospital_design_template(null,'approve','{"template_key":"dental","design_version":1,"confirmed":true}');raise exception 'Hospital Admin could approve';exception when insufficient_privilege then null;end;
 begin perform public.kpm_hospital_design_template(other,'get','{}');raise exception 'Cross hospital design read';exception when insufficient_privilege then null;end;
end;$t$;

-- Patient may read only its own active hospital; no catalog or assignment writes.
select set_config('request.jwt.claims','{"sub":"00000000-0000-4d20-8a00-000000000024","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4d20-8a00-000000000024"}',true);
do $t$ declare h uuid:='00000000-0000-4d20-8a00-000000000011';other uuid:='00000000-0000-4d20-8a00-000000000012';
begin
 if public.kpm_hospital_design_template(h,'get','{}')->>'template_key'<>'physiotherapy' then raise exception 'Own patient design unavailable';end if;
 begin perform public.kpm_hospital_design_template(other,'get','{}');raise exception 'Patient obtained different tenant design';exception when insufficient_privilege then null;end;
 begin perform public.kpm_hospital_design_template(null,'list','{}');raise exception 'Patient accessed platform catalog';exception when insufficient_privilege then null;end;
end;$t$;

-- Active membership on an inactive hospital is not sufficient.
select set_config('request.jwt.claims','{"sub":"00000000-0000-4d20-8a00-000000000025","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4d20-8a00-000000000025"}',true);
do $t$ declare inactive_h uuid:='00000000-0000-4d20-8a00-000000000013';
begin
 begin perform public.kpm_hospital_design_template(inactive_h,'get','{}');raise exception 'Inactive hospital design exposed';exception when insufficient_privilege then null;end;
end;$t$;

-- Unverified JWT claims cannot be used to approve or assign.
select set_config('request.jwt.claims','{"sub":"00000000-0000-4d20-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4d20-8a00-000000000099"}',true);
do $t$ begin
 begin perform public.kpm_hospital_design_template(null,'list','{}');raise exception 'Unverified platform session accepted';exception when insufficient_privilege then null;end;
end;$t$;

-- Secure rollback to legacy retains revision to stop stale clients reassigning.
select set_config('request.jwt.claims','{"sub":"00000000-0000-4d20-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4d20-8a00-000000000021"}',true);
do $t$ declare h uuid:='00000000-0000-4d20-8a00-000000000011';r jsonb;
begin
 r:=public.kpm_hospital_design_template(h,'clear','{"expected_revision":1,"confirmed":true}');
 if r->>'template_key' is not null or r->>'design_version' is not null or (r->>'revision')::int<>2
  or r->>'assigned_plan_key' is not null or r->>'assigned_plan_revision' is not null then raise exception 'Clear did not restore legacy with new revision';end if;
 r:=public.kpm_hospital_design_template(h,'get','{}');
 if r->>'template_key' is not null or (r->>'revision')::int<>2 then raise exception 'Tombstone revision lost';end if;
 begin perform public.kpm_hospital_design_template(h,'set','{"template_key":"physiotherapy","design_version":1,"expected_revision":0,"expected_plan_revision":1,"confirmed":true}');raise exception 'ABA stale reassign accepted';exception when serialization_failure then null;end;
end;$t$;
reset role;

-- Plan-status edge cases on an additional SYNTHETIC tenant. We exercise
-- clearing after plan expiry by deliberately assigning then expiring ONLY B.
-- No production hospital assignment is exercised by this test.
insert into kpm_private.hospital_plan_assignments(hospital_id,plan_key,monthly_minor,modules,template_revision,assigned_by,starts_on)
 select '00000000-0000-4d20-8a00-000000000012',plan_key,monthly_minor,modules,revision,
 '00000000-0000-4d20-8a00-000000000021',((now() at time zone 'Asia/Kolkata')::date-interval '2 months')::date
 from kpm_private.subscription_plans where plan_key='basic';
set local role authenticated;
do $t$ declare h uuid:='00000000-0000-4d20-8a00-000000000012';r jsonb;
begin
 r:=public.kpm_hospital_design_template(h,'get','{}');
 if r->>'plan_status'<>'expired' or (r->>'plan_eligible')::boolean then raise exception 'Expired plan reported eligible';end if;
 begin perform public.kpm_hospital_design_template(h,'set','{"template_key":"physiotherapy","design_version":1,"expected_revision":0,"expected_plan_revision":1,"confirmed":true}');raise exception 'Expired plan accepted';exception when insufficient_privilege then null;end;
end;$t$;
reset role;
update kpm_private.hospital_plan_assignments set starts_on=(now() at time zone 'Asia/Kolkata')::date+1,revision=2
 where hospital_id='00000000-0000-4d20-8a00-000000000012';
set local role authenticated;
do $t$ declare h uuid:='00000000-0000-4d20-8a00-000000000012';r jsonb;
begin
 r:=public.kpm_hospital_design_template(h,'get','{}');
 if r->>'plan_status'<>'not_started' or (r->>'plan_eligible')::boolean then raise exception 'Future plan reported eligible';end if;
 begin perform public.kpm_hospital_design_template(h,'set','{"template_key":"physiotherapy","design_version":1,"expected_revision":0,"expected_plan_revision":2,"confirmed":true}');raise exception 'Future plan accepted';exception when insufficient_privilege then null;end;
end;$t$;
reset role;
update kpm_private.hospital_plan_assignments set starts_on=(now() at time zone 'Asia/Kolkata')::date,revision=3
 where hospital_id='00000000-0000-4d20-8a00-000000000012';
set local role authenticated;
do $t$ declare h uuid:='00000000-0000-4d20-8a00-000000000012';r jsonb;
begin
 r:=public.kpm_hospital_design_template(h,'set','{"template_key":"physiotherapy","design_version":1,"expected_revision":0,"expected_plan_revision":3,"confirmed":true}');
 if r->>'assigned_plan_key'<>'basic' or (r->>'assigned_plan_revision')::int<>3 or (r->>'revision')::int<>1 then raise exception 'Eligible active plan assignment provenance wrong';end if;
end;$t$;
reset role;
update kpm_private.hospital_plan_assignments set starts_on=((now() at time zone 'Asia/Kolkata')::date-interval '2 months')::date,revision=4
 where hospital_id='00000000-0000-4d20-8a00-000000000012';
set local role authenticated;
do $t$ declare h uuid:='00000000-0000-4d20-8a00-000000000012';r jsonb;
begin
 r:=public.kpm_hospital_design_template(h,'clear','{"expected_revision":1,"confirmed":true}');
 if r->>'template_key' is not null or (r->>'revision')::int<>2 or r->>'plan_status'<>'expired' then raise exception 'Safe clear with expired subscription failed';end if;
end;$t$;
reset role;

-- No other data changed, and exactly one audit event was written per action.
do $t$ declare h uuid:='00000000-0000-4d20-8a00-000000000011';actor uuid:='00000000-0000-4d20-8a00-000000000021';
begin
 if current_setting('design.test.plan')::jsonb is distinct from
  (select to_jsonb(a) from kpm_private.hospital_plan_assignments a where a.hospital_id=h) then raise exception 'Commercial plan/license/expiry changed';end if;
 if current_setting('design.test.profile')::jsonb is distinct from
  (select to_jsonb(a) from kpm_private.hospital_workspace_profiles a where a.hospital_id=h) then raise exception 'Existing specialty profile changed';end if;
 if current_setting('design.test.patient')::jsonb is distinct from
  (select to_jsonb(a) from public.patients a where a.hospital_id=h) then raise exception 'Patient changed';end if;
 if current_setting('design.test.memberships')::jsonb is distinct from
  (select jsonb_agg(to_jsonb(a) order by a.user_id,a.role) from public.memberships a where a.hospital_id=h) then raise exception 'Membership changed';end if;
 if (select count(*) from public.audit_events where actor_id=actor and hospital_id is null and entity='hospital_design_catalog' and operation='APPROVE_VERSION' and record_id='physiotherapy:v1')<>1 then raise exception 'Design review audit incorrect';end if;
 if (select count(*) from public.audit_events where actor_id=actor and hospital_id=h and entity='hospital_design_assignment' and operation in('ASSIGN_PHYSIOTHERAPY_V1','CLEAR_PHYSIOTHERAPY'))<>2 then raise exception 'Assignment/clear audit incorrect';end if;
end;$t$;
select 'PASS: 20 unapproved designs, explicit separate approval and assignment, revision locks, tenant authorization, active subscription gate, safe expired clear, no other records changed, audit, legacy clear' as result;
rollback;
