-- Immutable signer metadata, not a change to prescriptions or clinical permissions.
begin;
create table if not exists public.prescription_signers (
 hospital_id uuid not null, prescription_id uuid not null,
 prescriber_id uuid not null, display_name text not null, specialty text,
 source text not null check (source in ('at_creation','legacy_profile')),
 captured_at timestamptz not null default now(),
 primary key(hospital_id,prescription_id),
 foreign key(hospital_id,prescription_id) references public.prescriptions(hospital_id,id) on delete cascade,
 check (length(btrim(display_name)) between 1 and 100),
 check (specialty is null or length(specialty)<=100)
);
alter table public.prescription_signers enable row level security;
revoke all on public.prescription_signers from public,anon,authenticated;
grant select on public.prescription_signers to authenticated;
drop policy if exists signer_visible_with_prescription on public.prescription_signers;
-- INVOKER's prescription SELECT policies remain authoritative, including
-- tenant, draft, release, patient relationship, role, session and license restrictions.
create policy signer_visible_with_prescription on public.prescription_signers for select to authenticated using(
 exists(select 1 from public.prescriptions p
 where p.hospital_id=prescription_signers.hospital_id and p.id=prescription_signers.prescription_id
 and p.prescriber_id=prescription_signers.prescriber_id)
);
create or replace function kpm_private.capture_prescription_signer() returns trigger
language plpgsql security definer set search_path='' as $f$
begin
 insert into public.prescription_signers(hospital_id,prescription_id,prescriber_id,display_name,specialty,source)
 select new.hospital_id,new.id,new.prescriber_id,s.display_name,s.specialty,'at_creation'
 from public.staff_profiles s
 where s.hospital_id=new.hospital_id and s.user_id=new.prescriber_id and s.role='doctor'
 on conflict (hospital_id,prescription_id) do nothing;
 return new;
end;$f$;
revoke all on function kpm_private.capture_prescription_signer() from public,anon,authenticated;
drop trigger if exists capture_prescription_signer on public.prescriptions;
create trigger capture_prescription_signer after insert on public.prescriptions
for each row execute function kpm_private.capture_prescription_signer();
-- Historical rows retain their original prescriber_id. Existing clinical rows are
-- not altered; the profile is explicitly labelled as a legacy lookup, not a signing-time snapshot.
insert into public.prescription_signers(hospital_id,prescription_id,prescriber_id,display_name,specialty,source)
select p.hospital_id,p.id,p.prescriber_id,s.display_name,s.specialty,'legacy_profile'
from public.prescriptions p join public.staff_profiles s
 on s.hospital_id=p.hospital_id and s.user_id=p.prescriber_id and s.role='doctor'
on conflict (hospital_id,prescription_id) do nothing;
commit;
