-- Run against synthetic fixtures in a single BEGIN/ROLLBACK transaction.
-- First run fixture setup from clinical-workspace-refinements.test.sql, before its first SET LOCAL ROLE.
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000021"}',true);
do $t$ declare h uuid:='00000000-0000-4c00-8a00-000000000011'; p uuid:='00000000-0000-4c00-8a00-000000000013';d uuid:='00000000-0000-4c00-8a00-000000000022';a uuid;begin
 a:=public.kpm_book_routed_appointment(h,'existing',jsonb_build_object('patient_id',p,'doctor_id',d,'scheduled_at',now()+interval '1 day'));
 perform set_config('kpm.test.handoff_a',a::text,true);
 perform public.kpm_consultation_handoff(h,a,'save','Synthetic reported complaint, to be independently reviewed');
 if public.kpm_consultation_handoff(h,a,'read',null)->>'note' not like 'Synthetic%' then raise exception 'Intake missing';end if;
 begin perform public.kpm_consultation_workflow(h,'record',jsonb_build_object('appointment_id',a,'patient_id',p,'occurred_at',now(),'clinical_note','Not permitted'));raise exception 'Admin impersonating clinician';exception when insufficient_privilege then null;end;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000026","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000026"}',true);
do $t$begin
 begin perform public.kpm_consultation_handoff('00000000-0000-4c00-8a00-000000000011',current_setting('kpm.test.handoff_a')::uuid,'read',null);raise exception 'Cross hospital read accepted';exception when insufficient_privilege then null;end;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000022","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000022"}',true);
do $t$ declare h uuid:='00000000-0000-4c00-8a00-000000000011';a uuid:=current_setting('kpm.test.handoff_a')::uuid;p uuid:='00000000-0000-4c00-8a00-000000000013'; begin
 if public.kpm_consultation_handoff(h,a,'read',null)->>'note' not like 'Synthetic%' then raise exception 'Treating doctor handoff missing';end if;
 begin perform public.kpm_consultation_handoff(h,a,'save','Unauthorized admin note');raise exception 'Doctor wrote admin handoff';exception when insufficient_privilege then null;end;
 perform public.kpm_consultation_workflow(h,'record',jsonb_build_object('appointment_id',a,'patient_id',p,'occurred_at',now(),'clinical_note','Synthetic independent review'));
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000021"}',true);
do $t$ declare h uuid:='00000000-0000-4c00-8a00-000000000011';a uuid:=current_setting('kpm.test.handoff_a')::uuid;begin
 if not exists(select 1 from public.encounters where hospital_id=h and appointment_id=a and clinical_note='Synthetic independent review') then raise exception 'Admin cannot see signed consultation';end if;
 begin perform public.kpm_consultation_handoff(h,a,'save','Attempt overwrite signed consultation');raise exception 'Post-sign intake accepted';exception when raise_exception then if sqlerrm='Post-sign intake accepted' then raise;end if;end;
end;$t$;
reset role;select 'Hospital Admin consultation coordination passed' as result;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000022","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000022"}',true);
do $t$ declare h uuid:='00000000-0000-4c00-8a00-000000000011';p uuid:='00000000-0000-4c00-8a00-000000000013';e uuid;path text;begin
 select id into e from public.encounters where hospital_id=h and appointment_id=current_setting('kpm.test.handoff_a')::uuid;
 insert into public.reports(hospital_id,id,patient_id,title,object_path,uploaded_by,report_category,encounter_id) values
 (h,'00000000-0000-4c00-8a00-000000000052',p,'Draft',h::text||'/'||p::text||'/00000000-0000-4c00-8a00-000000000052.pdf',auth.uid(),'consultation',e),(h,'00000000-0000-4c00-8a00-000000000053',p,'Released',h::text||'/'||p::text||'/00000000-0000-4c00-8a00-000000000053.pdf',auth.uid(),'consultation',e);
 path:=h::text||'/'||p::text||'/00000000-0000-4c00-8a00-000000000053.pdf';
 insert into storage.objects(bucket_id,name,owner_id) values('kpm-medical-reports',path,auth.uid()::text);
 update public.reports set released=true where hospital_id=h and id='00000000-0000-4c00-8a00-000000000053';
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000021"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';p uuid:='00000000-0000-4c00-8a00-000000000013';path text:=h::text||'/'||p::text||'/00000000-0000-4c00-8a00-000000000053.pdf';begin
 if not exists(select 1 from public.reports where hospital_id=h and id='00000000-0000-4c00-8a00-000000000053' and released) or exists(select 1 from public.reports where hospital_id=h and id='00000000-0000-4c00-8a00-000000000052') then raise exception 'Admin report privacy/read failed';end if;
 if not kpm_private.report_access(path,false) or kpm_private.report_access(path,true) or kpm_private.report_access(h::text||'/'||p::text||'/00000000-0000-4c00-8a00-000000000052.pdf',false) then raise exception 'Admin storage access incorrect';end if;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000026","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000026"}',true);
do $t$begin
 if exists(select 1 from public.reports where id='00000000-0000-4c00-8a00-000000000053') or kpm_private.report_access('00000000-0000-4c00-8a00-000000000011/00000000-0000-4c00-8a00-000000000013/00000000-0000-4c00-8a00-000000000053.pdf',false) then raise exception 'Cross tenant report leak';end if;
end;$t$;
reset role;select 'Admin report read-only storage and draft/cross-hospital isolation passed' as result;