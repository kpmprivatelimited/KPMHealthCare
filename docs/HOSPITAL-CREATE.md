# Production hospital creation

The MFA-verified KPM Super Admin can stage a named hospital with a unique uppercase code. An Edge Function checks the user token and Super Admin role through AAL2 RLS before using server-side credentials to insert an inactive hospital. An audit event records the actor and hospital. On audit failure the inactive hospital remains staged and the UI directs the operator to inspect it before retrying. No clinical access or memberships are enabled. The initial administrator is invited separately.
