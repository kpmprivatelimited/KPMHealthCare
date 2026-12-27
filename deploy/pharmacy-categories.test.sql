-- Synthetic isolated fixtures. Run together with pharmacy-categories.sql in one
-- BEGIN/ROLLBACK transaction. No real user, patient, stock or account is touched.
insert into auth.users(id,email,email_confirmed_at,encrypted_password) values
('00000000-0000-4c44-8a00-000000009101','pharmacy-category-admin@example.invalid',now(),'!'),
('00000000-0000-4c44-8a00-000000009102','pharmacy-category-other@example.invalid',now(),'!'),
('00000000-0000-4c44-8a00-000000009103','pharmacy-category-pharmacist@example.invalid',now(),'!'),
('00000000-0000-4c44-8a00-000000009104','pharmacy-category-doctor@example.invalid',now(),'!'),
('00000000-0000-4c44-8a00-000000009105','pharmacy-category-custom-blocked@example.invalid',now(),'!'),
('00000000-0000-4c44-8a00-000000009106','pharmacy-category-custom-pharmacy@example.invalid',now(),'!');
insert into auth.sessions(id,user_id) select id,id from auth.users where id in(
'00000000-0000-4c44-8a00-000000009101','00000000-0000-4c44-8a00-000000009102','00000000-0000-4c44-8a00-000000009103','00000000-0000-4c44-8a00-000000009104','00000000-0000-4c44-8a00-000000009105','00000000-0000-4c44-8a00-000000009106');
insert into public.hospitals(id,name,code,active) values
 ('00000000-0000-4c44-8a00-000000009100','Synthetic category hospital A','SYN-CAT-A',true),
 ('00000000-0000-4c44-8a00-000000009200','Synthetic category hospital B','SYN-CAT-B',true);
insert into kpm_private.clinical_release_approvals(hospital_id,approved_by,security_reviewed,privacy_reviewed,recovery_tested,clinical_accepted,billing_reconciled)
values ('00000000-0000-4c44-8a00-000000009100','00000000-0000-4c44-8a00-000000009101',true,true,true,true,true),
 ('00000000-0000-4c44-8a00-000000009200','00000000-0000-4c44-8a00-000000009102',true,true,true,true,true);
insert into public.memberships(hospital_id,user_id,role,active) values
 ('00000000-0000-4c44-8a00-000000009100','00000000-0000-4c44-8a00-000000009101','hospital_admin',true),
 ('00000000-0000-4c44-8a00-000000009200','00000000-0000-4c44-8a00-000000009102','hospital_admin',true),
 ('00000000-0000-4c44-8a00-000000009100','00000000-0000-4c44-8a00-000000009103','pharmacist',true),
 ('00000000-0000-4c44-8a00-000000009100','00000000-0000-4c44-8a00-000000009104','doctor',true),
 ('00000000-0000-4c44-8a00-000000009100','00000000-0000-4c44-8a00-000000009105','pharmacist',true),
 ('00000000-0000-4c44-8a00-000000009100','00000000-0000-4c44-8a00-000000009106','pharmacist',true);
insert into public.custom_staff_roles(hospital_id,user_id,modules,created_by) values
 ('00000000-0000-4c44-8a00-000000009100','00000000-0000-4c44-8a00-000000009105',array['billing'],'00000000-0000-4c44-8a00-000000009101'),
 ('00000000-0000-4c44-8a00-000000009100','00000000-0000-4c44-8a00-000000009106',array['pharmacy'],'00000000-0000-4c44-8a00-000000009101');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c44-8a00-000000009101","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c44-8a00-000000009101"}',true);
do $t$ declare h uuid:='00000000-0000-4c44-8a00-000000009100'; category_id uuid; r jsonb;
begin
 if has_table_privilege('authenticated','kpm_private.pharmacy_categories','SELECT,INSERT,UPDATE,DELETE') then raise exception 'Direct category table privilege exposed';end if;
 if has_function_privilege('anon','public.kpm_pharmacy_categories(uuid,text,jsonb)','EXECUTE') then raise exception 'Anonymous category RPC exposed';end if;
 if jsonb_array_length(public.kpm_pharmacy_categories(h,'list','{}'))<>0 then raise exception 'Unexpected synthetic categories';end if;
 perform public.kpm_pharmacy_inventory(h,'receive',jsonb_build_object('request_id',gen_random_uuid(),'rows',jsonb_build_array(jsonb_build_object('medicine','Synthetic stock','category','Legacy sterile kit','unit','kit','batch_no','SYN-BATCH','expiry_date',current_date+365,'quantity',10,'cost_minor',100,'sale_minor',200,'reorder_level',2))));
 r:=public.kpm_pharmacy_categories(h,'add','{"name":" Legacy sterile kit ","icon":"kit"}');category_id:=(r->>'id')::uuid;
 if r->>'name'<>'Legacy sterile kit' or r->>'icon'<>'kit' or category_id is null then raise exception 'Invalid saved category';end if;
 if (public.kpm_pharmacy_categories(h,'add','{"name":"legacy STERILE kit","icon":"kit"}')->>'id')::uuid<>category_id then raise exception 'Case-insensitive retry duplicated category';end if;
 begin perform public.kpm_pharmacy_categories(h,'add','{"name":"legacy STERILE kit","icon":"tablet"}');raise exception 'Duplicate accepted';exception when raise_exception then if sqlerrm='Duplicate accepted' then raise;end if;end;
 begin perform public.kpm_pharmacy_categories(h,'add','{"name":"Injection","icon":"injection"}');raise exception 'Duplicate builtin accepted';exception when raise_exception then if sqlerrm='Duplicate builtin accepted' then raise;end if;end;
 begin perform public.kpm_pharmacy_categories(h,'add','{"name":"Unsafe","icon":"<script>"}');raise exception 'Unsafe icon accepted';exception when raise_exception then if sqlerrm='Unsafe icon accepted' then raise;end if;end;
 begin perform public.kpm_pharmacy_categories('00000000-0000-4c44-8a00-000000009200','add','{"name":"Unauthorized","icon":"kit"}');raise exception 'Cross tenant add accepted';exception when insufficient_privilege then null;end;
 begin perform public.kpm_pharmacy_categories('00000000-0000-4c44-8a00-000000009200','list','{}');raise exception 'Cross tenant list accepted';exception when insufficient_privilege then null;end;
 if not exists(select 1 from public.pharmacy_batches where hospital_id=h and batch_no='SYN-BATCH' and quantity=10 and item_category='Legacy sterile kit' and unit_sale_minor=200) then raise exception 'Category create altered stock';end if;
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c44-8a00-000000009103","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c44-8a00-000000009103"}',true);
do $t$declare h uuid:='00000000-0000-4c44-8a00-000000009100';begin
 if jsonb_array_length(public.kpm_pharmacy_categories(h,'list','{}'))<>1 then raise exception 'Saved hospital category not reusable';end if;
 perform public.kpm_pharmacy_categories(h,'add','{"name":"Synthetic injection supplies","icon":"injection"}');end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c44-8a00-000000009106","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c44-8a00-000000009106"}',true);
do $t$declare h uuid:='00000000-0000-4c44-8a00-000000009100';begin
 if jsonb_array_length(public.kpm_pharmacy_categories(h,'list','{}'))<>2 then raise exception 'Custom pharmacy module denied';end if;
 perform public.kpm_pharmacy_categories(h,'add','{"name":"Synthetic capsule supply","icon":"capsule"}');end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c44-8a00-000000009105","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c44-8a00-000000009105"}',true);
do $t$begin begin perform public.kpm_pharmacy_categories('00000000-0000-4c44-8a00-000000009100','list','{}');raise exception 'Custom pharmacy deselection bypassed';exception when insufficient_privilege then null;end;end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c44-8a00-000000009104","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c44-8a00-000000009104"}',true);
do $t$begin begin perform public.kpm_pharmacy_categories('00000000-0000-4c44-8a00-000000009100','add','{"name":"Unauthorized","icon":"tablet"}');raise exception 'Doctor category write accepted';exception when insufficient_privilege then null;end;end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c44-8a00-000000009102","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c44-8a00-000000009102"}',true);
do $t$declare h uuid:='00000000-0000-4c44-8a00-000000009200';begin
 if jsonb_array_length(public.kpm_pharmacy_categories(h,'list','{}'))<>0 then raise exception 'Other tenant category leaked';end if;
 perform public.kpm_pharmacy_categories(h,'add','{"name":"Legacy sterile kit","icon":"equipment"}');end;$t$;
reset role;
do $t$declare h uuid:='00000000-0000-4c44-8a00-000000009100';begin
 if (select count(*) from kpm_private.pharmacy_categories where hospital_id=h)<>3 then raise exception 'Category persistence mismatch';end if;
 if (select count(*) from public.audit_events where hospital_id=h and entity='pharmacy_categories' and operation='ADD')<>3 then raise exception 'Category audit mismatch';end if;
 if (select count(*) from kpm_private.pharmacy_stock_movements where hospital_id=h)<>1 then raise exception 'Stock movement ledger changed unexpectedly';end if;
end;$t$;
select 'Pharmacy category tests passed: isolation, roles, saved categories, duplicates, icons, stock and audit preservation' as result;
