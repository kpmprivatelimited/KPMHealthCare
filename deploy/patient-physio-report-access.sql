-- Classify only already authorized, released, uncancelled physiotherapy course PDFs.
-- Accept the caller's currently loaded report IDs; never expose course/session state.
create or replace function kpm_private.my_released_physio_report_ids(h uuid, report_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path='' as $f$
begin
 if h is null or not coalesce(kpm_private.patient_portal_session(),false)
 or not coalesce(kpm_private.clinical_ready(h),false)
 or not coalesce(kpm_private.subscription_read_allowed(h),false)
 or not exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=auth.uid() and m.role='patient' and m.active)
 or not exists(select 1 from public.patient_accounts pa where pa.hospital_id=h and pa.user_id=auth.uid())
 then raise exception 'Authorized patient records unavailable' using errcode='42501';end if;
 if report_ids is null or cardinality(report_ids)>250 then raise exception 'Select up to 250 loaded report IDs';end if;
 return coalesce((select jsonb_agg(r.id order by r.created_at desc,r.id) from public.reports r
 join kpm_private.physio_course_report_bindings b on b.hospital_id=r.hospital_id and b.report_id=r.id
 join kpm_private.physio_courses cr on cr.hospital_id=b.hospital_id and cr.id=b.course_id and cr.patient_id=r.patient_id
 where r.hospital_id=h and r.id=any(report_ids) and r.released and r.cancelled_at is null
 and kpm_private.is_patient(h,r.patient_id) and kpm_private.report_access(r.object_path,false)),'[]'::jsonb);
end;$f$;
create or replace function public.kpm_my_released_physio_report_ids(h uuid,report_ids uuid[]) returns jsonb
language sql stable security invoker set search_path='' as $f$select kpm_private.my_released_physio_report_ids(h,report_ids)$f$;
revoke all on function kpm_private.my_released_physio_report_ids(uuid,uuid[]),public.kpm_my_released_physio_report_ids(uuid,uuid[]) from public,anon,authenticated;
grant execute on function kpm_private.my_released_physio_report_ids(uuid,uuid[]),public.kpm_my_released_physio_report_ids(uuid,uuid[]) to authenticated;
