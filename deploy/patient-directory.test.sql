-- Run with clinical-workspace-refinements.test.sql inside BEGIN/ROLLBACK.
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000021"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';h2 uuid:='00000000-0000-4c00-8a00-000000000012';doc uuid:='00000000-0000-4c00-8a00-000000000022';p uuid;a jsonb;b jsonb;begin
 a:=public.kpm_patient_directory(h,'register','{"full_name":"Synthetic Directory A","phone":"0000000000","email":"directory-a@example.invalid"}');
 b:=public.kpm_patient_directory(h,'register','{"full_name":"Synthetic Directory B"}');p:=(a->>'id')::uuid;
 if a->>'mrn' !~ '^KPM-[A-F0-9]{16}$' or b->>'mrn' !~ '^KPM-[A-F0-9]{16}$' or a->>'mrn'=b->>'mrn' or p is null then raise exception 'Automatic MRN failed';end if;
 if not exists(select 1 from public.patients where hospital_id=h and id=p and mrn=a->>'mrn') or exists(select 1 from public.patient_accounts where hospital_id=h and patient_id=p) then raise exception 'New registration or identity separation failed';end if;
 if not exists(select 1 from jsonb_array_elements(public.kpm_patient_directory(h,'doctors','{}')) x where x->>'user_id'=doc::text) then raise exception 'Eligible doctor missing';end if;
 perform public.kpm_patient_directory(h,'assign',jsonb_build_object('patient_id',p,'doctor_id',doc));perform public.kpm_patient_directory(h,'assign',jsonb_build_object('patient_id',p,'doctor_id',doc));
 if (select count(*) from public.care_assignments where hospital_id=h and patient_id=p and user_id=doc and active)<>1 then raise exception 'Doctor assignment not idempotent';end if;
 begin perform public.kpm_patient_directory(h,'register',jsonb_build_object('full_name','Synthetic Duplicate','mrn',lower(a->>'mrn')));raise exception 'Duplicate case-insensitive MRN accepted';exception when unique_violation then null;end;
 begin perform public.kpm_patient_directory(h2,'register','{"full_name":"Wrong hospital"}');raise exception 'Cross tenant registration accepted';exception when insufficient_privilege then null;end;
 begin insert into public.patients(hospital_id,mrn,full_name) values(h2,'REF-B','Cross tenant MRN probe');raise exception 'Cross tenant MRN probe accepted';exception when insufficient_privilege then null;end;
 begin perform public.kpm_patient_directory(h,'assign',jsonb_build_object('patient_id',p,'doctor_id','00000000-0000-4c00-8a00-000000000023'));raise exception 'Non-doctor assignment accepted';exception when insufficient_privilege then null;end;
 if (select mrn from public.patients where hospital_id=h and id='00000000-0000-4c00-8a00-000000000013')<>'REF-A' then raise exception 'Existing patient identity mutated';end if;
 perform set_config('kpm.directory.patient',p::text,true);
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000022","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000022"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';begin
 if not exists(select 1 from public.patients where hospital_id=h and id=current_setting('kpm.directory.patient')::uuid) then raise exception 'Assigned doctor cannot see patient';end if;
 begin perform public.kpm_patient_directory(h,'register','{"full_name":"Doctor unauthorized registration"}');raise exception 'Unauthorized doctor registration accepted';exception when insufficient_privilege then null;end;
end;$t$;
reset role;
select 'Automatic MRN, existing identity, patient registration, eligible doctor assignment, RLS and tenant isolation passed' result;
