-- Synthetic fixture; run in same rollback transaction as migration.
insert into auth.users(id,email,email_confirmed_at,encrypted_password) values
 ('30000000-0000-4c12-8a00-000000000021','physio-bill-account@example.invalid',now(),'!'),
 ('30000000-0000-4c12-8a00-000000000022','physio-bill-other@example.invalid',now(),'!'),
 ('30000000-0000-4c12-8a00-000000000023','physio-bill-doctor@example.invalid',now(),'!'),
 ('30000000-0000-4c12-8a00-000000000024','physio-bill-admin@example.invalid',now(),'!');
insert into auth.sessions(id,user_id) select id,id from auth.users where id in ('30000000-0000-4c12-8a00-000000000021','30000000-0000-4c12-8a00-000000000022','30000000-0000-4c12-8a00-000000000023','30000000-0000-4c12-8a00-000000000024');
insert into public.hospitals(id,name,code,active) values ('30000000-0000-4c12-8a00-000000000011','Synthetic Bill A','PHYSIO-BILL-A',true),('30000000-0000-4c12-8a00-000000000012','Synthetic Bill B','PHYSIO-BILL-B',true);
insert into kpm_private.clinical_release_approvals(hospital_id,approved_by,security_reviewed,privacy_reviewed,recovery_tested,clinical_accepted,billing_reconciled) values
 ('30000000-0000-4c12-8a00-000000000011','30000000-0000-4c12-8a00-000000000024',true,true,true,true,true),
 ('30000000-0000-4c12-8a00-000000000012','30000000-0000-4c12-8a00-000000000024',true,true,true,true,true);
insert into public.memberships(hospital_id,user_id,role,active) values
 ('30000000-0000-4c12-8a00-000000000011','30000000-0000-4c12-8a00-000000000021','accountant',true),
 ('30000000-0000-4c12-8a00-000000000012','30000000-0000-4c12-8a00-000000000022','accountant',true),
 ('30000000-0000-4c12-8a00-000000000011','30000000-0000-4c12-8a00-000000000023','doctor',true),
 ('30000000-0000-4c12-8a00-000000000011','30000000-0000-4c12-8a00-000000000024','hospital_admin',true);
insert into public.patients(hospital_id,id,mrn,full_name) values
 ('30000000-0000-4c12-8a00-000000000011','30000000-0000-4c12-8a00-000000000031','PHYSIO-BILL-SYN-A','Synthetic Package'),
 ('30000000-0000-4c12-8a00-000000000011','30000000-0000-4c12-8a00-000000000032','PHYSIO-BILL-SYN-B','Synthetic Session');
insert into kpm_private.physio_courses(hospital_id,id,patient_id,doctor_id,request_key,started_on,assessment,functional_goal,care_plan,planned_visits) values
 ('30000000-0000-4c12-8a00-000000000011','30000000-0000-4c12-8a00-000000000041','30000000-0000-4c12-8a00-000000000031','30000000-0000-4c12-8a00-000000000023','30000000-0000-4c12-8a00-000000000041',current_date-2,'Private assessment','Private goal','Private clinical plan',5),
 ('30000000-0000-4c12-8a00-000000000011','30000000-0000-4c12-8a00-000000000042','30000000-0000-4c12-8a00-000000000032','30000000-0000-4c12-8a00-000000000023','30000000-0000-4c12-8a00-000000000042',current_date-2,'Private assessment','Private goal','Private clinical plan',3);
insert into kpm_private.physio_sessions(hospital_id,course_id,id,doctor_id,request_key,session_date,minutes,treatments,response) values
 ('30000000-0000-4c12-8a00-000000000011','30000000-0000-4c12-8a00-000000000041','30000000-0000-4c12-8a00-000000000051','30000000-0000-4c12-8a00-000000000023','30000000-0000-4c12-8a00-000000000051',current_date-1,45,array['Private therapy'],'Private response'),
 ('30000000-0000-4c12-8a00-000000000011','30000000-0000-4c12-8a00-000000000042','30000000-0000-4c12-8a00-000000000052','30000000-0000-4c12-8a00-000000000023','30000000-0000-4c12-8a00-000000000052',current_date-1,45,array['Private therapy'],'Private response');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"30000000-0000-4c12-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"30000000-0000-4c12-8a00-000000000021"}',true);
do $t$ declare h uuid:='30000000-0000-4c12-8a00-000000000011';a uuid:='30000000-0000-4c12-8a00-000000000041';b uuid:='30000000-0000-4c12-8a00-000000000042';sa uuid:='30000000-0000-4c12-8a00-000000000051';sb uuid:='30000000-0000-4c12-8a00-000000000052';d jsonb;r jsonb;pi uuid;si uuid;package jsonb;single jsonb;begin
 d:=public.kpm_physio_billing(h,'list','{}');if jsonb_array_length(d)<>2 or d::text like '%Private%' then raise exception 'List leaks clinical details or missing courses';end if;
 package:=jsonb_build_object('kind','package','course_id',a,'amount_minor',50000,'confirmed',true);
 single:=jsonb_build_object('kind','session','course_id',b,'session_id',sb,'amount_minor',10000,'confirmed',true);
 r:=public.kpm_physio_billing(h,'issue',package);pi:=(r->>'invoice_id')::uuid;
 r:=public.kpm_physio_billing(h,'issue',package);if r->>'invoice_id'<>pi::text or r->>'already_issued'<>'true' then raise exception 'Duplicate package';end if;
 begin perform public.kpm_physio_billing(h,'issue',package||'{"amount_minor":60000}');raise exception 'Mismatched price accepted';exception when raise_exception then if sqlerrm='Mismatched price accepted' then raise;end if;end;
 begin perform public.kpm_physio_billing(h,'issue',single||jsonb_build_object('course_id',a,'session_id',sa));raise exception 'Package then session accepted';exception when raise_exception then if sqlerrm='Package then session accepted' then raise;end if;end;
 r:=public.kpm_physio_billing(h,'issue',single);si:=(r->>'invoice_id')::uuid;
 r:=public.kpm_physio_billing(h,'issue',single);if r->>'invoice_id'<>si::text or r->>'already_issued'<>'true' then raise exception 'Duplicate session';end if;
 begin perform public.kpm_physio_billing(h,'issue',package||jsonb_build_object('course_id',b));raise exception 'Session then package accepted';exception when raise_exception then if sqlerrm='Session then package accepted' then raise;end if;end;
 begin perform public.kpm_physio_billing(h,'issue',single||jsonb_build_object('course_id',b,'session_id',sa));raise exception 'Foreign session accepted';exception when insufficient_privilege then null;end;
 if not exists(select 1 from public.invoice_items where hospital_id=h and invoice_id=pi and quantity=1 and unit_amount_minor=50000 and description like '%5 planned sessions%') then raise exception 'Package line wrong';end if;
 if not exists(select 1 from public.invoice_items where hospital_id=h and invoice_id=si and quantity=1 and unit_amount_minor=10000 and description like '%completed session%') then raise exception 'Session line wrong';end if;
 if exists(select 1 from public.payments where hospital_id=h and invoice_id in (pi,si)) then raise exception 'Automatic payment recorded';end if;
 d:=public.kpm_physio_billing(h,'list','{}');if d::text not like '%'||pi::text||'%' or d::text not like '%'||si::text||'%' then raise exception 'Invoice references missing';end if;
 -- Existing normal collection remains compatible.
 perform public.kpm_confirm_payment(h,si,10000,'cash',null);
 if not exists(select 1 from public.payments where hospital_id=h and invoice_id=si and status='confirmed' and amount_minor=10000) then raise exception 'Manual cash receipt not supported';end if;
end;$t$;
select set_config('request.jwt.claims','{"sub":"30000000-0000-4c12-8a00-000000000022","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"30000000-0000-4c12-8a00-000000000022"}',true);
do $t$begin
 begin perform public.kpm_physio_billing('30000000-0000-4c12-8a00-000000000011','list','{}');raise exception 'Cross tenant list accepted';exception when insufficient_privilege then null;end;
 begin perform public.kpm_physio_billing('30000000-0000-4c12-8a00-000000000012','issue','{"kind":"package","course_id":"30000000-0000-4c12-8a00-000000000041","amount_minor":50000,"confirmed":true}');raise exception 'Cross tenant course accepted';exception when insufficient_privilege then null;end;
end;$t$;
select set_config('request.jwt.claims','{"sub":"30000000-0000-4c12-8a00-000000000023","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"30000000-0000-4c12-8a00-000000000023"}',true);
do $t$begin
 begin perform public.kpm_physio_billing('30000000-0000-4c12-8a00-000000000011','list','{}');raise exception 'Unauthorized doctor billing access accepted';exception when insufficient_privilege then null;end;
end;$t$;
select set_config('request.jwt.claims','{"sub":"30000000-0000-4c12-8a00-000000000024","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"30000000-0000-4c12-8a00-000000000024"}',true);
do $t$begin
 if jsonb_array_length(public.kpm_physio_billing('30000000-0000-4c12-8a00-000000000011','list','{}'))<>2 then raise exception 'Admin monitor missing';end if;
 begin perform public.kpm_physio_billing('30000000-0000-4c12-8a00-000000000011','issue','{"kind":"package","course_id":"30000000-0000-4c12-8a00-000000000041","amount_minor":50000,"confirmed":true}');raise exception 'Admin without accountant issued invoice';exception when insufficient_privilege then null;end;
end;$t$;
reset role;
do $t$begin
 if (select count(*) from kpm_private.physio_invoice_bindings where hospital_id='30000000-0000-4c12-8a00-000000000011')<>2 then raise exception 'Unexpected invoice count';end if;
 if has_table_privilege('authenticated','kpm_private.physio_invoice_bindings','select') or has_function_privilege('anon','public.kpm_physio_billing(uuid,text,jsonb,uuid,integer)','execute') then raise exception 'Private table or API exposed';end if;
end;$t$;
select 'Physio invoice session/package, duplicate exclusion, manual payment, role and hospital isolation passed' as result;

-- Regression: generated course reports are not separate automatic billable events.
-- Existing historical course-report invoice links remain untouched and block new course billing.
insert into public.reports(hospital_id,id,patient_id,title,object_path,uploaded_by,report_date,report_category,released) values
 ('30000000-0000-4c12-8a00-000000000011','30000000-0000-4c12-8a00-000000000061','30000000-0000-4c12-8a00-000000000031','Synthetic course report A','30000000-0000-4c12-8a00-000000000011/30000000-0000-4c12-8a00-000000000031/30000000-0000-4c12-8a00-000000000061.pdf','30000000-0000-4c12-8a00-000000000023',current_date,'general',true),
 ('30000000-0000-4c12-8a00-000000000011','30000000-0000-4c12-8a00-000000000062','30000000-0000-4c12-8a00-000000000032','Synthetic course report B','30000000-0000-4c12-8a00-000000000011/30000000-0000-4c12-8a00-000000000032/30000000-0000-4c12-8a00-000000000062.pdf','30000000-0000-4c12-8a00-000000000023',current_date,'general',true),
 ('30000000-0000-4c12-8a00-000000000011','30000000-0000-4c12-8a00-000000000063','30000000-0000-4c12-8a00-000000000031','Synthetic standalone report','30000000-0000-4c12-8a00-000000000011/30000000-0000-4c12-8a00-000000000031/30000000-0000-4c12-8a00-000000000063.pdf','30000000-0000-4c12-8a00-000000000023',current_date,'general',true);
insert into kpm_private.physio_course_report_bindings(hospital_id,report_id,course_id,doctor_id,session_count,snapshot_fingerprint) values
 ('30000000-0000-4c12-8a00-000000000011','30000000-0000-4c12-8a00-000000000061','30000000-0000-4c12-8a00-000000000041','30000000-0000-4c12-8a00-000000000023',1,'synthetic-a'),
 ('30000000-0000-4c12-8a00-000000000011','30000000-0000-4c12-8a00-000000000062','30000000-0000-4c12-8a00-000000000042','30000000-0000-4c12-8a00-000000000023',1,'synthetic-b');
do $t$ declare h uuid:='30000000-0000-4c12-8a00-000000000011';begin
 if exists(select 1 from kpm_private.clinical_charge_candidates(h) where source_id in ('30000000-0000-4c12-8a00-000000000061','30000000-0000-4c12-8a00-000000000062')) then raise exception 'Course reports still generically billable';end if;
 if not exists(select 1 from kpm_private.clinical_charge_candidates(h) where source_id='30000000-0000-4c12-8a00-000000000063' and source_type='medical_reports') then raise exception 'Ordinary report removed from billing';end if;
end;$t$;
-- Simulate an old report invoice already issued under the former rule.
insert into public.invoices(hospital_id,id,patient_id,invoice_no,status,service_category) values
 ('30000000-0000-4c12-8a00-000000000011','30000000-0000-4c12-8a00-000000000071','30000000-0000-4c12-8a00-000000000032','SYN-OLD-COURSE-REPORT','issued','medical_reports');
insert into public.invoice_items(hospital_id,invoice_id,description,quantity,unit_amount_minor) values
 ('30000000-0000-4c12-8a00-000000000011','30000000-0000-4c12-8a00-000000000071','Synthetic prior report charge',1,1500);
insert into kpm_private.clinical_bill_sources(hospital_id,source_type,source_id,invoice_id) values
 ('30000000-0000-4c12-8a00-000000000011','medical_reports','30000000-0000-4c12-8a00-000000000062','30000000-0000-4c12-8a00-000000000071');
insert into kpm_private.physio_sessions(hospital_id,course_id,id,doctor_id,request_key,session_date,minutes,treatments,response) values
 ('30000000-0000-4c12-8a00-000000000011','30000000-0000-4c12-8a00-000000000042','30000000-0000-4c12-8a00-000000000053','30000000-0000-4c12-8a00-000000000023','30000000-0000-4c12-8a00-000000000053',current_date,40,array['Private therapy'],'Private response');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"30000000-0000-4c12-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"30000000-0000-4c12-8a00-000000000021"}',true);
do $t$ declare h uuid:='30000000-0000-4c12-8a00-000000000011';b uuid:='30000000-0000-4c12-8a00-000000000042';d jsonb;begin
 d:=public.kpm_physio_billing(h,'list','{}');
 if not exists(select 1 from jsonb_array_elements(d) x where x->>'id'=b::text and x->'prior_report_invoice'->>'invoice_no'='SYN-OLD-COURSE-REPORT') then raise exception 'Historical report invoice warning absent';end if;
 begin perform public.kpm_physio_billing(h,'issue',jsonb_build_object('kind','session','course_id',b,'session_id','30000000-0000-4c12-8a00-000000000053','amount_minor',5000,'confirmed',true));raise exception 'Historical course invoice did not block new charge';exception when raise_exception then if sqlerrm not like 'This course already has a previous medical report invoice%' then raise;end if;end;
 if not exists(select 1 from public.invoice_items where hospital_id=h and invoice_id='30000000-0000-4c12-8a00-000000000071' and unit_amount_minor=1500) then raise exception 'Historical invoice altered';end if;
end;$t$;
reset role;
select 'Regression passed: bound course reports excluded, other reports retained, prior invoice blocks new charge and is preserved' as result;
