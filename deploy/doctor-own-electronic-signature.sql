-- Private, per-hospital doctor-owned optional visible electronic mark.
-- Not a cryptographic signature. Existing records are not backfilled.
create function kpm_private.verified_signature_doctor(h uuid,d uuid) returns boolean language sql stable security definer set search_path='' as $f$
 select exists(select 1 from public.memberships m join public.hospitals ho on ho.id=m.hospital_id and ho.active join public.staff_profiles s on s.hospital_id=m.hospital_id and s.user_id=m.user_id and s.role=m.role join auth.users u on u.id=m.user_id where m.hospital_id=h and m.user_id=d and m.role='doctor' and m.active and u.email_confirmed_at is not null and coalesce(u.encrypted_password,'')<>'' and not coalesce(u.is_anonymous,false) and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now()) and coalesce(u.raw_app_meta_data->>'kpm_password_pending','false')<>'true' and (not kpm_private.portal_mfa_required() or exists(select 1 from auth.mfa_factors f where f.user_id=d and f.status='verified' and f.factor_type='totp')) and coalesce((select a.operation='APPROVE' from public.audit_events a where a.hospital_id=h and a.record_id=d::text and a.entity='staff_onboarding_doctor' order by a.id desc limit 1),false) and (not exists(select 1 from public.doctor_admin_grants g where g.hospital_id=h and g.user_id=d and m.role=any(g.managed_roles)) or exists(select 1 from public.doctor_admin_grants g where g.hospital_id=h and g.user_id=d and g.enabled and m.role=any(g.roles) and exists(select 1 from public.memberships a where a.hospital_id=h and a.user_id=d and a.role='hospital_admin' and a.active))))
$f$;
revoke all on function kpm_private.verified_signature_doctor(uuid,uuid) from public,anon,authenticated;
create function kpm_private.valid_signature_png(png bytea) returns boolean language plpgsql immutable set search_path='' as $f$
declare pos integer:=8; bytes integer:=octet_length(png);n bigint;typ text;idat boolean:=false;
begin
 if bytes not between 45 and 90000 or substring(png from 1 for 24)<>decode('89504e470d0a1a0a0000000d4948445200000258000000c8','hex') or get_byte(png,26)<>0 or get_byte(png,27)<>0 or get_byte(png,28) not in(0,1) then return false;end if;
 while pos+12<=bytes loop
  n:=get_byte(png,pos)::bigint*16777216+get_byte(png,pos+1)::bigint*65536+get_byte(png,pos+2)::bigint*256+get_byte(png,pos+3);
  if n>90000 or pos+12+n>bytes then return false;end if;
  typ:=encode(substring(png from pos+5 for 4),'hex');
  if typ='49484452' then if pos<>8 or n<>13 then return false;end if;
  elsif typ='49444154' then if n>0 then idat:=true;end if;
  elsif typ='49454e44' then return n=0 and idat and pos+12=bytes and substring(png from bytes-7 for 8)=decode('49454e44ae426082','hex');
  elsif typ not in('504c5445','74524e53','70485973','73524742','67414d41','6348524d') then return false;end if;
  pos:=pos+12+n::integer;
 end loop;
 return false;
end;$f$;
revoke all on function kpm_private.valid_signature_png(bytea) from public,anon,authenticated;
create table kpm_private.doctor_signature_versions(
 id bigint generated always as identity primary key,hospital_id uuid not null references public.hospitals(id),
 doctor_id uuid not null references auth.users(id),png bytea,created_at timestamptz not null default now()
);
create index doctor_signature_latest on kpm_private.doctor_signature_versions(hospital_id,doctor_id,id desc);
alter table kpm_private.doctor_signature_versions enable row level security;
revoke all on kpm_private.doctor_signature_versions from public,anon,authenticated;
create function kpm_private.doctor_signature_setting(h uuid,op text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $f$
declare actor uuid:=auth.uid();v kpm_private.doctor_signature_versions%rowtype;raw text;png_data bytea;
begin
 if not coalesce(kpm_private.clinical_ready(h),false) or not coalesce(kpm_private.verified_signature_doctor(h,actor),false) then raise exception 'Verified doctor signature settings required' using errcode='42501';end if;
 if op='get' then
  select * into v from kpm_private.doctor_signature_versions x where x.hospital_id=h and x.doctor_id=actor order by x.id desc limit 1;
  return jsonb_build_object('has_signature',v.png is not null,'png_base64',case when v.png is not null then replace(encode(v.png,'base64'),E'\n','') end,'version',v.id,'updated_at',v.created_at);
 end if;
 if not coalesce(kpm_private.subscription_current(h),false) or payload->>'consent' is distinct from 'true' then raise exception 'Explicit doctor confirmation required' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended('doctor-signature:'||h::text||':'||actor::text,0));
 if op='save' then
  raw:=payload->>'png_base64';if raw is null or length(raw)>120000 or raw !~ '^[A-Za-z0-9+/]+={0,2}$' then raise exception 'Invalid signature PNG';end if;
  png_data:=decode(raw,'base64');
  if not kpm_private.valid_signature_png(png_data) then raise exception 'Signature must be a normalized 600 x 200 PNG';end if;
 elsif op='disable' then png_data:=null;
 else raise exception 'Signature option unavailable';end if;
 insert into kpm_private.doctor_signature_versions(hospital_id,doctor_id,png) values(h,actor,png_data) returning * into v;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'doctor_signature_versions',case when png_data is null then 'DISABLE' else 'UPDATE_OWN_MARK' end,v.id::text);
 return jsonb_build_object('has_signature',v.png is not null,'version',v.id,'updated_at',v.created_at);
end;$f$;
revoke all on function kpm_private.doctor_signature_setting(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function kpm_private.doctor_signature_setting(uuid,text,jsonb) to authenticated;
create function public.kpm_doctor_signature(h uuid,op text,payload jsonb) returns jsonb language sql security invoker set search_path='' as $f$ select kpm_private.doctor_signature_setting(h,op,payload) $f$;
revoke all on function public.kpm_doctor_signature(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.kpm_doctor_signature(uuid,text,jsonb) to authenticated;

create table public.clinical_signature_attestations(
 hospital_id uuid not null references public.hospitals(id),kind text not null check(kind in('consultation','prescription','consultation_release','lab','report')),
 record_ref text not null,doctor_id uuid not null references auth.users(id),signer_name text not null,
 captured_at timestamptz not null default now(),version_id bigint references kpm_private.doctor_signature_versions(id),png_base64 text,
 record_hash text not null,primary key(hospital_id,kind,record_ref)
);
alter table public.clinical_signature_attestations enable row level security;
revoke all on public.clinical_signature_attestations from public,anon,authenticated;
grant select on public.clinical_signature_attestations to authenticated;
create function kpm_private.release_attestation_visible(h uuid,ref text,d uuid) returns boolean language sql stable security definer set search_path='' as $f$
 select coalesce(kpm_private.clinical_ready(h),false) and exists(select 1 from kpm_private.consultation_release_snapshots x where x.hospital_id=h and x.id::text=ref and x.clinician_id=d and (kpm_private.is_patient(h,x.patient_id) or (d=auth.uid() and kpm_private.has_role(h,array['doctor']::public.staff_role[]) and kpm_private.custom_module_allowed(h,'consultation') and kpm_private.assigned(h,x.patient_id,array['doctor']::public.staff_role[]))))
$f$;
revoke all on function kpm_private.release_attestation_visible(uuid,text,uuid) from public,anon,authenticated;
grant execute on function kpm_private.release_attestation_visible(uuid,text,uuid) to authenticated;
-- A lab attestation belongs to a verified result, not every PDF linked to it.
-- Bind it to the actual report release event only. Existing reports never gain a link.
create table public.report_lab_signature_bindings(
 hospital_id uuid not null,report_id uuid not null,lab_order_id uuid not null,doctor_id uuid not null references auth.users(id),record_hash text not null,
 bound_at timestamptz not null default now(),primary key(hospital_id,report_id),
 foreign key(hospital_id,report_id) references public.reports(hospital_id,id),
 foreign key(hospital_id,lab_order_id) references public.lab_orders(hospital_id,id)
);
alter table public.report_lab_signature_bindings enable row level security;
revoke all on public.report_lab_signature_bindings from public,anon,authenticated;
grant select on public.report_lab_signature_bindings to authenticated;
create function kpm_private.current_lab_mark(h uuid,i uuid,d uuid,fingerprint text) returns boolean language sql stable security definer set search_path='' as $f$
 select coalesce(kpm_private.clinical_ready(h),false) and exists(select 1 from public.lab_orders x where x.hospital_id=h and x.id=i and x.status='verified' and x.verified_by=d and md5(to_jsonb(x)::text)=fingerprint)
$f$;
revoke all on function kpm_private.current_lab_mark(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function kpm_private.current_lab_mark(uuid,uuid,uuid,text) to authenticated;
create policy bound_lab_report_read on public.report_lab_signature_bindings for select to authenticated using (
 kpm_private.current_lab_mark(hospital_id,lab_order_id,doctor_id,record_hash)
 and exists(select 1 from public.reports r where r.hospital_id=report_lab_signature_bindings.hospital_id and r.id=report_lab_signature_bindings.report_id and r.lab_order_id=report_lab_signature_bindings.lab_order_id and r.released and r.cancelled_at is null)
);
create function kpm_private.bind_lab_signature_at_release() returns trigger language plpgsql security definer set search_path='' as $f$
begin
 if new.released and not old.released and new.cancelled_at is null and new.lab_order_id is not null then
  insert into public.report_lab_signature_bindings(hospital_id,report_id,lab_order_id,doctor_id,record_hash)
  select new.hospital_id,new.id,l.id,a.doctor_id,a.record_hash from public.lab_orders l join public.clinical_signature_attestations a on a.hospital_id=l.hospital_id and a.kind='lab' and a.record_ref=l.id::text and a.doctor_id=l.verified_by and a.record_hash=md5(to_jsonb(l)::text)
  where l.hospital_id=new.hospital_id and l.patient_id=new.patient_id and l.id=new.lab_order_id and l.status='verified' on conflict do nothing;
 end if;
 return new;
end;$f$;
revoke all on function kpm_private.bind_lab_signature_at_release() from public,anon,authenticated;
create trigger bind_lab_signature_at_release after update of released on public.reports for each row execute function kpm_private.bind_lab_signature_at_release();

create policy signature_document_read on public.clinical_signature_attestations for select to authenticated using (
 kpm_private.clinical_ready(hospital_id) and
 ((kind='consultation' and exists(select 1 from public.encounters e where e.hospital_id=clinical_signature_attestations.hospital_id and e.id::text=record_ref and e.clinician_id=doctor_id and md5(to_jsonb(e)::text)=record_hash))
 or (kind='prescription' and exists(select 1 from public.prescriptions e where e.hospital_id=clinical_signature_attestations.hospital_id and e.id::text=record_ref and e.prescriber_id=doctor_id and e.released and md5(to_jsonb(e)::text)=record_hash))
 or (kind='consultation_release' and kpm_private.release_attestation_visible(hospital_id,record_ref,doctor_id))
 or (kind='lab' and exists(select 1 from public.lab_orders e where e.hospital_id=clinical_signature_attestations.hospital_id and e.id::text=record_ref and e.verified_by=doctor_id and md5(to_jsonb(e)::text)=record_hash))
 or (kind='lab' and exists(select 1 from public.report_lab_signature_bindings b where b.hospital_id=clinical_signature_attestations.hospital_id and b.lab_order_id::text=record_ref and b.doctor_id=clinical_signature_attestations.doctor_id and b.record_hash=clinical_signature_attestations.record_hash))
 or (kind='report' and exists(select 1 from public.reports e where e.hospital_id=clinical_signature_attestations.hospital_id and e.id::text=record_ref and e.uploaded_by=doctor_id and e.released and md5(to_jsonb(e)::text)=record_hash)))
);
create function kpm_private.capture_document_mark(h uuid,k text,ref text,d uuid,name text,fingerprint text) returns void language plpgsql security definer set search_path='' as $f$
declare v kpm_private.doctor_signature_versions%rowtype;
begin
 if d is distinct from auth.uid() or not coalesce(kpm_private.verified_signature_doctor(h,d),false) or name is null or length(btrim(name))=0 then raise exception 'Original verified doctor required' using errcode='42501';end if;
 select * into v from kpm_private.doctor_signature_versions x where x.hospital_id=h and x.doctor_id=d order by x.id desc limit 1;
 insert into public.clinical_signature_attestations(hospital_id,kind,record_ref,doctor_id,signer_name,version_id,png_base64,record_hash) values(h,k,ref,d,name,v.id,case when v.png is not null then replace(encode(v.png,'base64'),E'\n','') end,fingerprint) on conflict do nothing;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,d,'clinical_signature_attestations','EXPLICIT_SIGN',k||':'||ref);
end;$f$;
revoke all on function kpm_private.capture_document_mark(uuid,text,text,uuid,text,text) from public,anon,authenticated;
create function kpm_private.sign_clinical_action(h uuid,op text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $f$
declare actor uuid:=auth.uid();r jsonb;i uuid;e uuid;expected uuid[];name text;fingerprint text;rep public.reports%rowtype;rel bigint;
begin
 if payload->>'consent' is distinct from 'true' or not coalesce(kpm_private.clinical_ready(h),false) or not coalesce(kpm_private.subscription_current(h),false) or not coalesce(kpm_private.verified_signature_doctor(h,actor),false) then raise exception 'Verified doctor and explicit signing confirmation required' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended('doctor-signature:'||h::text||':'||actor::text,0));
 if op='consultation' then
  r:=public.kpm_consultation_workflow(h,'record',payload-'consent');i:=(r->>'encounter_id')::uuid;
  select s.display_name,md5(to_jsonb(x)::text) into name,fingerprint from public.encounters x join public.consultation_signers s on s.hospital_id=x.hospital_id and s.encounter_id=x.id and s.clinician_id=x.clinician_id where x.hospital_id=h and x.id=i and x.clinician_id=actor;
  perform kpm_private.capture_document_mark(h,'consultation',i::text,actor,name,fingerprint);
 elsif op='prescription' or op='prescription_group' then
  if op='prescription' then i:=(payload->>'id')::uuid;perform public.kpm_send_prescription_to_pharmacy(h,i);expected:=array[i];r:=jsonb_build_object('id',i);
  else e:=(payload->>'encounter_id')::uuid;select array_agg(x::uuid) into expected from jsonb_array_elements_text(payload->'expected') x;r:=public.kpm_send_consultation_prescriptions(h,e,expected);end if;
  foreach i in array expected loop
   select s.display_name,md5(to_jsonb(x)::text) into name,fingerprint from public.prescriptions x join public.prescription_signers s on s.hospital_id=x.hospital_id and s.prescription_id=x.id and s.prescriber_id=x.prescriber_id where x.hospital_id=h and x.id=i and x.prescriber_id=actor and x.released;
   perform kpm_private.capture_document_mark(h,'prescription',i::text,actor,name,fingerprint);
  end loop;
 elsif op='consultation_release' then
  e:=(payload->>'encounter_id')::uuid;r:=public.kpm_release_consultation(h,e);rel:=(r->>'release_id')::bigint;
  -- Existing historical release is never backfilled with a newer signature.
  if r->>'already_released'='false' then
   select x.snapshot->>'signer_name',md5(x.snapshot::text) into name,fingerprint from kpm_private.consultation_release_snapshots x where x.hospital_id=h and x.id=rel and x.clinician_id=actor;
   perform kpm_private.capture_document_mark(h,'consultation_release',rel::text,actor,name,fingerprint);
  end if;
 elsif op='lab_verify' then
  i:=(payload->>'id')::uuid;perform public.kpm_lab_transition(h,i,'verify',null,null);
  select s.display_name,md5(to_jsonb(x)::text) into name,fingerprint from public.lab_orders x join public.staff_profiles s on s.hospital_id=x.hospital_id and s.user_id=x.verified_by and s.role='doctor' where x.hospital_id=h and x.id=i and x.verified_by=actor and x.status='verified';
  perform kpm_private.capture_document_mark(h,'lab',i::text,actor,name,fingerprint);r:=jsonb_build_object('id',i);
 elsif op='report_release' then
  i:=(payload->>'id')::uuid;select * into rep from public.reports x where x.hospital_id=h and x.id=i and x.uploaded_by=actor and not x.released and x.cancelled_at is null for update;
  if not found or not kpm_private.assigned(h,rep.patient_id,array['doctor']::public.staff_role[]) or not (kpm_private.custom_module_allowed(h,'reports') or (rep.report_category='consultation' and kpm_private.custom_module_allowed(h,'consultation')) or (rep.report_category='laboratory' and kpm_private.custom_module_allowed(h,'lab'))) or not exists(select 1 from storage.objects o where o.bucket_id='kpm-medical-reports' and o.name=rep.object_path) or (rep.lab_order_id is not null and not exists(select 1 from public.lab_orders l where l.hospital_id=h and l.id=rep.lab_order_id and l.patient_id=rep.patient_id and l.status='verified')) then raise exception 'Authorized doctor-authored report required' using errcode='42501';end if;
  update public.reports x set released=true where x.hospital_id=h and x.id=i returning md5(to_jsonb(x)::text) into fingerprint;
  select s.display_name into name from public.staff_profiles s where s.hospital_id=h and s.user_id=actor and s.role='doctor';
  perform kpm_private.capture_document_mark(h,'report',i::text,actor,name,fingerprint);r:=jsonb_build_object('id',i);
 else raise exception 'Clinical signing action unavailable';end if;
 return r;
end;$f$;
revoke all on function kpm_private.sign_clinical_action(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function kpm_private.sign_clinical_action(uuid,text,jsonb) to authenticated;
create function public.kpm_sign_clinical_action(h uuid,op text,payload jsonb) returns jsonb language sql security invoker set search_path='' as $f$ select kpm_private.sign_clinical_action(h,op,payload) $f$;
revoke all on function public.kpm_sign_clinical_action(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.kpm_sign_clinical_action(uuid,text,jsonb) to authenticated;
