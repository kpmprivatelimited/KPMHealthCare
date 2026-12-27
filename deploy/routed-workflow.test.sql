-- Combined synthetic workflow; run after clinical refinements fixtures, paid invoice and routing migrations.
-- Real patient and stock data are never used.
insert into auth.users(id,email,email_confirmed_at,encrypted_password) values
('00000000-0000-4c00-8a00-000000000071','route-team@example.invalid',now(),'!'),
('00000000-0000-4c00-8a00-000000000072','route-dual@example.invalid',now(),'!');
insert into auth.sessions(id,user_id) values('00000000-0000-4c00-8a00-000000000071','00000000-0000-4c00-8a00-000000000071'),('00000000-0000-4c00-8a00-000000000072','00000000-0000-4c00-8a00-000000000072');
insert into public.memberships(hospital_id,user_id,role,active) values
('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000071','pharmacist',true),
('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000072','pharmacist',true),
('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000072','doctor',true);

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000021"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';d uuid:='00000000-0000-4c00-8a00-000000000022';a uuid;p uuid;begin
 if not exists(select 1 from jsonb_array_elements(public.kpm_appointment_doctors(h)) x where x->>'user_id'=d::text) then raise exception 'Verified doctor not available in appointment dropdown';end if;
 a:=public.kpm_book_routed_appointment(h,'new',jsonb_build_object('mrn','SYN-ROUTED-NEW','full_name','Synthetic Routed Patient','doctor_id',d,'scheduled_at',now()+interval '22 hours','phone','0000000007','email','route-patient@example.invalid'));
 select patient_id into p from public.appointments where hospital_id=h and id=a;
 if p is null or not exists(select 1 from public.patients where hospital_id=h and id=p and mrn='SYN-ROUTED-NEW') then raise exception 'Atomic appointment registration failed';end if;
 if not exists(select 1 from jsonb_array_elements(public.kpm_consultation_worklist(h,a)) x where x->>'id'=a::text and x->>'doctor_id'=d::text and x->>'can_record'='false') then raise exception 'Admin routing view missing or can impersonate clinician';end if;
 perform set_config('kpm.test.route_patient',p::text,true);perform set_config('kpm.test.route_appt',a::text,true);
 begin perform public.kpm_book_routed_appointment(h,'new',jsonb_build_object('mrn','syn-routed-new','full_name','Synthetic Duplicate','doctor_id',d,'scheduled_at',now()+interval '23 hours'));raise exception 'Duplicate MRN accepted';exception when raise_exception then if sqlerrm='Duplicate MRN accepted' then raise;end if;end;
 begin perform public.kpm_consultation_workflow(h,'record',jsonb_build_object('appointment_id',a,'patient_id',p,'occurred_at',now(),'clinical_note','Not authorized'));raise exception 'Non-doctor admin wrote consultation';exception when insufficient_privilege then null;end;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000022","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000022"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';a uuid:=current_setting('kpm.test.route_appt')::uuid;p uuid:=current_setting('kpm.test.route_patient')::uuid;r jsonb;enc uuid;ids uuid[];begin
 if not exists(select 1 from jsonb_array_elements(public.kpm_consultation_worklist(h,a)) x where x->>'id'=a::text and x->>'can_record'='true') then raise exception 'Assigned doctor not routed';end if;
 r:=public.kpm_consultation_workflow(h,'record',jsonb_build_object('appointment_id',a,'patient_id',p,'occurred_at',now(),'clinical_note','Synthetic clinician note','drafts',jsonb_build_array(jsonb_build_object('medicine','Synthetic route item','instructions','Synthetic actual instructions','quantity',1),jsonb_build_object('medicine','Synthetic route item','instructions','Synthetic actual instructions','quantity',2))));
 enc:=(r->>'encounter_id')::uuid;select array_agg(v::uuid) into ids from jsonb_array_elements_text(r->'prescription_ids') v;
 if cardinality(ids)<>2 or exists(select 1 from public.prescriptions x where x.hospital_id=h and x.id=any(ids) and x.released) then raise exception 'Linked drafts missing or prematurely released';end if;
 begin perform public.kpm_send_consultation_prescriptions(h,enc,array[ids[1]]);raise exception 'Incomplete group send accepted';exception when raise_exception then if sqlerrm='Incomplete group send accepted' then raise;end if;end;
 if (public.kpm_send_consultation_prescriptions(h,enc,ids)->>'count')::int<>2 then raise exception 'Group send failed';end if;
 r:=public.kpm_consultation_workflow(h,'add_prescriptions',jsonb_build_object('encounter_id',enc,'drafts',jsonb_build_array(jsonb_build_object('medicine','Synthetic private item','instructions','Private draft','quantity',1))));
 perform set_config('kpm.test.route_rx1',ids[1]::text,true);perform set_config('kpm.test.route_rx2',ids[2]::text,true);perform set_config('kpm.test.route_private',(r->'prescription_ids'->>0),true);
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000071","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000071"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';p uuid:=current_setting('kpm.test.route_patient')::uuid;rx1 uuid:=current_setting('kpm.test.route_rx1')::uuid;rx2 uuid:=current_setting('kpm.test.route_rx2')::uuid;priv uuid:=current_setting('kpm.test.route_private')::uuid;b uuid;i uuid;k uuid:=gen_random_uuid();lines jsonb;r jsonb;begin
 if not exists(select 1 from public.patients where hospital_id=h and id=p) then raise exception 'Pharmacy cannot see routed patient identity';end if;
 if (select count(*) from public.prescriptions where hospital_id=h and id in(rx1,rx2))<>2 or exists(select 1 from public.prescriptions where hospital_id=h and id=priv) then raise exception 'Pharmacy route missing or private draft leaked';end if;
 if kpm_private.assigned(h,p,array['pharmacist']::public.staff_role[]) then raise exception 'General care assignment improperly created';end if;
 perform public.kpm_pharmacy_inventory(h,'receive',jsonb_build_object('request_id',gen_random_uuid(),'rows',jsonb_build_array(jsonb_build_object('medicine','Synthetic route item','category','Medicine — tablet','unit','tablet','batch_no','SYN-ROUTE','expiry_date',current_date+100,'quantity',10,'cost_minor',100,'sale_minor',200,'reorder_level',1))));
 select id into b from public.pharmacy_batches where hospital_id=h and batch_no='SYN-ROUTE';
 lines:=jsonb_build_array(jsonb_build_object('prescription_id',rx1,'batch_id',b,'quantity',1),jsonb_build_object('prescription_id',rx2,'batch_id',b,'quantity',2));
 i:=public.kpm_pharmacy_bill(h,k,lines);
 if public.kpm_pharmacy_bill(h,k,lines)<>i or (select quantity from public.pharmacy_batches where hospital_id=h and id=b)<>7 then raise exception 'Routed pharmacy stock was not deducted exactly once';end if;
 if (public.kpm_hospital_upi(h,'quote',jsonb_build_object('invoice_id',i))->>'amount_minor')::bigint<>600 then raise exception 'Routed pharmacy bill amount incorrect';end if;
 if not exists(select 1 from jsonb_array_elements(public.kpm_billing_counter(h,'list','{"search":"SYN-ROUTED-NEW"}')) x where x->>'id'=i::text) then raise exception 'Billing handoff unavailable';end if;
 perform public.kpm_pharmacy_payment(h,i,600,'cash',null);
 r:=public.kpm_paid_invoice_copy(h,i,'pharmacy');
 if (r->>'paid_minor')::bigint<>600 or (r->>'balance_minor')::bigint<>0 or jsonb_array_length(r->'items')<>2 then raise exception 'Routed invoice copy invalid';end if;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000072","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000072"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';p uuid:=current_setting('kpm.test.route_patient')::uuid;begin
 if kpm_private.assigned(h,p,array['doctor']::public.staff_role[]) or exists(select 1 from public.encounters where hospital_id=h and patient_id=p) then raise exception 'Pharmacy routing broadened multi-role doctor clinical access';end if;
 if not exists(select 1 from public.prescriptions where hospital_id=h and id=current_setting('kpm.test.route_rx1')::uuid) then raise exception 'Combined staff pharmacy route unavailable';end if;
end;$t$;
reset role;
select 'Routed appointment-to-invoice tests passed: exact group release, private draft protection, route-only pharmacy access, stock, receipt and multi-role isolation' as result;
