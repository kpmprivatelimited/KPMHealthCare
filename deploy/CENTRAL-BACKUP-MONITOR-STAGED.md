# Central backup monitor — local staging, NOT operational
This patch changes the Super Admin screen only. No live schema, data, credentials, Drive transfer, worker activation or deletion has been performed. The 180-day manual-cleanup eligibility rule is not a general retention term. The default retains historical copies indefinitely. A separate customer/vendor policy draft remains unpublished pending legal review and verified controls.

## Staged API and metadata contract
Private tables in kpm_private (no authenticated/anon grants, RLS enabled):
- backup_monitor_status: singleton measured_at UTC, used_bytes and positive limit_bytes (account-wide), all_sources_held (defaults true), worker_ready (defaults false).
- backup_monitor_snapshots: opaque UUID id, product healthcare/ecommerce/crm/vendor_partner, completed_at, byte_count, verified_at, provenance private_github_artifact or verified_private_drive, drive_pair_verified, held (true default), recoverable (false default), active. No patient files or tenant-level attribution. No hard-coded historical telemetry.
- backup_cleanup_requests: actor, preview expiry, immutable ordered UUID candidates and manifest, state, confirmed_at. No destructive action performed.
- backup_monitor_audit: append-only actor/action/request/time for preview and confirm.

Public authenticated-only RPCs independently require existing platform-admin permission via kpm_private.is_platform_admin() and auth.uid(), and preview/confirm additionally require AAL2. Status returns quota_known, measured_at, account-wide scope, used_bytes, limit_bytes, warning, cleanup_ready, eligible_count, and latest verified snapshot metadata per product. Quota <=15 minutes old (future/stale not accepted), 90% threshold, global hold and worker readiness and eligible copies. The read-only candidate calculation protects two newest verified recoverable complete private Drive pairs per product and excludes held/actively ineligible copies; candidate age is strictly >4320 hours (180 days).
- kpm_backup_cleanup_preview() creates a five-minute actor-bound preview and audit event only, not a cleanup. Returns id, expires_at, count, items ordered by opaque UUID.
- kpm_backup_cleanup_confirm(request_id, confirmation) explicitly records only the same actor's unexpired exact immutable preview after fresh revalidation, including candidate manifest and metadata; exact typed phrase CONFIRM BACKUP CLEANUP. Server locks serialize requests and block replays while confirmed job unresolved. Returns state confirmed and executed=false. No worker bridge or destructive endpoint exists in this patch. DO NOT enable worker_ready before a separately reviewed verified owner-run executor/bridge exists.

## Release dependencies
1. Owner must finish private Drive Apps Script authorization, verified backup archive/pair and fresh quota proof. No browser secret or broad S3 token.
2. Separate staged owner bridge (not provided) must only accept scoped signed authenticated metadata and atomically claim/ack one explicitly confirmed request; maintain bounded, capacity-safe per-pair metadata/catalog. At owner execution recheck exact pair IDs/manifest, folder, age, holds, latest verified safe recovery set, current quota and explicit authorization. No unrelated objects, wildcard delete or empty-all-trash. Handle partial/unknown results with manual reconciliation. Keep last verified backup available. Permanent deletion separate explicit authorization as appropriate.
3. Current UI without bridge/telemetry shows meaningful account-wide quota Unknown, four separate product status placeholders, non-tenant scope and disabled cleanup. This is staging only; does not itself fix or automate Drive backup, show real quota or delete any files. Only deploy after approved integration, synthetic staging and verification. Production clinical/auth flows unaffected.

## Reproducible tests
- Static/build: `sh deploy/build-static.sh`; `node --test $(find deploy -maxdepth 1 -name '*.test.mjs' ! -name '*.browser.test.mjs' | sort)`. Expected 65 built files, 22 demo and 43 non-demo, SQL and docs absent from dist.
- In-memory disposable PostgreSQL: install @electric-sql/pglite in a disposable test environment, run `node deploy/central-backup-monitor.pglite.mjs`. No connections/production data. Tests use fake auth/roles and snapshots only.
- Mock browser: install Playwright and its Chromium in isolated test environment, `node deploy/central-backup-monitor.browser.test.mjs` (optional KPM_CHROMIUM executable path). External requests blocked.
