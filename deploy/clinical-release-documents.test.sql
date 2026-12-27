-- Run in one rollback transaction with the installation SQL to check the real production schema.
insert into auth.users(id,email,email_confirmed_at,encrypted_password) values
('00000000-0000-4c00-8a00-000000000091','release-super@example.invalid',now(),'!'),
('00000000-0000-4c00-8a00-000000000092','release-admin@example.invalid',now(),'!'),
('00000000-0000-4c00-8a00-000000000093','release-other@example.invalid',now(),'!');
insert into auth.sessions(id,user_id) select id,id from auth.users where id in ('00000000-0000-4c00-8a00-000000000091','00000000-0000-4c00-8a00-000000000092','00000000-0000-4c00-8a00-000000000093');
insert into public.platform_admins(user_id) values('00000000-0000-4c00-8a00-000000000091');
insert into public.hospitals(id,name,code,active) values
('00000000-0000-4c00-8a00-000000000081','Release rollback A','REL-ROLLBACK-A',false),
('00000000-0000-4c00-8a00-000000000082','Release rollback B','REL-ROLLBACK-B',false);
insert into public.memberships(hospital_id,user_id,role,active) values
('00000000-0000-4c00-8a00-000000000081','00000000-0000-4c00-8a00-000000000092','hospital_admin',false),
('00000000-0000-4c00-8a00-000000000082','00000000-0000-4c00-8a00-000000000093','hospital_admin',false);
insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values
('00000000-0000-4c00-8a00-000000000081','00000000-0000-4c00-8a00-000000000091','hospital_admin_onboarding','APPROVE','00000000-0000-4c00-8a00-000000000092'),
('00000000-0000-4c00-8a00-000000000082','00000000-0000-4c00-8a00-000000000091','hospital_admin_onboarding','APPROVE','00000000-0000-4c00-8a00-000000000093');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000092","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000092"}',true);
do $test$
declare h uuid:='00000000-0000-4c00-8a00-000000000081'; other uuid:='00000000-0000-4c00-8a00-000000000082'; actor text:=auth.uid()::text; d jsonb; s text; e text; docs jsonb;
begin
 docs:=public.kpm_release_document_workflow(h,'list','{}')->'documents';
 if jsonb_array_length(docs)<>5 then raise exception 'missing templates';end if;
 begin perform public.kpm_release_document_workflow(other,'list','{}');raise exception 'cross tenant accepted';exception when insufficient_privilege then null;end;
 begin perform public.kpm_release_document_workflow(h,'submit','{}');raise exception 'empty submit accepted';exception when raise_exception then if sqlerrm='empty submit accepted' then raise;end if;end;
 begin perform public.kpm_release_document_workflow(h,'finalize','{"confirm":true}');raise exception 'client release accepted';exception when insufficient_privilege then null;end;
 for d in select * from jsonb_array_elements(docs) loop
  s:=h::text||'/'||actor||'/'||gen_random_uuid()::text||'.pdf';
  e:=h::text||'/'||actor||'/'||gen_random_uuid()::text||'.pdf';
  if not kpm_private.release_document_file(s,true) or kpm_private.release_document_file(s,false) then raise exception 'client attachment access wrong';end if;
  begin insert into storage.objects(bucket_id,name,owner_id) values('kpm-release-documents',other::text||'/'||actor||'/'||gen_random_uuid()::text||'.pdf',actor);raise exception 'cross tenant upload accepted';exception when insufficient_privilege then null;end;
  insert into storage.objects(bucket_id,name,owner_id) values('kpm-release-documents',s,actor),('kpm-release-documents',e,actor);
  perform public.kpm_release_document_workflow(h,'save',jsonb_build_object('key',d->>'key','version',d->>'version','signer','Rollback tester','reference','Synthetic verification only','signature_path',s,'evidence_path',e,'consent',true));
 end loop;
 if exists(select 1 from storage.objects where bucket_id='kpm-release-documents') then raise exception 'client can download';end if;
end;$test$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000091","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000091"}',true);
do $test$
declare h uuid:='00000000-0000-4c00-8a00-000000000081';
begin
 if exists(select 1 from jsonb_array_elements(public.kpm_release_document_workflow(h,'list','{}')->'documents') d where d->>'status'<>'pending') then raise exception 'draft prematurely visible';end if;
 if exists(select 1 from storage.objects where bucket_id='kpm-release-documents') then raise exception 'draft files visible';end if;
 begin perform public.kpm_release_document_workflow(h,'finalize','{"confirm":true}');raise exception 'premature activation accepted';exception when insufficient_privilege then null;end;
end;$test$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000092","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000092"}',true);
select public.kpm_release_document_workflow('00000000-0000-4c00-8a00-000000000081','submit','{}');
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000091","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000091"}',true);
do $test$
declare h uuid:='00000000-0000-4c00-8a00-000000000081'; d jsonb;
begin
 if (select count(*) from storage.objects where bucket_id='kpm-release-documents')<>10 then raise exception 'submitted attachments unavailable';end if;
 for d in select * from jsonb_array_elements(public.kpm_release_document_workflow(h,'list','{}')->'documents') loop
  if d->>'status'<>'submitted' or d->>'signature_path' is null then raise exception 'submitted document missing';end if;
  perform public.kpm_release_document_workflow(h,'approve',jsonb_build_object('id',d->>'id','note','Synthetic test verification'));
 end loop;
 perform public.kpm_release_document_workflow(h,'finalize','{"confirm":true}');
end;$test$;
reset role;
do $test$
begin
 if not exists(select 1 from public.hospitals where id='00000000-0000-4c00-8a00-000000000081' and active) then raise exception 'hospital not activated';end if;
 if not exists(select 1 from public.memberships where hospital_id='00000000-0000-4c00-8a00-000000000081' and user_id='00000000-0000-4c00-8a00-000000000092' and active) then raise exception 'membership not activated';end if;
 if exists(select 1 from public.hospitals where id='00000000-0000-4c00-8a00-000000000082' and active) then raise exception 'other hospital activated';end if;
 if has_function_privilege('anon','public.kpm_release_document_workflow(uuid,text,jsonb)','execute') then raise exception 'anonymous RPC exposed';end if;
end;$test$;
select 'release document rollback test passed' as result;
