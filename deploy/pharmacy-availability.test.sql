-- Run after clinical workspace refinements test fixture in an enclosing rollback.
insert into public.prescriptions(hospital_id,id,patient_id,prescriber_id,medicine,instructions,quantity_prescribed,released) values
('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000081','00000000-0000-4c00-8a00-000000000013','00000000-0000-4c00-8a00-000000000022','Synthetic availability stock','Synthetic directions',5,true),
('00000000-0000-4c00-8a00-000000000011','00000000-0000-4c00-8a00-000000000082','00000000-0000-4c00-8a00-000000000013','00000000-0000-4c00-8a00-000000000022','Synthetic unavailable stock','Synthetic directions',3,true);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000024","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000024"}',true);
do $t$declare h uuid:='00000000-0000-4c00-8a00-000000000011';r1 uuid:='00000000-0000-4c00-8a00-000000000081';r2 uuid:='00000000-0000-4c00-8a00-000000000082';b uuid;i uuid;k uuid:=gen_random_uuid();z uuid:=gen_random_uuid();lines jsonb;r jsonb;begin
 perform public.kpm_pharmacy_inventory(h,'receive',jsonb_build_object('request_id',gen_random_uuid(),'rows',jsonb_build_array(jsonb_build_object('medicine','Synthetic availability stock','category','Medicine — tablet','unit','tablet','batch_no','SYN-AVAIL','expiry_date',current_date+100,'quantity',10,'cost_minor',100,'sale_minor',250,'reorder_level',1))));
 select id into b from public.pharmacy_batches where hospital_id=h and batch_no='SYN-AVAIL';
 lines:=jsonb_build_array(jsonb_build_object('prescription_id',r2,'batch_id',null,'quantity',0,'reason','Not in stock'));
 if public.kpm_pharmacy_bill(h,z,lines) is not null or public.kpm_pharmacy_bill(h,z,lines) is not null then raise exception 'Zero-only produced an invoice';end if;
 begin perform public.kpm_pharmacy_bill(h,gen_random_uuid(),jsonb_build_array(jsonb_build_object('prescription_id',r1,'batch_id',b,'quantity',6)));raise exception 'Over-prescribed accepted';exception when raise_exception then if sqlerrm='Over-prescribed accepted' then raise;end if;end;
 begin perform public.kpm_pharmacy_bill(h,gen_random_uuid(),jsonb_build_array(jsonb_build_object('prescription_id',r1,'batch_id',b,'quantity',2)));raise exception 'Partial missing reason accepted';exception when raise_exception then if sqlerrm='Partial missing reason accepted' then raise;end if;end;
 lines:=jsonb_build_array(jsonb_build_object('prescription_id',r1,'batch_id',b,'quantity',2,'reason','Partial supply requested'),jsonb_build_object('prescription_id',r2,'batch_id',null,'quantity',0,'reason','Not in stock'));
 i:=public.kpm_pharmacy_bill(h,k,lines);
 if i is null or public.kpm_pharmacy_bill(h,k,lines)<>i or (select quantity from public.pharmacy_batches where hospital_id=h and id=b)<>8 then raise exception 'Incorrect stock for partial and zero supply';end if;
 r:=public.kpm_billing_invoice_items(h,i,'pharmacy');
 if jsonb_array_length(r->'items')<>1 or r->'items'->0->>'quantity'<>'2' or jsonb_array_length(r->'availability')<>2 then raise exception 'Invalid itemization: %',r;end if;
 if (public.kpm_hospital_upi(h,'quote',jsonb_build_object('invoice_id',i))->>'amount_minor')::bigint<>500 then raise exception 'Incorrect amount';end if;
 perform public.kpm_pharmacy_payment(h,i,500,'cash',null);
 r:=public.kpm_paid_invoice_copy(h,i,'pharmacy');if r->>'total_minor'<>'500' or jsonb_array_length(r->'availability')<>2 then raise exception 'Invalid paid copy';end if;
 begin perform public.kpm_pharmacy_bill(h,gen_random_uuid(),lines);raise exception 'Partial double billing accepted';exception when raise_exception then if sqlerrm='Partial double billing accepted' then raise;end if;end;
 perform set_config('kpm.test.availability_invoice',i::text,true);
end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000025","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000025"}',true);
do $t$begin if jsonb_array_length(public.kpm_billing_invoice_items('00000000-0000-4c00-8a00-000000000011',current_setting('kpm.test.availability_invoice')::uuid,'all')->'availability')<>2 then raise exception 'Billing availability view missing';end if;end;$t$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4c00-8a00-000000000026","role":"authenticated","aal":"aal1","amr":[{"method":"password"}],"session_id":"00000000-0000-4c00-8a00-000000000026"}',true);
do $t$begin begin perform public.kpm_billing_invoice_items('00000000-0000-4c00-8a00-000000000011',current_setting('kpm.test.availability_invoice')::uuid,'all');raise exception 'Cross hospital item details exposed';exception when insufficient_privilege then null;end;end;$t$;
reset role;
do $t$begin 
 if (select count(*) from kpm_private.pharmacy_availability where hospital_id='00000000-0000-4c00-8a00-000000000011' and prescription_id in('00000000-0000-4c00-8a00-000000000081','00000000-0000-4c00-8a00-000000000082'))<>3 then raise exception 'Duplicate or missing shortage record';end if;
 if exists(select 1 from public.pharmacy_dispensations where prescription_id='00000000-0000-4c00-8a00-000000000082') then raise exception 'Zero stock recorded as dispensing';end if;
end;$t$;
select 'Partial, zero-only, duplicate protection, actual billing and cross-hospital isolation passed' result;
