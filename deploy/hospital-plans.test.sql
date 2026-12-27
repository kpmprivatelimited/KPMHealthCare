-- Run with existing clinical-workspace-refinements.test.sql synthetic setup in
-- a rollback transaction; no actual hospital plan or patient is modified.
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000021"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';begin
 if (public.kpm_plan_access(h)->>'revision')::integer<>0 or jsonb_array_length(public.kpm_plan_access(h)->'modules')<>11 then raise exception 'Unassigned client access changed';end if;
 begin perform public.kpm_plan_management(h,'list','{}');raise exception 'Hospital admin could manage plans';exception when insufficient_privilege then null;end;
 begin perform public.kpm_plan_access('00000000-0000-4c00-8a00-000000000012');raise exception 'Cross hospital plan leaked';exception when insufficient_privilege then null;end;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000028","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000028"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';h2 uuid:='00000000-0000-4c00-8a00-000000000012';d jsonb;r jsonb;begin
 d:=public.kpm_plan_management(null,'list','{}');if jsonb_array_length(d->'plans')<>4 or exists(select 1 from jsonb_array_elements(d->'plans') x where x->>'plan_key'='standard') then raise exception 'Incorrect plan list';end if;
 r:=public.kpm_plan_management(h,'assign','{"billing_period":"monthly","payment_confirmed":true,"plan_key":"basic","expected_revision":0,"template_revision":1}');
 if r->>'monthly_minor'<>'200000' or r->'modules'?'lab' or r->'modules'?'pharmacy' then raise exception 'Invalid Basic assignment';end if;
 r:=public.kpm_plan_management(null,'save_template','{"plan_key":"basic","expected_revision":1,"monthly_minor":250000,"modules":["patients","appointments","consultation","prescriptions","billing"]}');
 if r->>'monthly_minor'<>'250000' or r->>'revision'<>'2' then raise exception 'Template edit failed';end if;
 if public.kpm_plan_access(h)->>'monthly_minor'<>'200000' then raise exception 'Existing client snapshot changed';end if;
 begin perform public.kpm_plan_management(h,'assign','{"billing_period":"monthly","payment_confirmed":true,"plan_key":"basic","expected_revision":0,"template_revision":2}');raise exception 'Stale assignment accepted';exception when raise_exception then if sqlerrm='Stale assignment accepted' then raise;end if;end;
 r:=public.kpm_plan_management(h2,'assign','{"billing_period":"monthly","payment_confirmed":true,"plan_key":"custom","expected_revision":0,"template_revision":1,"monthly_minor":375000,"modules":["patients","appointments","lab","reports","billing"]}');
 if r->>'monthly_minor'<>'375000' or not r->'modules'?'lab' or r->'modules'?'pharmacy' then raise exception 'Custom assignment incorrect';end if;
 begin perform public.kpm_plan_management(h2,'assign','{"billing_period":"monthly","payment_confirmed":true,"plan_key":"custom","expected_revision":1,"template_revision":1,"monthly_minor":375000,"modules":["patients","pharmacy"]}');raise exception 'Invalid pharmacy dependencies accepted';exception when raise_exception then if sqlerrm='Invalid pharmacy dependencies accepted' then raise;end if;end;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000021","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000021"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';begin
 if not kpm_private.custom_module_allowed(h,'appointments') or kpm_private.custom_module_allowed(h,'lab') or kpm_private.custom_module_allowed(h,'pharmacy') then raise exception 'Incorrect plan module gating';end if;
 begin perform public.kpm_lab_catalog(h,'list','{}');raise exception 'Disabled lab RPC accepted';exception when insufficient_privilege then null;end;
 begin perform public.kpm_pharmacy_inventory(h,'summary','{}');raise exception 'Disabled pharmacy RPC accepted';exception when insufficient_privilege then null;end;
 begin perform public.kpm_patient_portal_hospital(h,'list','{}');raise exception 'Disabled patient app RPC accepted';exception when insufficient_privilege then null;end;
 if public.kpm_hospital_dashboard_metrics(h)?'stock_batches' then raise exception 'Disabled stock metrics leaked';end if;
 if (select count(*) from public.pharmacy_batches where hospital_id=h)>0 then raise exception 'Disabled pharmacy RLS read allowed';end if;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000022","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000022"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';begin
 if not kpm_private.custom_module_allowed(h,'prescriptions') then raise exception 'Doctor prescribed module blocked';end if;
 begin insert into public.lab_orders(hospital_id,patient_id,ordered_by,test_name) values(h,'00000000-0000-4c00-8a00-000000000013',auth.uid(),'Synthetic disabled test');raise exception 'Disabled lab RLS write accepted';exception when insufficient_privilege then null;end;
 if public.kpm_plan_access(h)?'monthly_minor' then raise exception 'Staff should not see contract price';end if;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000027","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000027"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';begin
 if not kpm_private.custom_module_allowed(h,'lab') or not exists(select 1 from public.patients where hospital_id=h and id='00000000-0000-4c00-8a00-000000000013') then raise exception 'Existing patient historical records lost';end if;
 if public.kpm_patient_portal(h,'status','{}')->>'booking_enabled'<>'false' then raise exception 'Booking should be disabled for existing linked patient';end if;
 if not exists(select 1 from jsonb_array_elements(public.kpm_patient_portal(null,'directory','{}')) x where x->>'id'=h::text) then raise exception 'Historical linked hospital missing from directory';end if;
 begin perform public.kpm_patient_portal(h,'request_booking',jsonb_build_object('preferred_at',now()+interval '2 days'));raise exception 'Disabled online booking accepted';exception when insufficient_privilege then null;end;
end;$t$;
reset role;
do $t$begin if (select count(*) from kpm_private.plan_change_log where hospital_id in('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000012'))<>2 then raise exception 'Assignment audit missing';end if;
 if has_table_privilege('authenticated','kpm_private.subscription_plans','UPDATE') or has_function_privilege('anon','public.kpm_plan_management(uuid,text,jsonb)','EXECUTE') then raise exception 'Plan management exposed directly';end if;end;$t$;
select 'Four plans, editable prices and module snapshots, role gating, tenant isolation, patient historical access, and audit passed' as result;
