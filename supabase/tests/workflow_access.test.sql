begin;
create extension if not exists pgtap with schema extensions;
select plan(12);
insert into auth.users(id,email) values
 ('51000000-0000-0000-0000-000000000001','workflow-admin@example.invalid'),
 ('51000000-0000-0000-0000-000000000002','workflow-doctor@example.invalid'),
 ('51000000-0000-0000-0000-000000000003','workflow-accountant@example.invalid'),
 ('51000000-0000-0000-0000-000000000004','workflow-other@example.invalid');
insert into public.hospitals(id,code,name) values ('52000000-0000-0000-0000-000000000001','FLOW-A','Demo Workflow A'),('52000000-0000-0000-0000-000000000002','FLOW-B','Demo Workflow B');
insert into public.memberships values
 ('52000000-0000-0000-0000-000000000001','51000000-0000-0000-0000-000000000001','hospital_admin',true),
 ('52000000-0000-0000-0000-000000000001','51000000-0000-0000-0000-000000000002','doctor',true),
 ('52000000-0000-0000-0000-000000000001','51000000-0000-0000-0000-000000000003','accountant',true),
 ('52000000-0000-0000-0000-000000000002','51000000-0000-0000-0000-000000000004','hospital_admin',true);
insert into public.patients(hospital_id,id,mrn,full_name) values
 ('52000000-0000-0000-0000-000000000001','53000000-0000-0000-0000-000000000001','FLOW-1','Demo Workflow Patient A'),
 ('52000000-0000-0000-0000-000000000002','53000000-0000-0000-0000-000000000002','FLOW-2','Demo Workflow Patient B');
insert into public.care_assignments(hospital_id,patient_id,user_id) values ('52000000-0000-0000-0000-000000000001','53000000-0000-0000-0000-000000000001','51000000-0000-0000-0000-000000000002');
set local role authenticated;
set local request.jwt.claim.sub='51000000-0000-0000-0000-000000000001';
select lives_ok($$insert into public.appointments(hospital_id,id,patient_id,doctor_id,scheduled_at,reason) values ('52000000-0000-0000-0000-000000000001','54000000-0000-0000-0000-000000000001','53000000-0000-0000-0000-000000000001','51000000-0000-0000-0000-000000000002',now(),'Demo visit')$$,'Admin schedules assigned doctor');
select throws_ok($$insert into public.appointments(hospital_id,patient_id,doctor_id,scheduled_at) values ('52000000-0000-0000-0000-000000000001','53000000-0000-0000-0000-000000000002','51000000-0000-0000-0000-000000000002',now())$$,'42501',null,'Cross hospital appointment rejected');
select throws_ok($$select public.create_demo_invoice('52000000-0000-0000-0000-000000000001','53000000-0000-0000-0000-000000000001','Demo service',10000)$$,'42501',null,'Admin without accountant role cannot invoice');
set local request.jwt.claim.sub='51000000-0000-0000-0000-000000000002';
select lives_ok($$update public.appointments set status='completed' where id='54000000-0000-0000-0000-000000000001'$$,'Assigned doctor completes visit');
select is((select status from public.appointments where id='54000000-0000-0000-0000-000000000001'),'completed','Appointment completed');
select lives_ok($$insert into public.followups(hospital_id,patient_id,due_at,instructions) values ('52000000-0000-0000-0000-000000000001','53000000-0000-0000-0000-000000000001',now(),'Demo follow-up')$$,'Doctor creates follow-up');
select lives_ok($$insert into public.prescriptions(hospital_id,id,patient_id,prescriber_id,medicine,instructions,starts_on,ends_on) values ('52000000-0000-0000-0000-000000000001','54000000-0000-0000-0000-000000000002','53000000-0000-0000-0000-000000000001','51000000-0000-0000-0000-000000000002','Demo medicine','Demo only',current_date,current_date)$$,'Doctor creates draft');
select lives_ok($$update public.prescriptions set released=true where id='54000000-0000-0000-0000-000000000002'$$,'Doctor releases own draft');
set local request.jwt.claim.sub='51000000-0000-0000-0000-000000000003';
select lives_ok($$select public.create_demo_invoice('52000000-0000-0000-0000-000000000001','53000000-0000-0000-0000-000000000001','Demo service',10000)$$,'Accountant issues demo invoice');
select lives_ok($$select public.record_demo_payment('52000000-0000-0000-0000-000000000001',(select id from public.invoices where patient_id='53000000-0000-0000-0000-000000000001'),6000,'upi')$$,'Accountant records demo payment');
select throws_ok($$select public.record_demo_payment('52000000-0000-0000-0000-000000000001',(select id from public.invoices where patient_id='53000000-0000-0000-0000-000000000001'),5000,'upi')$$,'P0001','Invalid demo payment or amount exceeds balance','Overpayment rejected');
set local request.jwt.claim.sub='51000000-0000-0000-0000-000000000004';
select is((select count(*) from public.appointments where hospital_id='52000000-0000-0000-0000-000000000001'),0::bigint,'Other hospital cannot read appointments');
reset role;
select * from finish();
rollback;
