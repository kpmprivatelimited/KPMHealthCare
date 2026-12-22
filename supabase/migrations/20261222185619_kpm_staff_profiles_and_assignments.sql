begin;
create table public.staff_profiles (
 hospital_id uuid not null, user_id uuid not null, role public.staff_role not null,
 display_name text not null check (char_length(btrim(display_name)) between 1 and 100),
 specialty text check (char_length(specialty)<=100),
 primary key(hospital_id,user_id,role),
 foreign key(hospital_id,user_id,role) references public.memberships(hospital_id,user_id,role),
 check(role<>'patient')
);
alter table public.staff_profiles enable row level security;
revoke all on public.staff_profiles from public,anon,authenticated;
grant select,insert on public.staff_profiles to authenticated;
grant update(display_name,specialty) on public.staff_profiles to authenticated;
create policy staff_profiles_read on public.staff_profiles for select to authenticated using (
 kpm_private.has_role(hospital_id,array['hospital_admin']::public.staff_role[]) or
 (user_id=(select auth.uid()) and kpm_private.has_role(hospital_id,array[role]))
);
create policy staff_profiles_create on public.staff_profiles for insert to authenticated with check (
 kpm_private.has_role(hospital_id,array['hospital_admin']::public.staff_role[]) and exists
 (select 1 from public.memberships m where m.hospital_id=staff_profiles.hospital_id and m.user_id=staff_profiles.user_id and m.role=staff_profiles.role and m.active)
);
create policy staff_profiles_edit on public.staff_profiles for update to authenticated using (
 kpm_private.has_role(hospital_id,array['hospital_admin']::public.staff_role[])
) with check (
 kpm_private.has_role(hospital_id,array['hospital_admin']::public.staff_role[]) and exists
 (select 1 from public.memberships m where m.hospital_id=staff_profiles.hospital_id and m.user_id=staff_profiles.user_id and m.role=staff_profiles.role and m.active)
);
create trigger audit_staff_profiles after insert or update or delete on public.staff_profiles for each row execute function kpm_private.audit_write();
grant insert on public.care_assignments to authenticated;
grant update(active) on public.care_assignments to authenticated;
create policy care_assignments_admin_create on public.care_assignments for insert to authenticated with check (
 active and kpm_private.has_role(hospital_id,array['hospital_admin']::public.staff_role[]) and exists
 (select 1 from public.memberships m where m.hospital_id=care_assignments.hospital_id and m.user_id=care_assignments.user_id and m.role='doctor' and m.active)
);
create policy care_assignments_admin_edit on public.care_assignments for update to authenticated using (
 kpm_private.has_role(hospital_id,array['hospital_admin']::public.staff_role[])
) with check (
 kpm_private.has_role(hospital_id,array['hospital_admin']::public.staff_role[]) and
 (not active or exists(select 1 from public.memberships m where m.hospital_id=care_assignments.hospital_id and m.user_id=care_assignments.user_id and m.role='doctor' and m.active))
);
commit;