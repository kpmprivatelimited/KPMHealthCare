-- Synthetic only; run after clinical-workspace-refinements fixture in a rollback transaction.
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000021"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';doc uuid:='00000000-0000-4c00-8a00-000000000022';a uuid;p uuid;b uuid;begin
 a:=public.kpm_book_routed_appointment(h,'new',jsonb_build_object('full_name','Synthetic Appointment MRN','doctor_id',doc,'scheduled_at',now()+interval '61 hours'));
 select patient_id into p from public.appointments where hospital_id=h and id=a;
 if p is null or not exists(select 1 from public.patients where hospital_id=h and id=p and mrn~'^KPM-[A-F0-9]{16}$') then raise exception 'Fresh appointment did not generate MRN';end if;
 b:=public.kpm_book_routed_appointment(h,'existing',jsonb_build_object('patient_id',p,'doctor_id',doc,'scheduled_at',now()+interval '62 hours'));
 if a=b or (select count(*) from public.appointments where hospital_id=h and patient_id=p)<>2 then raise exception 'Returning patient booking failed';end if;
 if (select count(*) from public.patients where hospital_id=h and full_name='Synthetic Appointment MRN')<>1 then raise exception 'Patient duplicated on repeat booking';end if;
 if not exists(select 1 from public.care_assignments where hospital_id=h and patient_id=p and user_id=doc and active) then raise exception 'Automatic doctor routing failed';end if;
end;$t$;
reset role;
select 'Fresh and returning appointment routing, generated MRN and no duplicate patient passed' as result;
