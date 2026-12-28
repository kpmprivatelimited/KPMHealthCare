-- Synthetic rollback-only fixture. Run after prescription-signers.sql on a test schema.
begin;
insert into auth.users(id,email,email_confirmed_at,encrypted_password) values
('00000000-0000-4c10-8a00-000000000021','rx-signer-test-admin@example.invalid',now(),'!'),
('00000000-0000-4c10-8a00-000000000022','rx-signer-test-doctor@example.invalid',now(),'!'),
('00000000-0000-4c10-8a00-000000000023','rx-signer-test-other@example.invalid',now(),'!'),
('00000000-0000-4c10-8a00-000000000024','rx-signer-test-super@example.invalid',now(),'!');
insert into auth.sessions(id,user_id) select id,id from auth.users where id in(
'00000000-0000-4c10-8a00-000000000021','00000000-0000-4c10-8a00-000000000022','00000000-0000-4c10-8a00-000000000023','00000000-0000-4c10-8a00-000000000024');
insert into public.hospitals(id,name,code,active) values
('00000000-0000-4c10-8a00-000000000011','Rx signer test A','RX-SIGNER-A',true),
('00000000-0000-4c10-8a00-000000000012','Rx signer test B','RX-SIGNER-B',true);
insert into kpm_private.clinical_release_approvals(hospital_id,approved_by,security_reviewed,privacy_reviewed,recovery_tested,clinical_accepted,billing_reconciled)
select id,'00000000-0000-4c10-8a00-000000000024',true,true,true,true,true from public.hospitals where id in('00000000-0000-4c10-8a00-000000000011','00000000-0000-4c10-8a00-000000000012');
insert into public.memberships(hospital_id,user_id,role,active) values
('00000000-0000-4c10-8a00-000000000011','00000000-0000-4c10-8a00-000000000021','hospital_admin',true),
('00000000-0000-4c10-8a00-000000000011','00000000-0000-4c10-8a00-000000000022','doctor',true),
('00000000-0000-4c10-8a00-000000000012','00000000-0000-4c10-8a00-000000000023','hospital_admin',true);
insert into public.staff_profiles(hospital_id,user_id,role,display_name,specialty) values
('00000000-0000-4c10-8a00-000000000011','00000000-0000-4c10-8a00-000000000022','doctor','Synthetic Original Prescriber','Synthetic Specialty');
insert into public.patients(hospital_id,id,mrn,full_name) values
('00000000-0000-4c10-8a00-000000000011','00000000-0000-4c10-8a00-000000000031','RX-SIGNER-DEMO','Synthetic Patient');
insert into public.care_assignments(hospital_id,patient_id,user_id) values
('00000000-0000-4c10-8a00-000000000011','00000000-0000-4c10-8a00-000000000031','00000000-0000-4c10-8a00-000000000022');
insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values
('00000000-0000-4c10-8a00-000000000011','00000000-0000-4c10-8a00-000000000021','staff_onboarding_doctor','APPROVE','00000000-0000-4c10-8a00-000000000022'),
('00000000-0000-4c10-8a00-000000000011','00000000-0000-4c10-8a00-000000000024','hospital_admin_onboarding','APPROVE','00000000-0000-4c10-8a00-000000000021'),
('00000000-0000-4c10-8a00-000000000012','00000000-0000-4c10-8a00-000000000024','hospital_admin_onboarding','APPROVE','00000000-0000-4c10-8a00-000000000023');
insert into public.prescriptions(hospital_id,id,patient_id,prescriber_id,medicine,instructions,quantity_prescribed,released) values
('00000000-0000-4c10-8a00-000000000011','00000000-0000-4c10-8a00-000000000041','00000000-0000-4c10-8a00-000000000031','00000000-0000-4c10-8a00-000000000022','Synthetic fixture','Synthetic only',1,false),
('00000000-0000-4c10-8a00-000000000011','00000000-0000-4c10-8a00-000000000042','00000000-0000-4c10-8a00-000000000031','00000000-0000-4c10-8a00-000000000022','Synthetic fixture','Synthetic only',1,false);
update public.staff_profiles set display_name='Changed profile name' where hospital_id='00000000-0000-4c10-8a00-000000000011';
do $f$begin
 if (select count(*) from public.prescription_signers where hospital_id='00000000-0000-4c10-8a00-000000000011' and display_name='Synthetic Original Prescriber' and source='at_creation')<>2 then raise exception 'Signer snapshot changed or missing';end if;
end;$f$;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c10-8a00-000000000022","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c10-8a00-000000000022"}',true);
do $f$begin
 if (select count(*) from public.prescriptions where hospital_id='00000000-0000-4c10-8a00-000000000011')<>2 then raise exception 'Doctor fixture not visible; check test auth configuration';end if;
 if (select count(*) from public.prescription_signers where hospital_id='00000000-0000-4c10-8a00-000000000011')<>2 then raise exception 'Signer missing for doctor';end if;
 begin
 update public.prescription_signers set display_name='Forged identity' where hospital_id='00000000-0000-4c10-8a00-000000000011';raise exception 'Signer tampering permitted';
 exception when insufficient_privilege then null;end;
end;$f$;
-- Release only a single synthetic draft. The sibling draft must remain private.
select public.kpm_send_prescription_to_pharmacy('00000000-0000-4c10-8a00-000000000011','00000000-0000-4c10-8a00-000000000042');
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c10-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c10-8a00-000000000021"}',true);
do $f$begin
 if (select count(*) from public.prescription_signers where hospital_id='00000000-0000-4c10-8a00-000000000011')<>1 then raise exception 'Admin should see released signer only';end if;
 if exists(select 1 from public.prescription_signers where prescription_id='00000000-0000-4c10-8a00-000000000041') then raise exception 'Draft identity leaked';end if;
end;$f$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c10-8a00-000000000023","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c10-8a00-000000000023"}',true);
do $f$begin
 if exists(select 1 from public.prescription_signers where hospital_id='00000000-0000-4c10-8a00-000000000011') then raise exception 'Cross-hospital signer leaked';end if;
end;$f$;
rollback;
