-- Rollback-only fixture. Execute after migration in the same test transaction.
begin;

-- Synthetic theme authorization fixture. All writes occur inside this rollback.
insert into auth.users(id,email,email_confirmed_at,encrypted_password) values
('00000000-0000-4c12-8a00-000000000021','theme-test-admin@example.invalid',now(),'!'),('00000000-0000-4c12-8a00-000000000022','theme-test-staff@example.invalid',now(),'!'),('00000000-0000-4c12-8a00-000000000023','theme-test-patient@example.invalid',now(),'!'),('00000000-0000-4c12-8a00-000000000024','theme-test-other@example.invalid',now(),'!'),('00000000-0000-4c12-8a00-000000000025','theme-test-super@example.invalid',now(),'!');
insert into auth.sessions(id,user_id) values('00000000-0000-4c12-8a00-000000000021','00000000-0000-4c12-8a00-000000000021'),('00000000-0000-4c12-8a00-000000000022','00000000-0000-4c12-8a00-000000000022'),('00000000-0000-4c12-8a00-000000000023','00000000-0000-4c12-8a00-000000000023'),('00000000-0000-4c12-8a00-000000000024','00000000-0000-4c12-8a00-000000000024'),('00000000-0000-4c12-8a00-000000000025','00000000-0000-4c12-8a00-000000000025');
insert into public.hospitals(id,name,code,active) values('00000000-0000-4c12-8a00-000000000011','Synthetic Theme Test A','THEME-TEST-A',true),('00000000-0000-4c12-8a00-000000000012','Synthetic Theme Test B','THEME-TEST-B',true);
insert into kpm_private.clinical_release_approvals(hospital_id,approved_by,security_reviewed,privacy_reviewed,recovery_tested,clinical_accepted,billing_reconciled) values('00000000-0000-4c12-8a00-000000000011','00000000-0000-4c12-8a00-000000000025',true,true,true,true,true),('00000000-0000-4c12-8a00-000000000012','00000000-0000-4c12-8a00-000000000025',true,true,true,true,true);
insert into public.memberships(hospital_id,user_id,role,active) values('00000000-0000-4c12-8a00-000000000011','00000000-0000-4c12-8a00-000000000021','hospital_admin',true),('00000000-0000-4c12-8a00-000000000011','00000000-0000-4c12-8a00-000000000022','doctor',true),('00000000-0000-4c12-8a00-000000000011','00000000-0000-4c12-8a00-000000000023','patient',true),('00000000-0000-4c12-8a00-000000000012','00000000-0000-4c12-8a00-000000000024','hospital_admin',true);
insert into public.patients(hospital_id,id,mrn,full_name) values('00000000-0000-4c12-8a00-000000000011','00000000-0000-4c12-8a00-000000000031','THEME-DEMO','Synthetic Theme Patient');
insert into public.patient_accounts(hospital_id,patient_id,user_id) values('00000000-0000-4c12-8a00-000000000011','00000000-0000-4c12-8a00-000000000031','00000000-0000-4c12-8a00-000000000023');
insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values('00000000-0000-4c12-8a00-000000000011','00000000-0000-4c12-8a00-000000000025','hospital_admin_onboarding','APPROVE','00000000-0000-4c12-8a00-000000000021'),('00000000-0000-4c12-8a00-000000000012','00000000-0000-4c12-8a00-000000000025','hospital_admin_onboarding','APPROVE','00000000-0000-4c12-8a00-000000000024');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c12-8a00-000000000021","role":"authenticated","aal":"aal2","amr":[{"method":"password"}],"session_id":"00000000-0000-4c12-8a00-000000000021"}',true);
do $t$declare d jsonb;begin
 d:=public.kpm_hospital_theme('00000000-0000-4c12-8a00-000000000011','get','{}');if d->>'theme_key'<>'teal' or (d->>'editable')::boolean is distinct from true then raise exception 'Default theme or active admin access failed';end if;
 d:=public.kpm_hospital_theme('00000000-0000-4c12-8a00-000000000011','save','{"theme_key":"custom","custom_color":"#ABCDEF","secondary_color":"#101020"}');if d->>'custom_color'<>'#abcdef' or d->>'secondary_color'<>'#101020' then raise exception 'Custom color save failed';end if;
 begin perform public.kpm_hospital_theme('00000000-0000-4c12-8a00-000000000011','save','{"theme_key":"custom","custom_color":"url(javascript:1)"}');raise exception 'Invalid primary accepted';exception when raise_exception then if sqlerrm='Invalid primary accepted' then raise;end if;end;
 begin perform public.kpm_hospital_theme('00000000-0000-4c12-8a00-000000000011','save','{"theme_key":"custom","custom_color":"#112233","secondary_color":"#abc"}');raise exception 'Invalid secondary accepted';exception when raise_exception then if sqlerrm='Invalid secondary accepted' then raise;end if;end;
 begin perform public.kpm_hospital_theme('00000000-0000-4c12-8a00-000000000012','get','{}');raise exception 'Cross-tenant admin read accepted';exception when insufficient_privilege then null;end;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c12-8a00-000000000022","role":"authenticated","aal":"aal2","amr":[{"method":"password"}],"session_id":"00000000-0000-4c12-8a00-000000000022"}',true);
do $t$declare d jsonb;begin
 d:=public.kpm_hospital_theme('00000000-0000-4c12-8a00-000000000011','get','{}');if d->>'custom_color'<>'#abcdef' or (d->>'editable')::boolean is distinct from false then raise exception 'Staff theme read failed';end if;
 begin perform public.kpm_hospital_theme('00000000-0000-4c12-8a00-000000000011','save','{"theme_key":"blue"}');raise exception 'Staff save accepted';exception when insufficient_privilege then null;end;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c12-8a00-000000000023","role":"authenticated","aal":"aal2","amr":[{"method":"password"}],"session_id":"00000000-0000-4c12-8a00-000000000023"}',true);
do $t$declare d jsonb;begin
 d:=public.kpm_hospital_theme('00000000-0000-4c12-8a00-000000000011','get','{}');if d->>'custom_color'<>'#abcdef' or (d->>'editable')::boolean is distinct from false then raise exception 'Patient own theme read failed';end if;
 begin perform public.kpm_hospital_theme('00000000-0000-4c12-8a00-000000000011','save','{"theme_key":"blue"}');raise exception 'Patient save accepted';exception when insufficient_privilege then null;end;
 begin perform public.kpm_hospital_theme('00000000-0000-4c12-8a00-000000000012','get','{}');raise exception 'Patient cross-hospital read accepted';exception when insufficient_privilege then null;end;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c12-8a00-000000000024","role":"authenticated","aal":"aal2","amr":[{"method":"password"}],"session_id":"00000000-0000-4c12-8a00-000000000024"}',true);
do $t$declare d jsonb;begin
 d:=public.kpm_hospital_theme('00000000-0000-4c12-8a00-000000000012','get','{}');if d->>'theme_key'<>'teal' then raise exception 'Tenant B default changed';end if;
 begin perform public.kpm_hospital_theme('00000000-0000-4c12-8a00-000000000011','get','{}');raise exception 'Other admin cross-hospital read accepted';exception when insufficient_privilege then null;end;
end;$t$;
reset role;
insert into kpm_private.hospital_plan_assignments(hospital_id,plan_key,monthly_minor,modules,template_revision,assigned_by,starts_on)
 values('00000000-0000-4c12-8a00-000000000011','basic',100,array['patients']::text[],1,'00000000-0000-4c12-8a00-000000000025',(now() at time zone 'Asia/Kolkata')::date-60);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c12-8a00-000000000021","role":"authenticated","aal":"aal2","amr":[{"method":"password"}],"session_id":"00000000-0000-4c12-8a00-000000000021"}',true);
do $t$declare d jsonb;begin
 d:=public.kpm_hospital_theme('00000000-0000-4c12-8a00-000000000011','get','{}');if (d->>'editable')::boolean is distinct from false then raise exception 'Expired theme incorrectly editable';end if;
 begin perform public.kpm_hospital_theme('00000000-0000-4c12-8a00-000000000011','save','{"theme_key":"blue"}');raise exception 'Expired admin save accepted';exception when insufficient_privilege then null;end;
end;$t$;
reset role;
select 'PASS: default, active admin, custom HEX, staff and patient read-only, cross-tenant denial, expiry denial' as theme_test;

rollback;