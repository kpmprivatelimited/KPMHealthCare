-- Synthetic rollback-only test. Apply migration inside a transaction or use a database test copy.
begin;
insert into auth.users(id,email,email_confirmed_at,encrypted_password,raw_user_meta_data,raw_app_meta_data) values
 ('10000000-0000-4c12-8a00-000000000021','identity-test-admin@example.invalid',now(),'!','{"full_name":"Synthetic Same"}','{}'),
 ('10000000-0000-4c12-8a00-000000000022','identity-test-staff@example.invalid',now(),'!','{"full_name":"Synthetic Clinician"}','{"kpm_employee":true,"kpm_login_type":"employee_id","kpm_username":"synthetic-id-001"}'),
 ('10000000-0000-4c12-8a00-000000000023','identity-test-adminb@example.invalid',now(),'!','{"full_name":"Synthetic Other Hospital"}','{}'),
 ('10000000-0000-4c12-8a00-000000000024','identity-test-new@example.invalid',now(),'!','{}','{}');
insert into public.hospitals(id,name,code,active) values
 ('10000000-0000-4c12-8a00-000000000011','Synthetic Identity A','IDENTITY-TEST-A',false),
 ('10000000-0000-4c12-8a00-000000000012','Synthetic Identity B','IDENTITY-TEST-B',false);
insert into public.memberships(hospital_id,user_id,role,active) values
 ('10000000-0000-4c12-8a00-000000000011','10000000-0000-4c12-8a00-000000000021','hospital_admin',false),
 ('10000000-0000-4c12-8a00-000000000011','10000000-0000-4c12-8a00-000000000022','doctor',false),
 ('10000000-0000-4c12-8a00-000000000012','10000000-0000-4c12-8a00-000000000023','hospital_admin',false);
insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values
 ('10000000-0000-4c12-8a00-000000000011','10000000-0000-4c12-8a00-000000000021','hospital_admin_onboarding','APPROVE','10000000-0000-4c12-8a00-000000000021'),
 ('10000000-0000-4c12-8a00-000000000012','10000000-0000-4c12-8a00-000000000023','hospital_admin_onboarding','APPROVE','10000000-0000-4c12-8a00-000000000023');
set local role authenticated;
do $t$begin
 begin perform public.kpm_staff_identity_reservation('10000000-0000-4c12-8a00-000000000011','10000000-0000-4c12-8a00-000000000021','list_names','{}');raise exception 'Authenticated RPC access allowed';exception when insufficient_privilege then null;end;
end;$t$;
reset role;
set local role service_role;
do $t$declare h uuid:='10000000-0000-4c12-8a00-000000000011';b uuid:='10000000-0000-4c12-8a00-000000000012';a uuid:='10000000-0000-4c12-8a00-000000000021';other uuid:='10000000-0000-4c12-8a00-000000000023';st uuid:='10000000-0000-4c12-8a00-000000000022';fresh uuid:='10000000-0000-4c12-8a00-000000000024';r jsonb;p jsonb;token text;reservation uuid;begin
 begin perform public.kpm_staff_identity_reservation(b,a,'list_names','{}');raise exception 'Cross hospital access allowed';exception when insufficient_privilege then null;end;
 begin perform public.kpm_staff_identity_reservation(h,st,'list_names','{}');raise exception 'Staff access allowed';exception when insufficient_privilege then null;end;
 p:='{"display_name":"Dr. Synthetic Same","login_label":"synthetic-other","role":"doctor","clinical_identity":true}';
 r:=public.kpm_staff_identity_reservation(h,a,'reserve',p);if r->>'reserved'<>'false' or r->>'can_disambiguate'<>'true' or jsonb_array_length(r->'matches')<>1 then raise exception 'Existing primary admin name not detected: %',r;end if;
 token:=r->>'match_token';
 r:=public.kpm_staff_identity_reservation(h,a,'reserve',p||jsonb_build_object('distinct_person_verified',true,'match_token',token,'staff_reference','NEW-002'));if r->>'reserved'<>'false' then raise exception 'Clinical disambiguation without credential accepted';end if;
 r:=public.kpm_staff_identity_reservation(h,a,'reserve',p||jsonb_build_object('distinct_person_verified',true,'match_token','stale','staff_reference','NEW-002','credential_reference','Synthetic credential evidence'));if r->>'reserved'<>'false' then raise exception 'Stale proof accepted';end if;
 r:=public.kpm_staff_identity_reservation(h,a,'reserve',p||jsonb_build_object('distinct_person_verified',true,'match_token',token,'staff_reference','NEW-002','credential_reference','Synthetic credential evidence'));if r->>'reserved'<>'true' then raise exception 'Verified different person rejected: %',r;end if;reservation:=(r->>'reservation_id')::uuid;
 r:=public.kpm_staff_identity_reservation(h,a,'reserve',p||jsonb_build_object('login_label','synthetic-concurrent','staff_reference','NEW-003'));if r->>'reserved'<>'false' or r->>'pending'<>'true' or r->>'can_disambiguate'<>'false' then raise exception 'Pending race not blocked';end if;
 r:=public.kpm_staff_identity_reservation(h,a,'reserve','{"display_name":"Different Name","login_label":"synthetic-new","staff_reference":"synthetic-id-001","role":"nurse"}');if r->>'reserved'<>'false' or r->>'can_disambiguate'<>'false' then raise exception 'Existing employee ID not blocked';end if;
 r:=public.kpm_staff_identity_reservation(b,other,'reserve',p);if r->>'reserved'<>'true' then raise exception 'Cross-hospital names caused false match';end if;
 perform public.kpm_staff_identity_reservation(b,other,'release',jsonb_build_object('reservation_id',r->>'reservation_id'));
 insert into public.memberships(hospital_id,user_id,role,active) values(h,fresh,'doctor',false);
 r:=public.kpm_staff_identity_reservation(h,a,'finalize',jsonb_build_object('reservation_id',reservation,'user_id',fresh));if r->>'linked'<>'true' then raise exception 'Finalize failed';end if;
 r:=public.kpm_staff_identity_reservation(h,a,'approval_name',jsonb_build_object('user_id',fresh,'display_name','Synthetic Same'));if r->>'allowed'<>'true' then raise exception 'Recorded name not accepted';end if;
 r:=public.kpm_staff_identity_reservation(h,a,'approval_name',jsonb_build_object('user_id',fresh,'display_name','Unrelated person'));if r->>'allowed'<>'false' then raise exception 'Name re-label accepted';end if;
 r:=public.kpm_staff_identity_reservation(h,a,'reserve','{"display_name":"New Unique Name","login_label":"unique-no-hr","role":"accountant"}');if r->>'reserved'<>'true' then raise exception 'Unique-name staff forced redundant reference';end if;perform public.kpm_staff_identity_reservation(h,a,'release',jsonb_build_object('reservation_id',r->>'reservation_id'));
end;$t$;
reset role;
select 'PASS identity reservation: scoped, service-only, primary admin, verified distinct clinician, stale/pending race, duplicate ID, finalize, approval and unique name' as result;
rollback;
