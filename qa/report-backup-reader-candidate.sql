-- LOCAL QA CANDIDATE ONLY. Deploy only after independent review and explicit approval.
-- A dedicated backup identity needs AAL2 and explicit allowlisting.
begin;
create table kpm_private.report_backup_readers (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table kpm_private.report_backup_readers enable row level security;
revoke all on kpm_private.report_backup_readers from public, anon, authenticated;
create function kpm_private.is_report_backup_reader()
returns boolean language sql stable security definer set search_path = ''
as $$
 select exists (select 1 from kpm_private.report_backup_readers b where b.user_id = (select auth.uid()))
$$;
revoke all on function kpm_private.is_report_backup_reader() from public, anon;
grant execute on function kpm_private.is_report_backup_reader() to authenticated;
-- The backup exception applies to reading only. No bucket, insert, update or delete grants.
alter policy clinical_release_gate on storage.objects
using (bucket_id <> 'kpm-medical-reports' or (
  kpm_private.report_access(name,false) and
  case when split_part(name,'/',1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  then kpm_private.clinical_ready(split_part(name,'/',1)::uuid) else false end)
  or ((select kpm_private.is_report_backup_reader()) and ((select auth.jwt())->>'aal')='aal2'))
with check (bucket_id <> 'kpm-medical-reports' or (
  kpm_private.report_access(name,false) and
  case when split_part(name,'/',1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  then kpm_private.clinical_ready(split_part(name,'/',1)::uuid) else false end));
create policy report_backup_download on storage.objects for select to authenticated
using (bucket_id='kpm-medical-reports' and (select kpm_private.is_report_backup_reader()) and ((select auth.jwt())->>'aal')='aal2');
create policy report_backup_only_bucket on storage.objects as restrictive for select to authenticated
using (not (select kpm_private.is_report_backup_reader()) or bucket_id='kpm-medical-reports');
create policy report_backup_no_insert on storage.objects as restrictive for insert to authenticated
with check (not (select kpm_private.is_report_backup_reader()));
create policy report_backup_no_update on storage.objects as restrictive for update to authenticated
using (not (select kpm_private.is_report_backup_reader()))
with check (not (select kpm_private.is_report_backup_reader()));
create policy report_backup_no_delete on storage.objects as restrictive for delete to authenticated
using (not (select kpm_private.is_report_backup_reader()));
commit;
-- Insert only a newly provisioned dedicated account UUID, never a hospital user's UUID.
-- Remove allowlist row to revoke access immediately, including existing JWTs.
