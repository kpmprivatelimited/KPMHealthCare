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

insert into auth.users(id,email,email_confirmed_at,encrypted_password) values('00000000-0000-4c00-8a00-000000000029','slot-alternate@example.invalid',now(),'!');
insert into auth.sessions(id,user_id) values('00000000-0000-4c00-8a00-000000000029','00000000-0000-4c00-8a00-000000000029');
insert into public.memberships(hospital_id,user_id,role,active) values('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000029','doctor',true);
insert into public.staff_profiles(hospital_id,user_id,role,display_name,consultation_hours) values('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000029','doctor','Synthetic alternate','Mon, Tue, Wed, Thu, Fri, Sat, Sun · 09:00–19:00');
insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000021','staff_onboarding_doctor','APPROVE','00000000-0000-4c00-8a00-000000000029');
update public.staff_profiles set consultation_hours='Mon, Tue, Wed, Thu, Fri, Sat, Sun · 09:00–19:00' where hospital_id='00000000-0000-4c00-8a00-000000000011' and user_id='00000000-0000-4c00-8a00-000000000022';
insert into public.patients(hospital_id,id,mrn,full_name) values('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000015','SYN-SLOT-B','Synthetic second patient');
insert into public.care_assignments(hospital_id,patient_id,user_id) values('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000015','00000000-0000-4c00-8a00-000000000022');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000021"}',true);
do $$declare h uuid:='00000000-0000-4c00-8a00-000000000011';d uuid:='00000000-0000-4c00-8a00-000000000022';alt uuid:='00000000-0000-4c00-8a00-000000000029';p uuid:='00000000-0000-4c00-8a00-000000000013';p2 uuid:='00000000-0000-4c00-8a00-000000000015';day date:=(now() at time zone 'Asia/Kolkata')::date+1;t timestamptz:=(day+time '09:00') at time zone 'Asia/Kolkata';a uuid;e uuid;slots jsonb;begin
 if jsonb_array_length(public.kpm_appointment_availability(h,'slots',jsonb_build_object('doctor_id',d,'day',day-2)))<>0 then raise exception 'Past dates exposed';end if;
 a:=public.kpm_book_routed_appointment(h,'existing',jsonb_build_object('patient_id',p,'doctor_id',d,'scheduled_at',t));
 slots:=public.kpm_appointment_availability(h,'slots',jsonb_build_object('doctor_id',d,'day',day));
 if jsonb_array_length(slots)<>19 or exists(select 1 from jsonb_array_elements_text(slots) z where z::timestamptz=t) then raise exception 'Booked routine slot exposed';end if;
 begin perform public.kpm_book_routed_appointment(h,'existing',jsonb_build_object('patient_id',p2,'doctor_id',d,'scheduled_at',t));raise exception 'duplicate accepted';exception when raise_exception then if sqlerrm='duplicate accepted' then raise;end if;end;
 begin perform public.kpm_book_routed_appointment(h,'existing',jsonb_build_object('patient_id',p2,'doctor_id',d,'scheduled_at',t-interval '2 days'));raise exception 'past accepted';exception when raise_exception then if sqlerrm='past accepted' then raise;end if;end;
 if not exists(select 1 from jsonb_array_elements(public.kpm_appointment_availability(h,'emergency_slots',jsonb_build_object('doctor_id',d,'day',day))) z where (z->>'at')::timestamptz=t and z->>'booked'='true') then raise exception 'admin booked emergency slot unavailable';end if;
 e:=public.kpm_book_emergency_appointment(h,jsonb_build_object('patient_id',p2,'doctor_id',d,'scheduled_at',t,'emergency_reason','Synthetic scheduling exception'));
 if e is null then raise exception 'Emergency override not booked';end if;
 begin perform public.kpm_book_emergency_appointment(h,jsonb_build_object('patient_id',p2,'doctor_id',d,'scheduled_at',t,'emergency_reason','Duplicate synthetic emergency'));raise exception 'same patient duplicate accepted';exception when raise_exception then if sqlerrm='same patient duplicate accepted' then raise;end if;end;
 perform public.kpm_correct_clinical_record(h,'appointments',a,'amend',jsonb_build_object('doctor_id',alt,'scheduled_at',t+interval '30 minutes','reason','Synthetic doctor leave','assign_doctor',true));
 if not exists(select 1 from public.appointments where id=a and hospital_id=h and doctor_id=alt and scheduled_at=t+interval '30 minutes') then raise exception 'Reschedule failed';end if;
 if not exists(select 1 from public.care_assignments where hospital_id=h and patient_id=p and user_id=alt and active) then raise exception 'Reschedule assignment failed';end if;
 perform set_config('kpm.test.emergency',e::text,true);perform set_config('kpm.test.rescheduled',a::text,true);begin perform public.kpm_complete_consultation_visit(h,a);raise exception 'premature completion accepted';exception when raise_exception then if sqlerrm='premature completion accepted' then raise;end if;end;
end$$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000027","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000027"}',true);
do $$declare h uuid:='00000000-0000-4c00-8a00-000000000011';d uuid:='00000000-0000-4c00-8a00-000000000022';day date:=(now() at time zone 'Asia/Kolkata')::date+1;t timestamptz:=(day+time '09:00') at time zone 'Asia/Kolkata';begin
 begin perform public.kpm_appointment_availability(h,'emergency_slots',jsonb_build_object('doctor_id',d,'day',day));raise exception 'patient emergency visibility';exception when insufficient_privilege then null;end;
 begin perform public.kpm_book_emergency_appointment(h,'{}');raise exception 'patient override accepted';exception when insufficient_privilege then null;end;
 if exists(select 1 from jsonb_array_elements_text(public.kpm_appointment_availability(h,'slots',jsonb_build_object('doctor_id',d,'day',day))) z where z::timestamptz=t) then raise exception 'Patient sees booked slot';end if;
 perform public.kpm_patient_portal(h,'request_booking',jsonb_build_object('doctor_id',d,'preferred_at',t+interval '30 minutes'));
end$$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000029","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000029"}',true);
do $$declare h uuid:='00000000-0000-4c00-8a00-000000000011';p uuid:='00000000-0000-4c00-8a00-000000000013';a uuid:=current_setting('kpm.test.rescheduled')::uuid;begin
 perform public.kpm_consultation_workflow(h,'record',jsonb_build_object('appointment_id',a,'patient_id',p,'occurred_at',now(),'clinical_note','Synthetic QA only, no medical advice'));
 if not public.kpm_complete_consultation_visit(h,a) then raise exception 'Recorded visit completion failed';end if;
 if not exists(select 1 from public.appointments where hospital_id=h and id=a and status='completed') then raise exception 'Visit not completed';end if;
end$$;
reset role;
do $$begin if not exists(select 1 from kpm_private.appointment_emergency_overrides where appointment_id=current_setting('kpm.test.emergency')::uuid and reason='Synthetic scheduling exception') then raise exception 'Emergency reason not audited';end if;end$$;
select 'PASS: future 30-minute availability, booked slot exclusion, past/duplicate denial, admin emergency audit, patient role denial, preferred doctor request, alternate doctor reschedule, consultation-only completion' as result;
