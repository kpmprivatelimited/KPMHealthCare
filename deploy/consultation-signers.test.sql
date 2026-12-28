-- Synthetic rollback-only fixture. Run after consultation-signers.sql on a test schema.
begin;
insert into auth.users(id,email,email_confirmed_at,encrypted_password) values
('00000000-0000-4c11-8a00-000000000021','consult-signer-test-admin@example.invalid',now(),'!'),
('00000000-0000-4c11-8a00-000000000022','consult-signer-test-doctor@example.invalid',now(),'!'),
('00000000-0000-4c11-8a00-000000000023','consult-signer-test-other@example.invalid',now(),'!'),
('00000000-0000-4c11-8a00-000000000024','consult-signer-test-super@example.invalid',now(),'!');
insert into auth.sessions(id,user_id) select id,id from auth.users where id in(
'00000000-0000-4c11-8a00-000000000021','00000000-0000-4c11-8a00-000000000022','00000000-0000-4c11-8a00-000000000023','00000000-0000-4c11-8a00-000000000024');
insert into public.hospitals(id,name,code,active) values
('00000000-0000-4c11-8a00-000000000011','Consult signer test A','CONSULT-SIGNER-A',true),
('00000000-0000-4c11-8a00-000000000012','Consult signer test B','CONSULT-SIGNER-B',true);
insert into kpm_private.clinical_release_approvals(hospital_id,approved_by,security_reviewed,privacy_reviewed,recovery_tested,clinical_accepted,billing_reconciled)
select id,'00000000-0000-4c11-8a00-000000000024',true,true,true,true,true from public.hospitals where id in('00000000-0000-4c11-8a00-000000000011','00000000-0000-4c11-8a00-000000000012');
insert into public.memberships(hospital_id,user_id,role,active) values
('00000000-0000-4c11-8a00-000000000011','00000000-0000-4c11-8a00-000000000021','hospital_admin',true),
('00000000-0000-4c11-8a00-000000000011','00000000-0000-4c11-8a00-000000000022','doctor',true),
('00000000-0000-4c11-8a00-000000000012','00000000-0000-4c11-8a00-000000000023','hospital_admin',true);
insert into public.staff_profiles(hospital_id,user_id,role,display_name,specialty) values
('00000000-0000-4c11-8a00-000000000011','00000000-0000-4c11-8a00-000000000022','doctor','Synthetic Original Prescriber','Synthetic Specialty');
insert into public.patients(hospital_id,id,mrn,full_name) values
('00000000-0000-4c11-8a00-000000000011','00000000-0000-4c11-8a00-000000000031','CONSULT-SIGNER-DEMO','Synthetic Patient');
insert into public.care_assignments(hospital_id,patient_id,user_id) values
('00000000-0000-4c11-8a00-000000000011','00000000-0000-4c11-8a00-000000000031','00000000-0000-4c11-8a00-000000000022');
insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values
('00000000-0000-4c11-8a00-000000000011','00000000-0000-4c11-8a00-000000000021','staff_onboarding_doctor','APPROVE','00000000-0000-4c11-8a00-000000000022'),
('00000000-0000-4c11-8a00-000000000011','00000000-0000-4c11-8a00-000000000024','hospital_admin_onboarding','APPROVE','00000000-0000-4c11-8a00-000000000021'),
('00000000-0000-4c11-8a00-000000000012','00000000-0000-4c11-8a00-000000000024','hospital_admin_onboarding','APPROVE','00000000-0000-4c11-8a00-000000000023');
insert into public.encounters(hospital_id,id,patient_id,clinician_id,occurred_at,clinical_note) values
('00000000-0000-4c11-8a00-000000000011','00000000-0000-4c11-8a00-000000000041','00000000-0000-4c11-8a00-000000000031','00000000-0000-4c11-8a00-000000000022',now(),'Synthetic recorded clinical note');
update public.staff_profiles set display_name='Changed profile name' where hospital_id='00000000-0000-4c11-8a00-000000000011';
do $f$begin
 if (select count(*) from public.consultation_signers where hospital_id='00000000-0000-4c11-8a00-000000000011' and display_name='Synthetic Original Prescriber' and source='at_creation')<>1 then raise exception 'Signer snapshot changed or missing';end if;
end;$f$;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c11-8a00-000000000022","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c11-8a00-000000000022"}',true);
do $f$declare h uuid:='00000000-0000-4c11-8a00-000000000011';e uuid:='00000000-0000-4c11-8a00-000000000041';p uuid:='00000000-0000-4c11-8a00-000000000031';r uuid:='00000000-0000-4c11-8a00-000000000051';begin
 if (select count(*) from public.encounters where hospital_id=h and id=e)<>1 then raise exception 'Doctor fixture not visible; check test auth configuration';end if;
 if (select count(*) from public.consultation_signers where hospital_id=h and encounter_id=e)<>1 then raise exception 'Signer missing for treating doctor';end if;
 begin update public.consultation_signers set display_name='Forged identity' where hospital_id=h;raise exception 'Signer tampering permitted';exception when insufficient_privilege then null;end;
 begin insert into public.reports(hospital_id,id,patient_id,title,object_path,uploaded_by,report_category,encounter_id) values(h,r,p,'Synthetic forbidden upload',h::text||'/'||p::text||'/'||r::text||'.pdf',auth.uid(),'consultation',e);raise exception 'Manual consultation upload accepted';exception when insufficient_privilege then null;end;
 -- Other standalone medical document records remain allowed under existing grants.
 insert into public.reports(hospital_id,id,patient_id,title,object_path,uploaded_by,report_category) values(h,r,p,'Synthetic general report',h::text||'/'||p::text||'/'||r::text||'.pdf',auth.uid(),'general');
end;$f$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c11-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c11-8a00-000000000021"}',true);
do $f$begin
 if (select count(*) from public.consultation_signers where hospital_id='00000000-0000-4c11-8a00-000000000011')<>(select count(*) from public.encounters where hospital_id='00000000-0000-4c11-8a00-000000000011') then raise exception 'Signer visibility differs from authorized consultation visibility';end if;
end;$f$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c11-8a00-000000000023","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c11-8a00-000000000023"}',true);
do $f$begin
 if exists(select 1 from public.consultation_signers where hospital_id='00000000-0000-4c11-8a00-000000000011') then raise exception 'Cross-hospital signer leaked';end if;
end;$f$;
rollback;
