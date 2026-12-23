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

## Google Drive destination (operator-approved)
Google Drive is the off-site encrypted-copy destination. Create a restricted folder KPM-Backups/production in a dedicated KPM-controlled Google account; never make a public sharing link. Check free capacity (15 GB shared with Gmail and Photos), review sharing and secure the Google account. Keep the original local encrypted copy and the encryption passphrase in a separate approved password manager; do not store the passphrase in Drive, GitHub or chat. Get the hospital's approval for using this processor and verify applicable privacy/hosting obligations before sending actual clinical data. Google Drive is not the live database.

The optional local publisher `deploy/publish-drive-backup.py` takes **a completed, verified production export**, not a database password. On the authorized computer, install Python 3.11+, GnuPG (Gpg4win on Windows) and rclone. Configure the Google Drive remote as `kpm-drive` using rclone config; use the documented Drive OAuth process and the least practical scope (drive.file for a dedicated folder created by rclone), preferably your own approved OAuth client. Do not post OAuth tokens or client secrets in GitHub. Make sure your approved folder is not shared publicly. The ChatGPT Google Drive connection is separate from rclone and does not create an automatic backup.
Prepare roles.sql, schema.sql and data.sql, a storage/ directory containing verified file bytes, any migration/metadata/config export files and SHA256SUMS (SHA-256 for every file relative to export folder, except SHA256SUMS itself). The manifest should be generated from the complete quiesced export and checked against source counts. The source and output folders must both be on an encrypted local disk, outside GitHub and cloud-sync folders. Example (paths are placeholders):
```
python deploy/publish-drive-backup.py "C:\KPM\VerifiedExport" "C:\KPM\EncryptedArchives"
```
The script checks the manifest, creates an AES-256 GnuPG encrypted archive, copies only that ciphertext to Drive, and reads back the cloud file to compare SHA-256. It does not create a production database export, delete old backups, grant public access, or automatically run on a server. Retain the local archive even if upload fails; the temporary plaintext tar is on the encrypted disk and removed after use. Run a separate recovery drill using a cloud-downloaded file and confirm database access controls as well as report bytes before release. Do not rely on a single Drive account or free capacity as the recovery plan. Rotate/revoke storage and OAuth credentials when an operator leaves.
References: https://rclone.org/drive/ ; https://support.google.com/googleone/answer/9312312 .
