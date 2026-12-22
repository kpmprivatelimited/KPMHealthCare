-- Free integration evaluation: demo-only routing preferences and synthetic event logs.
create table public.hospital_integration_settings (
 hospital_id uuid not null references public.hospitals(id),
 channel text not null,
 provider text not null,
 primary key (hospital_id,channel),
 constraint integration_allowed_provider check (
  (channel='payment' and provider in ('manual_demo','youpi_demo')) or
  (channel='whatsapp' and provider in ('manual_demo','waha_demo','evolution_demo','openwa_demo')) or
  (channel='sms' and provider in ('in_app_demo','android_sms_demo','textbee_demo'))
 )
);
alter table public.hospital_integration_settings enable row level security;
revoke all on public.hospital_integration_settings from public,anon,authenticated;
grant select,insert on public.hospital_integration_settings to authenticated;
grant update(provider) on public.hospital_integration_settings to authenticated;
create policy integration_settings_admin_read on public.hospital_integration_settings for select to authenticated using (kpm_private.has_role(hospital_id,array['hospital_admin']::public.staff_role[]));
create policy integration_settings_admin_insert on public.hospital_integration_settings for insert to authenticated with check (kpm_private.has_role(hospital_id,array['hospital_admin']::public.staff_role[]));
create policy integration_settings_admin_update on public.hospital_integration_settings for update to authenticated using (kpm_private.has_role(hospital_id,array['hospital_admin']::public.staff_role[])) with check (kpm_private.has_role(hospital_id,array['hospital_admin']::public.staff_role[]));

create table public.integration_demo_events (
 hospital_id uuid not null references public.hospitals(id),
 id uuid not null default gen_random_uuid(),
 channel text not null,
 provider text not null,
 actor_id uuid not null default auth.uid() references auth.users(id),
 created_at timestamptz not null default now(),
 outcome text not null default 'simulated_only' check (outcome='simulated_only'),
 primary key (hospital_id,id),
 constraint demo_event_allowed_provider check (
  (channel='payment' and provider in ('manual_demo','youpi_demo')) or
  (channel='whatsapp' and provider in ('manual_demo','waha_demo','evolution_demo','openwa_demo')) or
  (channel='sms' and provider in ('in_app_demo','android_sms_demo','textbee_demo'))
 )
);
create index integration_demo_events_recent on public.integration_demo_events(hospital_id,created_at desc);
alter table public.integration_demo_events enable row level security;
revoke all on public.integration_demo_events from public,anon,authenticated;
grant select on public.integration_demo_events to authenticated;
grant insert(hospital_id,channel,provider) on public.integration_demo_events to authenticated;
create policy integration_events_admin_read on public.integration_demo_events for select to authenticated using (kpm_private.has_role(hospital_id,array['hospital_admin']::public.staff_role[]));
create policy integration_events_admin_insert on public.integration_demo_events for insert to authenticated with check (
 actor_id=auth.uid() and outcome='simulated_only' and kpm_private.has_role(hospital_id,array['hospital_admin']::public.staff_role[]) and
 exists(select 1 from public.hospital_integration_settings s where s.hospital_id=integration_demo_events.hospital_id and s.channel=integration_demo_events.channel and s.provider=integration_demo_events.provider)
);
