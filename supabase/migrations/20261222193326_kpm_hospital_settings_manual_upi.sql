-- Additional fictional development settings and manual UPI reconciliation.
grant insert(name,code) on public.hospitals to authenticated;
create policy demo_platform_hospital_create on public.hospitals for insert to authenticated
 with check (kpm_private.is_platform_admin() and name like 'Demo %' and code ~ '^DEMO-[A-Z0-9-]{1,20}$' and active);
grant insert(hospital_id,name) on public.departments to authenticated;
create policy demo_department_create on public.departments for insert to authenticated
 with check (kpm_private.has_role(hospital_id,array['hospital_admin']::public.staff_role[]) and name like 'Demo %' and length(name) <= 100);
create table public.hospital_branches (
 hospital_id uuid not null references public.hospitals(id),
 id uuid not null default gen_random_uuid(),
 name text not null check (name like 'Demo %' and length(name)<=100),
 code text not null check (code ~ '^DEMO-[A-Z0-9-]{1,20}$'),
 primary key(hospital_id,id), unique(hospital_id,code)
);
alter table public.hospital_branches enable row level security;
revoke all on public.hospital_branches from public,anon,authenticated;
grant select,insert(hospital_id,name,code) on public.hospital_branches to authenticated;
create policy branches_read on public.hospital_branches for select to authenticated using (kpm_private.has_role(hospital_id,array['hospital_admin','receptionist','doctor']::public.staff_role[]));
create policy branches_create on public.hospital_branches for insert to authenticated with check (kpm_private.has_role(hospital_id,array['hospital_admin']::public.staff_role[]));
create table public.doctor_availability (
 hospital_id uuid not null references public.hospitals(id),
 id uuid not null default gen_random_uuid(),
 branch_id uuid not null,
 doctor_id uuid not null references auth.users(id),
 weekday smallint not null check (weekday between 0 and 6),
 starts_at time not null,
 ends_at time not null,
 fee_minor bigint not null check(fee_minor between 0 and 10000000),
 primary key(hospital_id,id),
 foreign key(hospital_id,branch_id) references public.hospital_branches(hospital_id,id),
 check(ends_at>starts_at),
 unique(hospital_id,branch_id,doctor_id,weekday,starts_at)
);
alter table public.doctor_availability enable row level security;
revoke all on public.doctor_availability from public,anon,authenticated;
grant select,insert(hospital_id,branch_id,doctor_id,weekday,starts_at,ends_at,fee_minor) on public.doctor_availability to authenticated;
create policy availability_read on public.doctor_availability for select to authenticated using (
 kpm_private.has_role(hospital_id,array['hospital_admin','receptionist']::public.staff_role[]) or (doctor_id=auth.uid() and kpm_private.has_role(hospital_id,array['doctor']::public.staff_role[])));
create policy availability_create on public.doctor_availability for insert to authenticated with check (
 kpm_private.has_role(hospital_id,array['hospital_admin']::public.staff_role[]) and kpm_private.visible_doctor(hospital_id,doctor_id));
create table public.demo_upi_settings (
 hospital_id uuid primary key references public.hospitals(id),
 display_handle text not null check(display_handle ~ '^demo[a-z0-9.-]{0,30}@invalid$')
);
alter table public.demo_upi_settings enable row level security;
revoke all on public.demo_upi_settings from public,anon,authenticated;
grant select,insert(hospital_id,display_handle),update(display_handle) on public.demo_upi_settings to authenticated;
create policy demo_upi_settings_read on public.demo_upi_settings for select to authenticated using (kpm_private.has_role(hospital_id,array['hospital_admin','accountant','patient']::public.staff_role[]));
create policy demo_upi_settings_create on public.demo_upi_settings for insert to authenticated with check(kpm_private.has_role(hospital_id,array['hospital_admin']::public.staff_role[]));
create policy demo_upi_settings_edit on public.demo_upi_settings for update to authenticated using(kpm_private.has_role(hospital_id,array['hospital_admin']::public.staff_role[])) with check(kpm_private.has_role(hospital_id,array['hospital_admin']::public.staff_role[]));
create table public.demo_upi_claims (
 hospital_id uuid not null,
 id uuid not null default gen_random_uuid(),
 invoice_id uuid not null,
 amount_minor bigint not null check(amount_minor between 1 and 100000000),
 reference text not null check(reference ~ '^DEMO-[A-Z0-9-]{3,40}$'),
 submitted_by uuid not null default auth.uid() references auth.users(id),
 created_at timestamptz not null default now(),
 status text not null default 'pending' check(status in ('pending','approved_demo','rejected')),
 reviewed_by uuid references auth.users(id),
 reviewed_at timestamptz,
 primary key(hospital_id,id),
 unique(hospital_id,reference),
 foreign key(hospital_id,invoice_id) references public.invoices(hospital_id,id)
);
alter table public.demo_upi_claims enable row level security;
revoke all on public.demo_upi_claims from public,anon,authenticated;
grant select,insert(hospital_id,invoice_id,amount_minor,reference) on public.demo_upi_claims to authenticated;
create policy demo_upi_claim_read on public.demo_upi_claims for select to authenticated using(kpm_private.invoice_read(hospital_id,invoice_id));
create policy demo_upi_claim_submit on public.demo_upi_claims for insert to authenticated with check (
 submitted_by=auth.uid() and status='pending' and reviewed_by is null and reviewed_at is null and kpm_private.invoice_read(hospital_id,invoice_id)
 and exists(select 1 from public.invoices i where i.hospital_id=demo_upi_claims.hospital_id and i.id=demo_upi_claims.invoice_id and i.status='issued' and i.invoice_no like 'DEMO-%'));
create function kpm_private.review_demo_upi(h uuid,claim uuid,approve boolean) returns void language plpgsql security definer set search_path='' as $$
declare r public.demo_upi_claims%rowtype;
begin
 if auth.uid() is null or not kpm_private.has_role(h,array['accountant']::public.staff_role[]) then raise exception 'Not authorized' using errcode='42501'; end if;
 if approve is null then raise exception 'Review decision required'; end if;
 select * into r from public.demo_upi_claims where hospital_id=h and id=claim and status='pending' for update;
 if not found then raise exception 'Pending reference unavailable'; end if;
 if approve then perform kpm_private.demo_payment(h,r.invoice_id,r.amount_minor,'upi'); end if;
 update public.demo_upi_claims set status=case when approve then 'approved_demo' else 'rejected' end,reviewed_by=auth.uid(),reviewed_at=now() where hospital_id=h and id=claim;
end;$$;
revoke all on function kpm_private.review_demo_upi(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function kpm_private.review_demo_upi(uuid,uuid,boolean) to authenticated;
create function public.review_demo_upi(h uuid,claim uuid,approve boolean) returns void language sql security invoker set search_path='' as $$select kpm_private.review_demo_upi(h,claim,approve)$$;
revoke all on function public.review_demo_upi(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.review_demo_upi(uuid,uuid,boolean) to authenticated;
