-- Cosmetic hospital profile: no changes to registered identity, users, or clinical signatures.
-- One bounded raster logo per hospital, no public storage, no signed URLs or external requests.
create table kpm_private.hospital_profile (
 hospital_id uuid primary key references public.hospitals(id),
 primary_doctor_display_name text check(primary_doctor_display_name is null or length(primary_doctor_display_name) between 2 and 100),
 logo_png bytea check(logo_png is null or (octet_length(logo_png) between 33 and 131072 and substring(logo_png from 1 for 16)=decode('89504e470d0a1a0a0000000d49484452','hex'))),
 updated_by uuid not null,updated_at timestamptz not null default now()
);
alter table kpm_private.hospital_profile enable row level security;
revoke all on kpm_private.hospital_profile from public,anon,authenticated;
create function kpm_private.hospital_profile_action(h uuid,op text,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare a uuid:=auth.uid(); editor boolean; staff boolean; patient boolean; registered text; name text; doctor text; logo bytea; logo_action text; raw text; w bigint; ht bigint;
begin
 if a is null or h is null or not kpm_private.patient_portal_session() then raise exception 'Verified account required' using errcode='42501';end if;
 editor:=coalesce(kpm_private.release_document_actor(h)='hospital',false);
 staff:=exists(select 1 from public.memberships m join public.hospitals x on x.id=m.hospital_id where m.hospital_id=h and m.user_id=a and m.active and m.role<>'patient' and x.active);
 patient:=kpm_private.patient_portal_person(a) and kpm_private.patient_portal_hospital(h)
  and exists(select 1 from public.patient_accounts p join public.memberships m on m.hospital_id=p.hospital_id and m.user_id=p.user_id and m.role='patient' and m.active where p.hospital_id=h and p.user_id=a);
 if not (editor or staff or patient) then raise exception 'Hospital profile unavailable' using errcode='42501';end if;
 select x.name into registered from public.hospitals x where x.id=h;
 if registered is null then raise exception 'Hospital unavailable' using errcode='42501';end if;
 if op='save' then
  if not editor then raise exception 'Only the authorized Hospital Admin may edit the hospital profile' using errcode='42501';end if;
  if not payload ? 'display_name' or not payload ? 'primary_doctor' then raise exception 'Complete the profile fields';end if;
  name:=btrim(coalesce(payload->>'display_name',''));doctor:=nullif(btrim(coalesce(payload->>'primary_doctor','')),'');
  if name<>'' and (length(name) not between 2 and 100 or name ~ '[[:cntrl:]]') then raise exception 'Enter a hospital display name of 2 to 100 characters';end if;
  if doctor is not null and (length(doctor) not between 2 and 100 or doctor ~ '[[:cntrl:]]') then raise exception 'Enter a primary doctor display name of 2 to 100 characters';end if;
  logo_action:=coalesce(payload->>'logo_action','keep');
  if logo_action not in ('keep','remove','replace') then raise exception 'Invalid logo action';end if;
  if logo_action='replace' then
   raw:=payload->>'logo_png';if raw is null or length(raw)>174764 or raw !~ '^[A-Za-z0-9+/]+={0,2}$' then raise exception 'Choose a PNG logo up to 128 KiB';end if;
   begin logo:=decode(raw,'base64');exception when others then raise exception 'Invalid PNG encoding';end;
   if octet_length(logo) not between 33 and 131072 or substring(logo from 1 for 16)<>decode('89504e470d0a1a0a0000000d49484452','hex') or substring(logo from octet_length(logo)-11 for 12)<>decode('0000000049454e44ae426082','hex') then raise exception 'Only a valid bounded PNG logo is accepted';end if;
   w:=get_byte(logo,16)::bigint*16777216+get_byte(logo,17)*65536+get_byte(logo,18)*256+get_byte(logo,19);
   ht:=get_byte(logo,20)::bigint*16777216+get_byte(logo,21)*65536+get_byte(logo,22)*256+get_byte(logo,23);
   if w not between 1 and 384 or ht not between 1 and 384 then raise exception 'Logo dimensions exceed 384 pixels';end if;
  end if;
  perform 1 from public.hospitals where id=h for update;
  -- Existing branding API is retained for directory and invoice reads.
  perform kpm_private.hospital_branding_action(h,name);
  insert into kpm_private.hospital_profile(hospital_id,primary_doctor_display_name,logo_png,updated_by)
   values(h,doctor,logo,a) on conflict(hospital_id) do update set
    primary_doctor_display_name=excluded.primary_doctor_display_name,
    logo_png=case when logo_action='keep' then hospital_profile.logo_png else excluded.logo_png end,
    updated_by=a,updated_at=now();
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,a,'hospital_profile','UPDATE',h::text);
 elsif op<>'get' then raise exception 'Hospital profile action unavailable' using errcode='42501';
 end if;
 select b.display_name into name from kpm_private.hospital_branding b where b.hospital_id=h;
 select p.primary_doctor_display_name,p.logo_png into doctor,logo from kpm_private.hospital_profile p where p.hospital_id=h;
 return jsonb_build_object('registered_name',registered,'display_name',coalesce(name,registered),'primary_doctor',doctor,'logo_png',case when logo is null then null else replace(encode(logo,'base64'),E'\n','') end,'editable',editor);
end;$f$;
revoke all on function kpm_private.hospital_profile_action(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function kpm_private.hospital_profile_action(uuid,text,jsonb) to authenticated;
create function public.kpm_hospital_profile(h uuid,op text,payload jsonb) returns jsonb
language sql security invoker set search_path='' as $f$ select kpm_private.hospital_profile_action(h,op,payload) $f$;
revoke all on function public.kpm_hospital_profile(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.kpm_hospital_profile(uuid,text,jsonb) to authenticated;
