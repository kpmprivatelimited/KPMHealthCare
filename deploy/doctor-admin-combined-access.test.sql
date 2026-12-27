-- Run after clinical-workspace-refinements.test.sql in same rollback transaction.
insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values
('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000028','hospital_admin_onboarding','APPROVE','00000000-0000-4c00-8a00-000000000021');
-- Existing independently active role must survive combined grant revocation.
insert into public.memberships(hospital_id,user_id,role,active) values('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000021','receptionist',true);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000021"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';target uuid:=auth.uid();begin
 begin perform public.kpm_doctor_admin_access(h,target,'enable','{}');raise exception 'self grant accepted';exception when insufficient_privilege then null;end;
 if kpm_private.has_role(h,array['doctor']::public.staff_role[]) then raise exception 'admin doctor enabled without independent verification';end if;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000028","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000028"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';target uuid:='00000000-0000-4c00-8a00-000000000021';begin
 begin perform public.kpm_doctor_admin_access(h,target,'enable','{"roles":["doctor","accountant"],"display_name":"Synthetic doctor-admin","qualification_reference":"Synthetic verified evidence","qualification_verified":false,"all_patients":true,"all_patients_verified":true}');raise exception 'unverified grant accepted';exception when raise_exception then if sqlerrm='unverified grant accepted' then raise;end if;end;
 begin perform public.kpm_doctor_admin_access('00000000-0000-4c00-8a00-000000000012',target,'enable','{}');raise exception 'wrong hospital target accepted';exception when insufficient_privilege then null;end;
 perform public.kpm_doctor_admin_access(h,target,'enable','{"roles":["doctor","nurse","receptionist","accountant","pharmacist","lab_technician"],"display_name":"Synthetic doctor-admin","qualification_reference":"Synthetic verified credentials and permitted duties","qualification_verified":true,"all_patients":true,"all_patients_verified":true}');
 if not (public.kpm_doctor_admin_access(h,target,'get','{}')->>'enabled')::boolean then raise exception 'grant missing';end if;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000021"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';p uuid:='00000000-0000-4c00-8a00-000000000013';lab uuid;begin
 if not kpm_private.has_role(h,array['doctor']::public.staff_role[]) or not kpm_private.has_role(h,array['accountant']::public.staff_role[]) then raise exception 'combined roles missing';end if;
 if not kpm_private.assigned(h,p,array['doctor']::public.staff_role[]) then raise exception 'all-patient access not granted';end if;
 if kpm_private.assigned('00000000-0000-4c00-8a00-000000000012','00000000-0000-4c00-8a00-000000000014',array['doctor']::public.staff_role[]) or kpm_private.assigned(h,'00000000-0000-4c00-8a00-000000000014',array['doctor']::public.staff_role[]) then raise exception 'cross hospital scope leaked';end if;
 insert into public.lab_orders(hospital_id,patient_id,ordered_by,test_name,test_category) values(h,p,auth.uid(),'Synthetic dual-role test','Synthetic') returning id into lab;perform set_config('kpm.test.dual_lab',lab::text,true);
 perform public.kpm_lab_result_details(h,lab,'SYNTHETIC-SPECIMEN','Synthetic result','Synthetic dual-role test','Synthetic','Specimen','unit','range','remark');
 begin perform public.kpm_lab_transition(h,lab,'verify',null,null);raise exception 'self lab verification accepted';exception when insufficient_privilege then null;end;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000022","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000022"}',true);
select public.kpm_lab_transition('00000000-0000-4c00-8a00-000000000011',current_setting('kpm.test.dual_lab')::uuid,'verify',null,null);
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000028","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000028"}',true);
select public.kpm_doctor_admin_access('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000021','disable','{}');
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000021"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';begin
 if kpm_private.has_role(h,array['doctor','nurse','pharmacist','lab_technician','accountant']::public.staff_role[]) then raise exception 'managed roles still effective';end if;
 if not kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]) or not kpm_private.has_role(h,array['receptionist']::public.staff_role[]) then raise exception 'independent membership revoked';end if;
end;$t$;
reset role;
select 'Doctor-admin grant passed: independent approval, combined clinical scope, cross-hospital isolation, independent lab verification and revocation' as result;
