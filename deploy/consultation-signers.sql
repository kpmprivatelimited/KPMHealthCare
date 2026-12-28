-- Consultation signer identity is immutable metadata; no existing clinical note is changed.
begin;
create table if not exists public.consultation_signers (
 hospital_id uuid not null, encounter_id uuid not null, clinician_id uuid not null,
 display_name text not null, specialty text,
 source text not null check(source in('at_creation','legacy_profile')),
 captured_at timestamptz not null default now(),
 primary key(hospital_id,encounter_id),
 foreign key(hospital_id,encounter_id) references public.encounters(hospital_id,id) on delete cascade,
 check(length(btrim(display_name)) between 1 and 100),
 check(specialty is null or length(specialty)<=100)
);
alter table public.consultation_signers enable row level security;
revoke all on public.consultation_signers from public,anon,authenticated;
grant select on public.consultation_signers to authenticated;
drop policy if exists consultation_signer_visible on public.consultation_signers;
-- The caller's ordinary encounter visibility (hospital, assignment, role,
-- subscription, clinical readiness) remains authoritative.
create policy consultation_signer_visible on public.consultation_signers for select to authenticated using(
 exists(select 1 from public.encounters e where
 e.hospital_id=consultation_signers.hospital_id and e.id=consultation_signers.encounter_id
 and e.clinician_id=consultation_signers.clinician_id)
);
create or replace function kpm_private.capture_consultation_signer() returns trigger
language plpgsql security definer set search_path='' as $f$
begin
 insert into public.consultation_signers(hospital_id,encounter_id,clinician_id,display_name,specialty,source)
 select new.hospital_id,new.id,new.clinician_id,s.display_name,s.specialty,'at_creation'
 from public.staff_profiles s
 where s.hospital_id=new.hospital_id and s.user_id=new.clinician_id and s.role='doctor'
 on conflict(hospital_id,encounter_id) do nothing;
 return new;
end;$f$;
revoke all on function kpm_private.capture_consultation_signer() from public,anon,authenticated;
drop trigger if exists capture_consultation_signer on public.encounters;
create trigger capture_consultation_signer after insert on public.encounters
for each row execute function kpm_private.capture_consultation_signer();
-- Existing recorded consultation identity uses its original clinician_id and is
-- explicitly labelled as a historical profile lookup, not a signing-time snapshot.
insert into public.consultation_signers(hospital_id,encounter_id,clinician_id,display_name,specialty,source)
select e.hospital_id,e.id,e.clinician_id,s.display_name,s.specialty,'legacy_profile'
from public.encounters e join public.staff_profiles s
 on s.hospital_id=e.hospital_id and s.user_id=e.clinician_id and s.role='doctor'
on conflict(hospital_id,encounter_id) do nothing;
-- Consultation reports are generated from authorized saved encounters rather
-- than new user-uploaded report records. Existing attachments are untouched.
drop policy if exists consultation_generated_reports_only on public.reports;
create policy consultation_generated_reports_only on public.reports as restrictive
 for insert to authenticated with check(report_category is distinct from 'consultation' and encounter_id is null);
commit;
