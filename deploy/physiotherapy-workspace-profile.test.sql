-- Run after synthetic setup from clinical-workspace-refinements.test.sql before first SET LOCAL ROLE.
insert into kpm_private.hospital_plan_assignments(hospital_id,plan_key,monthly_minor,modules,template_revision,assigned_by,starts_on)
 select '00000000-0000-4c00-8a00-000000000011',plan_key,monthly_minor,modules,revision,'00000000-0000-4c00-8a00-000000000028',current_date from kpm_private.subscription_plans where plan_key='enterprise';
select set_config('workspace.test.plan', (select to_jsonb(a)::text from kpm_private.hospital_plan_assignments a where a.hospital_id='00000000-0000-4c00-8a00-000000000011'),true);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000028","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000028"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';r jsonb;begin
 if public.kpm_hospital_workspace_profile(h,'get','{}')->>'workspace_key'<>'standard' then raise exception 'Default profile wrong';end if;
 begin perform public.kpm_hospital_workspace_profile(h,'set','{"workspace_key":"physiotherapy"}');raise exception 'Unconfirmed change accepted';exception when insufficient_privilege then null;end;
 r:=public.kpm_hospital_workspace_profile(h,'set','{"workspace_key":"physiotherapy","confirmed":true}');
 if r->>'workspace_key'<>'physiotherapy' then raise exception 'Super Admin assignment failed';end if;
 if public.kpm_hospital_workspace_profile('00000000-0000-4c00-8a00-000000000012','get','{}')->>'workspace_key'<>'standard' then raise exception 'Other hospital changed';end if;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000022","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000022"}',true);
do $t$begin
 if public.kpm_hospital_workspace_profile('00000000-0000-4c00-8a00-000000000011','get','{}')->>'workspace_key'<>'physiotherapy' then raise exception 'Doctor cannot read own profile';end if;
 begin perform public.kpm_hospital_workspace_profile('00000000-0000-4c00-8a00-000000000012','get','{}');raise exception 'Cross-hospital profile leaked';exception when insufficient_privilege then null;end;
 begin perform public.kpm_hospital_workspace_profile('00000000-0000-4c00-8a00-000000000011','set','{"workspace_key":"standard","confirmed":true}');raise exception 'Doctor assigned plan profile';exception when insufficient_privilege then null;end;
 if jsonb_array_length(public.kpm_plan_access('00000000-0000-4c00-8a00-000000000011')->'modules')<>11 then raise exception 'Existing enterprise modules altered';end if;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000021"}',true);
do $t$begin
 begin perform public.kpm_hospital_workspace_profile('00000000-0000-4c00-8a00-000000000011','set','{"workspace_key":"standard","confirmed":true}');raise exception 'Hospital Admin modified specialty profile';exception when insufficient_privilege then null;end;
end;$t$;
reset role;
do $t$declare before_plan jsonb:=current_setting('workspace.test.plan')::jsonb;after_plan jsonb;begin
 select to_jsonb(a) into after_plan from kpm_private.hospital_plan_assignments a where a.hospital_id='00000000-0000-4c00-8a00-000000000011';
 if before_plan is distinct from after_plan then raise exception 'Commercial plan/price/license/expiry changed';end if;
 if not exists(select 1 from public.patients where hospital_id='00000000-0000-4c00-8a00-000000000011' and id='00000000-0000-4c00-8a00-000000000013' and mrn='REF-A') then raise exception 'Patient changed';end if;
end;$t$;
select 'Specialty profile assignment only: tenant isolation, super admin controls, unchanged commercial plan and patient record' as result;
-- Explicit operator assignment uses truthful null actor, never fabricated Super Admin identity.
insert into kpm_private.hospital_workspace_profiles(hospital_id,workspace_key,updated_by,updated_source) values('00000000-0000-4c00-8a00-000000000012','physiotherapy',null,'deployment_operator');
insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values('00000000-0000-4c00-8a00-000000000012',null,'hospital_workspace_profiles','WORKSPACE_PROFILE_PHYSIOTHERAPY_OPERATOR','00000000-0000-4c00-8a00-000000000012');
do $t$begin if not exists(select 1 from kpm_private.hospital_workspace_profiles where hospital_id='00000000-0000-4c00-8a00-000000000012' and workspace_key='physiotherapy' and updated_by is null and updated_source='deployment_operator') then raise exception 'Operator provenance failed';end if;end;$t$;
select 'Explicit operator provenance and commercial-plan preservation passed' as result;