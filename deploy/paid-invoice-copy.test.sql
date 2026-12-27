-- Synthetic isolated test; run with the migration in one BEGIN/ROLLBACK.
insert into auth.users(id,email,email_confirmed_at,encrypted_password) values
('00000000-0000-4c45-8a00-000000009101','invoice-copy-admin@example.invalid',now(),'!'),
('00000000-0000-4c45-8a00-000000009102','invoice-copy-other@example.invalid',now(),'!'),
('00000000-0000-4c45-8a00-000000009103','invoice-copy-pharm@example.invalid',now(),'!'),
('00000000-0000-4c45-8a00-000000009104','invoice-copy-doctor@example.invalid',now(),'!'),
('00000000-0000-4c45-8a00-000000009105','invoice-copy-accountant@example.invalid',now(),'!'),
('00000000-0000-4c45-8a00-000000009106','invoice-copy-disabled-module@example.invalid',now(),'!'),
('00000000-0000-4c45-8a00-000000009107','invoice-copy-unassigned@example.invalid',now(),'!');
insert into auth.sessions(id,user_id) select id,id from auth.users where id in(
'00000000-0000-4c45-8a00-000000009101','00000000-0000-4c45-8a00-000000009102','00000000-0000-4c45-8a00-000000009103','00000000-0000-4c45-8a00-000000009104','00000000-0000-4c45-8a00-000000009105','00000000-0000-4c45-8a00-000000009106','00000000-0000-4c45-8a00-000000009107');
insert into public.hospitals(id,name,code,active) values
 ('00000000-0000-4c45-8a00-000000009100','Synthetic invoice hospital A','SYN-INVOICE-A',true),
 ('00000000-0000-4c45-8a00-000000009200','Synthetic invoice hospital B','SYN-INVOICE-B',true);
insert into kpm_private.clinical_release_approvals(hospital_id,approved_by,security_reviewed,privacy_reviewed,recovery_tested,clinical_accepted,billing_reconciled)
values ('00000000-0000-4c45-8a00-000000009100','00000000-0000-4c45-8a00-000000009101',true,true,true,true,true),
 ('00000000-0000-4c45-8a00-000000009200','00000000-0000-4c45-8a00-000000009102',true,true,true,true,true);
insert into public.memberships(hospital_id,user_id,role,active) values
 ('00000000-0000-4c45-8a00-000000009100','00000000-0000-4c45-8a00-000000009101','hospital_admin',true),
 ('00000000-0000-4c45-8a00-000000009200','00000000-0000-4c45-8a00-000000009102','hospital_admin',true),
 ('00000000-0000-4c45-8a00-000000009100','00000000-0000-4c45-8a00-000000009103','pharmacist',true),
 ('00000000-0000-4c45-8a00-000000009100','00000000-0000-4c45-8a00-000000009104','doctor',true),
 ('00000000-0000-4c45-8a00-000000009100','00000000-0000-4c45-8a00-000000009105','accountant',true),
 ('00000000-0000-4c45-8a00-000000009100','00000000-0000-4c45-8a00-000000009106','pharmacist',true),
 ('00000000-0000-4c45-8a00-000000009100','00000000-0000-4c45-8a00-000000009107','pharmacist',true);
insert into public.custom_staff_roles(hospital_id,user_id,modules,created_by) values
 ('00000000-0000-4c45-8a00-000000009100','00000000-0000-4c45-8a00-000000009106',array['billing'],'00000000-0000-4c45-8a00-000000009101');
insert into public.patients(hospital_id,id,mrn,full_name,phone) values
 ('00000000-0000-4c45-8a00-000000009100','00000000-0000-4c45-8a00-000000009111','SYN-MRN','Synthetic Patient','0000000000');
insert into public.care_assignments(hospital_id,patient_id,user_id) values
 ('00000000-0000-4c45-8a00-000000009100','00000000-0000-4c45-8a00-000000009111','00000000-0000-4c45-8a00-000000009103'),
 ('00000000-0000-4c45-8a00-000000009100','00000000-0000-4c45-8a00-000000009111','00000000-0000-4c45-8a00-000000009106');
insert into public.prescriptions(hospital_id,id,patient_id,prescriber_id,medicine,instructions,quantity_prescribed,released) values
 ('00000000-0000-4c45-8a00-000000009100','00000000-0000-4c45-8a00-000000009121','00000000-0000-4c45-8a00-000000009111','00000000-0000-4c45-8a00-000000009104','Synthetic Tablets','Synthetic instructions',3,true);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c45-8a00-000000009101","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c45-8a00-000000009101"}',true);
do $t$declare h uuid:='00000000-0000-4c45-8a00-000000009100';begin
 if has_function_privilege('anon','public.kpm_paid_invoice_copy(uuid,uuid,text)','EXECUTE') then raise exception 'Anonymous invoice copy exposed';end if;
 perform public.kpm_pharmacy_inventory(h,'receive',jsonb_build_object('request_id',gen_random_uuid(),'rows',jsonb_build_array(jsonb_build_object('medicine','Synthetic Tablets','category','Medicine — tablet','unit','tablet','batch_no','SYN-BATCH','expiry_date',current_date+365,'quantity',10,'cost_minor',100,'sale_minor',200,'reorder_level',2))));
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c45-8a00-000000009103","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c45-8a00-000000009103"}',true);
do $t$declare h uuid:='00000000-0000-4c45-8a00-000000009100';rx uuid:='00000000-0000-4c45-8a00-000000009121';b uuid;lines jsonb;k uuid:=gen_random_uuid();i uuid;r jsonb;begin
 select id into b from public.pharmacy_batches where hospital_id=h and batch_no='SYN-BATCH';
 lines:=jsonb_build_array(jsonb_build_object('prescription_id',rx,'batch_id',b,'quantity',3));
 i:=public.kpm_pharmacy_bill(h,k,lines);perform set_config('kpm.test.invoice_copy_id',i::text,true);
 if public.kpm_pharmacy_bill(h,k,lines)<>i then raise exception 'Duplicate invoice handoff';end if;
 if (select quantity from public.pharmacy_batches where hospital_id=h and id=b)<>7 then raise exception 'Duplicate stock debit';end if;
 begin perform public.kpm_paid_invoice_copy(h,i,'pharmacy');raise exception 'Unpaid copy incorrectly available';exception when raise_exception then if sqlerrm='Unpaid copy incorrectly available' then raise;end if;end;
 perform public.kpm_pharmacy_payment(h,i,200,'cash',null);
 r:=public.kpm_paid_invoice_copy(h,i,'pharmacy');
 if r->>'invoice_id'<>i::text or r->>'paid_minor'<>'200' or r->>'balance_minor'<>'400' or r->>'total_minor'<>'600'
 or r->'items'->0->>'quantity'<>'3' or r->'items'->0->>'line_minor'<>'600' or jsonb_array_length(r->'payments')<>1
 or r?'phone' or r?'qr' or r->'payments'->0?'provider_reference' then raise exception 'Invoice receipt snapshot mismatch: %',r;end if;
 perform public.kpm_pharmacy_payment(h,i,400,'upi','SYN-COPY-12345');
 r:=public.kpm_paid_invoice_copy(h,i,'pharmacy');
 if r->>'paid_minor'<>'600' or r->>'balance_minor'<>'0' or jsonb_array_length(r->'payments')<>2 then raise exception 'Final receipt snapshot mismatch';end if;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c45-8a00-000000009105","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c45-8a00-000000009105"}',true);
do $t$declare h uuid:='00000000-0000-4c45-8a00-000000009100'; i uuid:=current_setting('kpm.test.invoice_copy_id')::uuid;begin
 if public.kpm_paid_invoice_copy(h,i,'all')->>'paid_minor'<>'600' then raise exception 'Billing counter copy unavailable';end if;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c45-8a00-000000009102","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c45-8a00-000000009102"}',true);
do $t$begin begin perform public.kpm_paid_invoice_copy('00000000-0000-4c45-8a00-000000009100',current_setting('kpm.test.invoice_copy_id')::uuid,'all');raise exception 'Cross tenant copy accepted';exception when insufficient_privilege then null;end;end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c45-8a00-000000009106","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c45-8a00-000000009106"}',true);
do $t$begin begin perform public.kpm_paid_invoice_copy('00000000-0000-4c45-8a00-000000009100',current_setting('kpm.test.invoice_copy_id')::uuid,'all');raise exception 'Custom module bypass';exception when insufficient_privilege then null;end;end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c45-8a00-000000009107","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c45-8a00-000000009107"}',true);
do $t$begin
 -- An explicitly routed pharmacy invoice may be handled by the authorized pharmacy team.
 if public.kpm_paid_invoice_copy('00000000-0000-4c45-8a00-000000009100',current_setting('kpm.test.invoice_copy_id')::uuid,'pharmacy')->>'paid_minor'<>'600' then raise exception 'Routed pharmacy invoice copy unavailable';end if;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c45-8a00-000000009104","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c45-8a00-000000009104"}',true);
do $t$begin begin perform public.kpm_paid_invoice_copy('00000000-0000-4c45-8a00-000000009100',current_setting('kpm.test.invoice_copy_id')::uuid,'all');raise exception 'Doctor copy accepted';exception when insufficient_privilege then null;end;end;$t$;
reset role;
select 'Paid invoice copy passed: exact atomic handoff, duplicate-safe stock, partial/full confirmed receipts, billing/pharmacy role and tenant isolation, no phone/reference/QR' as result;
