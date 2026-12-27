-- Run after the synthetic clinical-workspace and hospital-plan tests in a rollback.
do $t$begin
 if kpm_private.subscription_expiry('2026-12-27','monthly')<>'2027-01-26'::date or kpm_private.subscription_expiry('2026-12-27','yearly')<>'2027-12-26'::date or kpm_private.subscription_expiry('2028-02-29','yearly')<>'2029-02-27'::date or kpm_private.subscription_expiry('2027-01-31','monthly')<>'2027-02-27'::date then raise exception 'Calendar expiry calculation failed';end if;
 if has_table_privilege('authenticated','kpm_private.plan_upgrade_requests','INSERT') or has_function_privilege('anon','public.kpm_plan_upgrade(uuid,text,jsonb)','EXECUTE') then raise exception 'Upgrade storage directly exposed';end if;
end;$t$;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000021"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';r jsonb;a jsonb;begin
 a:=public.kpm_plan_access(h);if a->>'plan_key'<>'basic' or a->>'billing_period'<>'monthly' or a->>'payment_confirmed'<>'true' or (a->>'expires_on')::date<>((a->>'starts_on')::date+interval '1 month')::date-1 or a->'suggested_upgrade'->>'plan_key'<>'premium' then raise exception 'Admin term/access details wrong: %',a;end if;
 r:=public.kpm_plan_upgrade(h,'request','{"expected_revision":1}');if r->>'target_plan'<>'premium' or r->>'status'<>'pending' then raise exception 'Upgrade request failed';end if;
 if public.kpm_plan_upgrade(h,'request','{"expected_revision":1}')->>'id'<>r->>'id' then raise exception 'Duplicate request created';end if;
 a:=public.kpm_plan_access(h);if a->>'plan_key'<>'basic' or a->'pending_upgrade'->>'id'<>r->>'id' then raise exception 'Upgrade incorrectly enabled';end if;
 perform set_config('kpm.test.upgrade_id',r->>'id',true);
 begin perform public.kpm_plan_upgrade('00000000-0000-4c00-8a00-000000000012','request','{"expected_revision":1}');raise exception 'Cross hospital upgrade accepted';exception when insufficient_privilege then null;end;
 begin perform public.kpm_plan_upgrade(h,'list','{}');raise exception 'Hospital admin listed other hospitals';exception when insufficient_privilege then null;end;
 begin perform public.kpm_plan_management(h,'assign','{"plan_key":"premium","billing_period":"yearly","payment_confirmed":true,"template_revision":1,"expected_revision":1}');raise exception 'Self-activated upgrade';exception when insufficient_privilege then null;end;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000022","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000022"}',true);
do $t$begin
 begin perform public.kpm_plan_upgrade('00000000-0000-4c00-8a00-000000000011','request','{"expected_revision":1}');raise exception 'Non-admin requested upgrade';exception when insufficient_privilege then null;end;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000028","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000028"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';r jsonb;n jsonb;begin
 n:=public.kpm_plan_upgrade(null,'list','{}');if (n->>'pending_count')::int<>1 or n->'requests'->0->>'id'<>current_setting('kpm.test.upgrade_id') or n->'requests'->0->>'target_plan'<>'premium' then raise exception 'Super Admin notification missing';end if;
 begin perform public.kpm_plan_management(h,'assign','{"plan_key":"premium","billing_period":"yearly","payment_confirmed":false,"template_revision":1,"expected_revision":1}');raise exception 'Unconfirmed payment enabled plan';exception when raise_exception then if sqlerrm='Unconfirmed payment enabled plan' then raise;end if;end;
 if public.kpm_plan_access(h)->>'plan_key'<>'basic' then raise exception 'Failed assignment changed access';end if;
 r:=public.kpm_plan_management(h,'assign','{"plan_key":"premium","billing_period":"yearly","payment_confirmed":true,"template_revision":1,"expected_revision":1}');
 if r->>'plan_key'<>'premium' or r->>'billing_period'<>'yearly' or (r->>'expires_on')::date<>((r->>'starts_on')::date+interval '1 year')::date-1 or r->>'payment_confirmed_by'<>auth.uid()::text then
  -- response intentionally hides assigned_by, but records confirming actor
  raise exception 'Verified upgrade yearly term incorrect: %',r;end if;
 if (public.kpm_plan_upgrade(null,'list','{}')->>'pending_count')::int<>0 then raise exception 'Fulfilled request stays pending';end if;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000021"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';a jsonb;begin
 a:=public.kpm_plan_access(h);if a->>'plan_key'<>'premium' or a->>'term_amount_minor'<>'4800000' or a->'suggested_upgrade'->>'plan_key'<>'enterprise' or not kpm_private.custom_module_allowed(h,'lab') then raise exception 'Hospital upgraded plan not reflected';end if;
 begin perform public.kpm_plan_upgrade(h,'request','{"expected_revision":1}');raise exception 'Stale upgrade accepted';exception when raise_exception then if sqlerrm='Stale upgrade accepted' then raise;end if;end;
 perform public.kpm_plan_upgrade(h,'request','{"expected_revision":2}');
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000028","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000028"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';n jsonb;begin
 n:=public.kpm_plan_upgrade(null,'list','{}');
 perform public.kpm_plan_upgrade(h,'dismiss',jsonb_build_object('id',n->'requests'->0->>'id'));
 if (public.kpm_plan_upgrade(null,'list','{}')->>'pending_count')::int<>0 or public.kpm_plan_access(h)->>'plan_key'<>'premium' then raise exception 'Dismissal changed plan';end if;
end;$t$;
reset role;
do $t$begin if (select count(*) from kpm_private.plan_upgrade_requests where hospital_id='00000000-0000-4c00-8a00-000000000011' and status in('fulfilled','dismissed'))<>2 then raise exception 'Upgrade audit history missing';end if;end;$t$;
select 'Monthly and yearly expiry, manual payment verification, duplicate-safe requests, Super Admin notifications, isolation and explicit activation passed' result;
