-- Hospital Admin may edit the doctor’s informational consultation hours only.
alter table public.staff_profiles add column if not exists consultation_hours text;
alter table public.staff_profiles add constraint staff_profiles_consultation_hours_valid check (
 consultation_hours is null or (role='doctor'::public.staff_role and char_length(btrim(consultation_hours)) between 1 and 180 and consultation_hours !~ '[[:cntrl:]]')
);
grant update (consultation_hours) on public.staff_profiles to authenticated;
comment on column public.staff_profiles.consultation_hours is 'Hospital-admin maintained consultation timing in IST; informational, not a booking-slot restriction.';
