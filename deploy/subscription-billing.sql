-- Tenant-scoped subscription billing evidence; separate from patient invoices.
create or replace function kpm_private.subscription_billing(h uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a kpm_private.hospital_plan_assignments%rowtype;s jsonb;invoice jsonb;addons jsonb;addon_count bigint;hospital_name text; actor uuid:=auth.uid();
begin
 if h is null or actor is null or not coalesce(kpm_private.portal_session_verified(),false)
 or not exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=actor and m.role='hospital_admin' and m.active)
 then raise exception 'Active Hospital Admin required' using errcode='42501';end if;
 select x.name into hospital_name from public.hospitals x where x.id=h;
 select * into a from kpm_private.hospital_plan_assignments x where x.hospital_id=h;
 if not found then return jsonb_build_object('hospital',hospital_name,'current',null,'invoice',null,'addons','[]'::jsonb,'addon_count',0);end if;
 -- Only the original, positively confirmed assignment event is a term invoice.
 -- Subsequent add-on increases keep assigned_at and payment_confirmed_at unchanged,
 -- so the current recurring rate alone is not evidence of a full-term payment.
 select l.current_value into s from kpm_private.plan_change_log l
 where l.hospital_id=h and l.action='ASSIGN'
 and (l.current_value->>'assigned_at')::timestamptz=a.assigned_at
 and (l.current_value->>'payment_confirmed_at')::timestamptz=a.payment_confirmed_at
 and exists(select 1 from public.audit_events e where e.hospital_id=h and e.actor_id=l.actor_id and e.entity='hospital_plan' and e.operation='PAYMENT_CONFIRMED_ASSIGN' and e.record_id=l.plan_key and e.happened_at=l.recorded_at)
 order by l.recorded_at,(l.current_value->>'revision')::integer limit 1;
 if s is not null and a.payment_confirmed_at is not null and kpm_private.subscription_months(s->>'billing_period') is not null then
  invoice:=jsonb_build_object('plan_key',s->>'plan_key','revision',(s->>'revision')::integer,'period',s->>'billing_period','starts_on',s->>'starts_on','expires_on',s->>'expires_on','confirmed_at',s->>'payment_confirmed_at','months',kpm_private.subscription_months(s->>'billing_period'),'base_monthly_minor',(s->>'monthly_minor')::bigint,'included_users',case when s?'included_users' then s->'included_users' else 'null'::jsonb end,'included_users_recorded',s?'included_users','additional_users',coalesce((s->>'additional_users')::integer,0),'extra_user_minor',coalesce((s->>'extra_user_minor')::bigint,0),'term_amount_minor',((s->>'monthly_minor')::bigint+coalesce((s->>'additional_users')::integer,0)*coalesce((s->>'extra_user_minor')::bigint,0))*kpm_private.subscription_months(s->>'billing_period'));
 end if;
 -- Paid verification is recorded for add-ons; actual prorated amounts are not.
 -- Join explicit audit evidence and require the original term identity unchanged.
 with evidence as (
 select l.recorded_at,(l.current_value->>'revision')::integer revision,
 (l.current_value->>'additional_users')::integer-(l.previous->>'additional_users')::integer quantity,
 (l.current_value->>'extra_user_minor')::bigint unit_minor
 from kpm_private.plan_change_log l
 where l.hospital_id=h and l.action='ASSIGN'
 and (l.current_value->>'assigned_at')::timestamptz=a.assigned_at
 and l.current_value->>'assigned_at'=l.previous->>'assigned_at'
 and l.current_value->>'payment_confirmed_at'=l.previous->>'payment_confirmed_at'
 and (l.current_value->>'additional_users')::integer>(l.previous->>'additional_users')::integer
 and exists(
 select 1 from public.audit_events e where e.hospital_id=h and e.actor_id=l.actor_id and e.entity='hospital_plan' and e.happened_at=l.recorded_at and
 ((e.operation='PAYMENT_CONFIRMED_ADD_ONE' and e.record_id=l.current_value->>'revision') or
 (e.operation='PAYMENT_CONFIRMED_SEATS' and exists(select 1 from kpm_private.seat_requests req where req.hospital_id=h and req.id::text=e.record_id and req.status='fulfilled' and req.reviewed_at=l.recorded_at and req.requested_seats=(l.current_value->>'additional_users')::integer-(l.previous->>'additional_users')::integer)))
 )
 )
 select (select count(*) from evidence),coalesce((select jsonb_agg(to_jsonb(q) order by q.revision) from (select * from evidence order by revision desc limit 100) q),'[]'::jsonb) into addon_count,addons;
 return jsonb_build_object('hospital',hospital_name,'current',jsonb_build_object('plan_key',a.plan_key,'revision',a.revision,'period',a.billing_period,'months',kpm_private.subscription_months(a.billing_period),'starts_on',a.starts_on,'expires_on',a.expires_on,'confirmed_at',a.payment_confirmed_at,'base_monthly_minor',a.monthly_minor,'included_users',a.included_users,'additional_users',a.additional_users,'extra_user_minor',a.extra_user_minor,'recurring_monthly_minor',a.monthly_minor+a.additional_users*a.extra_user_minor,'recurring_term_minor',(a.monthly_minor+a.additional_users*a.extra_user_minor)*kpm_private.subscription_months(a.billing_period)),'invoice',invoice,'addons',addons,'addon_count',addon_count);
end $$;
create or replace function public.kpm_subscription_billing(h uuid) returns jsonb language sql stable set search_path='' as $$select kpm_private.subscription_billing(h)$$;
revoke all on function kpm_private.subscription_billing(uuid),public.kpm_subscription_billing(uuid) from public,anon,authenticated;
grant execute on function kpm_private.subscription_billing(uuid),public.kpm_subscription_billing(uuid) to authenticated;
