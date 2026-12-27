-- Hospital-local Custom Role. The selected modules are a server-side allowlist,
-- not a replacement for the existing verified/assigned clinical role requirements.
create table public.custom_staff_roles (
 hospital_id uuid not null references public.hospitals(id),
 user_id uuid not null references auth.users(id),
 modules text[] not null,
 qualification_reference text,
 qualification_verified_by uuid references auth.users(id),
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 primary key(hospital_id,user_id),
 check(cardinality(modules) between 1 and 10),
 check(modules <@ array['patients','appointments','consultation','lab','reports','prescriptions','pharmacy','followups','billing','notifications']::text[])
);
alter table public.custom_staff_roles enable row level security;
revoke all on public.custom_staff_roles from public,anon,authenticated;
grant select,insert on public.custom_staff_roles to service_role;

create function kpm_private.custom_module_allowed(h uuid,module_name text) returns boolean
language sql stable security definer set search_path='' as $f$
 select auth.uid() is not null and not exists(
  select 1 from public.custom_staff_roles c where c.hospital_id=h and c.user_id=auth.uid() and not (module_name=any(c.modules))
 );
$f$;
revoke all on function kpm_private.custom_module_allowed(uuid,text) from public,anon,authenticated;
grant execute on function kpm_private.custom_module_allowed(uuid,text) to authenticated;

-- The service-only call stages the complete role set atomically. It rechecks
-- the approved hospital administrator, the released hospital and a new target.
create function public.kpm_stage_custom_staff(h uuid,target uuid,actor uuid,requested text[],qualification text,verified boolean) returns void
language plpgsql security definer set search_path='' as $f$
declare roles public.staff_role[]; selected text[];
begin
 if h is null or target is null or actor is null or actor=target
  or not exists(select 1 from public.memberships m join public.hospitals x on x.id=m.hospital_id where m.hospital_id=h and m.user_id=actor and m.role='hospital_admin' and m.active and x.active)
  or (select a.operation from public.audit_events a where a.hospital_id=h and a.record_id=actor::text and entity='hospital_admin_onboarding' order by id desc limit 1) is distinct from 'APPROVE'
  or exists(select 1 from public.memberships m where m.user_id=target)
  or exists(select 1 from public.platform_admins p where p.user_id=target) then raise exception 'Authorized hospital administrator and new employee required' using errcode='42501';end if;
 if requested is null or cardinality(requested) not between 1 and 10 or array_position(requested,null) is not null or not (requested <@ array['patients','appointments','consultation','lab','reports','prescriptions','pharmacy','followups','billing','notifications']::text[]) then raise exception 'Select supported modules';end if;
 select array_agg(distinct m order by m) into selected from unnest(requested) m;
 select array_agg(distinct case
  when m in ('patients','appointments','notifications') then 'receptionist'::public.staff_role
  when m in ('consultation','prescriptions') then 'doctor'::public.staff_role
  when m in ('lab','reports') then 'lab_technician'::public.staff_role
  when m='pharmacy' then 'pharmacist'::public.staff_role
  when m='followups' then 'nurse'::public.staff_role
  when m='billing' then 'accountant'::public.staff_role end) into roles from unnest(selected) m;
 if roles && array['doctor','nurse','pharmacist','lab_technician']::public.staff_role[]
  and (verified is distinct from true or coalesce(length(btrim(qualification)),0) not between 5 and 240 or qualification ~ '[[:cntrl:]]')
  then raise exception 'Independently verify all selected clinical qualifications and provide a credential reference';end if;
 if (select count(*) from public.memberships m where m.hospital_id=h and m.role in ('doctor','nurse','pharmacist','lab_technician','receptionist','accountant'))+cardinality(roles)>50 then raise exception 'Staff role directory limit reached';end if;
 insert into public.custom_staff_roles(hospital_id,user_id,modules,qualification_reference,qualification_verified_by,created_by)
 values(h,target,selected,case when roles && array['doctor','nurse','pharmacist','lab_technician']::public.staff_role[] then btrim(qualification) end,case when roles && array['doctor','nurse','pharmacist','lab_technician']::public.staff_role[] then actor end,actor);
 insert into public.memberships(hospital_id,user_id,role,active) select h,target,r,false from unnest(roles) r;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'custom_staff_role','STAGE',target::text);
end;$f$;
revoke all on function public.kpm_stage_custom_staff(uuid,uuid,uuid,text[],text,boolean) from public,anon,authenticated;
grant execute on function public.kpm_stage_custom_staff(uuid,uuid,uuid,text[],text,boolean) to service_role;

-- One approval/revocation covers every staged responsibility, using the
-- pre-existing verification, role, identity and clinical release checks.
create function kpm_private.review_custom_staff(h uuid,target uuid,activate boolean,display text) returns void
language plpgsql security definer set search_path='' as $f$
declare r public.staff_role;
begin
 if activate is null or target=auth.uid() or not kpm_private.clinical_ready(h) or not kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]) then raise exception 'Not authorized' using errcode='42501';end if;
 perform 1 from public.custom_staff_roles where hospital_id=h and user_id=target for update;
 if not found then raise exception 'Custom staff account unavailable';end if;
 perform 1 from public.memberships m where m.hospital_id=h and m.user_id=target and m.role in ('doctor','nurse','pharmacist','lab_technician','receptionist','accountant') for update;
 if not found then raise exception 'Staged roles unavailable';end if;
 if activate then
  if display is null or length(btrim(display)) not between 2 and 100
    or not exists(select 1 from auth.users where id=target and email_confirmed_at is not null and coalesce(encrypted_password,'')<>'' and not coalesce(is_anonymous,false)
      and coalesce(raw_app_meta_data->>'kpm_password_pending','false')<>'true')
    or (kpm_private.portal_mfa_required() and not exists(select 1 from auth.mfa_factors where user_id=target and status='verified' and factor_type='totp'))
    then raise exception 'Staff must verify account and authenticator, with a display name';end if;
 end if;
 for r in select m.role from public.memberships m where m.hospital_id=h and m.user_id=target and m.role in ('doctor','nurse','pharmacist','lab_technician','receptionist','accountant') order by m.role loop
  if activate then
   insert into public.staff_profiles(hospital_id,user_id,role,display_name) values(h,target,r,btrim(display)) on conflict(hospital_id,user_id,role) do update set display_name=excluded.display_name;
  end if;
  update public.memberships set active=activate where hospital_id=h and user_id=target and role=r;
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'staff_onboarding_'||r::text,case when activate then 'APPROVE' else 'REVOKE' end,target::text);
 end loop;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,auth.uid(),'custom_staff_role',case when activate then 'APPROVE' else 'REVOKE' end,target::text);
end;$f$;
revoke all on function kpm_private.review_custom_staff(uuid,uuid,boolean,text) from public,anon,authenticated;
grant execute on function kpm_private.review_custom_staff(uuid,uuid,boolean,text) to authenticated;
create function public.kpm_review_custom_staff(h uuid,target uuid,activate boolean,display text) returns void language sql security invoker set search_path='' as $f$ select kpm_private.review_custom_staff(h,target,activate,display) $f$;
revoke all on function public.kpm_review_custom_staff(uuid,uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.kpm_review_custom_staff(uuid,uuid,boolean,text) to authenticated;

-- Restrictive RLS policies are additive: existing role and assignment policies
-- still apply. Shared patient/lookup records are available only as required.
create policy custom_patients_select on public.patients as restrictive for select to authenticated
 using (kpm_private.custom_module_allowed(hospital_id,'patients') or kpm_private.custom_module_allowed(hospital_id,'appointments') or kpm_private.custom_module_allowed(hospital_id,'consultation') or kpm_private.custom_module_allowed(hospital_id,'lab') or kpm_private.custom_module_allowed(hospital_id,'reports') or kpm_private.custom_module_allowed(hospital_id,'prescriptions') or kpm_private.custom_module_allowed(hospital_id,'pharmacy') or kpm_private.custom_module_allowed(hospital_id,'followups') or kpm_private.custom_module_allowed(hospital_id,'billing'));
create policy custom_patients_insert on public.patients as restrictive for insert to authenticated with check (kpm_private.custom_module_allowed(hospital_id,'patients'));
create policy custom_patients_update on public.patients as restrictive for update to authenticated using (kpm_private.custom_module_allowed(hospital_id,'patients')) with check (kpm_private.custom_module_allowed(hospital_id,'patients'));
create policy custom_appointments on public.appointments as restrictive for all to authenticated using (kpm_private.custom_module_allowed(hospital_id,'appointments')) with check (kpm_private.custom_module_allowed(hospital_id,'appointments'));
create policy custom_encounters on public.encounters as restrictive for all to authenticated using (kpm_private.custom_module_allowed(hospital_id,'consultation')) with check (kpm_private.custom_module_allowed(hospital_id,'consultation'));
create policy custom_lab on public.lab_orders as restrictive for all to authenticated using (kpm_private.custom_module_allowed(hospital_id,'lab') or kpm_private.custom_module_allowed(hospital_id,'reports')) with check (kpm_private.custom_module_allowed(hospital_id,'lab'));
create policy custom_rx_select on public.prescriptions as restrictive for select to authenticated using (kpm_private.custom_module_allowed(hospital_id,'prescriptions') or (released and kpm_private.custom_module_allowed(hospital_id,'pharmacy')));
create policy custom_rx_insert on public.prescriptions as restrictive for insert to authenticated with check (kpm_private.custom_module_allowed(hospital_id,'prescriptions'));
create policy custom_rx_update on public.prescriptions as restrictive for update to authenticated using (kpm_private.custom_module_allowed(hospital_id,'prescriptions')) with check (kpm_private.custom_module_allowed(hospital_id,'prescriptions'));
create policy custom_followups on public.followups as restrictive for all to authenticated using (kpm_private.custom_module_allowed(hospital_id,'followups')) with check (kpm_private.custom_module_allowed(hospital_id,'followups'));
create policy custom_reports on public.reports as restrictive for all to authenticated using (kpm_private.custom_module_allowed(hospital_id,'reports') or (report_category='consultation' and kpm_private.custom_module_allowed(hospital_id,'consultation')) or (report_category='laboratory' and kpm_private.custom_module_allowed(hospital_id,'lab'))) with check (kpm_private.custom_module_allowed(hospital_id,'reports') or (report_category='consultation' and kpm_private.custom_module_allowed(hospital_id,'consultation')) or (report_category='laboratory' and kpm_private.custom_module_allowed(hospital_id,'lab')));
create policy custom_pharmacy_batches on public.pharmacy_batches as restrictive for all to authenticated using (kpm_private.custom_module_allowed(hospital_id,'pharmacy')) with check (kpm_private.custom_module_allowed(hospital_id,'pharmacy'));
create policy custom_pharmacy_dispense on public.pharmacy_dispensations as restrictive for all to authenticated using (kpm_private.custom_module_allowed(hospital_id,'pharmacy')) with check (kpm_private.custom_module_allowed(hospital_id,'pharmacy'));
create policy custom_invoices on public.invoices as restrictive for all to authenticated using (kpm_private.custom_module_allowed(hospital_id,'billing')) with check (kpm_private.custom_module_allowed(hospital_id,'billing'));
create policy custom_invoice_items on public.invoice_items as restrictive for all to authenticated using (kpm_private.custom_module_allowed(hospital_id,'billing')) with check (kpm_private.custom_module_allowed(hospital_id,'billing'));
create policy custom_payments on public.payments as restrictive for all to authenticated using (kpm_private.custom_module_allowed(hospital_id,'billing')) with check (kpm_private.custom_module_allowed(hospital_id,'billing'));
create policy custom_notifications on public.notifications as restrictive for all to authenticated using (kpm_private.custom_module_allowed(hospital_id,'notifications')) with check (kpm_private.custom_module_allowed(hospital_id,'notifications'));

-- Definer RPCs bypass table RLS and need independent module checks. Apply a
-- fixed guard to the existing function definitions, retaining signatures,
-- security characteristics, grants and all original role/assignment checks.
do $guard$
declare f record;definition text;condition text;marker text;
begin
 for f in select p.oid,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='kpm_private' and p.proname in ('book_appointment_contact','update_patient_contact','patient_portal_hospital_action','lab_catalog_action','lab_result_details','lab_transition','edit_prescription_draft','pharmacy_inventory_action','pharmacy_bill','pharmacy_payment','dispense','clinical_charges','issue_service_invoice','issue_invoice','confirm_payment','demo_invoice','demo_payment','review_demo_upi')
 loop
  condition:=case f.proname
   when 'book_appointment_contact' then 'kpm_private.custom_module_allowed(h,''appointments'')'
   when 'update_patient_contact' then 'kpm_private.custom_module_allowed(h,''patients'') or kpm_private.custom_module_allowed(h,''appointments'')'
   when 'patient_portal_hospital_action' then 'kpm_private.custom_module_allowed(h,''appointments'')'
   when 'lab_catalog_action' then 'kpm_private.custom_module_allowed(h,''lab'')'
   when 'lab_result_details' then 'kpm_private.custom_module_allowed(h,''lab'')'
   when 'lab_transition' then 'kpm_private.custom_module_allowed(h,''lab'')'
   when 'edit_prescription_draft' then 'kpm_private.custom_module_allowed(h,''prescriptions'')'
   when 'pharmacy_inventory_action' then 'kpm_private.custom_module_allowed(h,''pharmacy'') or (op=''catalog'' and kpm_private.custom_module_allowed(h,''prescriptions''))'
   when 'pharmacy_bill' then 'kpm_private.custom_module_allowed(h,''pharmacy'')'
   when 'pharmacy_payment' then 'kpm_private.custom_module_allowed(h,''pharmacy'')'
   when 'dispense' then 'kpm_private.custom_module_allowed(h,''pharmacy'')'
   else 'kpm_private.custom_module_allowed(h,''billing'')' end;
  definition:=pg_get_functiondef(f.oid);
  marker:=E'\nbegin\n';
  if strpos(lower(definition),marker)=0 then raise exception 'Unable to guard function %',f.proname;end if;
  definition:=regexp_replace(definition,E'\nbegin\n',E'\nbegin\n if not ('||condition||') then raise exception ''Module not authorized'' using errcode=''42501'';end if;'||E'\n','i');
  execute definition;
 end loop;
end;$guard$;

-- Apply after dynamic-upi-qr.sql. Narrow the effective billing role to the
-- selected module: pharmacy-only staff may see/collect assigned pharmacy bills,
-- never any unrelated service invoice, even if a combined user has other roles.
do $guard$
declare definition text; old_fragment text;
begin
 definition:=pg_get_functiondef('kpm_private.billing_counter_action(uuid,text,jsonb)'::regprocedure);
 old_fragment:='accounts:=kpm_private.has_role(h,array[''accountant'']::public.staff_role[]);';
 if strpos(definition,old_fragment)=0 then raise exception 'Billing counter role guard unavailable';end if;
 definition:=replace(definition,old_fragment,'accounts:=kpm_private.has_role(h,array[''accountant'']::public.staff_role[]) and kpm_private.custom_module_allowed(h,''billing'');');
 old_fragment:='pharmacy:=kpm_private.has_role(h,array[''pharmacist'']::public.staff_role[]);';
 if strpos(definition,old_fragment)=0 then raise exception 'Pharmacy counter role guard unavailable';end if;
 definition:=replace(definition,old_fragment,'pharmacy:=kpm_private.has_role(h,array[''pharmacist'']::public.staff_role[]) and kpm_private.custom_module_allowed(h,''pharmacy'');');
 execute definition;
 definition:=pg_get_functiondef('kpm_private.hospital_upi_action(uuid,text,jsonb)'::regprocedure);
 old_fragment:='editor:=kpm_private.has_role(h,array[''hospital_admin'']::public.staff_role[]);';
 if strpos(definition,old_fragment)=0 then raise exception 'UPI role guard unavailable';end if;
 definition:=replace(definition,old_fragment,old_fragment||E'\n if not (kpm_private.custom_module_allowed(h,''billing'') or kpm_private.custom_module_allowed(h,''pharmacy'')) then raise exception ''Module not authorized'' using errcode=''42501'';end if;');
 old_fragment:='if not kpm_private.has_role(h,array[''accountant'']::public.staff_role[]) then';
 if strpos(definition,old_fragment)=0 then raise exception 'UPI invoice scope guard unavailable';end if;
 definition:=replace(definition,old_fragment,'if not (kpm_private.has_role(h,array[''accountant'']::public.staff_role[]) and kpm_private.custom_module_allowed(h,''billing'')) then');
 old_fragment:='if not exists(select 1 from public.pharmacy_dispensations d where d.hospital_id=h and d.invoice_id=invoice_key)';
 if strpos(definition,old_fragment)=0 then raise exception 'UPI pharmacy scope guard unavailable';end if;
 definition:=replace(definition,old_fragment,'if not kpm_private.custom_module_allowed(h,''pharmacy'') or not exists(select 1 from public.pharmacy_dispensations d where d.hospital_id=h and d.invoice_id=invoice_key)');
 execute definition;
end;$guard$;

-- Match the metadata role/module restriction at the Storage definer boundary.
-- A consultation-only employee can access linked consultation documents but
-- not a lab or general report even if their underlying doctor role allows it.
create or replace function kpm_private.report_access(path text,writing boolean) returns boolean
language sql stable security definer set search_path='' as $f$
 select exists(select 1 from public.reports r where r.object_path=path and
 (kpm_private.custom_module_allowed(r.hospital_id,'reports') or (r.report_category='consultation' and kpm_private.custom_module_allowed(r.hospital_id,'consultation')) or (r.report_category='laboratory' and kpm_private.custom_module_allowed(r.hospital_id,'lab'))) and
 (not writing or (not r.released and r.uploaded_by=auth.uid())) and
 (case when r.encounter_id is not null then
  kpm_private.assigned(r.hospital_id,r.patient_id,array['doctor']::public.staff_role[])
  or (not writing and (kpm_private.assigned(r.hospital_id,r.patient_id,array['nurse']::public.staff_role[]) or (r.released and kpm_private.is_patient(r.hospital_id,r.patient_id))))
 else
  kpm_private.assigned(r.hospital_id,r.patient_id,array['doctor','lab_technician']::public.staff_role[])
  or (not writing and (kpm_private.assigned(r.hospital_id,r.patient_id,array['nurse']::public.staff_role[]) or (r.released and kpm_private.is_patient(r.hospital_id,r.patient_id))))
 end));
$f$;
create or replace function kpm_private.hospital_upi_qr_access(path text,writing boolean) returns boolean
language plpgsql stable security definer set search_path='' as $f$
declare h uuid;
begin
 if path is null or path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}[.](png|jpg)$' then return false;end if;
 begin h:=split_part(path,'/',1)::uuid;exception when invalid_text_representation then return false;end;
 if not kpm_private.clinical_ready(h) or not (kpm_private.custom_module_allowed(h,'billing') or kpm_private.custom_module_allowed(h,'pharmacy')) then return false;end if;
 if writing then return kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]);end if;
 return kpm_private.has_role(h,array['hospital_admin','accountant','pharmacist']::public.staff_role[]) and exists(select 1 from kpm_private.hospital_upi_settings where hospital_id=h and qr_path=path and enabled);
end;$f$;
-- Legacy demo claim helper cannot expose billing when Billing was unselected.
create or replace function kpm_private.invoice_read(h uuid,i uuid) returns boolean
language sql stable security definer set search_path='' as $f$
 select kpm_private.custom_module_allowed(h,'billing') and exists(select 1 from public.invoices where hospital_id=h and id=i and
 (kpm_private.has_role(h,array['accountant']::public.staff_role[]) or
 (status='issued' and kpm_private.is_patient(h,patient_id))))
$f$;

-- Every Custom account is activated or revoked as an atomic group, not one
-- membership at a time through the legacy normal staff RPC.
create function kpm_private.is_custom_staff_target(h uuid,target uuid) returns boolean
language sql stable security definer set search_path='' as $f$
 select kpm_private.has_role(h,array['hospital_admin']::public.staff_role[]) and exists(select 1 from public.custom_staff_roles where hospital_id=h and user_id=target)
$f$;
revoke all on function kpm_private.is_custom_staff_target(uuid,uuid) from public,anon,authenticated;
grant execute on function kpm_private.is_custom_staff_target(uuid,uuid) to authenticated;
create or replace function public.kpm_review_active_staff(h uuid,target uuid,r public.staff_role,activate boolean,display text) returns void
language plpgsql security invoker set search_path='' as $f$
begin
 if kpm_private.is_custom_staff_target(h,target) then raise exception 'Review Custom Role as a complete group' using errcode='42501';end if;
 perform kpm_private.review_active_staff(h,target,r,activate,display);
end;$f$;

-- The private normal reviewer cannot be used to bypass atomic group review.
do $guard$
declare definition text;
begin
 definition:=pg_get_functiondef('kpm_private.review_active_staff(uuid,uuid,public.staff_role,boolean,text)'::regprocedure);
 if strpos(lower(definition),E'\nbegin\n')=0 then raise exception 'Staff reviewer guard unavailable';end if;
 definition:=regexp_replace(definition,E'\nbegin\n',E'\nbegin\n if kpm_private.is_custom_staff_target(h,target) then raise exception ''Review Custom Role as a complete group'' using errcode=''42501'';end if;\n','i');
 execute definition;
end;$guard$;
