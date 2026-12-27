-- Synthetic identity and hospital isolation checks. Run in a single rollback transaction.
insert into auth.users(id,email,email_confirmed_at,encrypted_password) values
('00000000-0000-4c00-8a00-000000000041','patient-hub-test-a@example.invalid',now(),'!'),
('00000000-0000-4c00-8a00-000000000042','patient-hub-test-b@example.invalid',now(),'!'),
('00000000-0000-4c00-8a00-000000000043','patient-hub-admin-a@example.invalid',now(),'!'),
('00000000-0000-4c00-8a00-000000000044','patient-hub-admin-b@example.invalid',now(),'!'),
('00000000-0000-4c00-8a00-000000000045','patient-hub-doctor-a@example.invalid',now(),'!'),
('00000000-0000-4c00-8a00-000000000046','patient-hub-super@example.invalid',now(),'!');
insert into auth.sessions(id,user_id) select id,id from auth.users where id::text in ('00000000-0000-4c00-8a00-000000000041','00000000-0000-4c00-8a00-000000000042','00000000-0000-4c00-8a00-000000000043','00000000-0000-4c00-8a00-000000000044','00000000-0000-4c00-8a00-000000000045','00000000-0000-4c00-8a00-000000000046');
insert into public.platform_admins(user_id) values('00000000-0000-4c00-8a00-000000000046');
insert into public.hospitals(id,name,code,active) values
('00000000-0000-4c00-8a00-000000000031','Portal Test A','PORTAL-TEST-A',true),
('00000000-0000-4c00-8a00-000000000032','Portal Test B','PORTAL-TEST-B',true),
('00000000-0000-4c00-8a00-000000000033','Portal Test Held','PORTAL-TEST-HOLD',false);
insert into kpm_private.clinical_release_approvals(hospital_id,approved_by,security_reviewed,privacy_reviewed,recovery_tested,clinical_accepted,billing_reconciled) values
('00000000-0000-4c00-8a00-000000000031','00000000-0000-4c00-8a00-000000000046',true,true,true,true,true),
('00000000-0000-4c00-8a00-000000000032','00000000-0000-4c00-8a00-000000000046',true,true,true,true,true);
insert into public.memberships(hospital_id,user_id,role,active) values
('00000000-0000-4c00-8a00-000000000031','00000000-0000-4c00-8a00-000000000043','hospital_admin',true),
('00000000-0000-4c00-8a00-000000000032','00000000-0000-4c00-8a00-000000000044','hospital_admin',true),
('00000000-0000-4c00-8a00-000000000031','00000000-0000-4c00-8a00-000000000045','doctor',true);
insert into public.patients(hospital_id,id,mrn,full_name) values
('00000000-0000-4c00-8a00-000000000031','00000000-0000-4c00-8a00-000000000051','FIX-A','Synthetic Patient A'),
('00000000-0000-4c00-8a00-000000000032','00000000-0000-4c00-8a00-000000000052','FIX-B','Synthetic Patient A at B'),
('00000000-0000-4c00-8a00-000000000031','00000000-0000-4c00-8a00-000000000053','FIX-OTHER','Synthetic Other Patient');
insert into public.care_assignments(hospital_id,patient_id,user_id) values('00000000-0000-4c00-8a00-000000000031','00000000-0000-4c00-8a00-000000000051','00000000-0000-4c00-8a00-000000000045');
insert into public.staff_profiles(hospital_id,user_id,role,display_name) values('00000000-0000-4c00-8a00-000000000031','00000000-0000-4c00-8a00-000000000045','doctor','Synthetic doctor');
insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values('00000000-0000-4c00-8a00-000000000031','00000000-0000-4c00-8a00-000000000043','staff_onboarding_doctor','APPROVE','00000000-0000-4c00-8a00-000000000045');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000041","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000041"}',true);
do $t$declare a uuid:='00000000-0000-4c00-8a00-000000000031';b uuid:='00000000-0000-4c00-8a00-000000000032';held uuid:='00000000-0000-4c00-8a00-000000000033';d jsonb;begin
 d:=public.kpm_patient_portal(null,'directory','{}');
 if not exists(select 1 from jsonb_array_elements(d) x where x->>'id'=a::text) or exists(select 1 from jsonb_array_elements(d) x where x->>'id'=held::text) then raise exception 'directory visibility wrong';end if;
 if exists(select 1 from public.patients where hospital_id in(a,b)) then raise exception 'unlinked patient data leaked';end if;
 perform public.kpm_patient_portal(a,'request_link','{"name":"Synthetic Patient","phone":"0000000000"}');
 perform public.kpm_patient_portal(b,'request_link','{"name":"Synthetic Patient","phone":"0000000000"}');
 perform public.kpm_patient_portal(a,'request_booking',jsonb_build_object('preferred_at',now()+interval '2 days'));
 if public.kpm_patient_portal(a,'status','{}')->>'linked'<>'false' then raise exception 'self link exposed data';end if;
 begin perform public.kpm_patient_portal_hospital(a,'list','{}');raise exception 'patient admin access';exception when insufficient_privilege then null;end;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000042","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000042"}',true);
do $t$declare a uuid:='00000000-0000-4c00-8a00-000000000031';begin
 if jsonb_array_length(public.kpm_patient_portal(a,'status','{}')->'bookings')<>0 then raise exception 'another patient booking leaked';end if;
 if public.kpm_patient_portal(a,'status','{}')->'connection'<>'null'::jsonb then raise exception 'another connection leaked';end if;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000043","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000043"}',true);
do $t$declare a uuid:='00000000-0000-4c00-8a00-000000000031';b uuid:='00000000-0000-4c00-8a00-000000000032';d jsonb;request uuid;begin
 begin perform public.kpm_patient_portal_hospital(b,'list','{}');raise exception 'other hospital admin access';exception when insufficient_privilege then null;end;
 d:=public.kpm_patient_portal_hospital(a,'list','{}');
 if jsonb_array_length(d->'connections')<>1 or jsonb_array_length(d->'bookings')<>1 then raise exception 'request not visible';end if;
 request:=(d->'bookings'->0->>'id')::uuid;
 begin perform public.kpm_patient_portal_hospital(a,'link','{"user_id":"00000000-0000-4c00-8a00-000000000041","patient_id":"00000000-0000-4c00-8a00-000000000052","verified":true,"note":"Synthetic verification"}');raise exception 'cross hospital patient linked';exception when insufficient_privilege then null;end;
 begin perform public.kpm_patient_portal_hospital(a,'schedule',jsonb_build_object('id',request,'doctor_id','00000000-0000-4c00-8a00-000000000045','scheduled_at',now()+interval '2 days','note','Synthetic decision'));raise exception 'unlinked booking scheduled';exception when raise_exception then if sqlerrm='unlinked booking scheduled' then raise;end if;end;
 perform public.kpm_patient_portal_hospital(a,'link','{"user_id":"00000000-0000-4c00-8a00-000000000041","patient_id":"00000000-0000-4c00-8a00-000000000051","verified":true,"note":"Synthetic verification"}');
 d:=public.kpm_patient_portal_hospital(a,'list','{}');
 if jsonb_array_length(d->'bookings'->0->'eligible_doctors')<>1 or d->'bookings'->0->'eligible_doctors'->0->>'id'<>'00000000-0000-4c00-8a00-000000000045' then raise exception 'Assigned doctor availability incorrect';end if;
 perform public.kpm_patient_portal_hospital(a,'schedule',jsonb_build_object('id',request,'doctor_id','00000000-0000-4c00-8a00-000000000045','scheduled_at',now()+interval '2 days','note','Synthetic confirmed slot'));
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000041","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000041"}',true);
do $t$declare a uuid:='00000000-0000-4c00-8a00-000000000031';b uuid:='00000000-0000-4c00-8a00-000000000032';begin
 if (select count(*) from public.patients where hospital_id in(a,b))<>1 or exists(select 1 from public.patients where hospital_id=b) then raise exception 'cross hospital or other patient records visible';end if;
 if (public.kpm_patient_portal(a,'status','{}')->'bookings'->0->>'status')<>'scheduled' or jsonb_array_length(public.kpm_patient_portal(b,'status','{}')->'bookings')<>0 then raise exception 'booking status or tenant wrong';end if;
 if (select count(*) from public.appointments where hospital_id in(a,b))<>1 then raise exception 'patient appointment not visible';end if;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000044","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000044"}',true);
select public.kpm_patient_portal_hospital('00000000-0000-4c00-8a00-000000000032','link','{"user_id":"00000000-0000-4c00-8a00-000000000041","patient_id":"00000000-0000-4c00-8a00-000000000052","verified":true,"note":"Synthetic second hospital verification"}');
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000041","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000041"}',true);
do $t$declare a uuid:='00000000-0000-4c00-8a00-000000000031';b uuid:='00000000-0000-4c00-8a00-000000000032';begin
 if (select count(*) from public.patients where hospital_id in(a,b))<>2 then raise exception 'multi-hospital own data not visible';end if;
 if (select count(*) from public.patients where hospital_id=a)<>1 or (select count(*) from public.patients where hospital_id=b)<>1 then raise exception 'other patient record exposed';end if;
 if public.kpm_patient_portal(b,'status','{}')->>'linked'<>'true' or jsonb_array_length(public.kpm_patient_portal(b,'status','{}')->'bookings')<>0 then raise exception 'switch to hospital B not isolated';end if;
end;$t$;
reset role;
do $t$begin
 if has_function_privilege('anon','public.kpm_patient_portal(uuid,text,jsonb)','execute') or has_function_privilege('anon','public.kpm_patient_portal_hospital(uuid,text,jsonb)','execute') then raise exception 'anonymous RPC exposed';end if;
end;$t$;
select 'Patient signup linkage, booking, multi-hospital isolation and role tests passed' as result;
