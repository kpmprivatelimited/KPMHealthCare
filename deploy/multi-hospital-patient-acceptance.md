# Multi-hospital patient portal — staged acceptance

Do not apply the migration, push to production main, or deploy the portal until the KPM owner accepts the test workflow.

## Implementation
- One email-verified patient account, no self-assigned clinical role. A verified, unassigned patient account can choose any clinically released hospital.
- Each hospital connection is separate. Publishing name/phone or choosing a hospital cannot reveal any patient record. The Hospital Admin independently verifies identity and links the correct existing patient record; a new patient is registered through the existing hospital registration workflow before linkage.
- After connection, selecting a hospital loads only that patient's records at that hospital through existing release gates, verified session, and RLS. Switching clears previous hospital UI before the new data loads.
- Patient appointment requests are separate from confirmed visits. The hospital checks doctor assignment and time and confirms or declines the booking. A separate request status is visible to the patient. Only pending requests can be cancelled by the patient.
- The patient self-signup form uses existing Supabase email-confirmed password signup. A successful email confirmation is required; do not disable verification. Verify production's allowed redirect URL (https://kpm-health-care-portal.pages.dev/auth/patient), CAPTCHA/abuse controls, and outbound email delivery to an authorized non-team test address before making public patient signup live. The default Supabase SMTP service is limited to organization team members and 2 emails/hour; if no custom SMTP is configured, a suitable free email delivery option must be configured before general signup. See https://supabase.com/docs/guides/auth/auth-smtp.
- No SMS, WhatsApp or paid gateway is required by this implementation.

## Verification
1. Syntax-check every frontend JavaScript module; build the standard static portal (23 output files).
2. Apply the migration and synthetic test SQL inside a single transaction, then ROLLBACK. Verify no test accounts, patient links or appointments persist. Checks cover patient-only API, pending link, correct-hospital matching, independent hospital admin authorization, booking confirmation, patient A versus patient B isolation, and one patient's own data across two hospitals.
3. The private acceptance preview uses the same patient selector and hospital review UI module, with synthetic local fixtures instead of live accounts and records. Test creating and verifying a test account, connecting to each hospital, seeing only that hospital's synthetic record, requesting an appointment, switching to Hospital Admin and linking/confirming, then switching back.
4. Before production release: run a signed-in staging or controlled real-account walkthrough including signup email delivery, link approval, existing patient access, appointment request and confirmation, cancellation, switching during a slow response, and an unauthorized hospital read. Recheck real storage and database backup/recovery evidence. Do not claim public patient signup is ready without email and identity verification.
