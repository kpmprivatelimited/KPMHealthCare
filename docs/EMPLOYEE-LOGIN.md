# Employee and administrator authentication

Employee usernames and IDs are globally unique across KPM. The browser translates a username to its reserved internal email alias; hospital assignment is enforced by server-managed membership and never selected by the employee at login. No personal email is required. Hospital and platform administrators continue using verified email and mandatory MFA. All staff use MFA; employee temporary and first-change passwords have a minimum of eight characters, administrators retain 12. Supabase may impose additional password rules.

Production sessions use the Supabase client storage and automatic token renewal. A browser-local, shared-tab 24-hour inactivity timer tracks actual interactions, not background token refresh. Explicit sign-out clears the stored session. Supabase may still revoke sessions or require sign-in; the free plan has no managed inactivity timeout, and the browser timer is not server-side enforcement. Avoid shared or untrusted devices. Clinical operations remain held pending security validation.

Account recovery requires operator verification. Employees must replace their initial password and enroll MFA before identity approval. The backend forbids unauthorized provisioning; all employee memberships are staged inactive.
