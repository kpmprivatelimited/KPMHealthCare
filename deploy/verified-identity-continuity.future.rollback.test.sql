-- ROLLBACK-ONLY SYNTHETIC integration fixture for a reviewed installed migration.
-- Test rows use opaque fixture UUIDs, entirely fictional values, and are never committed.
-- Do not execute unless a reviewer has approved the temporary test writes and locks.
-- No scheduling trigger or policy is disabled, replaced, or bypassed by this fixture.
-- Synthetic auth claims and matching synthetic sessions simulate the authenticated RPC path only;
-- no real operator/staff identity or patient record is used. Sequence numbers can advance on rollback.
-- This verifies the one-time permit on an ordinary future appointment. The exact past-only exception
-- must still be validated in a disposable local database with a pre-existing past appointment.
begin;
set local lock_timeout='1500ms';
set local statement_timeout='30s';
insert into auth.users(id,email,email_confirmed_at,encrypted_password) values
 ('00000000-0000-4c99-8a00-000000000010','fixture-operator@example.invalid',now(),'synthetic-no-login-hash'),
 ('00000000-0000-4c99-8a00-000000000011','fixture-old@example.invalid',now(),'synthetic-no-login-hash'),
 ('00000000-0000-4c99-8a00-000000000012','fixture-canonical@example.invalid',now(),'synthetic-no-login-hash');
insert into auth.sessions(id,user_id,created_at,not_after) values
 ('00000000-0000-4c99-8a00-000000000030','00000000-0000-4c99-8a00-000000000010',now(),now()+interval '1 day'),
 ('00000000-0000-4c99-8a00-000000000031','00000000-0000-4c99-8a00-000000000011',now(),now()+interval '1 day'),
 ('00000000-0000-4c99-8a00-000000000032','00000000-0000-4c99-8a00-000000000012',now(),now()+interval '1 day');
insert into public.platform_admins(user_id) values('00000000-0000-4c99-8a00-000000000010');
insert into public.hospitals(id,name,code,active) values
 ('00000000-0000-4c99-8a00-000000000001','Continuity synthetic hospital','CONTINUITY-TEST-A',true),
 ('00000000-0000-4c99-8a00-000000000002','Continuity synthetic other hospital','CONTINUITY-TEST-B',true);
insert into kpm_private.clinical_release_approvals(hospital_id,approved_by,security_reviewed,privacy_reviewed,recovery_tested,clinical_accepted,billing_reconciled) values
 ('00000000-0000-4c99-8a00-000000000001','00000000-0000-4c99-8a00-000000000010',true,true,true,true,true),
 ('00000000-0000-4c99-8a00-000000000002','00000000-0000-4c99-8a00-000000000010',true,true,true,true,true);
insert into kpm_private.hospital_plan_assignments(hospital_id,plan_key,monthly_minor,modules,template_revision,assigned_by,starts_on,included_users,additional_users,payment_confirmed_at,payment_confirmed_by)
 values('00000000-0000-4c99-8a00-000000000001','basic',0,array['patients','appointments','consultation'],1,'00000000-0000-4c99-8a00-000000000010',current_date-1,3,0,now(),'00000000-0000-4c99-8a00-000000000010');
insert into public.memberships(hospital_id,user_id,role,active) values
 ('00000000-0000-4c99-8a00-000000000001','00000000-0000-4c99-8a00-000000000011','hospital_admin',true),
 ('00000000-0000-4c99-8a00-000000000001','00000000-0000-4c99-8a00-000000000011','doctor',true),
 ('00000000-0000-4c99-8a00-000000000001','00000000-0000-4c99-8a00-000000000012','hospital_admin',true);
insert into public.staff_profiles(hospital_id,user_id,role,display_name,specialty) values
 ('00000000-0000-4c99-8a00-000000000001','00000000-0000-4c99-8a00-000000000011','doctor','Synthetic Physiotherapist','Physiotherapy');
insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values
 ('00000000-0000-4c99-8a00-000000000001','00000000-0000-4c99-8a00-000000000010','hospital_admin_onboarding','APPROVE','00000000-0000-4c99-8a00-000000000011'),
 ('00000000-0000-4c99-8a00-000000000001','00000000-0000-4c99-8a00-000000000010','hospital_admin_onboarding','APPROVE','00000000-0000-4c99-8a00-000000000012'),
 ('00000000-0000-4c99-8a00-000000000001','00000000-0000-4c99-8a00-000000000012','staff_onboarding_doctor','APPROVE','00000000-0000-4c99-8a00-000000000011');
insert into kpm_private.doctor_admin_promotion_reviews(hospital_id,target_user_id,approved_by,doctor_approval_audit_id)
 select '00000000-0000-4c99-8a00-000000000001'::uuid,'00000000-0000-4c99-8a00-000000000011'::uuid,'00000000-0000-4c99-8a00-000000000010'::uuid,id
 from public.audit_events where hospital_id='00000000-0000-4c99-8a00-000000000001' and entity='staff_onboarding_doctor' and operation='APPROVE';
insert into public.doctor_admin_grants(hospital_id,user_id,roles,managed_roles,all_patients,display_name,qualification_reference,verified_by)
 values('00000000-0000-4c99-8a00-000000000001','00000000-0000-4c99-8a00-000000000011',array['doctor']::public.staff_role[],array[]::public.staff_role[],true,'Synthetic Physiotherapist','Synthetic original self-approval reference; not independent evidence','00000000-0000-4c99-8a00-000000000012');
insert into public.patients(hospital_id,id,mrn,full_name) values
 ('00000000-0000-4c99-8a00-000000000001','00000000-0000-4c99-8a00-000000000021','FIXTURE-01','Synthetic pending patient'),
 ('00000000-0000-4c99-8a00-000000000001','00000000-0000-4c99-8a00-000000000022','FIXTURE-02','Synthetic historical patient'),
 ('00000000-0000-4c99-8a00-000000000001','00000000-0000-4c99-8a00-000000000023','FIXTURE-03','Synthetic unassigned patient');
insert into public.care_assignments(hospital_id,patient_id,user_id,active) values
 ('00000000-0000-4c99-8a00-000000000001','00000000-0000-4c99-8a00-000000000021','00000000-0000-4c99-8a00-000000000011',true),
 ('00000000-0000-4c99-8a00-000000000001','00000000-0000-4c99-8a00-000000000022','00000000-0000-4c99-8a00-000000000011',true);
-- A normal future appointment, created with all scheduling guards enabled.
insert into public.appointments(hospital_id,id,patient_id,doctor_id,scheduled_at,status,reason) values
 ('00000000-0000-4c99-8a00-000000000001','00000000-0000-4c99-8a00-000000000040','00000000-0000-4c99-8a00-000000000021','00000000-0000-4c99-8a00-000000000011',now()+interval '1 day','scheduled','Synthetic pending visit'),
 ('00000000-0000-4c99-8a00-000000000001','00000000-0000-4c99-8a00-000000000041','00000000-0000-4c99-8a00-000000000022','00000000-0000-4c99-8a00-000000000011',now()-interval '2 days','completed','Synthetic completed visit');
insert into kpm_private.consultation_handoffs(hospital_id,appointment_id,doctor_id,actor_id,intake_note)
 values('00000000-0000-4c99-8a00-000000000001','00000000-0000-4c99-8a00-000000000040','00000000-0000-4c99-8a00-000000000011','00000000-0000-4c99-8a00-000000000012','Synthetic unsigned handoff; authorship must be retained');
create temp table identity_fixture_before as select
 (select to_jsonb(a) from public.appointments a where a.hospital_id='00000000-0000-4c99-8a00-000000000001' and a.id='00000000-0000-4c99-8a00-000000000040') pending,
 (select to_jsonb(a) from public.appointments a where a.hospital_id='00000000-0000-4c99-8a00-000000000001' and a.id='00000000-0000-4c99-8a00-000000000041') completed,
 (select to_jsonb(x) from kpm_private.consultation_handoffs x where x.hospital_id='00000000-0000-4c99-8a00-000000000001') handoff;
do $$ begin
 if kpm_private.licensed_users('00000000-0000-4c99-8a00-000000000001')<>2 then raise exception 'Fixture must begin with two licenses';end if;
 if has_table_privilege('authenticated','kpm_private.verified_identity_continuities','insert')
 or has_function_privilege('anon','public.kpm_identity_continuity_review(uuid,uuid,uuid,uuid,text,jsonb)','execute')
 or has_function_privilege('service_role','public.kpm_identity_continuity_review(uuid,uuid,uuid,uuid,text,jsonb)','execute')
 then raise exception 'Identity continuity authority exposed to unauthorized role';end if;
 -- Plain UPDATE must NOT bypass the ordinary past-date guard.
 begin
  update public.appointments set doctor_id='00000000-0000-4c99-8a00-000000000012',scheduled_at=now()-interval '1 day'
   where hospital_id='00000000-0000-4c99-8a00-000000000001' and id='00000000-0000-4c99-8a00-000000000040';
  raise exception 'ASSERT: unauthorized ordinary past reassignment succeeded';
 exception when others then
  if sqlerrm not like '%Select a future appointment date and time%' then raise;end if;
 end;
end $$;
-- Forged/absent session, self-grant and wrong hospital fail even when the caller knows all IDs.
set local role authenticated;
do $test$
declare h uuid:='00000000-0000-4c99-8a00-000000000001'; s uuid:='00000000-0000-4c99-8a00-000000000011'; t uuid:='00000000-0000-4c99-8a00-000000000012'; a uuid:='00000000-0000-4c99-8a00-000000000040';
begin
 perform set_config('request.jwt.claims','{"role":"authenticated","sub":"00000000-0000-4c99-8a00-000000000010","aal":"aal2"}',true);
 begin perform public.kpm_identity_continuity_review(h,s,t,a,'preview','{}');raise exception 'ASSERT: absent session accepted';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claims','{"role":"authenticated","sub":"00000000-0000-4c99-8a00-000000000011","session_id":"00000000-0000-4c99-8a00-000000000031","aal":"aal2"}',true);
 begin perform public.kpm_identity_continuity_review(h,s,t,a,'preview','{}');raise exception 'ASSERT: source self-grant accepted';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claims','{"role":"authenticated","sub":"00000000-0000-4c99-8a00-000000000012","session_id":"00000000-0000-4c99-8a00-000000000032","aal":"aal2"}',true);
 begin perform public.kpm_identity_continuity_review(h,s,t,a,'preview','{}');raise exception 'ASSERT: canonical self-grant accepted';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claims','{"role":"authenticated","sub":"00000000-0000-4c99-8a00-000000000010","session_id":"00000000-0000-4c99-8a00-000000000030","aal":"aal2"}',true);
 begin perform public.kpm_identity_continuity_review('00000000-0000-4c99-8a00-000000000002',s,t,a,'preview','{}');raise exception 'ASSERT: wrong hospital accepted';exception when others then if sqlerrm like 'ASSERT:%' then raise;end if;end;
 begin perform public.kpm_identity_continuity_review(h,s,s,a,'preview','{}');raise exception 'ASSERT: same ID accepted';exception when insufficient_privilege then null;end;
end;
$test$;
reset role;
-- Additional active unrelated assignment introduced between review and execution: stale fingerprint must fail.
-- Also prove cross-tenant membership and existing signed consultation prevent preview.
savepoint cross_tenant;
insert into public.memberships(hospital_id,user_id,role,active)
 values('00000000-0000-4c99-8a00-000000000002','00000000-0000-4c99-8a00-000000000011','doctor',true);
set local role authenticated;
do $$ begin
 perform public.kpm_identity_continuity_review('00000000-0000-4c99-8a00-000000000001','00000000-0000-4c99-8a00-000000000011','00000000-0000-4c99-8a00-000000000012','00000000-0000-4c99-8a00-000000000040','preview','{}');
 raise exception 'ASSERT: cross-tenant membership accepted';
 exception when others then if sqlerrm like 'ASSERT:%' then raise;end if;
end $$;
rollback to savepoint cross_tenant;
reset role;
savepoint signed_visit;
insert into public.encounters(hospital_id,patient_id,clinician_id,occurred_at,clinical_note,appointment_id)
 values('00000000-0000-4c99-8a00-000000000001','00000000-0000-4c99-8a00-000000000021','00000000-0000-4c99-8a00-000000000011',now(),'Synthetic signed-visit blocker','00000000-0000-4c99-8a00-000000000040');
set local role authenticated;
do $$ begin
 perform public.kpm_identity_continuity_review('00000000-0000-4c99-8a00-000000000001','00000000-0000-4c99-8a00-000000000011','00000000-0000-4c99-8a00-000000000012','00000000-0000-4c99-8a00-000000000040','preview','{}');
 raise exception 'ASSERT: existing consultation accepted';
 exception when others then if sqlerrm like 'ASSERT:%' then raise;end if;
end $$;
rollback to savepoint signed_visit;
reset role;
-- A second pending appointment is not silently migrated.
savepoint second_pending;
insert into public.appointments(hospital_id,id,patient_id,doctor_id,scheduled_at,status)
 values('00000000-0000-4c99-8a00-000000000001','00000000-0000-4c99-8a00-000000000042','00000000-0000-4c99-8a00-000000000022','00000000-0000-4c99-8a00-000000000011',now()+interval '2 days','scheduled');
set local role authenticated;
do $$ begin
 perform public.kpm_identity_continuity_review('00000000-0000-4c99-8a00-000000000001','00000000-0000-4c99-8a00-000000000011','00000000-0000-4c99-8a00-000000000012','00000000-0000-4c99-8a00-000000000040','preview','{}');
 raise exception 'ASSERT: second pending appointment accepted';
 exception when others then if sqlerrm not like '%Exactly one unsigned pending%' then raise;end if;
end $$;
rollback to savepoint second_pending;
reset role;
-- A regular colliding future insert must fail while all guards remain enabled.
do $$ begin
 begin
  insert into public.appointments(hospital_id,id,patient_id,doctor_id,scheduled_at,status)
   values('00000000-0000-4c99-8a00-000000000001','00000000-0000-4c99-8a00-000000000043','00000000-0000-4c99-8a00-000000000021',null,now()+interval '1 day','scheduled');
  raise exception 'ASSERT: colliding slot accepted';
 exception when others then if sqlerrm not like '%This appointment time is already booked%' then raise;end if;end;
end $$;
-- Any existing target appointment disqualifies this strict identity-continuity case.
savepoint target_has_appointment;
insert into public.appointments(hospital_id,id,patient_id,doctor_id,scheduled_at,status)
 values('00000000-0000-4c99-8a00-000000000001','00000000-0000-4c99-8a00-000000000044','00000000-0000-4c99-8a00-000000000023','00000000-0000-4c99-8a00-000000000012',now()+interval '1 day','scheduled');
set local role authenticated;
do $$ begin
 perform public.kpm_identity_continuity_review('00000000-0000-4c99-8a00-000000000001','00000000-0000-4c99-8a00-000000000011','00000000-0000-4c99-8a00-000000000012','00000000-0000-4c99-8a00-000000000040','preview','{}');
 raise exception 'ASSERT: target already has an appointment';
 exception when others then if sqlerrm not like '%Exactly one unsigned pending%' then raise;end if;
end $$;
rollback to savepoint target_has_appointment;
reset role;
-- Expired license blocks even a genuine operator.
savepoint expired_license;
update kpm_private.hospital_plan_assignments set starts_on=current_date-60 where hospital_id='00000000-0000-4c99-8a00-000000000001';
set local role authenticated;
do $$ begin
 perform public.kpm_identity_continuity_review('00000000-0000-4c99-8a00-000000000001','00000000-0000-4c99-8a00-000000000011','00000000-0000-4c99-8a00-000000000012','00000000-0000-4c99-8a00-000000000040','preview','{}');
 raise exception 'ASSERT: expired license accepted';
 exception when insufficient_privilege then null;
end $$;
rollback to savepoint expired_license;
reset role;

set local role authenticated;
do $test$
declare h uuid:='00000000-0000-4c99-8a00-000000000001'; s uuid:='00000000-0000-4c99-8a00-000000000011'; t uuid:='00000000-0000-4c99-8a00-000000000012'; a uuid:='00000000-0000-4c99-8a00-000000000040'; p jsonb; approval jsonb; r jsonb;
begin
 perform set_config('request.jwt.claims','{"role":"authenticated","sub":"00000000-0000-4c99-8a00-000000000010","session_id":"00000000-0000-4c99-8a00-000000000030","aal":"aal2"}',true);
 p:=public.kpm_identity_continuity_review(h,s,t,a,'preview','{}');
 if p->>'eligible'<>'true' or p->>'assignment_count'<>'2' or p->>'licensed_users'<>'2' or p ? 'patient_id' then raise exception 'Fixture preview incorrect or exposes patient ID';end if;
 approval:=jsonb_build_object('same_person_verified',true,'credentials_verified',true,'existing_clinical_role_authorized',true,
 'continue_all_active_assignments',true,'retire_source_confirmed',true,'qualification','BPT','designation_key','physiotherapist',
 'evidence_reference','SYNTHETIC independent credential reference (fixture only)','identity_reference','SYNTHETIC same-person evidence reference (fixture only)',
 'expected_assignment_count',p->'assignment_count','expected_assignment_fingerprint',p->'assignment_fingerprint','expected_licensed_users',p->'licensed_users');
 begin perform public.kpm_identity_continuity_review(h,s,t,a,'execute',approval-'evidence_reference');raise exception 'ASSERT: missing credential evidence accepted';exception when others then if sqlerrm like 'ASSERT:%' then raise;end if;end;
 begin perform public.kpm_identity_continuity_review(h,s,t,a,'execute',approval||'{"continue_all_active_assignments":false}');raise exception 'ASSERT: care continuity not confirmed';exception when others then if sqlerrm like 'ASSERT:%' then raise;end if;end;
 begin perform public.kpm_identity_continuity_review(h,s,t,a,'execute',approval||'{"expected_assignment_fingerprint":"stale"}');raise exception 'ASSERT: stale care fingerprint accepted';exception when others then if sqlerrm like 'ASSERT:%' then raise;end if;end;
 begin perform public.kpm_identity_continuity_review(h,s,t,a,'execute',approval||'{"expected_licensed_users":99}');raise exception 'ASSERT: stale seat count accepted';exception when others then if sqlerrm like 'ASSERT:%' then raise;end if;end;
 begin perform public.kpm_identity_continuity_review(h,s,t,a,'execute',approval||'{"designation_key":"medical_doctor"}');raise exception 'ASSERT: unauthorized designation accepted';exception when others then if sqlerrm like 'ASSERT:%' then raise;end if;end;
 r:=public.kpm_identity_continuity_review(h,s,t,a,'execute',approval);
 if r->>'applied'<>'true' or r->>'assignments_continued'<>'2' or r->>'licensed_users'<>'1' then raise exception 'Verified continuity result incorrect';end if;
 begin perform public.kpm_identity_continuity_review(h,s,t,a,'execute',approval);raise exception 'ASSERT: one-time permit replay accepted';exception when others then if sqlerrm like 'ASSERT:%' then raise;end if;end;
end;
$test$;
reset role;
do $assert$
declare h uuid:='00000000-0000-4c99-8a00-000000000001'; s uuid:='00000000-0000-4c99-8a00-000000000011'; t uuid:='00000000-0000-4c99-8a00-000000000012'; a uuid:='00000000-0000-4c99-8a00-000000000040'; before_row identity_fixture_before%rowtype;
begin
 select * into before_row from identity_fixture_before;
 if (select to_jsonb(x)-'doctor_id' from public.appointments x where x.hospital_id=h and x.id=a) is distinct from before_row.pending-'doctor_id'
 or (select doctor_id from public.appointments x where x.hospital_id=h and x.id=a) is distinct from t then raise exception 'Appointment timestamp/patient/status/ID changed or not routed';end if;
 if (select to_jsonb(x) from public.appointments x where x.hospital_id=h and x.id='00000000-0000-4c99-8a00-000000000041') is distinct from before_row.completed then raise exception 'Completed appointment changed';end if;
 if (select to_jsonb(x) from kpm_private.consultation_handoffs x where x.hospital_id=h) is distinct from before_row.handoff then raise exception 'Original intake or actor changed';end if;
 if (select count(*) from public.care_assignments x where x.hospital_id=h and x.user_id=t and x.active)<>2
 or exists(select 1 from public.care_assignments x where x.hospital_id=h and x.user_id=s and x.active) then raise exception 'Care assignment continuity failed';end if;
 if kpm_private.licensed_users(h)<>1 or exists(select 1 from public.memberships x where x.hospital_id=h and x.user_id=s and x.active)
 or not exists(select 1 from public.doctor_professional_profiles x where x.hospital_id=h and x.user_id=t and x.designation_key='physiotherapist' and x.professional_qualification='BPT')
 or not exists(select 1 from public.doctor_admin_grants x where x.hospital_id=h and x.user_id=t and x.enabled and not x.all_patients and x.roles=array['doctor']::public.staff_role[])
 or not exists(select 1 from auth.users u where u.id=s) then raise exception 'Canonical clinician, seat or retained source Auth identity incorrect';end if;
 -- The consumed permit must never allow later timestamp edits, even by the synthetic operator.
 begin
  update public.appointments x set scheduled_at=now()-interval '1 day' where x.hospital_id=h and x.id=a;
  raise exception 'ASSERT: consumed permit allowed an ordinary past reschedule';
 exception when others then if sqlerrm not like '%Select a future appointment date and time%' then raise;end if;end;
 if not exists(select 1 from kpm_private.verified_identity_continuities x where x.hospital_id=h and x.state='applied' and x.approved_by='00000000-0000-4c99-8a00-000000000010')
 or not exists(select 1 from kpm_private.clinical_corrections x where x.hospital_id=h and x.record_id=a and x.actor_id='00000000-0000-4c99-8a00-000000000010')
 then raise exception 'Independent real reviewer audit missing';end if;
end;
$assert$;
set local role authenticated;
select set_config('request.jwt.claims','{"role":"authenticated","sub":"00000000-0000-4c99-8a00-000000000012","session_id":"00000000-0000-4c99-8a00-000000000032","aal":"aal2"}',true);
do $$ declare result jsonb; begin
 result:=public.kpm_consultation_handoff('00000000-0000-4c99-8a00-000000000001','00000000-0000-4c99-8a00-000000000040','read',null);
 if result->>'prior_verified_identity'<>'true' or result->>'original_author_retained'<>'true' or result->>'note'<>'Synthetic unsigned handoff; authorship must be retained' then raise exception 'Original intake provenance not available to actual canonical clinician';end if;
 if not exists(select 1 from jsonb_array_elements(public.kpm_consultation_worklist('00000000-0000-4c99-8a00-000000000001', '00000000-0000-4c99-8a00-000000000040')) w where w->>'id'='00000000-0000-4c99-8a00-000000000040' and w->>'can_record'='true') then raise exception 'Canonical actual clinician cannot open consultation';end if;
end $$;
select set_config('request.jwt.claims','{"role":"authenticated","sub":"00000000-0000-4c99-8a00-000000000011","session_id":"00000000-0000-4c99-8a00-000000000031","aal":"aal2"}',true);
do $$ begin
 perform public.kpm_consultation_worklist('00000000-0000-4c99-8a00-000000000001', '00000000-0000-4c99-8a00-000000000040');
 raise exception 'ASSERT: retired source can still consult';
 exception when insufficient_privilege then null;
end $$;
reset role;
select 'PASS: verified identity continuity synthetic rollback fixture; rollback follows' as fixture_result;
rollback;
