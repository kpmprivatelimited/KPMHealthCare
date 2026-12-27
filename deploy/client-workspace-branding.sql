-- Hospital-specific cosmetic branding; registered hospital names and clinical permissions are untouched.
create table kpm_private.hospital_branding (
 hospital_id uuid primary key references public.hospitals(id),
 display_name text not null check(length(btrim(display_name)) between 2 and 100),
 updated_by uuid not null,updated_at timestamptz not null default now()
);
alter table kpm_private.hospital_branding enable row level security;
revoke all on kpm_private.hospital_branding from public,anon,authenticated;
create function kpm_private.hospital_branding_action(h uuid,desired text) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare actor uuid:=auth.uid(); registered text; brand text; editor boolean;
begin
 if actor is null or h is null or not kpm_private.portal_session_verified()
 or not exists(select 1 from auth.users u join auth.sessions s on s.user_id=u.id where u.id=actor and s.id::text=auth.jwt()->>'session_id' and (s.not_after is null or s.not_after>now()) and u.email_confirmed_at is not null and u.deleted_at is null and not coalesce(u.is_anonymous,false) and (u.banned_until is null or u.banned_until<=now()) and coalesce(u.raw_app_meta_data->>'kpm_password_pending','false')<>'true')
 then raise exception 'Verified account required' using errcode='42501';end if;
 editor:=coalesce(kpm_private.release_document_actor(h)='hospital',false);
 if not editor and not exists(select 1 from public.memberships m join public.hospitals x on x.id=m.hospital_id where m.hospital_id=h and m.user_id=actor and m.active and x.active)
  and not exists(select 1 from public.platform_admins where user_id=actor)
 then raise exception 'Hospital branding unavailable' using errcode='42501';end if;
 select name into registered from public.hospitals where id=h;
 if registered is null then raise exception 'Hospital unavailable' using errcode='42501';end if;
 if desired is not null then
  if not editor then raise exception 'Only the authorized Hospital Admin may edit this hospital display name' using errcode='42501';end if;
  perform 1 from public.hospitals where id=h for update;
  desired:=btrim(desired);
  if desired='' then
   delete from kpm_private.hospital_branding where hospital_id=h;
  else
   if length(desired) not between 2 and 100 or desired ~ '[[:cntrl:]]' then raise exception 'Enter a display name of 2 to 100 characters';end if;
   insert into kpm_private.hospital_branding(hospital_id,display_name,updated_by)
   values(h,desired,actor) on conflict(hospital_id) do update set display_name=excluded.display_name,updated_by=excluded.updated_by,updated_at=now();
  end if;
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'hospital_branding','UPDATE',h::text);
 end if;
 select display_name into brand from kpm_private.hospital_branding where hospital_id=h;
 return jsonb_build_object('registered_name',registered,'display_name',coalesce(brand,registered),'editable',editor);
end;$f$;
revoke all on function kpm_private.hospital_branding_action(uuid,text) from public,anon,authenticated;
grant execute on function kpm_private.hospital_branding_action(uuid,text) to authenticated;
create function public.kpm_hospital_branding(h uuid,desired text) returns jsonb
 language sql security invoker set search_path='' as $f$ select kpm_private.hospital_branding_action(h,desired) $f$;
revoke all on function public.kpm_hospital_branding(uuid,text) from public,anon,authenticated;
grant execute on function public.kpm_hospital_branding(uuid,text) to authenticated;
