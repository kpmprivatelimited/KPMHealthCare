-- Synthetic fixture prep from clinical-workspace-refinements.test.sql before first SET LOCAL ROLE.
insert into auth.users(id,email,email_confirmed_at,encrypted_password) values('00000000-0000-4c00-8a00-000000000091','release-other-patient@example.invalid',now(),'!');
insert into auth.sessions(id,user_id) values('00000000-0000-4c00-8a00-000000000091','00000000-0000-4c00-8a00-000000000091');
insert into public.memberships(hospital_id,user_id,role,active) values('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000091','patient',true);
insert into public.patients(hospital_id,id,mrn,full_name) values('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000092','RELEASE-OTHER','Synthetic other patient');
insert into public.patient_accounts(hospital_id,patient_id,user_id) values('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000092','00000000-0000-4c00-8a00-000000000091');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000022","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000022"}',true);
do $t$ declare h uuid:='00000000-0000-4c00-8a00-000000000011';p uuid:='00000000-0000-4c00-8a00-000000000013';e uuid:='00000000-0000-4c00-8a00-000000000093';begin
 insert into public.encounters(hospital_id,id,patient_id,occurred_at,clinician_id,clinical_note,chief_complaint) values(h,e,p,now(),auth.uid(),'Synthetic original note','Synthetic concern');
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000027","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000027"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';begin
 if jsonb_array_length(public.kpm_my_released_consultations(h))<>0 then raise exception 'Historical consultation unexpectedly auto-released';end if;
 begin perform public.kpm_release_consultation(h,'00000000-0000-4c00-8a00-000000000093');raise exception 'Patient signed consultation release';exception when insufficient_privilege then null;end;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000021"}',true);
do $t$begin begin perform public.kpm_release_consultation('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000093');raise exception 'Non-doctor admin released';exception when insufficient_privilege then null;end;end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000022","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000022"}',true);
do $t$ declare h uuid:='00000000-0000-4c00-8a00-000000000011';e uuid:='00000000-0000-4c00-8a00-000000000093';r jsonb;r2 jsonb;begin
 r:=public.kpm_release_consultation(h,e);r2:=public.kpm_release_consultation(h,e);
 if r->>'release_id'<>r2->>'release_id' or r2->>'already_released'<>'true' then raise exception 'Duplicate release not idempotent';end if;
end;$t$;
reset role;
-- Change source note to simulate correction; released snapshot must remain unchanged.
update public.encounters set clinical_note='Synthetic amended note' where hospital_id='00000000-0000-4c00-8a00-000000000011' and id='00000000-0000-4c00-8a00-000000000093';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000027","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000027"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';r jsonb;begin
 r:=public.kpm_my_released_consultations(h);
 if jsonb_array_length(r)<>1 or r->0->>'clinical_note'<>'Synthetic original note' or r->0->>'signer_name'<>'Synthetic verified doctor' then raise exception 'Immutable original snapshot mismatch';end if;
 begin perform public.kpm_my_released_consultations('00000000-0000-4c00-8a00-000000000012');raise exception 'Cross hospital consultation read';exception when insufficient_privilege then null;end;
 if exists(select 1 from public.encounters where id='00000000-0000-4c00-8a00-000000000093') then raise exception 'Raw encounter leaked';end if;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000091","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000091"}',true);
do $t$begin if jsonb_array_length(public.kpm_my_released_consultations('00000000-0000-4c00-8a00-000000000011'))<>0 then raise exception 'Other patient consultation leaked';end if;end;$t$;
reset role;
select 'Consultation explicit release passed: no auto-release, doctor-only, immutable snapshot, idempotency, patient/tenant isolation' as result;

-- Existing historical patient rights persist after subscription expiry, but staff releases stop.
insert into kpm_private.hospital_plan_assignments(hospital_id,plan_key,monthly_minor,modules,template_revision,assigned_by,starts_on) select '00000000-0000-4c00-8a00-000000000011',plan_key,monthly_minor,modules,revision,'00000000-0000-4c00-8a00-000000000028',current_date-60 from kpm_private.subscription_plans where plan_key='enterprise';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000027","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000027"}',true);
do $t$begin if jsonb_array_length(public.kpm_my_released_consultations('00000000-0000-4c00-8a00-000000000011'))<>1 then raise exception 'Historical patient access lost after expiry';end if;end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000022","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000022"}',true);
do $t$begin begin perform public.kpm_release_consultation('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000093');raise exception 'Expired subscription permitted new release';exception when insufficient_privilege then null;end;end;$t$;
reset role;
update public.memberships set active=false where hospital_id='00000000-0000-4c00-8a00-000000000011' and user_id='00000000-0000-4c00-8a00-000000000027' and role='patient';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000027","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000027"}',true);
do $t$begin begin perform public.kpm_my_released_consultations('00000000-0000-4c00-8a00-000000000011');raise exception 'Revoked patient access';exception when insufficient_privilege then null;end;end;$t$;
reset role;
select 'Consultation historical access, expiry write lock and patient account revocation passed' as result;
