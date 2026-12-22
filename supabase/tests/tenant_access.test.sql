begin;
create extension if not exists pgtap with schema extensions;
select plan(10);
insert into auth.users(id,email) values
 ('10000000-0000-0000-0000-000000000001','alpha@example.invalid'),
 ('10000000-0000-0000-0000-000000000002','beta@example.invalid'),
 ('10000000-0000-0000-0000-000000000003','patient@example.invalid'),
 ('10000000-0000-0000-0000-000000000004','doctor@example.invalid');
insert into public.hospitals(id,code,name) values
 ('20000000-0000-0000-0000-000000000001','ALPHA','Alpha Demo'),
 ('20000000-0000-0000-0000-000000000002','BETA','Beta Demo');
insert into public.memberships values
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','receptionist',true),
 ('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','receptionist',true),
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003','patient',true),
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000004','doctor',true);
insert into public.patients(hospital_id,id,mrn,full_name) values
 ('20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','A-1','Demo Alpha'),
 ('20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000002','A-2','Demo Other'),
 ('20000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000003','B-1','Demo Beta');
insert into public.patient_accounts values
 ('20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003');
insert into public.care_assignments values
 ('20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000004',true);
set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-0000-0000-000000000001';
select is((select count(*) from public.patients),2::bigint,'Alpha staff see Alpha only');
select is((select count(*) from public.hospitals),1::bigint,'No cross-hospital directory leakage');
select throws_ok($$insert into public.patients(hospital_id,mrn,full_name) values ('20000000-0000-0000-0000-000000000002','X','Denied')$$,'42501',null,'Cross-tenant registration blocked');
select throws_ok($$insert into public.memberships(hospital_id,user_id,role) values ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','hospital_admin')$$,'42501',null,'Self promotion blocked');
select throws_ok($$insert into public.payments(hospital_id,invoice_id,amount_minor,method,status) values ('20000000-0000-0000-0000-000000000001',gen_random_uuid(),100,'upi','confirmed')$$,'42501',null,'Client cannot confirm payment');
set local request.jwt.claim.sub = '10000000-0000-0000-0000-000000000003';
select is((select count(*) from public.patients),1::bigint,'Patient sees own record only');
select throws_ok($$insert into public.patients(hospital_id,mrn,full_name) values ('20000000-0000-0000-0000-000000000001','X','Denied')$$,'42501',null,'Patient cannot register');
set local request.jwt.claim.sub = '10000000-0000-0000-0000-000000000004';
select is((select count(*) from public.patients),1::bigint,'Doctor sees assigned patients only');
select throws_ok($$insert into public.encounters(hospital_id,patient_id,clinician_id,clinical_note) values ('20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000004','Denied')$$,'42501',null,'Unassigned encounter denied');
reset role;
set local role anon;
select throws_ok($$select * from public.patients$$,'42501',null,'Anonymous access denied');
reset role;
select * from finish();
rollback;
