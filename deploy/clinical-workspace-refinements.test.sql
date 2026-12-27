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
do $t$ declare h uuid:='00000000-0000-4c00-8a00-000000000011';other uuid:='00000000-0000-4c00-8a00-000000000012';p uuid:='00000000-0000-4c00-8a00-000000000013';path text:=h::text||'/00000000-0000-4c00-8a00-000000000099.png';begin
 perform public.kpm_update_patient_contact(h,p,'0000000000','test-updated@example.invalid');
 if (select email from public.patients where hospital_id=h and id=p)<>'test-updated@example.invalid' then raise exception 'email update failed';end if;
 begin perform public.kpm_update_patient_contact(other,'00000000-0000-4c00-8a00-000000000014','0000000000','wrong@example.invalid');raise exception 'cross hospital update accepted';exception when insufficient_privilege then null;end;
 perform public.kpm_book_appointment_contact(h,p,'00000000-0000-4c00-8a00-000000000022',now()+interval '1 day','Synthetic visit','0000000001','booking@example.invalid');
 if (select email from public.patients where hospital_id=h and id=p)<>'booking@example.invalid' then raise exception 'booking contact failed';end if;
 perform public.kpm_lab_catalog(h,'add','{"category":"Test category","test_name":"Custom catalog assay"}');
 if not (public.kpm_pharmacy_inventory(h,'summary','{}')->>'can_manage')::boolean then raise exception 'admin stock management unavailable';end if;
 insert into storage.objects(bucket_id,name,owner_id) values('kpm-hospital-upi-qr',path,auth.uid()::text);
 perform public.kpm_hospital_upi(h,'save',jsonb_build_object('upi_id','synthetic@invalid','payee_name','Synthetic Test Payee','qr_path',path,'verified',true));
 if (public.kpm_hospital_upi(h,'get','{}')->>'dynamic_enabled')::boolean then raise exception 'legacy QR improperly marked dynamic';end if;
 begin perform public.kpm_hospital_upi(h,'save_dynamic','{"upi_id":"synthetic@invalid","payee_name":"Synthetic Test Payee","verified":false}');raise exception 'unverified UPI accepted';exception when raise_exception then if sqlerrm='unverified UPI accepted' then raise;end if;end;
 perform public.kpm_hospital_upi(h,'save_dynamic','{"upi_id":"synthetic@invalid","payee_name":"Synthetic Test Payee","verified":true}');
 if not (public.kpm_hospital_upi(h,'get','{}')->>'dynamic_enabled')::boolean or public.kpm_hospital_upi(h,'get','{}')->>'qr_path' is not null then raise exception 'dynamic UPI requires image';end if;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000022","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000022"}',true);
do $t$ declare h uuid:='00000000-0000-4c00-8a00-000000000011';p uuid:='00000000-0000-4c00-8a00-000000000013';enc uuid:='00000000-0000-4c00-8a00-000000000051';report uuid:='00000000-0000-4c00-8a00-000000000052';rx uuid:='00000000-0000-4c00-8a00-000000000053';lab uuid;begin
 insert into public.encounters(hospital_id,id,patient_id,occurred_at,clinician_id,clinical_note,chief_complaint,assessment) values(h,enc,p,now(),auth.uid(),'Synthetic visit','Synthetic concern','Synthetic assessment');
 insert into public.reports(hospital_id,id,patient_id,title,object_path,uploaded_by,report_category,encounter_id) values(h,report,p,'Synthetic visit PDF',h::text||'/'||p::text||'/'||report::text||'.pdf',auth.uid(),'consultation',enc);
 insert into public.lab_orders(hospital_id,patient_id,ordered_by,test_name,test_category) values(h,p,auth.uid(),'Synthetic custom assay','Test category') returning id into lab;perform set_config('kpm.test.lab_id',lab::text,true);
 insert into public.prescriptions(hospital_id,id,patient_id,prescriber_id,medicine,instructions,quantity_prescribed) values(h,rx,p,auth.uid(),'Synthetic medicine','Synthetic test instruction',4);
 perform public.kpm_edit_prescription_draft(h,rx,'Synthetic medicine','Synthetic changed instruction',null,null,5);
 if (select quantity_prescribed from public.prescriptions where hospital_id=h and id=rx)<>5 then raise exception 'doctor draft edit failed';end if;
 begin perform public.kpm_update_patient_contact(h,p,'0000000001','doctor@example.invalid');raise exception 'doctor contact write accepted';exception when insufficient_privilege then null;end;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000023","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000023"}',true);
do $t$ declare h uuid:='00000000-0000-4c00-8a00-000000000011';p uuid:='00000000-0000-4c00-8a00-000000000013';lab uuid:=current_setting('kpm.test.lab_id')::uuid;report uuid:='00000000-0000-4c00-8a00-000000000055';path text:=h::text||'/'||p::text||'/'||report::text||'.pdf';begin
 if jsonb_array_length(public.kpm_lab_catalog(h,'list','{}'))<>1 then raise exception 'local catalog invisible';end if;
 begin perform public.kpm_lab_catalog(h,'add','{"category":"Unauthorized","test_name":"Unauthorized"}');raise exception 'lab technician catalog write accepted';exception when insufficient_privilege then null;end;
 if exists(select 1 from public.reports where hospital_id=h and report_category='consultation') then raise exception 'consultation report leaked to lab';end if;
 perform public.kpm_lab_result_details(h,lab,'SYNTHETIC-SPECIMEN','Synthetic result','Other one-time assay','Test category','Synthetic specimen','unit','lab-defined range','Synthetic remarks');
 if (select test_name from public.lab_orders where hospital_id=h and id=lab)<>'Synthetic custom assay' then raise exception 'original order overwritten';end if;
 insert into public.reports(hospital_id,id,patient_id,title,object_path,uploaded_by,report_category,lab_order_id) values(h,report,p,'Synthetic lab PDF',path,auth.uid(),'laboratory',lab);
 insert into storage.objects(bucket_id,name,owner_id) values('kpm-medical-reports',path,auth.uid()::text);
 begin update public.reports set released=true where hospital_id=h and id=report; if found then raise exception 'unverified lab report released';end if;exception when insufficient_privilege then null;end;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000022","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000022"}',true);
select public.kpm_lab_transition('00000000-0000-4c00-8a00-000000000011',current_setting('kpm.test.lab_id')::uuid,'verify',null,null);
update public.prescriptions set released=true where hospital_id='00000000-0000-4c00-8a00-000000000011' and id='00000000-0000-4c00-8a00-000000000053';
insert into public.prescriptions(hospital_id,id,patient_id,prescriber_id,medicine,instructions,quantity_prescribed) values('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000054','00000000-0000-4c00-8a00-000000000013',auth.uid(),'Synthetic admin medicine','Synthetic test',3);
update public.prescriptions set released=true where hospital_id='00000000-0000-4c00-8a00-000000000011' and id='00000000-0000-4c00-8a00-000000000054';
do $t$begin begin perform public.kpm_edit_prescription_draft('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000053','Synthetic wrong','Synthetic wrong',null,null,1);raise exception 'released edit accepted';exception when insufficient_privilege then null;end;end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000023","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000023"}',true);
update public.reports set released=true where hospital_id='00000000-0000-4c00-8a00-000000000011' and id='00000000-0000-4c00-8a00-000000000055';
do $t$begin if not exists(select 1 from public.reports where hospital_id='00000000-0000-4c00-8a00-000000000011' and id='00000000-0000-4c00-8a00-000000000055' and released) then raise exception 'verified report release failed';end if;end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000024","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000024"}',true);
do $t$ declare h uuid:='00000000-0000-4c00-8a00-000000000011';p uuid:='00000000-0000-4c00-8a00-000000000013';rx uuid:='00000000-0000-4c00-8a00-000000000053';b uuid;i uuid;key uuid:='00000000-0000-4c00-8a00-000000000061';receipt uuid:='00000000-0000-4c00-8a00-000000000062';lines jsonb;summary jsonb;begin
 begin perform public.kpm_edit_prescription_draft(h,rx,'Synthetic wrong','Synthetic wrong',null,null,1);raise exception 'pharmacist edit accepted';exception when insufficient_privilege then null;end;
 perform public.kpm_pharmacy_inventory(h,'receive',jsonb_build_object('request_id',receipt,'rows',jsonb_build_array(jsonb_build_object('medicine','Synthetic medicine','category','Medicine — tablet','unit','tablet','batch_no','SYN-BATCH','expiry_date',current_date+100,'quantity',10,'cost_minor',1000,'sale_minor',2000,'reorder_level',5))));
 perform public.kpm_pharmacy_inventory(h,'receive',jsonb_build_object('request_id',receipt,'rows',jsonb_build_array(jsonb_build_object('medicine','Synthetic medicine','category','Medicine — tablet','unit','tablet','batch_no','SYN-BATCH','expiry_date',current_date+100,'quantity',10,'cost_minor',1000,'sale_minor',2000,'reorder_level',5))));
 select id into b from public.pharmacy_batches where hospital_id=h and batch_no='SYN-BATCH';
 if (select quantity from public.pharmacy_batches where hospital_id=h and id=b)<>10 then raise exception 'double stock receipt';end if;
 lines:=jsonb_build_array(jsonb_build_object('prescription_id',rx,'batch_id',b,'quantity',5));
 i:=public.kpm_pharmacy_bill(h,key,lines);
 if (public.kpm_hospital_upi(h,'quote',jsonb_build_object('invoice_id',i))->>'amount_minor')::bigint<>10000 then raise exception 'pharmacy QR amount wrong';end if;
 perform public.kpm_billing_counter(h,'state',jsonb_build_object('invoice_id',i,'state','hold','method','upi'));
 if not exists(select 1 from jsonb_array_elements(public.kpm_billing_counter(h,'list','{"search":"REF-A","scope":"pharmacy"}')) x where x->>'id'=i::text and x->>'collection_state'='hold' and (x->>'paid_minor')::bigint=0) then raise exception 'hold state incorrectly records receipt';end if;
 perform public.kpm_billing_counter(h,'state',jsonb_build_object('invoice_id',i,'state','pending','method','cash'));
 if public.kpm_pharmacy_bill(h,key,lines)<>i then raise exception 'retry did not return same invoice';end if;
 if (select quantity from public.pharmacy_batches where hospital_id=h and id=b)<>5 then raise exception 'stock not deducted once';end if;
 perform public.kpm_pharmacy_payment(h,i,4000,'cash',null);
 if (public.kpm_hospital_upi(h,'quote',jsonb_build_object('invoice_id',i))->>'amount_minor')::bigint<>6000 then raise exception 'remaining amount wrong';end if;
 perform public.kpm_pharmacy_payment(h,i,6000,'upi','SYNTHETIC123456');
 begin perform public.kpm_hospital_upi(h,'quote',jsonb_build_object('invoice_id',i));raise exception 'paid invoice still has QR';exception when raise_exception then if sqlerrm='paid invoice still has QR' then raise;end if;end;
 if (select quantity from public.pharmacy_batches where hospital_id=h and id=b)<>5 then raise exception 'payment deducted stock again';end if;
 summary:=public.kpm_pharmacy_inventory(h,'summary','{}');
 if (summary->'bills'->0->>'total')::numeric<>10000 or (summary->'bills'->0->>'paid')::numeric<>10000 then raise exception 'invoice amounts incorrect';end if;
 if jsonb_array_length(summary->'payment_history')<>2 then raise exception 'payment history missing';end if;
 if public.kpm_hospital_upi(h,'get','{}')->>'upi_id'<>'synthetic@invalid' then raise exception 'QR setting unavailable to pharmacy';end if;
 begin perform public.kpm_hospital_upi(h,'disable','{}');raise exception 'pharmacist QR change accepted';exception when insufficient_privilege then null;end;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000025","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000025"}',true);
do $t$ declare h uuid:='00000000-0000-4c00-8a00-000000000011';lab uuid:=current_setting('kpm.test.lab_id')::uuid;res jsonb;i uuid;begin
 res:=public.kpm_clinical_charges(h,'list','{}');
 if jsonb_array_length(res)<>2 then raise exception 'eligible consultation/lab charges missing or linked report double counted';end if;
 res:=public.kpm_clinical_charges(h,'issue',jsonb_build_object('source_type','laboratory','source_id',lab,'amount_minor',20000));i:=(res->>'invoice_id')::uuid;
 if (public.kpm_hospital_upi(h,'quote',jsonb_build_object('invoice_id',i))->>'amount_minor')::bigint<>20000 then raise exception 'lab QR amount wrong';end if;
 if not exists(select 1 from jsonb_array_elements(public.kpm_billing_counter(h,'list','{"search":"0000000001"}')) x where x->>'id'=i::text and x->>'service_category'='laboratory' and x->>'can_collect'='true') then raise exception 'billing counter phone search missing';end if;
 perform public.kpm_billing_counter(h,'state',jsonb_build_object('invoice_id',i,'state','hold','method','upi'));
 perform public.kpm_confirm_payment(h,i,20000,'upi','SYNTHETIC-LAB-123');
 if not exists(select 1 from jsonb_array_elements(public.kpm_billing_counter(h,'list','{"search":"REF-A"}')) x where x->>'id'=i::text and x->>'collection_state'='received' and (x->>'paid_minor')::bigint=20000) then raise exception 'verified lab receipt not reconciled';end if;
 begin perform public.kpm_clinical_charges(h,'issue',jsonb_build_object('source_type','laboratory','source_id',lab,'amount_minor',20000));raise exception 'double clinical invoice accepted';exception when raise_exception then if sqlerrm='double clinical invoice accepted' then raise;end if;end;
 res:=public.kpm_clinical_charges(h,'issue',jsonb_build_object('source_type','consultation','source_id','00000000-0000-4c00-8a00-000000000051','amount_minor',15000));i:=(res->>'invoice_id')::uuid;
 if (public.kpm_hospital_upi(h,'quote',jsonb_build_object('invoice_id',i))->>'amount_minor')::bigint<>15000 then raise exception 'consultation QR amount wrong';end if;
 perform set_config('kpm.test.consult_invoice',i::text,true);
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000024","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000024"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';i uuid:=current_setting('kpm.test.consult_invoice')::uuid;begin
 begin perform public.kpm_hospital_upi(h,'quote',jsonb_build_object('invoice_id',i));raise exception 'pharmacist saw consultation QR';exception when insufficient_privilege then null;end;
 if exists(select 1 from jsonb_array_elements(public.kpm_billing_counter(h,'list','{}')) x where x->>'id'=i::text) then raise exception 'pharmacist saw consultation invoice';end if;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000021"}',true);
do $t$ declare h uuid:='00000000-0000-4c00-8a00-000000000011';d jsonb;ph jsonb;lab jsonb;begin
 d:=public.kpm_hospital_dashboard_metrics(h);
 select x into ph from jsonb_array_elements(d->'service_totals') x where x->>'category'='pharmacy';
 select x into lab from jsonb_array_elements(d->'service_totals') x where x->>'category'='laboratory';
 if (ph->>'cash')::numeric<>4000 or (ph->>'upi')::numeric<>6000 or (lab->>'upi')::numeric<>20000 or (lab->>'cash')::numeric<>0 then raise exception 'service payment split wrong';end if;
 if (d->>'low_stock')::int<>1 or (d->>'cash_today')::numeric<>4000 or (d->>'upi_today')::numeric<>26000 then raise exception 'dashboard totals wrong';end if;
 if not (public.kpm_pharmacy_inventory(h,'summary','{}')->>'can_manage')::boolean then raise exception 'admin stock management unavailable';end if;
end;$t$;
do $t$ declare h uuid:='00000000-0000-4c00-8a00-000000000011';rx uuid:='00000000-0000-4c00-8a00-000000000054';b uuid;i uuid;k uuid:='00000000-0000-4c00-8a00-000000000063';summary jsonb;lines jsonb;begin
 perform public.kpm_pharmacy_inventory(h,'receive',jsonb_build_object('request_id','00000000-0000-4c00-8a00-000000000064','rows',jsonb_build_array(jsonb_build_object('medicine','Synthetic admin medicine','category','Medicine — tablet','unit','tablet','batch_no','SYN-ADMIN','expiry_date',current_date+100,'quantity',10,'cost_minor',1000,'sale_minor',2000,'reorder_level',5))));
 select id into b from public.pharmacy_batches where hospital_id=h and batch_no='SYN-ADMIN';
 perform public.kpm_pharmacy_inventory(h,'set_price',jsonb_build_object('id',b,'cost_minor',1100,'sale_minor',2200,'reorder_level',4));
 perform public.kpm_pharmacy_inventory(h,'adjust_quantity',jsonb_build_object('id',b,'request_id','00000000-0000-4c00-8a00-000000000065','expected_quantity',10,'new_quantity',9,'reason','Synthetic count correction'));
 perform public.kpm_pharmacy_inventory(h,'adjust_quantity',jsonb_build_object('id',b,'request_id','00000000-0000-4c00-8a00-000000000065','expected_quantity',10,'new_quantity',9,'reason','Synthetic count correction'));
 summary:=public.kpm_pharmacy_inventory(h,'summary','{}');
 if not exists(select 1 from jsonb_array_elements(summary->'eligible_prescriptions') x where x->>'id'=rx::text) then raise exception 'admin released pharmacy prescription unavailable';end if;
 if not exists(select 1 from public.prescriptions where hospital_id=h and id=rx and released) then raise exception 'admin released prescription read unavailable';end if;
 lines:=jsonb_build_array(jsonb_build_object('prescription_id',rx,'batch_id',b,'quantity',3));
 i:=public.kpm_pharmacy_bill(h,k,lines);
 if public.kpm_pharmacy_bill(h,k,lines)<>i then raise exception 'admin invoice retry failed';end if;
 perform public.kpm_pharmacy_payment(h,i,6600,'cash',null);
 if (select quantity from public.pharmacy_batches where hospital_id=h and id=b)<>6 then raise exception 'admin stock not deducted once';end if;
 summary:=public.kpm_pharmacy_inventory(h,'summary','{}');
 if not exists(select 1 from jsonb_array_elements(summary->'bills') x where x->>'id'=i::text and (x->>'paid')::bigint=6600) then raise exception 'admin verified receipt missing';end if;
 if exists(select 1 from jsonb_array_elements(summary->'eligible_prescriptions') x where x->>'id'=rx::text) then raise exception 'dispensed item still selectable';end if;
 begin perform public.kpm_edit_prescription_draft(h,rx,'Wrong','Wrong',null,null,1);raise exception 'admin prescription edit accepted';exception when insufficient_privilege then null;end;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000026","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000026"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';begin
 begin perform public.kpm_pharmacy_inventory(h,'summary','{}');raise exception 'cross tenant stock leak';exception when insufficient_privilege then null;end;
 begin perform public.kpm_pharmacy_inventory(h,'receive','{}');raise exception 'cross tenant stock mutation';exception when insufficient_privilege then null;end;
 begin perform public.kpm_pharmacy_bill(h,gen_random_uuid(),'[]');raise exception 'cross tenant bill mutation';exception when insufficient_privilege then null;end;
 begin perform public.kpm_pharmacy_payment(h,gen_random_uuid(),100,'cash',null);raise exception 'cross tenant payment mutation';exception when insufficient_privilege then null;end;
 begin perform public.kpm_hospital_dashboard_metrics(h);raise exception 'cross tenant payments leak';exception when insufficient_privilege then null;end;
 begin perform public.kpm_hospital_upi(h,'get','{}');raise exception 'cross tenant QR leak';exception when insufficient_privilege then null;end;
 begin perform public.kpm_hospital_upi(h,'quote',jsonb_build_object('invoice_id',gen_random_uuid()));raise exception 'cross tenant QR quote leak';exception when insufficient_privilege then null;end;
 begin perform public.kpm_billing_counter(h,'list','{}');raise exception 'cross tenant billing counter leak';exception when insufficient_privilege then null;end;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000027","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000027"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';begin
 if (select count(*) from public.reports where hospital_id=h)<>1 then raise exception 'draft/unauthorized consultation report leaked or released report missing';end if;
end;$t$;
reset role;
select 'Clinical refinements passed: contacts, reports, catalog roles, prescriptions, atomic stock/billing, QR and segmented dashboard' as result;
