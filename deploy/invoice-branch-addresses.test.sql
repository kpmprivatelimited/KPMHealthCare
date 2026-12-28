-- Rollback-only synthetic address issuance fixtures. Run on a migrated test DB.
begin;
-- Synthetic rollback test only. Never attach a real QR, actual prescription, payment or patient to this test.
insert into auth.users(id,email,email_confirmed_at,encrypted_password) values
('00000000-0000-4c99-8a00-000000000021','addr-test-admin@example.invalid',now(),'!'),
('00000000-0000-4c99-8a00-000000000022','addr-test-doctor@example.invalid',now(),'!'),
('00000000-0000-4c99-8a00-000000000023','addr-test-lab@example.invalid',now(),'!'),
('00000000-0000-4c99-8a00-000000000024','addr-test-pharmacy@example.invalid',now(),'!'),
('00000000-0000-4c99-8a00-000000000025','addr-test-accountant@example.invalid',now(),'!'),
('00000000-0000-4c99-8a00-000000000026','addr-test-other-admin@example.invalid',now(),'!'),
('00000000-0000-4c99-8a00-000000000027','addr-test-patient@example.invalid',now(),'!'),
('00000000-0000-4c99-8a00-000000000028','addr-test-super@example.invalid',now(),'!');
insert into auth.sessions(id,user_id) select id,id from auth.users where email like 'addr-test-%@example.invalid';
insert into public.platform_admins(user_id) values('00000000-0000-4c99-8a00-000000000028');
insert into public.hospitals(id,name,code,active) values
('00000000-0000-4c99-8a00-000000000011','Invoice Address Test A','ADDR-TEST-A',true),
('00000000-0000-4c99-8a00-000000000012','Invoice Address Test B','ADDR-TEST-B',true);
insert into kpm_private.clinical_release_approvals(hospital_id,approved_by,security_reviewed,privacy_reviewed,recovery_tested,clinical_accepted,billing_reconciled) values
('00000000-0000-4c99-8a00-000000000011','00000000-0000-4c99-8a00-000000000028',true,true,true,true,true),
('00000000-0000-4c99-8a00-000000000012','00000000-0000-4c99-8a00-000000000028',true,true,true,true,true);
insert into public.memberships(hospital_id,user_id,role,active) values
('00000000-0000-4c99-8a00-000000000011','00000000-0000-4c99-8a00-000000000021','hospital_admin',true),
('00000000-0000-4c99-8a00-000000000011','00000000-0000-4c99-8a00-000000000022','doctor',true),
('00000000-0000-4c99-8a00-000000000011','00000000-0000-4c99-8a00-000000000023','lab_technician',true),
('00000000-0000-4c99-8a00-000000000011','00000000-0000-4c99-8a00-000000000024','pharmacist',true),
('00000000-0000-4c99-8a00-000000000011','00000000-0000-4c99-8a00-000000000025','accountant',true),
('00000000-0000-4c99-8a00-000000000012','00000000-0000-4c99-8a00-000000000026','hospital_admin',true),
('00000000-0000-4c99-8a00-000000000011','00000000-0000-4c99-8a00-000000000027','patient',true);
insert into public.patients(hospital_id,id,mrn,full_name,email) values
('00000000-0000-4c99-8a00-000000000011','00000000-0000-4c99-8a00-000000000013','REF-A','Synthetic Patient A','a@example.invalid'),
('00000000-0000-4c99-8a00-000000000012','00000000-0000-4c99-8a00-000000000014','REF-B','Synthetic Patient B','b@example.invalid');
insert into public.patient_accounts(hospital_id,patient_id,user_id) values('00000000-0000-4c99-8a00-000000000011','00000000-0000-4c99-8a00-000000000013','00000000-0000-4c99-8a00-000000000027');
insert into public.care_assignments(hospital_id,patient_id,user_id) values
('00000000-0000-4c99-8a00-000000000011','00000000-0000-4c99-8a00-000000000013','00000000-0000-4c99-8a00-000000000022'),
('00000000-0000-4c99-8a00-000000000011','00000000-0000-4c99-8a00-000000000013','00000000-0000-4c99-8a00-000000000023'),
('00000000-0000-4c99-8a00-000000000011','00000000-0000-4c99-8a00-000000000013','00000000-0000-4c99-8a00-000000000024');
insert into public.staff_profiles(hospital_id,user_id,role,display_name) values('00000000-0000-4c99-8a00-000000000011','00000000-0000-4c99-8a00-000000000022','doctor','Synthetic verified doctor');
insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values('00000000-0000-4c99-8a00-000000000011','00000000-0000-4c99-8a00-000000000021','staff_onboarding_doctor','APPROVE','00000000-0000-4c99-8a00-000000000022');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c99-8a00-000000000025","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c99-8a00-000000000025"}',true);
do $t$ declare i uuid;begin
 i:=public.kpm_issue_service_invoice('00000000-0000-4c99-8a00-000000000011','00000000-0000-4c99-8a00-000000000013','Address absent',1000,'other');
 perform set_config('kpm.test.old_invoice',i::text,true);
 if exists(select 1 from public.invoices x where x.hospital_id='00000000-0000-4c99-8a00-000000000011' and x.id=i and (x.invoice_branch_id is not null or x.invoice_address is not null)) then raise exception 'Address was invented';end if;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c99-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c99-8a00-000000000021"}',true);
do $t$ declare b jsonb;begin
 perform public.kpm_invoice_addresses('00000000-0000-4c99-8a00-000000000011','save_main','{"address":"Synthetic common address","expected_revision":0}');
 b:=public.kpm_invoice_addresses('00000000-0000-4c99-8a00-000000000011','create','{"name":"Branch 1","address":"Synthetic branch original"}');
 perform set_config('kpm.test.branch',b->>'id',true);perform set_config('kpm.test.branch_rev',b->>'revision',true);
 begin perform public.kpm_invoice_addresses('00000000-0000-4c99-8a00-000000000012','list','{}');raise exception 'cross-hospital address access accepted';exception when insufficient_privilege then null;end;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c99-8a00-000000000026","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c99-8a00-000000000026"}',true);
do $t$ declare b jsonb;begin
 b:=public.kpm_invoice_addresses('00000000-0000-4c99-8a00-000000000012','create','{"name":"Other branch","address":"Other synthetic address"}');
 perform set_config('kpm.test.other_branch',b->>'id',true);
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c99-8a00-000000000025","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c99-8a00-000000000025"}',true);
do $t$ declare h uuid:='00000000-0000-4c99-8a00-000000000011';p uuid:='00000000-0000-4c99-8a00-000000000013';i uuid;b uuid:=current_setting('kpm.test.branch')::uuid; rev integer:=current_setting('kpm.test.branch_rev')::integer; result jsonb;begin
 result:=public.kpm_invoice_addresses(h,'options','{}');if jsonb_array_length(result->'addresses')<>2 then raise exception 'accountant address options missing';end if;
 begin perform public.kpm_invoice_addresses(h,'create','{"name":"Unauthorized","address":"Unauthorized"}');raise exception 'accountant edit accepted';exception when insufficient_privilege then null;end;
 begin perform public.kpm_issue_service_invoice_branch(h,p,'wrong tenant',1000,'other',current_setting('kpm.test.other_branch')::uuid,1);raise exception 'cross tenant branch accepted';exception when raise_exception then if sqlerrm<>'Invoice address changed or unavailable. Refresh and choose the branch again' then raise;end if;end;
 begin perform public.kpm_issue_service_invoice_branch(h,p,'stale revision',1000,'other',b,rev+1);raise exception 'stale branch accepted';exception when raise_exception then if sqlerrm<>'Invoice address changed or unavailable. Refresh and choose the branch again' then raise;end if;end;
 i:=public.kpm_issue_service_invoice_branch(h,p,'Selected branch',1000,'other',b,rev);perform set_config('kpm.test.selected_invoice',i::text,true);
 perform public.kpm_confirm_payment(h,i,1000,'cash',null);result:=public.kpm_paid_invoice_copy(h,i,'all');if result->>'invoice_address'<>'Synthetic branch original' then raise exception 'paid-copy snapshot missing';end if;
 i:=public.kpm_issue_service_invoice(h,p,'Default main',1000,'general');perform set_config('kpm.test.main_invoice',i::text,true);
end;$t$;
reset role;
-- Synthetic historical clinical records using the same pre-existing fixture conventions.
insert into public.encounters(hospital_id,id,patient_id,occurred_at,clinician_id,clinical_note,chief_complaint,assessment) values('00000000-0000-4c99-8a00-000000000011','00000000-0000-4c99-8a00-000000000051','00000000-0000-4c99-8a00-000000000013',now(),'00000000-0000-4c99-8a00-000000000022','Synthetic consultation','Synthetic concern','Synthetic assessment');
insert into public.prescriptions(hospital_id,id,patient_id,prescriber_id,medicine,instructions,quantity_prescribed) values('00000000-0000-4c99-8a00-000000000011','00000000-0000-4c99-8a00-000000000053','00000000-0000-4c99-8a00-000000000013','00000000-0000-4c99-8a00-000000000022','Synthetic medicine','Synthetic instructions',2);
update public.prescriptions set released=true where hospital_id='00000000-0000-4c99-8a00-000000000011' and id='00000000-0000-4c99-8a00-000000000053';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c99-8a00-000000000025","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c99-8a00-000000000025"}',true);
do $t$ declare r jsonb;begin
 r:=public.kpm_clinical_charges_branch('00000000-0000-4c99-8a00-000000000011',jsonb_build_object('source_type','consultation','source_id','00000000-0000-4c99-8a00-000000000051','amount_minor',1000),current_setting('kpm.test.branch')::uuid,current_setting('kpm.test.branch_rev')::integer);
 perform set_config('kpm.test.consult_invoice',r->>'invoice_id',true);
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c99-8a00-000000000024","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c99-8a00-000000000024"}',true);
do $t$ declare h uuid:='00000000-0000-4c99-8a00-000000000011';b uuid;i uuid;key uuid:=gen_random_uuid();lines jsonb;begin
 if jsonb_array_length(public.kpm_invoice_addresses(h,'options','{}')->'addresses')<>2 then raise exception 'pharmacist address options missing';end if;
 begin perform public.kpm_invoice_addresses(h,'save_main','{"address":"Unauthorized","expected_revision":1}');raise exception 'pharmacist address edit accepted';exception when insufficient_privilege then null;end;
 perform public.kpm_pharmacy_inventory(h,'receive',jsonb_build_object('request_id',gen_random_uuid(),'rows',jsonb_build_array(jsonb_build_object('medicine','Synthetic medicine','category','Medicine — tablet','unit','tablet','batch_no','SYN-ADDRESS','expiry_date',current_date+100,'quantity',10,'cost_minor',1000,'sale_minor',2000,'reorder_level',5))));
 select id into b from public.pharmacy_batches where hospital_id=h and batch_no='SYN-ADDRESS';lines:=jsonb_build_array(jsonb_build_object('prescription_id','00000000-0000-4c99-8a00-000000000053','batch_id',b,'quantity',2));
 i:=public.kpm_pharmacy_bill_branch(h,key,lines,current_setting('kpm.test.branch')::uuid,current_setting('kpm.test.branch_rev')::integer);perform set_config('kpm.test.pharm_invoice',i::text,true);
 if public.kpm_pharmacy_bill_branch(h,key,lines,current_setting('kpm.test.branch')::uuid,current_setting('kpm.test.branch_rev')::integer)<>i then raise exception 'Pharmacy replay changed issued invoice';end if;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c99-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c99-8a00-000000000021"}',true);
do $t$ declare h uuid:='00000000-0000-4c99-8a00-000000000011';b uuid:=current_setting('kpm.test.branch')::uuid;rev integer:=current_setting('kpm.test.branch_rev')::integer;begin
 perform public.kpm_invoice_addresses(h,'edit',jsonb_build_object('id',b,'expected_revision',rev,'name','Renamed branch','address','Changed address'));
 perform public.kpm_invoice_addresses(h,'archive',jsonb_build_object('id',b,'expected_revision',rev+1));
end;$t$;
reset role;
do $t$ declare h uuid:='00000000-0000-4c99-8a00-000000000011';i uuid;begin
 if exists(select 1 from public.invoices x where x.hospital_id=h and x.id=current_setting('kpm.test.old_invoice')::uuid and (x.invoice_address is not null or x.invoice_branch_name is not null)) then raise exception 'Old invoice address backfilled';end if;
 if not exists(select 1 from public.invoices x where x.hospital_id=h and x.id=current_setting('kpm.test.main_invoice')::uuid and x.invoice_address='Synthetic common address' and x.invoice_branch_name='Main branch') then raise exception 'Default main snapshot missing';end if;
 foreach i in array array[current_setting('kpm.test.selected_invoice')::uuid,current_setting('kpm.test.consult_invoice')::uuid,current_setting('kpm.test.pharm_invoice')::uuid] loop
  if not exists(select 1 from public.invoices x where x.hospital_id=h and x.id=i and x.invoice_address='Synthetic branch original' and x.invoice_branch_name='Branch 1') then raise exception 'Snapshot changed or missing';end if;
 end loop;
 begin update public.invoices set invoice_address='Tampered' where hospital_id=h and id=current_setting('kpm.test.selected_invoice')::uuid;raise exception 'Mutable invoice accepted';exception when raise_exception then if sqlerrm<>'Issued invoice address is immutable' then raise;end if;end;
end;$t$;
rollback;
