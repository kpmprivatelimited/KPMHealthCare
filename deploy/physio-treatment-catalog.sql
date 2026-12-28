-- Hospital-specific reusable physiotherapy treatment names. No clinical or patient records modified.
begin;
create table kpm_private.physio_treatments(
 hospital_id uuid not null references public.hospitals(id),
 name_key text not null,
 treatment_name text not null check(length(treatment_name) between 2 and 100 and treatment_name !~ '[[:cntrl:]]'),
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 primary key(hospital_id,name_key)
);
alter table kpm_private.physio_treatments enable row level security;
revoke all on kpm_private.physio_treatments from public,anon,authenticated;
create or replace function kpm_private.physio_treatment_catalog(h uuid,op text,payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare actor uuid:=auth.uid(); n text; k text; result text;
begin
 if actor is null or h is null or not coalesce(kpm_private.clinical_ready(h),false)
 or not coalesce(kpm_private.verified_signature_doctor(h,actor),false)
 or not coalesce(kpm_private.plan_module_enabled(h,'reports'),false)
 or not coalesce(kpm_private.custom_module_allowed(h,'reports'),false)
 then raise exception 'Verified doctor access to medical reports is required in this hospital' using errcode='42501';end if;
 if op='list' then
  return coalesce((select jsonb_agg(t.treatment_name order by t.name_key) from kpm_private.physio_treatments t where t.hospital_id=h),'[]'::jsonb);
 elsif op='add' then
  if payload->>'confirmed' is distinct from 'true' then raise exception 'Confirm this is a reusable treatment name without patient information';end if;
  n:=btrim(regexp_replace(coalesce(payload->>'name',''),'[[:space:]]+',' ','g'));k:=lower(n);
  if length(n) not between 2 and 100 or coalesce(payload->>'name','') ~ '[[:cntrl:]]' then raise exception 'Enter a reusable treatment name, 2–100 characters';end if;
  perform pg_advisory_xact_lock(hashtextextended('physio-treatment:'||h::text,0));
  select t.treatment_name into result from kpm_private.physio_treatments t where t.hospital_id=h and t.name_key=k;
  if found then return jsonb_build_object('name',result,'added',false);end if;
  if (select count(*) from kpm_private.physio_treatments t where t.hospital_id=h)>=500 then raise exception 'Treatment catalog limit reached. Use an existing name or add the treatment to this session only.';end if;
  insert into kpm_private.physio_treatments(hospital_id,name_key,treatment_name,created_by) values(h,k,n,actor);
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'physio_treatment_catalog','INSERT',md5(k));
  return jsonb_build_object('name',n,'added',true);
 else raise exception 'Unsupported treatment catalog action';end if;
end;$f$;
revoke all on function kpm_private.physio_treatment_catalog(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function kpm_private.physio_treatment_catalog(uuid,text,jsonb) to authenticated;
create or replace function public.kpm_physio_treatment_catalog(h uuid,op text,payload jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $f$select kpm_private.physio_treatment_catalog(h,op,payload)$f$;
revoke all on function public.kpm_physio_treatment_catalog(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.kpm_physio_treatment_catalog(uuid,text,jsonb) to authenticated;
commit;
