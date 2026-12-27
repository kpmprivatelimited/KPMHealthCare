-- Extend subscription terms without changing any existing contracts or the
-- Super Admin manual payment-confirmation requirement.
create function kpm_private.subscription_months(period text) returns integer language sql immutable set search_path='' as $f$
 select case period when 'monthly' then 1 when 'quarterly' then 3 when 'half-yearly' then 6 when 'yearly' then 12 end
$f$;
revoke all on function kpm_private.subscription_months(text) from public,anon,authenticated;
create or replace function kpm_private.subscription_expiry(start_on date,period text) returns date language sql immutable set search_path='' as $f$
 select (start_on+make_interval(months=>kpm_private.subscription_months(period)))::date-1
$f$;
alter table kpm_private.hospital_plan_assignments drop constraint hospital_plan_assignments_billing_period_check;
alter table kpm_private.hospital_plan_assignments add constraint hospital_plan_assignments_billing_period_check check(billing_period in('monthly','quarterly','half-yearly','yearly'));
alter table kpm_private.plan_upgrade_requests drop constraint plan_upgrade_requests_requested_period_check;
alter table kpm_private.plan_upgrade_requests add constraint plan_upgrade_requests_requested_period_check check(requested_period in('monthly','quarterly','half-yearly','yearly'));
do $guard$ declare d text;old text;begin
 d:=pg_get_functiondef('kpm_private.plan_management(uuid,text,jsonb)'::regprocedure);
 old:='if period is null or period not in(''monthly'',''yearly'') then raise exception ''Choose monthly or yearly billing'';end if;';
 if strpos(d,old)=0 then raise exception 'Plan billing period guard missing';end if;
 execute replace(d,old,'if kpm_private.subscription_months(period) is null then raise exception ''Choose monthly, quarterly, half-yearly or yearly billing'';end if;');
 d:=pg_get_functiondef('kpm_private.plan_access(uuid)'::regprocedure);
 old:='a.monthly_minor*case when a.billing_period=''yearly'' then 12 else 1 end';
 if strpos(d,old)=0 then raise exception 'Subscription term amount expression missing';end if;
 execute replace(d,old,'a.monthly_minor*kpm_private.subscription_months(a.billing_period)');
end;$guard$;
