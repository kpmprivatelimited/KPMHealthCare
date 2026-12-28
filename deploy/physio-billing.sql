-- Explicit physiotherapy session/course-package invoice issuance, using existing manual collection.
-- No automatic payment, visit redemption, credit balance, clinical record mutation, or price assumptions.
create table kpm_private.physio_invoice_bindings(
 hospital_id uuid not null,
 course_id uuid not null,
 session_id uuid,
 billing_kind text not null check(billing_kind in ('session','package')),
 invoice_id uuid not null,
 planned_sessions integer not null check(planned_sessions between 1 and 120),
 issued_by uuid not null,
 created_at timestamptz not null default now(),
 primary key(hospital_id,invoice_id),
 foreign key(hospital_id,course_id) references kpm_private.physio_courses(hospital_id,id),
 foreign key(hospital_id,session_id) references kpm_private.physio_sessions(hospital_id,id),
 foreign key(hospital_id,invoice_id) references public.invoices(hospital_id,id),
 check((billing_kind='session')=(session_id is not null))
);
create unique index physio_one_session_invoice on kpm_private.physio_invoice_bindings(hospital_id,session_id) where session_id is not null;
create unique index physio_one_course_package on kpm_private.physio_invoice_bindings(hospital_id,course_id) where billing_kind='package';
alter table kpm_private.physio_invoice_bindings enable row level security;
revoke all on kpm_private.physio_invoice_bindings from public,anon,authenticated;

-- Exclude generated course reports from the generic automatic charge queue.
-- Existing source links, invoices and receipts are deliberately not changed.
create or replace function kpm_private.clinical_charge_candidates(h uuid)
returns table(source_type text,source_id uuid,patient_id uuid,service_label text,service_at timestamptz)
language sql stable security definer set search_path='' as $f$
 select 'consultation',e.id,e.patient_id,'Consultation',e.occurred_at from public.encounters e where e.hospital_id=h and e.created_at>=(select min(enabled_at) from kpm_private.clinical_billing_cutover)
 union all select 'laboratory',l.id,l.patient_id,left('Lab: '||l.test_name,150),l.verified_at from public.lab_orders l where l.hospital_id=h and l.status='verified' and l.created_at>=(select min(enabled_at) from kpm_private.clinical_billing_cutover)
 union all select 'medical_reports',r.id,r.patient_id,left('Report: '||r.title,150),r.created_at from public.reports r where r.hospital_id=h and r.released and r.encounter_id is null and r.lab_order_id is null and r.created_at>=(select min(enabled_at) from kpm_private.clinical_billing_cutover)
 and not exists(select 1 from kpm_private.physio_course_report_bindings b where b.hospital_id=r.hospital_id and b.report_id=r.id);
$f$;
revoke all on function kpm_private.clinical_charge_candidates(uuid) from public,anon,authenticated;

create function kpm_private.physio_billing(h uuid,op text,payload jsonb,branch uuid,branch_revision integer) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare c kpm_private.physio_courses%rowtype;s kpm_private.physio_sessions%rowtype;i uuid;course uuid;session uuid;kind text;amount bigint;existing record;label text;invoice_number text;actor uuid:=auth.uid();
begin
 if actor is null or h is null or not coalesce(kpm_private.clinical_ready(h),false)
 or not coalesce(kpm_private.plan_module_enabled(h,'billing'),false)
 or not coalesce(kpm_private.custom_module_allowed(h,'billing'),false)
 or not coalesce(kpm_private.has_role(h,array['hospital_admin','accountant']::public.staff_role[]),false)
 then raise exception 'Authorized billing access required' using errcode='42501';end if;
 if op='list' then
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.started_on desc,x.id) from (
   select a.id,p.full_name as patient,p.mrn,a.started_on,a.planned_visits,a.status,
   (select count(*)::int from kpm_private.physio_sessions t where t.hospital_id=h and t.course_id=a.id) as completed_count,
   (select jsonb_build_object('invoice_id',b.invoice_id,'invoice_no',v.invoice_no) from kpm_private.physio_invoice_bindings b join public.invoices v on v.hospital_id=b.hospital_id and v.id=b.invoice_id where b.hospital_id=h and b.course_id=a.id and b.billing_kind='package') as package_invoice,
   (select jsonb_build_object('invoice_id',v.id,'invoice_no',v.invoice_no)
    from kpm_private.physio_course_report_bindings r join kpm_private.clinical_bill_sources b on b.hospital_id=r.hospital_id and b.source_type='medical_reports' and b.source_id=r.report_id
    join public.invoices v on v.hospital_id=b.hospital_id and v.id=b.invoice_id
    where r.hospital_id=h and r.course_id=a.id order by v.created_at desc,v.id limit 1) as prior_report_invoice,
   coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'session_date',t.session_date,'invoice_id',b.invoice_id,'invoice_no',v.invoice_no) order by t.session_date) from kpm_private.physio_sessions t
    left join kpm_private.physio_invoice_bindings b on b.hospital_id=t.hospital_id and b.session_id=t.id
    left join public.invoices v on v.hospital_id=b.hospital_id and v.id=b.invoice_id where t.hospital_id=h and t.course_id=a.id),'[]'::jsonb) as sessions
   from kpm_private.physio_courses a join public.patients p on p.hospital_id=a.hospital_id and p.id=a.patient_id where a.hospital_id=h order by a.started_on desc,a.id limit 100
  ) x),'[]'::jsonb);
 end if;
 if op<>'issue' or not coalesce(kpm_private.has_role(h,array['accountant']::public.staff_role[]),false) then raise exception 'Only authorized Billing staff issue physiotherapy invoices' using errcode='42501';end if;
 if payload->>'confirmed' is distinct from 'true' then raise exception 'Confirm the actual fee and that the patient has not already been charged for this care';end if;
 kind:=payload->>'kind';course:=(payload->>'course_id')::uuid;session:=nullif(payload->>'session_id','')::uuid;amount:=(payload->>'amount_minor')::bigint;
 if kind is null or kind not in ('package','session') or course is null or (kind='session')<>(session is not null) or amount is null or amount not between 1 and 100000000 then raise exception 'Choose a valid course or completed session and approved amount';end if;
 -- Existing branch snapshot validates address and takes hospital lock; course lock serializes package/session choice.
 perform kpm_private.prepare_invoice_branch(h,branch,branch_revision);
 select * into c from kpm_private.physio_courses x where x.hospital_id=h and x.id=course for update;
 if not found then raise exception 'Authorized physiotherapy course unavailable' using errcode='42501';end if;
 if kind='session' then
  select * into s from kpm_private.physio_sessions x where x.hospital_id=h and x.course_id=course and x.id=session;
  if not found then raise exception 'Completed session unavailable' using errcode='42501';end if;
 end if;
 -- Retrying the same source returns the existing invoice if its amount matches.
 select b.invoice_id,v.invoice_no,x.unit_amount_minor into existing
 from kpm_private.physio_invoice_bindings b join public.invoices v on v.hospital_id=b.hospital_id and v.id=b.invoice_id
 join public.invoice_items x on x.hospital_id=v.hospital_id and x.invoice_id=v.id
 where b.hospital_id=h and b.course_id=course and b.billing_kind=kind and b.session_id is not distinct from session;
 if found then
  if existing.unit_amount_minor<>amount then raise exception 'This item has already been invoiced with a different amount. Check Billing before retrying';end if;
  perform set_config('kpm.invoice_branch_selection','',true);
  return jsonb_build_object('invoice_id',existing.invoice_id,'invoice_no',existing.invoice_no,'already_issued',true);
 end if;
 if exists(select 1 from kpm_private.physio_course_report_bindings r join kpm_private.clinical_bill_sources b on b.hospital_id=r.hospital_id and b.source_type='medical_reports' and b.source_id=r.report_id
  where r.hospital_id=h and r.course_id=course)
 then raise exception 'This course already has a previous medical report invoice. Review that invoice with Billing before charging this course again; no new physiotherapy invoice was issued';end if;
 if exists(select 1 from kpm_private.physio_invoice_bindings b where b.hospital_id=h and b.course_id=course and b.billing_kind<>kind) then raise exception 'This course already uses the other billing method. Do not bill both a package and individual sessions for one course';end if;
 if kind='package' then
  if c.status<>'active' then raise exception 'Only an active course can receive a new package invoice';end if;
  label:='Physiotherapy course package ('||c.planned_visits||' planned sessions; course started '||to_char(c.started_on,'YYYY-MM-DD')||')';
 else
  label:='Physiotherapy completed session ('||to_char(s.session_date,'YYYY-MM-DD')||')';
 end if;
 -- One explicitly priced service/package line, existing invoice ID, manual payment path and address snapshot.
 i:=kpm_private.issue_service_invoice(h,c.patient_id,label,amount,'other');
 insert into kpm_private.physio_invoice_bindings(hospital_id,course_id,session_id,billing_kind,invoice_id,planned_sessions,issued_by) values(h,course,session,kind,i,case when kind='session' then 1 else c.planned_visits end,actor);
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'physio_invoice','ISSUE',i::text);
 perform set_config('kpm.invoice_branch_selection','',true);
 select v.invoice_no into invoice_number from public.invoices v where v.hospital_id=h and v.id=i;
 return jsonb_build_object('invoice_id',i,'invoice_no',invoice_number,'already_issued',false);
end;$f$;
revoke all on function kpm_private.physio_billing(uuid,text,jsonb,uuid,integer) from public,anon,authenticated;
grant execute on function kpm_private.physio_billing(uuid,text,jsonb,uuid,integer) to authenticated;
create function public.kpm_physio_billing(h uuid,op text,payload jsonb,branch uuid default null,branch_revision integer default null) returns jsonb
language sql security invoker set search_path='' as $f$ select kpm_private.physio_billing(h,op,payload,branch,branch_revision) $f$;
revoke all on function public.kpm_physio_billing(uuid,text,jsonb,uuid,integer) from public,anon,authenticated;
grant execute on function public.kpm_physio_billing(uuid,text,jsonb,uuid,integer) to authenticated;
