#!/bin/sh
set -eu
# Publish only the frontend allowlist. Never publish SQL migrations, repository metadata or backups.
mkdir -p dist/auth
cp index.html dist/index.html
for f in index.html config.js app.js dashboard.css patients.js staff.js workflows.js integrations.js setup.js manifest.webmanifest icon.svg sw.js print.css production-setup.html production-setup.js backup-monitor.js hospital-design-library.js client-offboarding.js hospital-design-library.css hospital-design-workspace.js hospital-design-workspace.css login-email-settings.js clinical-workspace.js patient-hub.js patient-care-summary.js appointment-slots.js clinic-operations.js optional-payment-gateway.js lab-catalog.js upi-qr.js qrcode-generator.js subscription-billing.js subscription-upi.js prescription-pdf.js report-pdf.js hospital-theme.js hospital-invoice-addresses.js doctor-signature.js doctor-credentials.js physio-report.js physio-course.js identity-continuity.html identity-continuity.js identity-continuity.css central-owner-verification.html health-owner-verification.js owner-verification.css; do
  cp "auth/$f" "dist/auth/$f"
done
mkdir -p dist/auth/demo/demo-assets
cp auth/demo/index.html auth/demo/sample-upi-qr.png dist/auth/demo/
for f in adapter.js portal.js demo.css dashboard.css clinical-workspace.js clinic-operations.js patient-hub.js patient-care-summary.js lab-catalog.js upi-qr.js qrcode-generator.js appointment-slots.js prescription-pdf.js report-pdf.js hospital-theme.js hospital-invoice-addresses.js doctor-signature.js doctor-credentials.js physio-report.js physio-course.js; do cp "auth/demo/demo-assets/$f" "dist/auth/demo/demo-assets/$f"; done
cp deploy/cloudflare-headers dist/_headers
test -f dist/index.html
test -f dist/auth/index.html
test -f dist/_headers
test ! -d dist/supabase

test -f dist/auth/production-setup.html
test -f dist/auth/production-setup.js

node deploy/login-pages.mjs
