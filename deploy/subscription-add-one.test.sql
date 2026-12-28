-- Run only on a migrated nonproduction database. All fixture writes are rolled back.
begin;
insert into auth.users(id,email,email_confirmed_at,encrypted_password) values
('00000000-0000-4c88-8a00-000000000001','seat-super@example.invalid',now(),'!'),
('00000000-0000-4c88-8a00-000000000002','seat-admin@example.invalid',now(),'!');
insert into auth.sessions(id,user_id) select id,id from auth.users where id in ('00000000-0000-4c88-8a00-000000000001','00000000-0000-4c88-8a00-000000000002');
insert into public.platform_admins(user_id) values('00000000-0000-4c88-8a00-000000000001');
insert into public.hospitals(id,name,code,active) values
('00000000-0000-4c88-8a00-000000000011','Synthetic Seat Test','SEAT-TEST-A',true),
('00000000-0000-4c88-8a00-000000000012','Synthetic Unlimited Test','SEAT-TEST-B',true);
insert into public.memberships(hospital_id,user_id,role,active) values('00000000-0000-4c88-8a00-000000000011','00000000-0000-4c88-8a00-000000000002','hospital_admin',true);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c88-8a00-000000000001","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c88-8a00-000000000001"}',true);
do $t$ declare h uuid:='00000000-0000-4c88-8a00-000000000011'; e uuid:='00000000-0000-4c88-8a00-000000000012';p jsonb;before_a jsonb;after_a jsonb;payload jsonb;begin
 select v into p from jsonb_array_elements(public.kpm_plan_management(null,'list','{}')->'plans') v where v->>'plan_key'='basic';
 before_a:=public.kpm_plan_management(h,'assign',jsonb_build_object('plan_key','basic','expected_revision',0,'template_revision',(p->>'revision')::integer,'billing_period','monthly','payment_confirmed',true,'additional_users',0));
 payload:=jsonb_build_object('expected_revision',(before_a->>'revision')::integer,'payment_confirmed',true);
 begin perform public.kpm_seat_request(h,'add_one',payload-'payment_confirmed');raise exception 'missing payment accepted';exception when raise_exception then if sqlerrm<>'Verify payment first' then raise;end if;end;
 begin perform public.kpm_seat_request(h,'add_one',payload||jsonb_build_object('expected_revision',0));raise exception 'stale revision accepted';exception when raise_exception then if sqlerrm<>'Subscription changed; refresh and review' then raise;end if;end;
 after_a:=public.kpm_seat_request(h,'add_one',payload);
 if (after_a->>'additional_users')::integer<>1 or (after_a->>'revision')::integer<>(before_a->>'revision')::integer+1 then raise exception 'exactly one seat/revision expected';end if;
 if (before_a-'additional_users'-'revision') is distinct from (after_a-'additional_users'-'revision') then raise exception 'assignment/term unexpectedly changed';end if;
 begin perform public.kpm_seat_request(h,'add_one',payload);raise exception 'replay accepted';exception when raise_exception then if sqlerrm<>'Subscription changed; refresh and review' then raise;end if;end;
 select v into p from jsonb_array_elements(public.kpm_plan_management(null,'list','{}')->'plans') v where v->>'plan_key'='enterprise';
 before_a:=public.kpm_plan_management(e,'assign',jsonb_build_object('plan_key','enterprise','expected_revision',0,'template_revision',(p->>'revision')::integer,'billing_period','monthly','payment_confirmed',true));
 begin perform public.kpm_seat_request(e,'add_one',jsonb_build_object('expected_revision',(before_a->>'revision')::integer,'payment_confirmed',true));raise exception 'unlimited add-on accepted';exception when raise_exception then if sqlerrm<>'Unlimited plan does not require additional user licenses' then raise;end if;end;
 end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c88-8a00-000000000002","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c88-8a00-000000000002"}',true);
do $t$ declare h uuid:='00000000-0000-4c88-8a00-000000000011';p jsonb;begin
 p:=public.kpm_plan_access(h);
 begin perform public.kpm_seat_request(h,'add_one',jsonb_build_object('expected_revision',(p->>'revision')::integer,'payment_confirmed',true));raise exception 'hospital admin add-on accepted';exception when insufficient_privilege then null;end;
 perform public.kpm_seat_request(h,'request',jsonb_build_object('expected_revision',(p->>'revision')::integer,'requested_seats',2));
 end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c88-8a00-000000000001","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c88-8a00-000000000001"}',true);
do $t$ declare h uuid:='00000000-0000-4c88-8a00-000000000011';p jsonb;begin
 select v into p from jsonb_array_elements(public.kpm_plan_management(null,'list','{}')->'assignments') v where v->>'hospital_id'=h::text;
 begin perform public.kpm_seat_request(h,'add_one',jsonb_build_object('expected_revision',(p->>'revision')::integer,'payment_confirmed',true));raise exception 'pending request bypassed';exception when raise_exception then if sqlerrm<>'Review the pending additional user request before adding another license' then raise;end if;end;
 end;$t$;
reset role;
do $t$ begin
 if (select count(*) from public.audit_events where hospital_id='00000000-0000-4c88-8a00-000000000011' and operation='PAYMENT_CONFIRMED_ADD_ONE')<>1 then raise exception 'expected one add-on audit record';end if;
 end;$t$;
rollback;
