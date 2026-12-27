begin;
insert into auth.users(id,email,email_confirmed_at) values('00000000-0000-4c00-8a00-000000000010','control@example.invalid',now()),('00000000-0000-4c00-8a00-000000000011','other@example.invalid',now());
insert into public.platform_admins(user_id) values('00000000-0000-4c00-8a00-000000000010');
insert into public.hospitals(id,name,code,active) values('00000000-0000-4c00-8a00-000000000001','Control check','CTRL-TEST-A',false),('00000000-0000-4c00-8a00-000000000002','Isolation check','CTRL-TEST-B',false);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000011","role":"authenticated","aal":"aal2"}',true);
do $t$begin begin perform public.kpm_hospital_access_control('00000000-0000-4c00-8a00-000000000001',true,false);raise exception 'unauthorized';exception when insufficient_privilege then null;end;end$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000010","role":"authenticated","aal":"aal2"}',true);
do $t$begin begin perform public.kpm_hospital_access_control('00000000-0000-4c00-8a00-000000000001',true,false);raise exception 'missing release';exception when insufficient_privilege then null;end;end$t$;
reset role;
insert into kpm_private.clinical_release_approvals(hospital_id,approved_by,security_reviewed,privacy_reviewed,recovery_tested,clinical_accepted,billing_reconciled) values('00000000-0000-4c00-8a00-000000000001','00000000-0000-4c00-8a00-000000000010',true,true,true,true,true);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000010","role":"authenticated","aal":"aal1"}',true);
do $t$begin
 if not (public.kpm_hospital_access_control('00000000-0000-4c00-8a00-000000000001',null,null)->>'released')::boolean then raise exception 'missing status'; end if;
 begin perform public.kpm_hospital_access_control('00000000-0000-4c00-8a00-000000000001',true,false);raise exception 'unverified';exception when insufficient_privilege then null;end;
end$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000010","role":"authenticated","aal":"aal2"}',true);
do $t$begin
 if not (public.kpm_hospital_access_control('00000000-0000-4c00-8a00-000000000001',true,false)->>'active')::boolean then raise exception 'enable failed';end if;
 if (public.kpm_hospital_access_control('00000000-0000-4c00-8a00-000000000002',null,null)->>'active')::boolean then raise exception 'isolation failed';end if;
 begin perform public.kpm_hospital_access_control('00000000-0000-4c00-8a00-000000000001',false,false);raise exception 'stale accepted';exception when serialization_failure then null;end;
 if (public.kpm_hospital_access_control('00000000-0000-4c00-8a00-000000000001',false,true)->>'active')::boolean then raise exception 'disable failed';end if;
end$t$;
reset role;
do $t$begin if (select count(*) from public.audit_events where hospital_id='00000000-0000-4c00-8a00-000000000001' and entity='hospital_clinical_access')<>2 then raise exception 'audit failed';end if;end$t$;
select 'passed' as result; rollback;