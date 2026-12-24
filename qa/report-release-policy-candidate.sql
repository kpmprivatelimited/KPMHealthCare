-- REVIEW CANDIDATE ONLY: tested against an ephemeral localhost Supabase stack.
-- Do not run against hosted production until an authorized operator approves this change,
-- confirms backup/rollback arrangements, and independently reviews the RLS effect.
-- Prevent recursive RLS expansion between the report release check and storage gate.
-- Preserve existing exact-object report_access, existing MFA and clinical-ready gates.
begin;
alter policy clinical_release_gate on storage.objects
using (bucket_id <> 'kpm-medical-reports' or (
  kpm_private.report_access(name,false) and
  case when split_part(name,'/',1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  then kpm_private.clinical_ready(split_part(name,'/',1)::uuid) else false end))
with check (bucket_id <> 'kpm-medical-reports' or (
  kpm_private.report_access(name,false) and
  case when split_part(name,'/',1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  then kpm_private.clinical_ready(split_part(name,'/',1)::uuid) else false end));
commit;

-- Rollback (authorized operator only; restores the prior policy and known release failure):
-- alter policy clinical_release_gate on storage.objects
-- using (bucket_id <> 'kpm-medical-reports' or exists(select 1 from public.reports r where r.object_path=storage.objects.name and kpm_private.clinical_ready(r.hospital_id)))
-- with check (bucket_id <> 'kpm-medical-reports' or exists(select 1 from public.reports r where r.object_path=storage.objects.name and kpm_private.clinical_ready(r.hospital_id)));
