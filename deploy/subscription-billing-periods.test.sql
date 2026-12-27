-- Run after subscription-validity-upgrades.test.sql in an enclosing rollback.
do $t$begin
 if kpm_private.subscription_expiry('2026-12-27','quarterly')<>'2027-03-26'::date or kpm_private.subscription_expiry('2026-12-27','half-yearly')<>'2027-06-26'::date or kpm_private.subscription_expiry('2026-12-27','monthly')<>'2027-01-26'::date or kpm_private.subscription_expiry('2026-12-27','yearly')<>'2027-12-26'::date then raise exception 'Incorrect four-term expiry';end if;
end;$t$;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000028","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000028"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';r jsonb;begin
 r:=public.kpm_plan_management(h,'assign','{"plan_key":"premium","billing_period":"quarterly","payment_confirmed":true,"template_revision":1,"expected_revision":2}');
 if r->>'billing_period'<>'quarterly' or (r->>'expires_on')::date<>((r->>'starts_on')::date+interval '3 months')::date-1 or public.kpm_plan_access(h)->>'term_amount_minor'<>'1200000' then raise exception 'Quarterly term amount or expiry incorrect';end if;
 begin perform public.kpm_plan_management(h,'assign','{"plan_key":"enterprise","billing_period":"half-yearly","payment_confirmed":false,"template_revision":1,"expected_revision":3}');raise exception 'Unconfirmed term activated';exception when raise_exception then if sqlerrm='Unconfirmed term activated' then raise;end if;end;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000021"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';a jsonb;begin
 a:=public.kpm_plan_access(h);if a->>'billing_period'<>'quarterly' or a->>'term_amount_minor'<>'1200000' then raise exception 'Quarterly period missing in admin details';end if;
 perform public.kpm_plan_upgrade(h,'request','{"expected_revision":3}');
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000028","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000028"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';r jsonb;n jsonb;begin
 n:=public.kpm_plan_upgrade(null,'list','{}');if n->'requests'->0->>'requested_period'<>'quarterly' then raise exception 'Quarterly period lost in upgrade notification';end if;
 r:=public.kpm_plan_management(h,'assign','{"plan_key":"enterprise","billing_period":"half-yearly","payment_confirmed":true,"template_revision":1,"expected_revision":3}');
 if r->>'billing_period'<>'half-yearly' or (r->>'expires_on')::date<>((r->>'starts_on')::date+interval '6 months')::date-1 or public.kpm_plan_access(h)->>'term_amount_minor'<>'4800000' or (public.kpm_plan_upgrade(null,'list','{}')->>'pending_count')::int<>0 then raise exception 'Half-yearly term amount, expiry or notification tracking incorrect';end if;
end;$t$;
reset role;
select 'Monthly, quarterly, half-yearly and yearly term calculations, upgrade notification, payment confirmation and access verified' result;
