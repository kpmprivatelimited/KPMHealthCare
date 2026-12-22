begin;
create extension if not exists pgtap with schema extensions;
select plan(10);
insert into auth.users(id,email) values
 ('61000000-0000-0000-0000-000000000001','integrations-admin-a@example.invalid'),
 ('61000000-0000-0000-0000-000000000002','integrations-admin-b@example.invalid'),
 ('61000000-0000-0000-0000-000000000003','integrations-doctor@example.invalid');
insert into public.hospitals(id,code,name) values ('62000000-0000-0000-0000-000000000001','INT-A','Demo Integration A'),('62000000-0000-0000-0000-000000000002','INT-B','Demo Integration B');
insert into public.memberships values
 ('62000000-0000-0000-0000-000000000001','61000000-0000-0000-0000-000000000001','hospital_admin',true),
 ('62000000-0000-0000-0000-000000000002','61000000-0000-0000-0000-000000000002','hospital_admin',true),
 ('62000000-0000-0000-0000-000000000001','61000000-0000-0000-0000-000000000003','doctor',true);
set local role authenticated;
set local request.jwt.claim.sub='61000000-0000-0000-0000-000000000001';
select lives_ok($$insert into public.hospital_integration_settings values ('62000000-0000-0000-0000-000000000001','payment','youpi_demo')$$,'Admin saves demo payment provider');
select lives_ok($$update public.hospital_integration_settings set provider='manual_demo' where hospital_id='62000000-0000-0000-0000-000000000001' and channel='payment'$$,'Admin changes own provider');
select throws_ok($$insert into public.hospital_integration_settings values ('62000000-0000-0000-0000-000000000001','sms','live_paid_gateway')$$,'23514',null,'Only approved demo providers allowed');
select throws_ok($$insert into public.integration_demo_events(hospital_id,channel,provider) values ('62000000-0000-0000-0000-000000000001','payment','youpi_demo')$$,'42501',null,'Event must use saved demo provider');
select lives_ok($$insert into public.integration_demo_events(hospital_id,channel,provider) values ('62000000-0000-0000-0000-000000000001','payment','manual_demo')$$,'Authorized simulation recorded');
select is((select outcome from public.integration_demo_events where hospital_id='62000000-0000-0000-0000-000000000001'),'simulated_only','No live delivery outcome');
select throws_ok($$update public.integration_demo_events set outcome='delivered' where hospital_id='62000000-0000-0000-0000-000000000001'$$,'42501',null,'Event cannot be changed into confirmed delivery');
set local request.jwt.claim.sub='61000000-0000-0000-0000-000000000002';
select is((select count(*) from public.hospital_integration_settings where hospital_id='62000000-0000-0000-0000-000000000001'),0::bigint,'Hospital B cannot read A integration settings');
select is((select count(*) from public.integration_demo_events where hospital_id='62000000-0000-0000-0000-000000000001'),0::bigint,'Hospital B cannot read A test log');
set local request.jwt.claim.sub='61000000-0000-0000-0000-000000000003';
select throws_ok($$insert into public.hospital_integration_settings values ('62000000-0000-0000-0000-000000000001','sms','android_sms_demo')$$,'42501',null,'Doctor cannot change integration settings');
reset role;
select * from finish();
rollback;
