-- Synthetic rollback suite; append after clinical-workspace-refinements.test.sql
-- and custom-staff-roles.test.sql within one BEGIN/ROLLBACK transaction.
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000021"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';p uuid:='00000000-0000-4c00-8a00-000000000013';a uuid;another uuid;doc uuid:='00000000-0000-4c00-8a00-000000000022';history jsonb;begin
 perform public.kpm_correct_clinical_record(h,'patients',p,'amend','{"full_name":"Synthetic corrected patient","date_of_birth":"1990-01-01","phone":"0000000003","email":"corrected@example.invalid","reason":"Synthetic demographic correction"}');
 if not exists(select 1 from public.patients where hospital_id=h and id=p and mrn='REF-A' and full_name='Synthetic corrected patient' and date_of_birth='1990-01-01') then raise exception 'Patient correction failed or MRN changed';end if;
 history:=public.kpm_correct_clinical_record(h,'patients',p,'history','{}');
 if jsonb_array_length(history)<>1 or history->0->'before'->>'full_name'<>'Synthetic Patient A' or history->0->'after'->>'full_name'<>'Synthetic corrected patient' then raise exception 'Demographic history incomplete';end if;
 if not exists(select 1 from public.patient_accounts where hospital_id=h and patient_id=p and user_id='00000000-0000-4c00-8a00-000000000027') then raise exception 'Patient account link altered';end if;
 select id into a from public.appointments where hospital_id=h and patient_id=p and status='scheduled' limit 1;
 perform public.kpm_correct_clinical_record(h,'appointments',a,'amend',jsonb_build_object('scheduled_at',now()+interval '2 days','doctor_id',doc,'reason','Synthetic appointment reschedule'));
 another:=public.kpm_book_appointment_contact(h,p,doc,now()+interval '3 days','Synthetic second appointment','0000000003','corrected@example.invalid');
 begin update public.appointments set status='cancelled' where hospital_id=h and id=another;raise exception 'Direct cancellation bypass';exception when insufficient_privilege then null;end;
 begin perform public.kpm_correct_clinical_record(h,'appointments',a,'amend',jsonb_build_object('scheduled_at',now()+interval '3 days','doctor_id',doc,'reason','Synthetic collision'));raise exception 'Collision accepted';exception when raise_exception then if sqlerrm='Collision accepted' then raise;end if;end;
 perform public.kpm_correct_clinical_record(h,'appointments',a,'cancel','{"reason":"Synthetic appointment cancellation"}');
 if not exists(select 1 from public.appointments where hospital_id=h and id=a and status='cancelled') or jsonb_array_length(public.kpm_correct_clinical_record(h,'appointments',a,'history','{}'))<>2 then raise exception 'Appointment history incomplete';end if;
 begin perform public.kpm_correct_clinical_record('00000000-0000-4c00-8a00-000000000012','patients','00000000-0000-4c00-8a00-000000000014','history','{}');raise exception 'Cross hospital history accepted';exception when insufficient_privilege then null;end;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000022","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000022"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';p uuid:='00000000-0000-4c00-8a00-000000000013';a uuid:='00000000-0000-4c00-8a00-000000000051';lab uuid;report uuid:='00000000-0000-4c00-8a00-000000000057';rx uuid:='00000000-0000-4c00-8a00-000000000056';f uuid;path text;history jsonb;begin
 perform public.kpm_correct_clinical_record(h,'encounters',a,'amend','{"clinical_note":"Synthetic amended clinical note","chief_complaint":"Updated synthetic concern","assessment":"Updated synthetic assessment","reason":"Synthetic clinical amendment"}');
 history:=public.kpm_correct_clinical_record(h,'encounters',a,'history','{}');
 if history->0->'after'->>'clinical_note'<>'Synthetic amended clinical note' or history->0->'before'->>'clinical_note'='Synthetic amended clinical note' then raise exception 'Consultation amendment history invalid';end if;
 insert into public.lab_orders(hospital_id,patient_id,ordered_by,test_name,test_category) values(h,p,auth.uid(),'Synthetic lab order','Original') returning id into lab;
 perform public.kpm_correct_clinical_record(h,'lab_orders',lab,'amend','{"test_name":"Synthetic corrected test","test_category":"Corrected","reason":"Synthetic order correction"}');
 perform public.kpm_correct_clinical_record(h,'lab_orders',lab,'cancel','{"reason":"Synthetic unperformed order cancellation"}');
 if not exists(select 1 from public.lab_orders where hospital_id=h and id=lab and status='cancelled' and test_name='Synthetic corrected test') then raise exception 'Lab cancellation failed';end if;
 begin perform public.kpm_lab_transition(h,lab,'verify',null,null);raise exception 'Cancelled order verified';exception when insufficient_privilege then null;end;
 path:=h::text||'/'||p::text||'/'||report::text||'.pdf';
 insert into public.reports(hospital_id,id,patient_id,title,object_path,uploaded_by,report_category) values(h,report,p,'Synthetic draft',path,auth.uid(),'general');
 perform public.kpm_correct_clinical_record(h,'reports',report,'amend','{"title":"Synthetic corrected draft","report_date":"2026-12-27","reason":"Synthetic title correction"}');
 perform public.kpm_correct_clinical_record(h,'reports',report,'cancel','{"reason":"Synthetic unreleased report cancellation"}');
 if not exists(select 1 from public.reports where hospital_id=h and id=report and cancelled_at is not null and not released) then raise exception 'Report cancellation failed';end if;
 if kpm_private.report_access(path,true) then raise exception 'Cancelled report remains writeable';end if;
 update public.reports set released=true where hospital_id=h and id=report;
 if found then raise exception 'Cancelled report revived';end if;
 insert into public.prescriptions(hospital_id,id,patient_id,prescriber_id,medicine,instructions,quantity_prescribed) values(h,rx,p,auth.uid(),'Synthetic prescription draft','Original',3);
 perform public.kpm_correct_clinical_record(h,'prescriptions',rx,'amend','{"medicine":"Synthetic corrected medicine","instructions":"Synthetic corrected instructions","quantity_prescribed":4,"reason":"Synthetic draft amendment"}');
 perform public.kpm_correct_clinical_record(h,'prescriptions',rx,'cancel','{"reason":"Synthetic draft cancellation"}');
 if not exists(select 1 from public.prescriptions where hospital_id=h and id=rx and cancelled_at is not null and not released and quantity_prescribed=4) then raise exception 'Rx cancellation failed';end if;
 begin perform public.kpm_edit_prescription_draft(h,rx,'Wrong','Wrong',null,null,2);raise exception 'Cancelled Rx edit accepted';exception when insufficient_privilege then null;end;
 update public.prescriptions set released=true where hospital_id=h and id=rx;
 if found then raise exception 'Cancelled Rx revived';end if;
 insert into public.followups(hospital_id,patient_id,due_at,instructions) values(h,p,now()+interval '2 days','Original') returning id into f;
 perform public.kpm_correct_clinical_record(h,'followups',f,'amend',jsonb_build_object('due_at',now()+interval '4 days','instructions','Synthetic updated followup','reason','Synthetic followup reschedule'));
 perform public.kpm_correct_clinical_record(h,'followups',f,'cancel','{"reason":"Synthetic followup cancellation"}');
 if not exists(select 1 from public.followups where hospital_id=h and id=f and cancelled_at is not null and not completed) then raise exception 'Followup cancellation failed';end if;
 update public.followups set completed=true where hospital_id=h and id=f;
 if found then raise exception 'Cancelled followup revived';end if;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000032","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000032"}',true);
do $t$begin
 begin perform public.kpm_correct_clinical_record('00000000-0000-4c00-8a00-000000000011','encounters','00000000-0000-4c00-8a00-000000000051','amend','{"clinical_note":"Wrong","reason":"Unauthorized other treating doctor"}');raise exception 'Other clinician amended consultation';exception when insufficient_privilege then null;end;
 begin perform public.kpm_correct_clinical_record('00000000-0000-4c00-8a00-000000000011','prescriptions','00000000-0000-4c00-8a00-000000000056','history','{}');raise exception 'Unselected Rx history accepted';exception when insufficient_privilege then null;end;
end;$t$;
reset role;
do $t$begin
 if (select count(*) from kpm_private.clinical_corrections where hospital_id='00000000-0000-4c00-8a00-000000000011')<12 then raise exception 'Correction ledger incomplete';end if;
 if has_table_privilege('authenticated','kpm_private.clinical_corrections','INSERT') or has_table_privilege('authenticated','kpm_private.clinical_corrections','UPDATE') or has_table_privilege('authenticated','kpm_private.clinical_corrections','DELETE') then raise exception 'Correction ledger exposed to client mutation';end if;
end;$t$;
select 'Clinical correction tests passed: demographics, reschedule, amendment, draft cancellation, immutable history and role restrictions' as result;
