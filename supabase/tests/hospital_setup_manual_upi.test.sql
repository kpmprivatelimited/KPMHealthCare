begin;
create extension if not exists pgtap with schema extensions;
select plan(16);
insert into auth.users(id,email) values
 ('71000000-0000-0000-0000-000000000001','setup-admin-a@example.invalid'),
 ('71000000-0000-0000-0000-000000000002','setup-admin-b@example.invalid'),
 ('71000000-0000-0000-0000-000000000003','setup-doctor@example.invalid'),
 ('71000000-0000-0000-0000-000000000004','setup-accountant@example.invalid'),
 ('71000000-0000-0000-0000-000000000005','setup-patient@example.invalid'),
 ('71000000-0000-0000-0000-000000000006','setup-platform@example.invalid');
insert into public.platform_admins(user_id) values ('71000000-0000-0000-0000-000000000006');
insert into public.hospitals(id,code,name) values ('72000000-0000-0000-0000-000000000001','SETUP-A','Demo Setup A'),('72000000-0000-0000-0000-000000000002','SETUP-B','Demo Setup B');
insert into public.memberships values
 ('72000000-0000-0000-0000-000000000001','71000000-0000-0000-0000-000000000001','hospital_admin',true),
 ('72000000-0000-0000-0000-000000000002','71000000-0000-0000-0000-000000000002','hospital_admin',true),
 ('72000000-0000-0000-0000-000000000001','71000000-0000-0000-0000-000000000003','doctor',true),
 ('72000000-0000-0000-0000-000000000001','71000000-0000-0000-0000-000000000004','accountant',true),
 ('72000000-0000-0000-0000-000000000001','71000000-0000-0000-0000-000000000005','patient',true);
insert into public.patients(hospital_id,id,mrn,full_name) values ('72000000-0000-0000-0000-000000000001','73000000-0000-0000-0000-000000000001','SETUP-1','Demo Setup Patient');
insert into public.patient_accounts(hospital_id,patient_id,user_id) values ('72000000-0000-0000-0000-000000000001','73000000-0000-0000-0000-000000000001','71000000-0000-0000-0000-000000000005');
set local role authenticated;
set local request.jwt.claim.sub='71000000-0000-0000-0000-000000000006';
select lives_ok($$insert into public.hospitals(name,code) values ('Demo Setup New','DEMO-SETUP-NEW')$$,'Platform administrator creates demo hospital');
set local request.jwt.claim.sub='71000000-0000-0000-0000-000000000001';
select throws_ok($$insert into public.hospitals(name,code) values ('Demo Unauthorized','DEMO-UNAUTH')$$,'42501',null,'Hospital admin cannot create unrelated tenant');
select lives_ok($$insert into public.departments(hospital_id,name) values ('72000000-0000-0000-0000-000000000001','Demo Cardiology')$$,'Admin adds department');
select lives_ok($$insert into public.hospital_branches(hospital_id,name,code) values ('72000000-0000-0000-0000-000000000001','Demo Branch','DEMO-BRANCH')$$,'Admin adds branch');
select lives_ok($$insert into public.doctor_availability(hospital_id,branch_id,doctor_id,weekday,starts_at,ends_at,fee_minor) values ('72000000-0000-0000-0000-000000000001',(select id from public.hospital_branches where code='DEMO-BRANCH'),'71000000-0000-0000-0000-000000000003',1,'09:00','12:00',50000)$$,'Admin adds availability');
select lives_ok($$insert into public.demo_upi_settings values ('72000000-0000-0000-0000-000000000001','demo-test@invalid')$$,'Admin saves non-payable label');
select throws_ok($$update public.demo_upi_settings set display_handle='real@bank' where hospital_id='72000000-0000-0000-0000-000000000001'$$,'23514',null,'Real UPI identifier rejected');
set local request.jwt.claim.sub='71000000-0000-0000-0000-000000000002';
select is((select count(*) from public.hospital_branches where hospital_id='72000000-0000-0000-0000-000000000001'),0::bigint,'Hospital B cannot see A branches');
set local request.jwt.claim.sub='71000000-0000-0000-0000-000000000004';
select lives_ok($$select public.create_demo_invoice('72000000-0000-0000-0000-000000000001','73000000-0000-0000-0000-000000000001','Demo service',10000)$$,'Accountant creates invoice');
set local request.jwt.claim.sub='71000000-0000-0000-0000-000000000005';
select lives_ok($$insert into public.demo_upi_claims(hospital_id,invoice_id,amount_minor,reference) values ('72000000-0000-0000-0000-000000000001',(select id from public.invoices where patient_id='73000000-0000-0000-0000-000000000001'),6000,'DEMO-REF-ONE')$$,'Linked patient submits reference');
select throws_ok($$select public.review_demo_upi('72000000-0000-0000-0000-000000000001',(select id from public.demo_upi_claims where reference='DEMO-REF-ONE'),true)$$,'42501',null,'Patient cannot approve own claim');
set local request.jwt.claim.sub='71000000-0000-0000-0000-000000000002';
select is((select count(*) from public.demo_upi_claims where hospital_id='72000000-0000-0000-0000-000000000001'),0::bigint,'Hospital B cannot see A claim');
set local request.jwt.claim.sub='71000000-0000-0000-0000-000000000004';
select lives_ok($$select public.review_demo_upi('72000000-0000-0000-0000-000000000001',(select id from public.demo_upi_claims where reference='DEMO-REF-ONE'),true)$$,'Accountant approves demo claim');
select throws_ok($$select public.review_demo_upi('72000000-0000-0000-0000-000000000001',(select id from public.demo_upi_claims where reference='DEMO-REF-ONE'),true)$$,'P0001','Pending reference unavailable','Double approval rejected');
select is((select sum(amount_minor)::bigint from public.payments where hospital_id='72000000-0000-0000-0000-000000000001'),6000::bigint,'Exactly one simulated payment recorded');
select is((select status from public.demo_upi_claims where reference='DEMO-REF-ONE'),'approved_demo','Claim explicitly marked demo approved');
reset role;
select * from finish();
rollback;
