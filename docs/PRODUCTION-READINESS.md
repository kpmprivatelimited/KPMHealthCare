# Production readiness record — 2026-12-23

## Current deployment

- Cloudflare Pages public portal: https://kpm-health-care-portal.pages.dev/
- GitHub Actions deployment has been verified previously. The public portal continues to use the separate fictional-data development environment; it is not a clinical production system.
- A separate free Supabase production project in Mumbai has the baseline database and the RLS optimization migration. The production project health, security and performance checks reported no warning-level findings after that migration. Advisor checks are not a security certification.
- Production onboarding can stage disabled hospital tenants. Do not publish hospital identities, contacts, credentials, payment identifiers, patient records, or backups in this public repository.
- The KPM Health Care administrator owns encrypted backup and recovery. No backup or restore drill has been verified yet.
- No paid gateway, messaging service, add-on, or automatic billing upgrade is authorized.

## Before admitting real hospital staff or patients

1. Confirm hospital authorization, privacy notices, data processing/retention requirements, named access administrators, incident contacts and independent security/privacy assessment.
2. Configure invite-only production authentication, strong passwords and MFA, verify account recovery, test revocation, session expiration and hospital isolation for every role. Do not copy development users into production.
3. Separate development UI/configuration from production, remove simulated workflow restrictions only after implementing corresponding production controls. Review patient data, report storage, clinician sign-off, read/write audit trails, billing accuracy and invoice lifecycle.
4. Implement authoritative manual payment reconciliation: hospital-controlled UPI destination, verified bank receipt, duplicate payment prevention, restricted approval and immutable audit; never accept a screenshot or entered UTR alone as proof. Demo UPI remains simulated until this is validated.
5. Test authorization with fictional fixtures, including storage access, cross-hospital and unauthenticated requests, patient ownership, account revocation, and meaningful end-to-end browser workflows. Roll back all test data.
6. Complete encrypted backup/restore, monitoring, outage procedure, security and clinical workflow acceptance. Approve cutover and verify production secrets/configuration. Keep real patient access disabled until all gates pass.

## Free-tier backup and recovery procedure (owner: KPM Health Care administrator)

Free services do not guarantee indefinite free capacity or availability. Supabase Free does not include managed daily backups. Establish a recovery point and time objective with each hospital.

- Use the official Supabase CLI database dump workflow on an administrator-controlled trusted machine. Keep credentials in local secure storage, not this repository. Export required schema, data and roles as described in the official backup documentation; review managed schemas (including authentication) separately for recoverability.
- Export private Storage objects separately; a database dump alone is not a backup of report files. Preserve a protected inventory and verify checksums.
- Encrypt exports locally using a maintained encryption tool, keep keys separate with restricted access, retain secure offsite copies, and record completion and errors without exposing personal data. Agree on a backup frequency, retention and tested recovery procedure.
- Restore to an isolated, access-controlled environment, not public development or the live database. Verify access controls, patient record completeness, authentication recovery, report files and financial totals. Record the drill date and recovery timing. Never commit backups to GitHub or attach them to chat.
- Maintain outage and incident response procedures. Do not enable clinical use on the assumption that an untested backup is recoverable.

References: https://supabase.com/docs/guides/platform/going-into-prod and https://supabase.com/docs/guides/platform/backups and https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore.
