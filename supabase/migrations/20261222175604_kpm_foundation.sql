-- KPM multi-tenant foundation. Apply to a NEW development project first.
begin;
create schema kpm_private;
revoke all on schema kpm_private from public, anon, authenticated;
grant usage on schema kpm_private to authenticated;
create type public.staff_role as enum ('hospital_admin','doctor','nurse','receptionist','accountant','pharmacist','lab_technician','patient');
create table public.hospitals (
 id uuid primary key default gen_random_uuid(), name text not null, code text unique not null,
 active boolean not null default true, created_at timestamptz not null default now()
);
create table public.platform_admins (user_id uuid primary key references auth.users(id) on delete cascade);
create table public.memberships (
 hospital_id uuid references public.hospitals(id) not null, user_id uuid references auth.users(id) not null,
 role public.staff_role not null, active boolean not null default true,
 primary key(hospital_id,user_id,role)
);
create index memberships_user on public.memberships(user_id,hospital_id) where active;
create table public.departments (
 hospital_id uuid references public.hospitals(id) not null, id uuid default gen_random_uuid(),
 name text not null, primary key(hospital_id,id), unique(hospital_id,name)
);
create table public.patients (
 hospital_id uuid references public.hospitals(id) not null, id uuid default gen_random_uuid(),
 mrn text not null, full_name text not null, date_of_birth date, phone text,
 primary key(hospital_id,id), unique(hospital_id,mrn)
);
-- Portal identity is provisioned by a trusted operator; patients cannot claim a record.
create table public.patient_accounts (
 hospital_id uuid not null, patient_id uuid not null, user_id uuid not null references auth.users(id),
 primary key(hospital_id,patient_id), unique(hospital_id,user_id),
 foreign key(hospital_id,patient_id) references public.patients(hospital_id,id)
);
create table public.care_assignments (
 hospital_id uuid not null, patient_id uuid not null, user_id uuid not null references auth.users(id),
 active boolean not null default true, primary key(hospital_id,patient_id,user_id),
 foreign key(hospital_id,patient_id) references public.patients(hospital_id,id)
);
create table public.appointments (
 hospital_id uuid not null, id uuid default gen_random_uuid(), patient_id uuid not null,
 created_at timestamptz not null default now(), scheduled_at timestamptz not null, doctor_id uuid references auth.users(id), status text not null default 'scheduled' check(status in ('scheduled','completed','cancelled')), reason text,
 primary key(hospital_id,id), foreign key(hospital_id,patient_id) references public.patients(hospital_id,id)
);
create index appointments_patient_idx on public.appointments(hospital_id,patient_id);
create table public.encounters (
 hospital_id uuid not null, id uuid default gen_random_uuid(), patient_id uuid not null,
 created_at timestamptz not null default now(), occurred_at timestamptz not null default now(), clinician_id uuid not null references auth.users(id), clinical_note text not null,
 primary key(hospital_id,id), foreign key(hospital_id,patient_id) references public.patients(hospital_id,id)
);
create index encounters_patient_idx on public.encounters(hospital_id,patient_id);
create table public.prescriptions (
 hospital_id uuid not null, id uuid default gen_random_uuid(), patient_id uuid not null,
 created_at timestamptz not null default now(), prescriber_id uuid not null references auth.users(id), medicine text not null, instructions text not null, starts_on date, ends_on date, released boolean not null default false,
 primary key(hospital_id,id), foreign key(hospital_id,patient_id) references public.patients(hospital_id,id)
);
create index prescriptions_patient_idx on public.prescriptions(hospital_id,patient_id);
create table public.followups (
 hospital_id uuid not null, id uuid default gen_random_uuid(), patient_id uuid not null,
 created_at timestamptz not null default now(), due_at timestamptz not null, instructions text, completed boolean not null default false,
 primary key(hospital_id,id), foreign key(hospital_id,patient_id) references public.patients(hospital_id,id)
);
create index followups_patient_idx on public.followups(hospital_id,patient_id);
create table public.reports (
 hospital_id uuid not null, id uuid default gen_random_uuid(), patient_id uuid not null,
 created_at timestamptz not null default now(), title text not null, object_path text not null unique, released boolean not null default false, uploaded_by uuid not null references auth.users(id), check(object_path = hospital_id::text || '/' || patient_id::text || '/' || id::text || '.pdf'),
 primary key(hospital_id,id), foreign key(hospital_id,patient_id) references public.patients(hospital_id,id)
);
create index reports_patient_idx on public.reports(hospital_id,patient_id);
create table public.invoices (
 hospital_id uuid not null, id uuid default gen_random_uuid(), patient_id uuid not null,
 created_at timestamptz not null default now(), invoice_no text not null, currency char(3) not null default 'INR', status text not null default 'draft' check(status in ('draft','issued','void')), unique(hospital_id,invoice_no),
 primary key(hospital_id,id), foreign key(hospital_id,patient_id) references public.patients(hospital_id,id)
);
create index invoices_patient_idx on public.invoices(hospital_id,patient_id);
create table public.notifications (
 hospital_id uuid not null, id uuid default gen_random_uuid(), patient_id uuid not null,
 created_at timestamptz not null default now(), recipient_id uuid not null references auth.users(id), kind text not null, due_at timestamptz not null, delivered_at timestamptz,
 primary key(hospital_id,id), foreign key(hospital_id,patient_id) references public.patients(hospital_id,id)
);
create index notifications_patient_idx on public.notifications(hospital_id,patient_id);

create table public.invoice_items (
 hospital_id uuid not null, id uuid default gen_random_uuid(), invoice_id uuid not null,
 description text not null, quantity integer not null check(quantity>0),
 unit_amount_minor bigint not null check(unit_amount_minor>=0),
 primary key(hospital_id,id), foreign key(hospital_id,invoice_id) references public.invoices(hospital_id,id)
);
create table public.payments (
 hospital_id uuid not null, id uuid default gen_random_uuid(), invoice_id uuid not null,
 amount_minor bigint not null check(amount_minor>0), method text not null check(method in ('cash','upi','card','bank','insurance')),
 provider_reference text, status text not null check(status in ('pending','confirmed','failed','refunded')),
 recorded_at timestamptz not null default now(), primary key(hospital_id,id),
 foreign key(hospital_id,invoice_id) references public.invoices(hospital_id,id),
 unique(hospital_id,provider_reference)
);
create table public.audit_events (
 id bigint generated always as identity primary key, hospital_id uuid, actor_id uuid,
 entity text not null, operation text not null, record_id text, happened_at timestamptz not null default now()
);
-- All functions are in a non-exposed schema, with fixed search_path and no dynamic SQL.
create function kpm_private.has_role(h uuid, roles public.staff_role[]) returns boolean
 language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.memberships m join public.hospitals x on x.id=m.hospital_id
 where m.hospital_id=h and m.user_id=(select auth.uid()) and m.active and x.active and m.role=any(roles))
 $$;
create function kpm_private.is_platform_admin() returns boolean
 language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.platform_admins where user_id=(select auth.uid()))
 $$;
create function kpm_private.is_patient(h uuid,p uuid) returns boolean
 language sql stable security definer set search_path='' as $$
 select kpm_private.has_role(h,array['patient']::public.staff_role[]) and exists(
 select 1 from public.patient_accounts where hospital_id=h and patient_id=p and user_id=(select auth.uid()))
 $$;
create function kpm_private.assigned(h uuid,p uuid,roles public.staff_role[]) returns boolean
 language sql stable security definer set search_path='' as $$
 select kpm_private.has_role(h,roles) and exists(select 1 from public.care_assignments
 where hospital_id=h and patient_id=p and user_id=(select auth.uid()) and active)
 $$;
create function kpm_private.invoice_read(h uuid,i uuid) returns boolean
 language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.invoices where hospital_id=h and id=i and
 (kpm_private.has_role(h,array['accountant']::public.staff_role[]) or
 (status='issued' and kpm_private.is_patient(h,patient_id))))
 $$;
create function kpm_private.report_access(path text, writing boolean) returns boolean
 language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.reports r where r.object_path=path and (not writing or (not r.released and r.uploaded_by=(select auth.uid()))) and
 (kpm_private.assigned(r.hospital_id,r.patient_id,array['doctor','lab_technician']::public.staff_role[])
 or (not writing and (kpm_private.assigned(r.hospital_id,r.patient_id,array['nurse']::public.staff_role[])
 or (r.released and kpm_private.is_patient(r.hospital_id,r.patient_id))))))
 $$;
revoke all on all functions in schema kpm_private from public, anon, authenticated;
grant execute on all functions in schema kpm_private to authenticated;
alter table public.hospitals enable row level security;
revoke all on public.hospitals from public, anon, authenticated;
alter table public.platform_admins enable row level security;
revoke all on public.platform_admins from public, anon, authenticated;
alter table public.memberships enable row level security;
revoke all on public.memberships from public, anon, authenticated;
alter table public.departments enable row level security;
revoke all on public.departments from public, anon, authenticated;
alter table public.patients enable row level security;
revoke all on public.patients from public, anon, authenticated;
alter table public.patient_accounts enable row level security;
revoke all on public.patient_accounts from public, anon, authenticated;
alter table public.care_assignments enable row level security;
revoke all on public.care_assignments from public, anon, authenticated;
alter table public.appointments enable row level security;
revoke all on public.appointments from public, anon, authenticated;
alter table public.encounters enable row level security;
revoke all on public.encounters from public, anon, authenticated;
alter table public.prescriptions enable row level security;
revoke all on public.prescriptions from public, anon, authenticated;
alter table public.followups enable row level security;
revoke all on public.followups from public, anon, authenticated;
alter table public.reports enable row level security;
revoke all on public.reports from public, anon, authenticated;
alter table public.invoices enable row level security;
revoke all on public.invoices from public, anon, authenticated;
alter table public.notifications enable row level security;
revoke all on public.notifications from public, anon, authenticated;
alter table public.invoice_items enable row level security;
revoke all on public.invoice_items from public, anon, authenticated;
alter table public.payments enable row level security;
revoke all on public.payments from public, anon, authenticated;
alter table public.audit_events enable row level security;
revoke all on public.audit_events from public, anon, authenticated;
grant select on public.hospitals to authenticated;
create policy hospitals_read on public.hospitals for select to authenticated using (kpm_private.is_platform_admin() or kpm_private.has_role(id,array['hospital_admin','doctor','nurse','receptionist','accountant','pharmacist','lab_technician','patient']::public.staff_role[]));
grant select on public.platform_admins to authenticated;
create policy platform_admins_read on public.platform_admins for select to authenticated using (user_id=(select auth.uid()));
grant select on public.memberships to authenticated;
create policy memberships_read on public.memberships for select to authenticated using (user_id=(select auth.uid()) or kpm_private.has_role(hospital_id,array['hospital_admin']::public.staff_role[]));
grant select on public.departments to authenticated;
create policy departments_read on public.departments for select to authenticated using (kpm_private.has_role(hospital_id,array['hospital_admin','doctor','nurse','receptionist','accountant','pharmacist','lab_technician']::public.staff_role[]));
grant select on public.patients to authenticated;
create policy patients_read on public.patients for select to authenticated using (kpm_private.has_role(hospital_id,array['receptionist','hospital_admin','accountant']::public.staff_role[]) or kpm_private.is_patient(hospital_id,id) or kpm_private.assigned(hospital_id,id,array['doctor','nurse','pharmacist','lab_technician']::public.staff_role[]));
grant insert on public.patients to authenticated;
create policy patients_insert on public.patients for insert to authenticated with check (kpm_private.has_role(hospital_id,array['receptionist','hospital_admin']::public.staff_role[]));
grant select on public.patient_accounts to authenticated;
create policy patient_accounts_read on public.patient_accounts for select to authenticated using (user_id=(select auth.uid()) or kpm_private.has_role(hospital_id,array['hospital_admin']::public.staff_role[]));
grant select on public.care_assignments to authenticated;
create policy care_assignments_read on public.care_assignments for select to authenticated using ((user_id=(select auth.uid()) and kpm_private.has_role(hospital_id,array['doctor','nurse','pharmacist','lab_technician']::public.staff_role[])) or kpm_private.has_role(hospital_id,array['hospital_admin']::public.staff_role[]));
grant select on public.appointments to authenticated;
create policy appointments_read on public.appointments for select to authenticated using (kpm_private.has_role(hospital_id,array['receptionist','hospital_admin']::public.staff_role[]) or kpm_private.assigned(hospital_id,patient_id,array['doctor','nurse']::public.staff_role[]) or kpm_private.is_patient(hospital_id,patient_id));
grant select on public.encounters to authenticated;
create policy encounters_read on public.encounters for select to authenticated using (kpm_private.assigned(hospital_id,patient_id,array['doctor','nurse']::public.staff_role[]));
grant insert on public.encounters to authenticated;
create policy encounters_insert on public.encounters for insert to authenticated with check (kpm_private.assigned(hospital_id,patient_id,array['doctor']::public.staff_role[]) and clinician_id=(select auth.uid()));
grant select on public.prescriptions to authenticated;
create policy prescriptions_read on public.prescriptions for select to authenticated using (kpm_private.assigned(hospital_id,patient_id,array['doctor','nurse','pharmacist']::public.staff_role[]) or (released and kpm_private.is_patient(hospital_id,patient_id)));
grant insert on public.prescriptions to authenticated;
create policy prescriptions_insert on public.prescriptions for insert to authenticated with check (kpm_private.assigned(hospital_id,patient_id,array['doctor']::public.staff_role[]) and prescriber_id=(select auth.uid()) and not released);
grant select on public.followups to authenticated;
create policy followups_read on public.followups for select to authenticated using (kpm_private.assigned(hospital_id,patient_id,array['doctor','nurse']::public.staff_role[]) or kpm_private.is_patient(hospital_id,patient_id));
grant insert on public.followups to authenticated;
create policy followups_insert on public.followups for insert to authenticated with check (kpm_private.assigned(hospital_id,patient_id,array['doctor','nurse']::public.staff_role[]) and not completed);
grant select on public.reports to authenticated;
create policy reports_read on public.reports for select to authenticated using (kpm_private.assigned(hospital_id,patient_id,array['doctor','nurse','lab_technician']::public.staff_role[]) or (released and kpm_private.is_patient(hospital_id,patient_id)));
grant insert on public.reports to authenticated;
create policy reports_insert on public.reports for insert to authenticated with check (kpm_private.assigned(hospital_id,patient_id,array['doctor','lab_technician']::public.staff_role[]) and uploaded_by=(select auth.uid()) and not released);
grant select on public.invoices to authenticated;
create policy invoices_read on public.invoices for select to authenticated using (kpm_private.has_role(hospital_id,array['accountant']::public.staff_role[]) or (status='issued' and kpm_private.is_patient(hospital_id,patient_id)));
grant select on public.invoice_items to authenticated;
create policy invoice_items_read on public.invoice_items for select to authenticated using (kpm_private.invoice_read(hospital_id,invoice_id));
grant select on public.payments to authenticated;
create policy payments_read on public.payments for select to authenticated using (kpm_private.invoice_read(hospital_id,invoice_id));
grant select on public.notifications to authenticated;
create policy notifications_read on public.notifications for select to authenticated using (recipient_id=(select auth.uid()) and kpm_private.is_patient(hospital_id,patient_id));

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
 values ('kpm-medical-reports','kpm-medical-reports',false,10485760,array['application/pdf']);
create policy kpm_report_download on storage.objects for select to authenticated
 using (bucket_id='kpm-medical-reports' and kpm_private.report_access(name,false));
create policy kpm_report_upload on storage.objects for insert to authenticated
 with check (bucket_id='kpm-medical-reports' and kpm_private.report_access(name,true));
-- No overwrites or deletes, no public URL, no authenticated bucket administration.
create function kpm_private.audit_write() returns trigger
 language plpgsql security definer set search_path='' as $$
 declare row_data jsonb;
 begin
   if tg_op='DELETE' then row_data=to_jsonb(old); else row_data=to_jsonb(new); end if;
   insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id)
   values (coalesce((row_data->>'hospital_id')::uuid,case when tg_table_name='hospitals' then (row_data->>'id')::uuid end),
     auth.uid(),tg_table_name,tg_op,coalesce(row_data->>'id',row_data->>'user_id',row_data->>'patient_id'));
   return null;
 end $$;
revoke all on function kpm_private.audit_write() from public, anon, authenticated;
create trigger audit_hospitals after insert or update or delete on public.hospitals for each row execute function kpm_private.audit_write();
create trigger audit_platform_admins after insert or update or delete on public.platform_admins for each row execute function kpm_private.audit_write();
create trigger audit_memberships after insert or update or delete on public.memberships for each row execute function kpm_private.audit_write();
create trigger audit_departments after insert or update or delete on public.departments for each row execute function kpm_private.audit_write();
create trigger audit_patients after insert or update or delete on public.patients for each row execute function kpm_private.audit_write();
create trigger audit_patient_accounts after insert or update or delete on public.patient_accounts for each row execute function kpm_private.audit_write();
create trigger audit_care_assignments after insert or update or delete on public.care_assignments for each row execute function kpm_private.audit_write();
create trigger audit_appointments after insert or update or delete on public.appointments for each row execute function kpm_private.audit_write();
create trigger audit_encounters after insert or update or delete on public.encounters for each row execute function kpm_private.audit_write();
create trigger audit_prescriptions after insert or update or delete on public.prescriptions for each row execute function kpm_private.audit_write();
create trigger audit_followups after insert or update or delete on public.followups for each row execute function kpm_private.audit_write();
create trigger audit_reports after insert or update or delete on public.reports for each row execute function kpm_private.audit_write();
create trigger audit_invoices after insert or update or delete on public.invoices for each row execute function kpm_private.audit_write();
create trigger audit_notifications after insert or update or delete on public.notifications for each row execute function kpm_private.audit_write();
create trigger audit_invoice_items after insert or update or delete on public.invoice_items for each row execute function kpm_private.audit_write();
create trigger audit_payments after insert or update or delete on public.payments for each row execute function kpm_private.audit_write();
commit;
