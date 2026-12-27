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
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000072","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000072"}',true);
do $t$ declare h uuid:='00000000-0000-4c00-8a00-000000000061'; other uuid:='00000000-0000-4c00-8a00-000000000062'; r jsonb; begin
 r:=public.kpm_hospital_branding(h,null); if r->>'display_name'<>'Registered A' or not (r->>'editable')::boolean then raise exception 'default incorrect';end if;
 r:=public.kpm_hospital_branding(h,'Client A'); if r->>'display_name'<>'Client A' or r->>'registered_name'<>'Registered A' then raise exception 'brand update incorrect';end if;
 begin perform public.kpm_hospital_branding(other,'Malicious');raise exception 'cross tenant edit passed'; exception when insufficient_privilege then null;end;
 begin perform public.kpm_hospital_branding(other,null);raise exception 'cross tenant read passed'; exception when insufficient_privilege then null;end;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000073","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000073"}',true);
do $t$ declare h uuid:='00000000-0000-4c00-8a00-000000000061'; r jsonb; begin
 r:=public.kpm_hospital_branding(h,null);if r->>'display_name'<>'Client A' or (r->>'editable')::boolean then raise exception 'staff display incorrect';end if;
 begin perform public.kpm_hospital_branding(h,'Malicious');raise exception 'staff edit passed';exception when insufficient_privilege then null;end;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000071","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000071"}',true);
do $t$ begin
 begin perform public.kpm_hospital_branding('00000000-0000-4c00-8a00-000000000061','Owner edit');raise exception 'platform edit accepted';exception when insufficient_privilege then null;end;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000072","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000072"}',true);
do $t$ begin
 if public.kpm_hospital_branding('00000000-0000-4c00-8a00-000000000061','')->>'display_name'<>'Registered A' then raise exception 'reset failed';end if;
end;$t$;
reset role;
do $t$begin if (select name from public.hospitals where id='00000000-0000-4c00-8a00-000000000061')<>'Registered A' then raise exception 'registered identity mutated';end if;
if has_function_privilege('anon','public.kpm_hospital_branding(uuid,text)','execute') then raise exception 'anonymous API exposed';end if;end;$t$;
select 'Branding tenant isolation and edit authorization passed' as result;