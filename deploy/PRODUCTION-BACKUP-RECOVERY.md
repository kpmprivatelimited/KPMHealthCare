# KPM Health Care — ₹0 backup and recovery runbook

This procedure is for the authorized KPM administrator and a trusted technical operator. **Do not place production exports, secrets, patient records, or patient file names in GitHub, chat, CI artifacts, email or public storage.** The repository is public.

## Current status
The hosted project is Supabase Production (project reference whkiqnytlecomiucyyeg). At the time this runbook was prepared the clinical release hold was active and there were no patient or medical-report records. Administrative accounts, links and audit history still need a secure backup. The automated recovery rehearsal uses temporary synthetic records only, never the production project. Its passing result does not prove that an actual production backup can be restored.

## Before running a production backup
1. Use an administrator-controlled computer with full-disk encryption, access control and sufficient free space. Use an encrypted local working folder outside GitHub and synced folders; keep a separate encrypted copy in a different physical location. Never share keys or passwords with ChatGPT.
2. Install the supported Supabase CLI, Docker, PostgreSQL client tools, GnuPG (or an equivalent approved encrypted archive tool), and an S3-compatible client such as rclone or Cyberduck. If there is no secure device/storage, stop before exporting.
3. Have the authorized owner open the production Supabase dashboard and verify the project reference. Obtain the direct or session-pooler connection string from Connect. The operator enters credentials locally; use a secure credential manager and do not paste credentials into scripts, logs or chat. Avoid the transaction pooler for dumps.
4. Arrange a maintenance window and stop **all** writes (including storage uploads, admin account provisioning and payments) before taking database and object snapshots, so the metadata and bytes correspond. The current clinical hold alone does not stop all onboarding writes.

## Export production
Follow the current official Supabase CLI backup/restore guide, including roles, schema, data and migration history; preserve custom auth/storage policies and grants separately. Use the CLI version's help to check whether it supports the --remote flag or the older --db-url flag. Do not use a real production connection in GitHub Actions. For each required private bucket, use the Supabase Storage API/S3 client with an authorized local credential to copy **all file bytes** with original relative object names. Confirm counts and SHA-256 hashes; database dumps alone do not retain the report file bytes. Do not expose S3 secrets or use a public bucket.
Record the source project, database/version, schema migration versions, snapshot timestamp, table counts, bucket object counts, hashes for all exported files, and runbook version in an encrypted manifest. Record deployment commit and configuration inventory without secrets separately. Encrypt the entire export before moving it off the secure machine, keep encryption keys independently, and retain at least two encrypted copies. Keep credentials and environment secrets in a secure credential manager. Treat decrypted dumps as sensitive, including auth and audit data.

## Verify recovery separately
Restore to a fresh isolated local Supabase instance or a separately authorized test environment; never restore over production as a test. Use the official CLI procedure, apply all required production-only overlays where not included in the backup, reproduce auth/storage policies and permissions, and restore file bytes through the Storage API with the correct private bucket configuration. Compare counts and file hashes; verify report paths and release state, restricted patient/staff visibility, unauthorized requests, sign-in, care workflows, billing reconciliation, and audit logging. Use authorized reviewers only and never copy production records into public or shared systems. Keep the production release gate closed until the test, clinical and privacy approvals are documented. If a restore involves OAuth or other platform credentials, reconfigure and rotate them on the new deployment; do not expose old secrets. 
Record restore date, operator, environment, pass/fail, missing data, remediation and hospital sign-off. Test at least before release and regularly thereafter; when records change frequently, back up at least daily or at the hospital's approved recovery point objective. Do not assume free-tier hosting guarantees availability or an automatic backup. 

## Links
- Supabase backup guide: https://supabase.com/docs/guides/platform/backups
- Backup and restore: https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore
- Storage downloads: https://supabase.com/docs/guides/storage/management/download-objects
- Supabase production checklist: https://supabase.com/docs/guides/security/production-checklist

## Sign-off (not yet completed)
- Actual production encrypted backup date: pending
- Separate production restore date and result: pending
- Verified private report snapshot and recovery: pending
- Operator and hospital reviewer: pending
- Hospital clinical/privacy acceptance: pending
- Production authorization: pending
