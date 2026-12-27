-- Synthetic rollback test only. Never attach a real QR, actual prescription, payment or patient to this test.
insert into auth.users(id,email,email_confirmed_at,encrypted_password) values
('00000000-0000-4c00-8a00-000000000021','refine-admin@example.invalid',now(),'!'),
('00000000-0000-4c00-8a00-000000000022','refine-doctor@example.invalid',now(),'!'),
('00000000-0000-4c00-8a00-000000000023','refine-lab@example.invalid',now(),'!'),
('00000000-0000-4c00-8a00-000000000024','refine-pharmacy@example.invalid',now(),'!'),
('00000000-0000-4c00-8a00-000000000025','refine-accountant@example.invalid',now(),'!'),
('00000000-0000-4c00-8a00-000000000026','refine-other-admin@example.invalid',now(),'!'),
('00000000-0000-4c00-8a00-000000000027','refine-patient@example.invalid',now(),'!'),
('00000000-0000-4c00-8a00-000000000028','refine-super@example.invalid',now(),'!');
insert into auth.sessions(id,user_id) select id,id from auth.users where email like 'refine-%@example.invalid';
insert into public.platform_admins(user_id) values('00000000-0000-4c00-8a00-000000000028');
insert into public.hospitals(id,name,code,active) values
('00000000-0000-4c00-8a00-000000000011','Refinement Test A','REFINE-TEST-A',true),
('00000000-0000-4c00-8a00-000000000012','Refinement Test B','REFINE-TEST-B',true);
insert into kpm_private.clinical_release_approvals(hospital_id,approved_by,security_reviewed,privacy_reviewed,recovery_tested,clinical_accepted,billing_reconciled) values
('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000028',true,true,true,true,true),
('00000000-0000-4c00-8a00-000000000012','00000000-0000-4c00-8a00-000000000028',true,true,true,true,true);
insert into public.memberships(hospital_id,user_id,role,active) values
('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000021','hospital_admin',true),
('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000022','doctor',true),
('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000023','lab_technician',true),
('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000024','pharmacist',true),
('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000025','accountant',true),
('00000000-0000-4c00-8a00-000000000012','00000000-0000-4c00-8a00-000000000026','hospital_admin',true),
('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000027','patient',true);
insert into public.patients(hospital_id,id,mrn,full_name,email) values
('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000013','REF-A','Synthetic Patient A','a@example.invalid'),
('00000000-0000-4c00-8a00-000000000012','00000000-0000-4c00-8a00-000000000014','REF-B','Synthetic Patient B','b@example.invalid');
insert into public.patient_accounts(hospital_id,patient_id,user_id) values('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000013','00000000-0000-4c00-8a00-000000000027');
insert into public.care_assignments(hospital_id,patient_id,user_id) values
('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000013','00000000-0000-4c00-8a00-000000000022'),
('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000013','00000000-0000-4c00-8a00-000000000023'),
('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000013','00000000-0000-4c00-8a00-000000000024');
insert into public.staff_profiles(hospital_id,user_id,role,display_name) values('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000022','doctor','Synthetic verified doctor');
insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000021','staff_onboarding_doctor','APPROVE','00000000-0000-4c00-8a00-000000000022');


set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000021"}',true);
do $$begin begin perform public.kpm_promote_verified_doctor('00000000-0000-4c00-8a00-000000000011',null,'list','{}');raise exception 'regular admin can promote';exception when insufficient_privilege then null;end;end$$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000028","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000028"}',true);
do $$declare h uuid:='00000000-0000-4c00-8a00-000000000011';target uuid:='00000000-0000-4c00-8a00-000000000022';begin
 if not exists(select 1 from jsonb_array_elements(public.kpm_promote_verified_doctor(h,null,'list','{}')) x where x->>'id'=target::text) then raise exception 'verified doctor missing';end if;
 begin perform public.kpm_promote_verified_doctor(h,target,'grant','{"confirmed":false,"verification_reference":"Synthetic approval for test"}');raise exception 'unconfirmed grant accepted';exception when insufficient_privilege then null;end;
 perform public.kpm_promote_verified_doctor(h,target,'grant','{"confirmed":true,"verified_existing_record":true,"remark":"Synthetic test optional remark"}');
end$$;
reset role;
do $$declare h uuid:='00000000-0000-4c00-8a00-000000000011';target uuid:='00000000-0000-4c00-8a00-000000000022';begin
 if (select count(*) from public.memberships where hospital_id=h and user_id=target and active and role in ('doctor','hospital_admin'))<>2 then raise exception 'combined membership missing';end if;
 if not exists(select 1 from public.memberships where hospital_id=h and user_id='00000000-0000-4c00-8a00-000000000021' and active and role='hospital_admin') then raise exception 'existing admin changed';end if;
 if not exists(select 1 from public.doctor_admin_grants where hospital_id=h and user_id=target and enabled and not all_patients) then raise exception 'independent grant missing';end if;
 if not exists(select 1 from kpm_private.doctor_admin_promotion_reviews where hospital_id=h and target_user_id=target and approved_by='00000000-0000-4c00-8a00-000000000028' and remark='Synthetic test optional remark') then raise exception 'review not persisted';end if;
 if not exists(select 1 from public.audit_events where hospital_id=h and actor_id='00000000-0000-4c00-8a00-000000000028' and entity='verified_doctor_admin_promotion' and record_id=target::text) then raise exception 'Super Admin audit missing';end if;
end$$;
select 'PASS: verified Super Admin only, explicit approval, existing doctor retains role, existing admin unchanged, assigned-patient clinical scope, audited promotion' as result;
