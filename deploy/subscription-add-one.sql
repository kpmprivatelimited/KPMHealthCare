-- Direct manually paid, one-seat add-on. Existing term dates remain unchanged.
create or replace function kpm_private.seat_request_action(h uuid,op text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare a kpm_private.hospital_plan_assignments%rowtype; r kpm_private.seat_requests%rowtype; actor uuid:=auth.uid(); n integer; before_a jsonb;
begin
 if actor is null or not kpm_private.portal_session_verified() then raise exception 'Verified session required' using errcode='42501';end if;
 if op='list' then if not kpm_private.is_platform_admin() then raise exception 'Super Admin required' using errcode='42501';end if;return jsonb_build_object('pending_count',(select count(*) from kpm_private.seat_requests where status='pending'),'requests',coalesce((select jsonb_agg(to_jsonb(q) order by q.requested_at desc) from (select req.id,req.hospital_id,x.name hospital,req.requested_seats,req.assignment_revision,req.unit_minor,req.requested_at from kpm_private.seat_requests req join public.hospitals x on x.id=req.hospital_id where req.status='pending') q),'[]'::jsonb));end if;
 if op in ('request','status') then if not exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=actor and m.role='hospital_admin' and m.active) then raise exception 'Active Hospital Admin required' using errcode='42501';end if;else if not kpm_private.is_platform_admin() then raise exception 'Super Admin required' using errcode='42501';end if;end if;
 if op='status' then return coalesce((select to_jsonb(q)-'requested_by'-'reviewed_by' from kpm_private.seat_requests q where q.hospital_id=h and q.status='pending'),'null'::jsonb);end if;
 perform 1 from public.hospitals where id=h for update;if not found then raise exception 'Hospital unavailable';end if;
 select * into a from kpm_private.hospital_plan_assignments where hospital_id=h for update;if not found then raise exception 'Subscription assignment required';end if;
 if op='add_one' then
 if payload->'payment_confirmed' is distinct from 'true'::jsonb then raise exception 'Verify payment first';end if;
 if a.revision is distinct from (payload->>'expected_revision')::integer then raise exception 'Subscription changed; refresh and review';end if;
 if a.included_users is null then raise exception 'Unlimited plan does not require additional user licenses';end if;
 if not kpm_private.subscription_current(h) then raise exception 'Renew subscription before adding additional licenses';end if;
 if a.additional_users>=100000 then raise exception 'Additional user limit reached';end if;
 if exists(select 1 from kpm_private.seat_requests req where req.hospital_id=h and req.status='pending') then raise exception 'Review the pending additional user request before adding another license';end if;
 before_a:=to_jsonb(a);
 update kpm_private.hospital_plan_assignments set additional_users=additional_users+1,revision=revision+1 where hospital_id=h returning * into a;
 insert into kpm_private.plan_change_log(hospital_id,plan_key,action,previous,current_value,actor_id) values(h,a.plan_key,'ASSIGN',before_a,to_jsonb(a),actor);
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'hospital_plan','PAYMENT_CONFIRMED_ADD_ONE',a.revision::text);
 return (to_jsonb(a)-'assigned_by')||jsonb_build_object('licensed_users',kpm_private.licensed_users(h));
 elsif op='request' then
 if a.included_users is null then raise exception 'Unlimited plan does not require additional user licenses';end if;if not kpm_private.subscription_current(h) then raise exception 'Renew subscription before requesting additional licenses';end if;
 if a.revision is distinct from (payload->>'expected_revision')::integer then raise exception 'Subscription changed; refresh and review';end if;
 n:=(payload->>'requested_seats')::integer;if n is null or n not between 1 and 10000 then raise exception 'Select a valid additional user count';end if;
 select * into r from kpm_private.seat_requests where hospital_id=h and status='pending';if found then raise exception 'Additional user request already pending';end if;
 insert into kpm_private.seat_requests(hospital_id,requested_by,assignment_revision,requested_seats,unit_minor) values(h,actor,a.revision,n,a.extra_user_minor) returning * into r;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'hospital_plan','REQUEST_SEATS',r.id::text);
 elsif op in('approve','dismiss') then
 select * into r from kpm_private.seat_requests where id=(payload->>'id')::uuid and hospital_id=h and status='pending' for update;if not found then raise exception 'Request no longer pending';end if;
 if op='approve' then if payload->'payment_confirmed' is distinct from 'true'::jsonb then raise exception 'Verify payment first';end if;
 if a.revision<>r.assignment_revision or a.included_users is null or a.extra_user_minor<>r.unit_minor or not kpm_private.subscription_current(h) then raise exception 'Subscription changed or expired; dismiss and request again after renewal';end if;
 before_a:=to_jsonb(a);update kpm_private.hospital_plan_assignments set additional_users=additional_users+r.requested_seats,revision=revision+1 where hospital_id=h returning * into a;
 insert into kpm_private.plan_change_log(hospital_id,plan_key,action,previous,current_value,actor_id) values(h,a.plan_key,'ASSIGN',before_a,to_jsonb(a),actor);end if;
 update kpm_private.seat_requests set status=case when op='approve' then 'fulfilled' else 'dismissed' end,reviewed_at=now(),reviewed_by=actor where id=r.id returning * into r;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'hospital_plan',case when op='approve' then 'PAYMENT_CONFIRMED_SEATS' else 'DISMISS_SEATS' end,r.id::text);
 else raise exception 'Unknown license request action';end if;return to_jsonb(r)-'requested_by'-'reviewed_by';end $$;
