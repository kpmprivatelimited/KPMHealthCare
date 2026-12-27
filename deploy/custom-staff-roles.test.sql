-- Run after clinical-workspace-refinements.test.sql, in the same BEGIN/ROLLBACK transaction.
-- All identifiers and credentials below are synthetic, never real staff/patients.
insert into auth.users(id,email,email_confirmed_at,encrypted_password) values
('00000000-0000-4c00-8a00-000000000031','custom-appt@example.invalid',now(),'!'),
('00000000-0000-4c00-8a00-000000000032','custom-clinician@example.invalid',now(),'!'),
('00000000-0000-4c00-8a00-000000000033','custom-pharm@example.invalid',now(),'!'),
('00000000-0000-4c00-8a00-000000000034','custom-billing@example.invalid',now(),'!'),
('00000000-0000-4c00-8a00-000000000035','custom-unqualified@example.invalid',now(),'!'),
('00000000-0000-4c00-8a00-000000000036','custom-multiple@example.invalid',now(),'!');
insert into auth.sessions(id,user_id) select id,id from auth.users where email like 'custom-%@example.invalid';
insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000028','hospital_admin_onboarding','APPROVE','00000000-0000-4c00-8a00-000000000021');
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';a uuid:='00000000-0000-4c00-8a00-000000000021';t uuid:='00000000-0000-4c00-8a00-000000000035';begin
 if has_function_privilege('authenticated','public.kpm_stage_custom_staff(uuid,uuid,uuid,text[],text,boolean)','EXECUTE') then raise exception 'Staff staging exposed to authenticated role';end if;
 begin perform public.kpm_stage_custom_staff(h,t,a,array['consultation'],null,false);raise exception 'Accepted unqualified clinician';exception when raise_exception then if sqlerrm='Accepted unqualified clinician' then raise;end if;end;
 begin perform public.kpm_stage_custom_staff(h,t,a,array['hospital_admin'],null,true);raise exception 'Accepted administrator module';exception when raise_exception then if sqlerrm='Accepted administrator module' then raise;end if;end;
 begin perform public.kpm_stage_custom_staff(h,t,'00000000-0000-4c00-8a00-000000000026',array['billing'],null,false);raise exception 'Cross-hospital administrator staged staff';exception when insufficient_privilege then null;end;
 perform public.kpm_stage_custom_staff(h,'00000000-0000-4c00-8a00-000000000031',a,array['appointments','notifications'],null,false);
 perform public.kpm_stage_custom_staff(h,'00000000-0000-4c00-8a00-000000000032',a,array['consultation'],'Synthetic credential check',true);
 perform public.kpm_stage_custom_staff(h,'00000000-0000-4c00-8a00-000000000033',a,array['pharmacy'],'Synthetic credential check',true);
 perform public.kpm_stage_custom_staff(h,'00000000-0000-4c00-8a00-000000000034',a,array['billing','appointments'],null,false);
 perform public.kpm_stage_custom_staff(h,'00000000-0000-4c00-8a00-000000000036',a,array['consultation','pharmacy','billing'],'Synthetic multi credential check',true);
 if exists(select 1 from public.memberships where hospital_id=h and user_id in ('00000000-0000-4c00-8a00-000000000031','00000000-0000-4c00-8a00-000000000032','00000000-0000-4c00-8a00-000000000033','00000000-0000-4c00-8a00-000000000034') and active) then raise exception 'Custom staff staged active';end if;
end;$t$;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000021"}',true);
do $t$begin begin perform public.kpm_review_active_staff('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000031','receptionist',true,'Wrong individual review');raise exception 'Individual custom review accepted';exception when insufficient_privilege then null;end;
 begin perform kpm_private.review_active_staff('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000031','receptionist',true,'Wrong individual private review');raise exception 'Individual private custom review accepted';exception when insufficient_privilege then null;end;end;$t$;
select public.kpm_review_custom_staff('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000031',true,'Synthetic appointment employee');
select public.kpm_review_custom_staff('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000032',true,'Synthetic clinician');
select public.kpm_review_custom_staff('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000033',true,'Synthetic pharmacist');
select public.kpm_review_custom_staff('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000034',true,'Synthetic billing employee');
select public.kpm_review_custom_staff('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000036',true,'Synthetic multi-role employee');
reset role;
do $t$begin
 if (select count(*) from public.memberships where hospital_id='00000000-0000-4c00-8a00-000000000011' and user_id='00000000-0000-4c00-8a00-000000000036' and active and role in('doctor','pharmacist','accountant'))<>3 then raise exception 'Multi-role memberships unavailable';end if;
 if (select count(*) from public.staff_profiles where hospital_id='00000000-0000-4c00-8a00-000000000011' and user_id='00000000-0000-4c00-8a00-000000000036' and role in('doctor','pharmacist','accountant'))<>3 then raise exception 'Multi-role profiles unavailable';end if;
end;$t$;
insert into public.care_assignments(hospital_id,patient_id,user_id) values ('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000013','00000000-0000-4c00-8a00-000000000032'),('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000013','00000000-0000-4c00-8a00-000000000033');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000031","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000031"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';p uuid:='00000000-0000-4c00-8a00-000000000013';begin
 if not kpm_private.custom_module_allowed(h,'appointments') or kpm_private.custom_module_allowed(h,'patients') then raise exception 'Selected module not enforced';end if;
 if not exists(select 1 from public.appointments where hospital_id=h) then raise exception 'Selected appointment read denied';end if;
 begin insert into public.patients(hospital_id,mrn,full_name) values(h,'UNAUTHORIZED','No');raise exception 'Patient creation without module accepted';exception when insufficient_privilege then null;end;
 if exists(select 1 from public.invoices where hospital_id=h) then raise exception 'Unselected billing module exposed';end if;
 if exists(select 1 from public.patients where hospital_id='00000000-0000-4c00-8a00-000000000012') then raise exception 'Cross-tenant patient leak';end if;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000032","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000032"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';p uuid:='00000000-0000-4c00-8a00-000000000013';begin
 if not exists(select 1 from public.encounters where hospital_id=h) then raise exception 'Assigned consultations unavailable';end if;
 if not kpm_private.report_access(h::text||'/'||p::text||'/00000000-0000-4c00-8a00-000000000052.pdf',false) then raise exception 'Selected consultation attachment denied';end if;
 if kpm_private.report_access(h::text||'/'||p::text||'/00000000-0000-4c00-8a00-000000000055.pdf',false) then raise exception 'Lab attachment direct storage authorization leaked';end if;
 if exists(select 1 from storage.objects where bucket_id='kpm-medical-reports' and name=h::text||'/'||p::text||'/00000000-0000-4c00-8a00-000000000055.pdf') then raise exception 'Unselected lab storage object leaked';end if;
 if kpm_private.hospital_upi_qr_access(h::text||'/00000000-0000-4c00-8a00-000000000099.png',false) then raise exception 'Unselected UPI storage access leaked';end if;
 if exists(select 1 from public.prescriptions where hospital_id=h) then raise exception 'Unselected prescription module exposed';end if;
 begin insert into public.prescriptions(hospital_id,patient_id,prescriber_id,medicine,instructions) values(h,p,auth.uid(),'Synthetic unauthorized','No');raise exception 'Unselected prescribing accepted';exception when insufficient_privilege then null;end;
 begin perform public.kpm_edit_prescription_draft(h,'00000000-0000-4c00-8a00-000000000053','Synthetic wrong','Synthetic wrong',null,null,1);raise exception 'Unselected prescription RPC accepted';exception when insufficient_privilege then null;end;
 begin perform public.kpm_lab_catalog(h,'list','{}');raise exception 'Unselected lab RPC accepted';exception when insufficient_privilege then null;end;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000033","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000033"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';rows jsonb;begin
 if not (public.kpm_pharmacy_inventory(h,'summary','{}')->>'can_manage')::boolean then raise exception 'Selected pharmacy unavailable';end if;
 rows:=public.kpm_billing_counter(h,'list','{}');
 if jsonb_array_length(rows)=0 or exists(select 1 from jsonb_array_elements(rows) v where v->>'service_category'<>'pharmacy') then raise exception 'Pharmacy billing scope invalid';end if;
 begin perform public.kpm_issue_service_invoice(h,'00000000-0000-4c00-8a00-000000000013','Unauthorized',100,'consultation');raise exception 'Unselected service billing accepted';exception when insufficient_privilege then null;end;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000034","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000034"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';begin
 if not exists(select 1 from public.appointments where hospital_id=h) or not exists(select 1 from public.invoices where hospital_id=h) then raise exception 'Combined selected modules unavailable';end if;
 if exists(select 1 from public.prescriptions where hospital_id=h) then raise exception 'Unselected prescription leak';end if;
 begin perform public.kpm_pharmacy_inventory(h,'summary','{}');raise exception 'Unselected pharmacy accepted';exception when insufficient_privilege then null;end;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000021"}',true);
select public.kpm_review_custom_staff('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000034',false,null);
reset role;
do $t$begin if exists(select 1 from public.memberships where hospital_id='00000000-0000-4c00-8a00-000000000011' and user_id='00000000-0000-4c00-8a00-000000000034' and active) then raise exception 'Custom staff revoke incomplete';end if;end;$t$;
select 'Custom staff tests passed: credential verification, staging, scoped module access, cross-tenant isolation, group activation and revocation' as result;
