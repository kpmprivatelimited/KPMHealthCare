#!/usr/bin/env bash
# Disposable GitHub-hosted CI only. No production credentials or patient data.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]] || { echo 'Refusing outside a disposable GitHub-hosted runner'; exit 1; }
umask 077
tmp="$(mktemp -d)"
cleanup(){ supabase stop --no-backup >/dev/null 2>&1 || true; rm -rf "$tmp"; }
trap cleanup EXIT
db=supabase_db_kpm-health-care
h=00000000-0000-4c01-8a00-000000000001
p=00000000-0000-4c01-8a00-000000000002
r=00000000-0000-4c01-8a00-000000000003
u=00000000-0000-4c01-8a00-000000000004
object="$h/$p/$r.pdf"
apply_overlay(){
 for f in deploy/production-mfa.sql deploy/production-clinical-foundation.sql deploy/production-care-team-assignments.sql deploy/production-patient-account-provisioning.sql deploy/production-active-staff-management.sql; do
   docker exec -i "$db" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d postgres < "$f"
 done
}
local_status(){
 # Use the ephemeral local service role exclusively, never a remote endpoint.
 supabase status -o json > "$tmp/status.json"
 key="$(python3 -c 'import json,sys; s=json.load(open(sys.argv[1])); print(s.get("SERVICE_ROLE_KEY") or s.get("SECRET_KEY") or "")' "$tmp/status.json")"
 [[ -n "$key" ]] || { echo 'Missing local storage key'; exit 1; }
 api=http://127.0.0.1:54321
}
psql_local(){ docker exec -i "$db" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d postgres "$@"; }
supabase start > "$tmp/start.log" 2>&1 || { echo 'Local Supabase startup failed'; exit 1; }
apply_overlay
psql_local < deploy/production-clinical-rollback.test.sql
local_status
mkdir -p "$tmp/payload" "$tmp/restored"
# Fixture entirely contained in the disposable local stack.
psql_local <<SQL
insert into auth.users(id,email,email_confirmed_at) values ('$u','recover-fixture@example.invalid',now());
insert into public.hospitals(id,name,code,active) values ('$h','Recovery fixture only','RECOVERY-FIXTURE',false);
insert into public.patients(hospital_id,id,mrn,full_name) values ('$h','$p','RECOVERY-FIXTURE','Recovery fixture only');
insert into public.reports(hospital_id,id,patient_id,title,object_path,uploaded_by) values ('$h','$r','$p','Recovery fixture PDF','$object','$u');
SQL
printf '%%PDF-1.4\n%% KPM synthetic recovery validation, not a medical report\n%%%%EOF\n' > "$tmp/fixture.pdf"
curl --fail --silent --show-error -X POST -H "Authorization: Bearer $key" -H "apikey: $key" -H 'Content-Type: application/pdf' --data-binary @"$tmp/fixture.pdf" "$api/storage/v1/object/kpm-medical-reports/$object" >/dev/null
curl --fail --silent --show-error -H "Authorization: Bearer $key" -H "apikey: $key" "$api/storage/v1/object/authenticated/kpm-medical-reports/$object" > "$tmp/payload/report.pdf"
cmp "$tmp/fixture.pdf" "$tmp/payload/report.pdf"
# A selected-table data dump for fixture rehearsal only. The full remote backup is a different procedure.
for table in auth.users public.hospitals public.patients public.reports; do
 docker exec "$db" pg_dump -U postgres -d postgres --data-only --table="$table" > "$tmp/payload/$table.sql"
done
(cd "$tmp/payload"; sha256sum ./*.sql report.pdf > SHA256SUMS)
tar -C "$tmp/payload" -cf "$tmp/fixture.tar" .
openssl rand -hex 32 > "$tmp/passphrase"
gpg --batch --yes --pinentry-mode loopback --passphrase-file "$tmp/passphrase" --cipher-algo AES256 --symmetric --output "$tmp/recovery.tar.gpg" "$tmp/fixture.tar"
rm -rf "$tmp/payload" "$tmp/fixture.tar"
# Destroy the FIRST disposable local stack, including storage; recreate from migrations.
supabase stop --no-backup >/dev/null
supabase start > "$tmp/restore-start.log" 2>&1 || { echo 'Fresh local Supabase startup failed'; exit 1; }
apply_overlay
local_status
[[ "$(psql_local -Atc "select count(*) from public.hospitals where id='$h'")" == 0 ]]
code="$(curl --silent --show-error -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $key" -H "apikey: $key" "$api/storage/v1/object/authenticated/kpm-medical-reports/$object")"
[[ "$code" == 400 || "$code" == 404 ]] || { echo 'Fresh storage unexpectedly contains source object'; exit 1; }
gpg --batch --yes --pinentry-mode loopback --passphrase-file "$tmp/passphrase" --decrypt --output "$tmp/restored.tar" "$tmp/recovery.tar.gpg"
tar -C "$tmp/restored" -xf "$tmp/restored.tar"
(cd "$tmp/restored"; sha256sum -c SHA256SUMS)
for table in auth.users public.hospitals public.patients public.reports; do
 psql_local < "$tmp/restored/$table.sql"
done
curl --fail --silent --show-error -X POST -H "Authorization: Bearer $key" -H "apikey: $key" -H 'Content-Type: application/pdf' --data-binary @"$tmp/restored/report.pdf" "$api/storage/v1/object/kpm-medical-reports/$object" >/dev/null
curl --fail --silent --show-error -H "Authorization: Bearer $key" -H "apikey: $key" "$api/storage/v1/object/authenticated/kpm-medical-reports/$object" > "$tmp/downloaded.pdf"
cmp "$tmp/downloaded.pdf" "$tmp/restored/report.pdf"
[[ "$(psql_local -Atc "select count(*) from public.reports r join public.patients p on p.hospital_id=r.hospital_id and p.id=r.patient_id join storage.objects o on o.name=r.object_path and o.bucket_id='kpm-medical-reports' where r.id='$r'")" == 1 ]]
# The restored record is private, not publicly downloadable; no clinical release granted.
code="$(curl --silent --show-error -o /dev/null -w '%{http_code}' "$api/storage/v1/object/public/kpm-medical-reports/$object")"
[[ "$code" != 200 ]]
[[ "$(psql_local -Atc "select count(*) from kpm_private.clinical_release_approvals")" == 0 ]]
psql_local < deploy/production-clinical-rollback.test.sql
echo 'Encrypted synthetic database and private-file recovery rehearsal passed. No production data used.'
