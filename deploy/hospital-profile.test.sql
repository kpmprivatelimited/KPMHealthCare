-- Rollback tests: synthetic isolated accounts only; no real membership or name changes.
insert into auth.users(id,email,email_confirmed_at,encrypted_password) values
('00000000-0000-4c00-8a00-000000000071','brand-super@example.invalid',now(),'!'),
('00000000-0000-4c00-8a00-000000000072','brand-admin@example.invalid',now(),'!'),
('00000000-0000-4c00-8a00-000000000073','brand-staff@example.invalid',now(),'!'),
('00000000-0000-4c00-8a00-000000000074','brand-other@example.invalid',now(),'!');
insert into auth.sessions(id,user_id) select id,id from auth.users where id in ('00000000-0000-4c00-8a00-000000000071','00000000-0000-4c00-8a00-000000000072','00000000-0000-4c00-8a00-000000000073','00000000-0000-4c00-8a00-000000000074');
insert into public.platform_admins(user_id) values('00000000-0000-4c00-8a00-000000000071');
insert into public.hospitals(id,name,code,active) values
('00000000-0000-4c00-8a00-000000000061','Registered A','BRAND-TEST-A',true),
('00000000-0000-4c00-8a00-000000000062','Registered B','BRAND-TEST-B',true);
insert into public.memberships(hospital_id,user_id,role,active) values
('00000000-0000-4c00-8a00-000000000061','00000000-0000-4c00-8a00-000000000072','hospital_admin',true),
('00000000-0000-4c00-8a00-000000000061','00000000-0000-4c00-8a00-000000000073','doctor',true),
('00000000-0000-4c00-8a00-000000000062','00000000-0000-4c00-8a00-000000000074','hospital_admin',true);
insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values
('00000000-0000-4c00-8a00-000000000061','00000000-0000-4c00-8a00-000000000071','hospital_admin_onboarding','APPROVE','00000000-0000-4c00-8a00-000000000072'),
('00000000-0000-4c00-8a00-000000000062','00000000-0000-4c00-8a00-000000000071','hospital_admin_onboarding','APPROVE','00000000-0000-4c00-8a00-000000000074');

insert into auth.users(id,email,email_confirmed_at,encrypted_password) values
('00000000-0000-4c00-8a00-000000000075','profile-linked@example.invalid',now(),'!'),
('00000000-0000-4c00-8a00-000000000076','profile-unlinked@example.invalid',now(),'!');
insert into auth.sessions(id,user_id) select id,id from auth.users where id in ('00000000-0000-4c00-8a00-000000000075','00000000-0000-4c00-8a00-000000000076');
insert into kpm_private.clinical_release_approvals(hospital_id,approved_by,security_reviewed,privacy_reviewed,recovery_tested,clinical_accepted,billing_reconciled) values
('00000000-0000-4c00-8a00-000000000061','00000000-0000-4c00-8a00-000000000071',true,true,true,true,true);
insert into public.patients(hospital_id,id,mrn,full_name) values ('00000000-0000-4c00-8a00-000000000061','00000000-0000-4c00-8a00-000000000077','PROFILE-SYN','Synthetic Person');
insert into public.memberships(hospital_id,user_id,role,active) values ('00000000-0000-4c00-8a00-000000000061','00000000-0000-4c00-8a00-000000000075','patient',true);
insert into public.patient_accounts(hospital_id,patient_id,user_id) values('00000000-0000-4c00-8a00-000000000061','00000000-0000-4c00-8a00-000000000077','00000000-0000-4c00-8a00-000000000075');
insert into public.staff_profiles(hospital_id,user_id,role,display_name) values('00000000-0000-4c00-8a00-000000000061','00000000-0000-4c00-8a00-000000000073','doctor','Verified Synthetic Doctor');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000072","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000072"}',true);

do $t$ declare h uuid:='00000000-0000-4c00-8a00-000000000061'; other uuid:='00000000-0000-4c00-8a00-000000000062'; r jsonb; png text:='iVBORw0KGgoAAAANSUhEUgAAABAAAAAICAYAAADwdn+XAAAAGElEQVR4nGNkqEj5z0ABYKJE86gBg8UAANE1AetNLBg3AAAAAElFTkSuQmCC';begin
 r:=public.kpm_hospital_profile(h,'get','{}');if r->>'display_name'<>'Registered A' or not (r->>'editable')::boolean then raise exception 'profile default invalid';end if;
 r:=public.kpm_hospital_profile(h,'save',jsonb_build_object('display_name','Client A','primary_doctor','Display Doctor','logo_action','replace','logo_png',png));
 if r->>'logo_png'<>png or r->>'primary_doctor'<>'Display Doctor' or r->>'registered_name'<>'Registered A' then raise exception 'profile update incorrect';end if;
 r:=public.kpm_hospital_profile(h,'save','{"display_name":"Client A2","primary_doctor":"Display Doctor","logo_action":"keep"}');
 if r->>'logo_png'<>png or r->>'display_name'<>'Client A2' then raise exception 'keep failed';end if;
 begin perform public.kpm_hospital_profile(other,'get','{}');raise exception 'cross tenant read';exception when insufficient_privilege then null;end;
 begin perform public.kpm_hospital_profile(other,'save','{"display_name":"Bad","primary_doctor":"Bad"}');raise exception 'cross tenant mutation';exception when insufficient_privilege then null;end;
 begin perform public.kpm_hospital_profile(h,'save','{"display_name":"Bad","primary_doctor":"Bad","logo_action":"replace","logo_png":"PHN2Zz48L3N2Zz4="}');raise exception 'SVG accepted';exception when raise_exception then if sqlerrm='SVG accepted' then raise;end if;end;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000073","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000073"}',true);
do $t$ declare h uuid:='00000000-0000-4c00-8a00-000000000061';r jsonb;begin
r:=public.kpm_hospital_profile(h,'get','{}');if r->>'display_name'<>'Client A2' or r->>'primary_doctor'<>'Display Doctor' or r->>'logo_png' is null or (r->>'editable')::boolean then raise exception 'authorized read wrong';end if;
begin perform public.kpm_hospital_profile(h,'save','{"display_name":"Bad","primary_doctor":"Bad"}');raise exception 'unauthorized edit';exception when insufficient_privilege then null;end;end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000075","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000075"}',true);
do $t$ declare h uuid:='00000000-0000-4c00-8a00-000000000061';r jsonb;begin
r:=public.kpm_hospital_profile(h,'get','{}');if r->>'display_name'<>'Client A2' or r->>'primary_doctor'<>'Display Doctor' or r->>'logo_png' is null or (r->>'editable')::boolean then raise exception 'authorized read wrong';end if;
begin perform public.kpm_hospital_profile(h,'save','{"display_name":"Bad","primary_doctor":"Bad"}');raise exception 'unauthorized edit';exception when insufficient_privilege then null;end;end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000074","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000074"}',true);
do $t$ declare h uuid:='00000000-0000-4c00-8a00-000000000061';r jsonb;begin
begin perform public.kpm_hospital_profile(h,'get','{}');raise exception 'unauthorized read';exception when insufficient_privilege then null;end;
begin perform public.kpm_hospital_profile(h,'save','{"display_name":"Bad","primary_doctor":"Bad"}');raise exception 'unauthorized edit';exception when insufficient_privilege then null;end;end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000076","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000076"}',true);
do $t$ declare h uuid:='00000000-0000-4c00-8a00-000000000061';r jsonb;begin
begin perform public.kpm_hospital_profile(h,'get','{}');raise exception 'unauthorized read';exception when insufficient_privilege then null;end;
begin perform public.kpm_hospital_profile(h,'save','{"display_name":"Bad","primary_doctor":"Bad"}');raise exception 'unauthorized edit';exception when insufficient_privilege then null;end;end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000071","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000071"}',true);
do $t$ declare h uuid:='00000000-0000-4c00-8a00-000000000061';r jsonb;begin
begin perform public.kpm_hospital_profile(h,'get','{}');raise exception 'unauthorized read';exception when insufficient_privilege then null;end;
begin perform public.kpm_hospital_profile(h,'save','{"display_name":"Bad","primary_doctor":"Bad"}');raise exception 'unauthorized edit';exception when insufficient_privilege then null;end;end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000072","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000072"}',true);

do $t$ declare h uuid:='00000000-0000-4c00-8a00-000000000061';r jsonb;begin
r:=public.kpm_hospital_profile(h,'save','{"display_name":"Client A2","primary_doctor":"","logo_action":"remove"}');if r->>'logo_png' is not null or r->>'primary_doctor' is not null then raise exception 'remove failed';end if;
end;$t$;
reset role;
do $t$ declare h uuid:='00000000-0000-4c00-8a00-000000000061';begin
if (select name from public.hospitals where id=h)<>'Registered A' or (select display_name from public.staff_profiles where hospital_id=h and role='doctor')<>'Verified Synthetic Doctor' then raise exception 'identity mutated';end if;
if has_table_privilege('authenticated','kpm_private.hospital_profile','select') or has_function_privilege('anon','public.kpm_hospital_profile(uuid,text,jsonb)','execute') then raise exception 'direct or anonymous exposure';end if;
end;$t$;
select 'Hospital profile isolation, linked patient read, PNG/remove/keep, registered identity and signer untouched' as result;
