-- Automatically assign a hospital-scoped medical record number on new inserts;
-- existing MRNs are not rewritten. Explicit external/legacy MRNs remain valid.
create or replace function kpm_private.patient_mrn_on_insert() returns trigger language plpgsql security definer set search_path='' as $f$
begin
 if current_setting('role',true)='authenticated' and (not coalesce(kpm_private.clinical_ready(new.hospital_id),false) or not coalesce(kpm_private.custom_module_allowed(new.hospital_id,'patients'),false) or not coalesce(kpm_private.has_role(new.hospital_id,array['hospital_admin','receptionist']::public.staff_role[]),false)) then raise exception 'Patient registration unavailable' using errcode='42501';end if;
 perform 1 from public.hospitals where id=new.hospital_id for update;
 if not found then raise exception 'Hospital unavailable';end if;
 new.mrn:=btrim(coalesce(new.mrn,''));
 if new.mrn='' then
  loop
   new.mrn:='KPM-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,16));
   exit when not exists(select 1 from public.patients p where p.hospital_id=new.hospital_id and lower(btrim(p.mrn))=lower(new.mrn));
  end loop;
 elsif length(new.mrn)>100 or new.mrn ~ '[[:cntrl:]]' then raise exception 'Invalid medical record number';
 elsif exists(select 1 from public.patients p where p.hospital_id=new.hospital_id and lower(btrim(p.mrn))=lower(new.mrn)) then raise exception 'Medical record number already exists; select the existing patient' using errcode='23505';
 end if;
 return new;
end;$f$;
revoke all on function kpm_private.patient_mrn_on_insert() from public,anon,authenticated;
create trigger patient_mrn_on_insert before insert on public.patients for each row execute function kpm_private.patient_mrn_on_insert();
create function kpm_private.patient_directory_action(h uuid,op text,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare p uuid;d uuid;result jsonb;
begin
 if not kpm_private.clinical_ready(h) or not kpm_private.custom_module_allowed(h,'patients') or not kpm_private.has_role(h,array['hospital_admin','receptionist']::public.staff_role[]) then raise exception 'Authorized hospital patient directory required' using errcode='42501';end if;
 if op='register' then
  if length(btrim(coalesce(payload->>'full_name',''))) not between 2 and 150 or coalesce(payload->>'full_name','') ~ '[[:cntrl:]]' or nullif(payload->>'date_of_birth','')::date>current_date or length(payload->>'phone')>64 or length(payload->>'email')>254 then raise exception 'Check patient name, birth date and contact details';end if;
  insert into public.patients(hospital_id,mrn,full_name,date_of_birth,phone,email) values(h,nullif(btrim(payload->>'mrn'),''),btrim(payload->>'full_name'),nullif(payload->>'date_of_birth','')::date,nullif(btrim(payload->>'phone'),''),nullif(btrim(payload->>'email'),'')) returning jsonb_build_object('id',id,'mrn',mrn) into result;
  return result;
 end if;
 if not kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]) then raise exception 'Hospital Admin doctor assignment required' using errcode='42501';end if;
 if op='doctors' then
  return coalesce((select jsonb_agg(jsonb_build_object('user_id',s.user_id,'display_name',s.display_name) order by s.display_name,s.user_id) from public.staff_profiles s where s.hospital_id=h and s.role='doctor' and kpm_private.active_consultation_doctor(h,s.user_id)),'[]'::jsonb);
 elsif op='assign' then
  p:=(payload->>'patient_id')::uuid;d:=(payload->>'doctor_id')::uuid;
  if not exists(select 1 from public.patients where hospital_id=h and id=p) or not kpm_private.active_consultation_doctor(h,d) then raise exception 'Select this hospital’s patient and an eligible doctor' using errcode='42501';end if;
  insert into public.care_assignments(hospital_id,patient_id,user_id,active) values(h,p,d,true) on conflict(hospital_id,patient_id,user_id) do update set active=true where not care_assignments.active;
  return jsonb_build_object('patient_id',p,'doctor_id',d);
 end if;
 raise exception 'Patient directory option unavailable';
end;$f$;
revoke all on function kpm_private.patient_directory_action(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function kpm_private.patient_directory_action(uuid,text,jsonb) to authenticated;
create function public.kpm_patient_directory(h uuid,op text,payload jsonb) returns jsonb language sql security invoker set search_path='' as $f$ select kpm_private.patient_directory_action(h,op,payload) $f$;
revoke all on function public.kpm_patient_directory(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.kpm_patient_directory(uuid,text,jsonb) to authenticated;
