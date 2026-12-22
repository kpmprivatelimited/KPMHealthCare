# KPM Health Care — Phase 2 backend foundation

Existing public `index.html` is a fictional demo and remains unchanged. This branch adds a development-only Supabase foundation; it does not connect the demo screens to live data. Never enter real patient information during testing.

## Architecture

GitHub Pages hosts the static prototype. Supabase Auth authenticates invited users, PostgreSQL enforces RLS, and a private Storage bucket holds authorized PDF reports. Hospital IDs are composite foreign-key components for patient-related records. No browser role selector is trusted. All amounts are integer minor units (paise for INR).

| Module | Tables |
|---|---|
| Tenants & users | hospitals, platform_admins, memberships, departments |
| Patients & access | patients, patient_accounts, care_assignments |
| Care | appointments, encounters, prescriptions, followups |
| Reports | reports, private kpm-medical-reports bucket |
| Finance | invoices, invoice_items, payments |
| Notifications | notifications |
| Write auditing | audit_events |

## Authorization
- Platform admins read hospital metadata only, not medical or payment records.
- Hospital admins read their hospital directory, memberships, assignments, registration and appointments; no clinical notes or payments by default.
- Reception staff read/register local patients and read appointments.
- Doctors, nurses, pharmacists and lab staff see assigned patients only, with module-specific read permissions. Doctors can append encounters and draft prescriptions; assigned doctors/nurses can create follow-ups; assigned doctors/lab staff can add draft PDF report metadata and upload.
- Accountants read local patient registration and finance records. Patients read their own registration, appointments, follow-ups, issued invoices/payment records and released reports/prescriptions only.
- No public signup, anonymous table access, self-enrollment, unrestricted edits/deletes or client-controlled payment confirmation. Trusted provisioning and mutations remain operator-only until service-side workflows are implemented.
- Audit events track write metadata, not payloads. Read auditing, MFA, server-side validation and tamper-resistant external audit storage remain production requirements.

## Hosted development deployment
The KPM Health Care - Dev project has been provisioned. Both migrations were applied through Supabase and the Git filenames are aligned with the hosted migration history. Do not re-run these SQL files manually against that project. Two fictional hospitals (DEMO-A and DEMO-B) are already seeded. The auth starter has a development publishable key; hosted signup settings and invited accounts must still be configured before testing. The existing Pages prototype is unchanged.

## 1. Create an isolated development project
1. Sign in at https://supabase.com/dashboard and create a new project named `KPM Health Care - Dev`. Choose a suitable region after assessing organizational privacy and residency requirements. Keep its database password private.
2. In Authentication settings disable public signup; enable email/password for invited accounts. Set site URL and an allow-listed redirect URL to your **development** host. Require MFA for privileged users before production. The local CLI configuration does not automatically configure hosted Auth.
3. Run local tests first (Docker-compatible runtime and Supabase CLI required):
   ```sh
   supabase start
   supabase test db
   ```
4. Only after passing tests, link the new development project and apply the migration:
   ```sh
   supabase login
   supabase link --project-ref YOUR_DEV_PROJECT_REF
   supabase db push
   ```
   Alternatively run the single migration file in the SQL Editor of a fresh dev project (once). Do not run both deployment methods without reconciling migration history.
5. Create test users in Authentication > Users. Use fictional/controlled test email addresses and strong unique passwords. No passwords or service keys in Git.

## 2. Bootstrap access (trusted SQL Editor operator only)
Replace the example identifiers with real development Auth user UUIDs and the generated hospital UUID. Never use production patient data.
```sql
insert into public.hospitals(name,code) values ('KPM Demo Hospital','DEMO') returning id;
-- Replace UUIDs with the actual IDs from the previous result and Auth Users:
-- insert into public.platform_admins(user_id) values ('AUTH_USER_UUID');
-- insert into public.memberships(hospital_id,user_id,role)
-- values ('HOSPITAL_UUID','AUTH_USER_UUID','hospital_admin');
```
A patient portal user requires both a patient membership and a trusted patient_accounts mapping. Clinical staff require a valid role membership and a care_assignments row for the patient. Provisioning, identity verification, removing access and hospital activation are operator actions in this starter. Never rely on client-set user metadata for authorization.

## 3. Test the sign-in starter
The existing `auth/config.js` is already configured for the KPM development project. For a different project, use its HTTPS URL and **publishable** key (sb_publishable_...). Never put a service-role key, secret key, JWT, database password or real patient data into this public repository.
```sh
python3 -m http.server 8000
```
Open http://localhost:8000/auth/ and sign in with an invited test account. The page shows verified active roles, not patient information. It uses a pinned Supabase JS version over a CDN for the development prototype; bundle and vet dependencies for production. Session persistence is disabled. No password recovery, MFA challenge flow, tenant switching or data-entry integration yet.

## 4. GitHub integration
The PR workflow initializes a disposable local Supabase database and executes pgTAP tenant tests. It uses no hosted project credentials. This repository remains public; do not commit secrets, database dumps, logs, or patient data. Review and merge only once the database CI passes; production migration deployment is intentionally manual and separate from GitHub Pages.

## 5. Before any real hospital rollout
- Run expanded role, revocation, storage object, concurrent billing and cross-hospital tests; independently review policies.
- Add secured server-side RPCs/Edge Functions for onboarding, scheduling, record updates, report release, invoice calculation, refunds and verified/idempotent payment webhooks. Add per-tenant doctor/department validation and staff directory; do not allow client-controlled status changes.
- Implement medication reminder scheduling and notification delivery with consent and minimal message content. Never store actual card data.
- Implement authenticated dashboard screens, MFA, secure session management, account recovery, read access logs, private files with short-lived access, malware scanning, backup/restore drills, retention and incident response.
- Obtain an appropriate healthcare/privacy compliance review and authorization before handling real patient data. No compliance certification is claimed.

Official references: https://supabase.com/docs/guides/database/postgres/row-level-security ; https://supabase.com/docs/guides/deployment/ci/testing ; https://supabase.com/docs/guides/getting-started/api-keys


## Development care workflows (release 7)

The authenticated portal includes Care & billing: appointment scheduling and status, assigned-clinician follow-ups and draft/released medication plans, private PDF reports, and accountant-only simulated INR invoicing/payments. Patient-linked accounts see released records and in-app schedule reminders. No money moves and no SMS, push or email is sent. The reminders are derived from records when the patient opens the portal, not background jobs. Staff names are available to schedulers and linked patients after a hospital administrator creates the doctor profile; assign the patient to the doctor before scheduling. Patient and accountant accounts must first be provisioned by a trusted operator. Do not use actual patient or clinical data. PDF upload creates a draft first; a failed upload may leave an unpublished draft that needs operator cleanup. The portal currently limits each list to 1,000 records, so financial totals are for small test datasets only. Production requires independent security, privacy and clinical workflow review, secure deployment, monitoring, backup/restore drills, payment integration and notification delivery. The public homepage is unchanged.

Run database-security CI and review `supabase/tests/workflow_access.test.sql`. No production credentials are needed for local database tests. The development migration was tested using temporary fictional fixtures and rollback.


## Free integration evaluation (release 8)

Hospital administrators can open **Integrations** to save per-hospital demonstration provider preferences for UPI payments, WhatsApp and SMS. The simulation button records an explicitly simulated event against the currently saved provider. These records contain no recipient, bank credentials, contact information, patient ID, payment amount or actual delivery result. Only hospital administrators may read or change their own configuration. No API call to an external payment/messaging gateway is made. No paid plan, API subscription or external service is activated. The existing demo billing workflow is unchanged.

### Candidate providers and deployment prerequisites

| Channel | Candidate | Before any real connection |
| --- | --- | --- |
| UPI | [YouPI-PG](https://github.com/youpi-pg/YouPI-PG) | Experimental research software; review actual license, source, bank/acquirer terms, independent security assessment and authoritative settlement reconciliation. A server running the project is required. Never use observer alerts as conclusive payment confirmation. |
| WhatsApp | [WAHA](https://github.com/devlikeapro/waha), [Evolution API](https://github.com/evolution-foundation/evolution-api), [OpenWA](https://github.com/rmyndharis/OpenWA) | A self-hosted service is not equivalent to an authorized WhatsApp API. Unofficial automation can cause account restrictions; use authorized messaging and consent for production. |
| SMS | [Android SMS Gateway](https://github.com/capcom6/android-sms-gateway), [TextBee](https://github.com/textbee/textbee) | Existing Android device/SIM, carrier permission, applicable TRAI sender rules, secure gateway and consent. SIM/hosting costs may apply. |

No third-party code was copied into this repository. Secrets must be server-side in any future connector, never in the public GitHub repo, browser JavaScript, or the demo settings. Require per-tenant credentials, delivery authorization, idempotency and verified outcomes before implementing real external requests. No clinical details in messages. GitHub Pages is a development prototype host, not for commercial SaaS or sensitive transactions. Production remains out of scope for this zero-cost demonstration.

Automated checks: `supabase/tests/integration_demo.test.sql` tests role separation, configuration validation, provider matching, simulation outcome and immutability using rolled-back synthetic fixtures.


## Hospital setup and manual UPI development release (9)

Platform administrators can create fictional Demo hospital tenants; a trusted operator still provisions invited accounts and active memberships. Hospital admins can create fictional departments and branches, record weekly doctor availability and consultation fees, and set a non-payable demo UPI label ending in @invalid. Receptionists and doctors can read the authorized planning directory; availability is a reference, not a booking constraint. Doctor profiles and assignments remain required for scheduling.

**Care & billing** now includes role-filtered in-app work lists, patient release reminders, a manual reference submission/review flow, demo invoice printing (browser Print/Save PDF), and small-dataset daily/monthly billing summaries and CSV export. Only linked patients or accountants can submit fictional DEMO- references on their authorized demo invoices. Accountants can approve a pending claim exactly once; the transaction delegates to the existing locked demo-payment routine (balance enforcement). No real UPI QR, bank account, bank statement, payment API or message delivery is connected. Approval is not evidence of funds receipt. Print and summaries are disabled when the per-table 1,000-row ceiling is reached. Data is fictional; do not use this as a real invoice/tax receipt or accounting system.

The online-only portal has a web manifest and a network-only service worker with a static offline message. It does not cache patient data or API responses. Installation support varies by browser and needs device acceptance testing. Reminders are derived when the workspace is opened/refreshed; there is no background notification job or push/SMS/WhatsApp delivery.

Security tests: `supabase/tests/hospital_setup_manual_upi.test.sql` (16 checks) plus previous suites. Database backup/restore drills, onboarding identity verification, production hosting, password protections, real payments and healthcare compliance remain outstanding. No paid subscription or external provider has been activated.


## Cloudflare Pages migration preparation

See [deployment and production cutover guide](deploy/PRODUCTION-CUTOVER.md). The static allowlist build uses `sh deploy/build-static.sh`, output `dist`. This does not change the existing development database, switch on real patient writes or connect a Cloudflare account.
