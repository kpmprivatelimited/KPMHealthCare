-- Synthetic rollback-only subscription billing regression. Use migrated test database.
begin;
insert into auth.users(id,email,email_confirmed_at,encrypted_password) values
('00000000-0000-4c89-8a00-000000000001','billing-super@example.invalid',now(),'!'),
('00000000-0000-4c89-8a00-000000000002','billing-admin@example.invalid',now(),'!'),
('00000000-0000-4c89-8a00-000000000003','billing-other@example.invalid',now(),'!');
insert into auth.sessions(id,user_id) select id,id from auth.users where id in ('00000000-0000-4c89-8a00-000000000001','00000000-0000-4c89-8a00-000000000002','00000000-0000-4c89-8a00-000000000003');
insert into public.platform_admins(user_id) values('00000000-0000-4c89-8a00-000000000001');
insert into public.hospitals(id,name,code,active) values
('00000000-0000-4c89-8a00-000000000011','Synthetic Billing Test','SBILL-TEST-A',true),
('00000000-0000-4c89-8a00-000000000012','Synthetic Other Test','SBILL-TEST-B',true);
insert into public.memberships(hospital_id,user_id,role,active) values
('00000000-0000-4c89-8a00-000000000011','00000000-0000-4c89-8a00-000000000002','hospital_admin',true),
('00000000-0000-4c89-8a00-000000000012','00000000-0000-4c89-8a00-000000000003','hospital_admin',true);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c89-8a00-000000000001","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c89-8a00-000000000001"}',true);
do $t$ declare h uuid:='00000000-0000-4c89-8a00-000000000011'; p jsonb;a jsonb;begin
 select v into p from jsonb_array_elements(public.kpm_plan_management(null,'list','{}')->'plans') v where v->>'plan_key'='basic';
 a:=public.kpm_plan_management(h,'assign',jsonb_build_object('plan_key','basic','expected_revision',0,'template_revision',(p->>'revision')::integer,'billing_period','monthly','payment_confirmed',true,'additional_users',0));
 perform public.kpm_seat_request(h,'add_one',jsonb_build_object('expected_revision',(a->>'revision')::integer,'payment_confirmed',true));
 end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c89-8a00-000000000002","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c89-8a00-000000000002"}',true);
do $t$ declare h uuid:='00000000-0000-4c89-8a00-000000000011'; other_h uuid:='00000000-0000-4c89-8a00-000000000012'; p jsonb;c jsonb;i jsonb;begin
 p:=public.kpm_subscription_billing(h);c:=p->'current';i:=p->'invoice';
 if i is null or i='null'::jsonb or (i->>'additional_users')::integer<>0 or (c->>'additional_users')::integer<>1 then raise exception 'original term snapshot and add-on not separated';end if;
 if (i->>'term_amount_minor')::bigint<>(i->>'base_monthly_minor')::bigint or (c->>'recurring_term_minor')::bigint<>(i->>'term_amount_minor')::bigint+(c->>'extra_user_minor')::bigint then raise exception 'term totals mismatch';end if;
 if (p->>'addon_count')::integer<>1 or (p->'addons'->0->>'quantity')::integer<>1 or (p->'addons'->0)?'amount_paid' then raise exception 'add-on evidence malformed';end if;
 begin perform public.kpm_subscription_billing(other_h);raise exception 'cross-tenant billing accepted';exception when insufficient_privilege then null;end;
 end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c89-8a00-000000000003","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c89-8a00-000000000003"}',true);
do $t$ declare p jsonb;begin
 p:=public.kpm_subscription_billing('00000000-0000-4c89-8a00-000000000012');
 if p->'current' is distinct from 'null'::jsonb then raise exception 'unassigned hospital returned billing';end if;
 begin perform public.kpm_subscription_billing('00000000-0000-4c89-8a00-000000000011');raise exception 'billing leaked';exception when insufficient_privilege then null;end;
 end;$t$;
rollback;
