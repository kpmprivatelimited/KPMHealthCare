-- Production release workflow: no approvals or activations are created by installation.
create table kpm_private.release_document_templates (
 key text primary key, position integer not null unique, version integer not null check(version>0),
 title text not null, body text not null
);
insert into kpm_private.release_document_templates values
('security',1,1,'Security review','KPM Health Care | Security review
Purpose: Verify access controls and operational security before processing real records.
Hospital responsibilities: confirm named administrators and staff, verified identities, least-privilege role assignments, password and session controls, account recovery and revocation procedures; review second-factor availability and document the risks and compensating controls if disabled. Verify tenant isolation, report access restrictions and audit logging.
Required verification: dated security test results, assessor name and role, outstanding findings and their resolution. Do not include secrets or patient information.
Attestation: I am authorized to submit this evidence for my hospital and attest that the security checks were actually performed; unresolved material findings must be disclosed.'),
('privacy',2,1,'Privacy review','KPM Health Care | Privacy review
Purpose: Confirm the hospital has reviewed the handling of patient and employee information.
Hospital responsibilities: identify the authorized privacy contact, purposes of collection and access, patient notice and applicable consent or lawful basis; establish access request, correction, retention, deletion, incident response, and restricted sharing procedures. Review the hosting, backups and any service providers with the responsible privacy reviewer.
Required verification: dated privacy review, reviewer and role, approved policies and documented remediation, without including real patient or employee records.
Attestation: I confirm this evidence accurately represents the review. This form is not a substitute for any required legal or regulatory review.'),
('recovery',3,1,'Backup and recovery verification','KPM Health Care | Backup and recovery verification
Purpose: Confirm an encrypted backup can be recovered, not merely exported.
Hospital responsibilities: identify backup owner, schedule, retention and protected key custody. Provide database and private report-storage encrypted backup evidence and an independent restore test in an isolated environment. Verify object integrity, record consistency, restore timing and access restrictions. Document recovery and escalation arrangements.
Required verification: dated successful backup and restore results for both database and reports, reviewer name, integrity checks and limitations. Do not upload recovery keys, passwords or patient records.
Attestation: I confirm that the submitted evidence demonstrates an actual tested recovery; a backup-only run is insufficient.'),
('clinical',4,1,'Clinical acceptance','KPM Health Care | Clinical acceptance
Purpose: Obtain acceptance from the hospital clinical lead and authorized administrator before clinical use.
Hospital responsibilities: test registration, appointments, consultations, prescriptions, lab, pharmacy, follow-ups, medical reports, patient access and notifications against hospital workflows using non-patient test data. Verify role restrictions, report correctness, safety escalation, downtime procedures and training. Document the current limitations: no check-in/triage, partial/repeat dispensing not supported, in-app reminders generated on page load; verify all workflows relied on in practice.
Required verification: dated clinical acceptance, clinical lead identity and role, scenarios and outcomes, known limitations and agreed remediation.
Attestation: I confirm the hospital clinical lead has completed the stated acceptance and limitations review.'),
('billing',5,1,'Billing reconciliation','KPM Health Care | Billing reconciliation
Purpose: Confirm billing and manual payment verification match the hospital accounting process.
Hospital responsibilities: reconcile test invoices, amounts, receipts, outstanding balances, manual UPI references, duplicate prevention and audit records against the authorized ledger. Define reconciliation, exception handling and accounting approval. Review single-line billing and unavailable official tax receipts, credits and refunds before use.
Required verification: dated reconciliation totals, finance reviewer and role, discrepancies and resolutions, with no account credentials or patient-identifiable information.
Attestation: I confirm the reconciliation was performed and material discrepancies were resolved or disclosed.');
alter table kpm_private.release_document_templates enable row level security;
revoke all on kpm_private.release_document_templates from public,anon,authenticated;

create table kpm_private.release_document_submissions (
 id uuid primary key default gen_random_uuid(),
 hospital_id uuid not null references public.hospitals(id),
 key text not null references kpm_private.release_document_templates(key),
 version integer not null, title text not null, body text not null,
 signer_id uuid not null, signer_email text not null, signer_name text not null,
 signature_path text not null unique, evidence_path text not null unique, evidence_reference text not null,
 signed_at timestamptz not null default now(), submitted_at timestamptz,
 status text not null default 'draft' check(status in ('draft','submitted','approved','returned')),
 reviewed_by uuid, reviewed_at timestamptz, review_note text,
 check(signature_path<>evidence_path)
);
create unique index release_one_current_doc on kpm_private.release_document_submissions(hospital_id,key) where status<>'returned';
create index release_docs_hospital on kpm_private.release_document_submissions(hospital_id,key,signed_at desc);
alter table kpm_private.release_document_submissions enable row level security;
revoke all on kpm_private.release_document_submissions from public,anon,authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('kpm-release-documents','kpm-release-documents',false,5242880,array['application/pdf','image/png','image/jpeg']);

-- All authorization derives from the current verified account and recorded onboarding.
create function kpm_private.release_document_actor(h uuid) returns text
language plpgsql stable security definer set search_path='' as $f$
declare actor uuid:=auth.uid();
begin
 if actor is null or h is null or not kpm_private.portal_session_verified()
 or not exists(select 1 from auth.users u join auth.sessions s on s.user_id=u.id
  where u.id=actor and s.id::text=auth.jwt()->>'session_id'
  and (s.not_after is null or s.not_after>now()) and u.email_confirmed_at is not null
  and coalesce(u.encrypted_password,'')<>'' and not coalesce(u.is_anonymous,false) and u.deleted_at is null
  and (u.banned_until is null or u.banned_until<=now())
  and coalesce(u.raw_app_meta_data->>'kpm_password_pending','false')<>'true') then return null; end if;
 if not exists(select 1 from public.hospitals where id=h) then return null;end if;
 if exists(select 1 from public.platform_admins where user_id=actor) then return 'super';end if;
 if exists(select 1 from public.memberships m where m.hospital_id=h and m.user_id=actor and m.role='hospital_admin')
 and coalesce((select a.operation='APPROVE' from public.audit_events a
   where a.hospital_id=h and a.record_id=actor::text and a.entity='hospital_admin_onboarding'
   order by a.id desc limit 1),false) then return 'hospital';end if;
 return null;
end;$f$;
revoke all on function kpm_private.release_document_actor(uuid) from public,anon,authenticated;

create function kpm_private.release_document_file(path text, writing boolean) returns boolean
language plpgsql stable security definer set search_path='' as $f$
declare h uuid; who text;
begin
 if path is null or path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|png|jpg)$' then return false;end if;
 begin h:=split_part(path,'/',1)::uuid; exception when invalid_text_representation then return false;end;
 who:=kpm_private.release_document_actor(h);
 if writing then
  return coalesce(who='hospital' and split_part(path,'/',2)=auth.uid()::text
   and not exists(select 1 from kpm_private.clinical_release_approvals where hospital_id=h),false);
 end if;
 return coalesce(who='super' and exists(select 1 from kpm_private.release_document_submissions d
  where d.hospital_id=h and d.submitted_at is not null and path in(d.signature_path,d.evidence_path)),false);
end;$f$;
revoke all on function kpm_private.release_document_file(text,boolean) from public,anon,authenticated;
grant execute on function kpm_private.release_document_file(text,boolean) to authenticated;
create policy release_document_upload on storage.objects for insert to authenticated
 with check(bucket_id='kpm-release-documents' and kpm_private.release_document_file(name,true));
create policy release_document_read on storage.objects for select to authenticated
 using(bucket_id='kpm-release-documents' and kpm_private.release_document_file(name,false));
-- Defensive restrictive rules also apply if unrelated storage policies are added later.
create policy release_document_restrict_read on storage.objects as restrictive for select to authenticated
 using(bucket_id<>'kpm-release-documents' or kpm_private.release_document_file(name,false));
create policy release_document_restrict_upload on storage.objects as restrictive for insert to authenticated
 with check(bucket_id<>'kpm-release-documents' or kpm_private.release_document_file(name,true));
create policy release_document_no_update on storage.objects as restrictive for update to authenticated
 using(bucket_id<>'kpm-release-documents') with check(bucket_id<>'kpm-release-documents');
create policy release_document_no_delete on storage.objects as restrictive for delete to authenticated
 using(bucket_id<>'kpm-release-documents');

create function kpm_private.release_document_workflow(h uuid,op text, payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare who text; actor uuid:=auth.uid(); tmpl kpm_private.release_document_templates%rowtype;
 doc kpm_private.release_document_submissions%rowtype; signpath text; evidencepath text; note text;
 signer text; ref text; locked boolean; result jsonb; target uuid;
begin
 who:=kpm_private.release_document_actor(h);
 if who is null then raise exception 'Verified onboarding administrator required' using errcode='42501';end if;
 -- Serialize all writes per hospital; list is read-only.
 if op<>'list' then perform 1 from public.hospitals where id=h for update;end if;
 select exists(select 1 from kpm_private.clinical_release_approvals where hospital_id=h) into locked;
 if op='list' then
  select jsonb_build_object('mode',who,'released',locked,'hospital',(select name from public.hospitals where id=h),
   'documents',coalesce(jsonb_agg(jsonb_build_object('key',t.key,'title',t.title,'body',t.body,'version',t.version,
    'status',coalesce(d.status,'pending'),'id',d.id,'signer',d.signer_name,'signed_at',d.signed_at,
    'submitted_at',d.submitted_at,'review_note',d.review_note,'reviewed_at',d.reviewed_at,
    'signer_email',case when who='super' then d.signer_email end,
    'signature_path',case when who='super' then d.signature_path end,
    'evidence_path',case when who='super' then d.evidence_path end,
    'evidence_reference',case when who='super' then d.evidence_reference end,
    'signed_body',case when who='super' then d.body end,
    'signed_version',case when who='super' then d.version end) order by t.position),'[]'::jsonb))
  into result from kpm_private.release_document_templates t
  left join lateral(select * from kpm_private.release_document_submissions s
    where s.hospital_id=h and s.key=t.key and (who='hospital' or s.submitted_at is not null)
    order by (s.status<>'returned') desc,s.signed_at desc,s.id desc limit 1)d on true;
  return result;
 end if;
 if locked then raise exception 'Release already recorded; changes are locked' using errcode='42501';end if;
 if op='save' and who='hospital' then
  select * into tmpl from kpm_private.release_document_templates where key=payload->>'key';
  if not found or payload->>'version' is distinct from tmpl.version::text or payload->>'consent' is distinct from 'true' then raise exception 'Review and accept the current document';end if;
  signer:=btrim(coalesce(payload->>'signer','')); ref:=btrim(coalesce(payload->>'reference',''));
  signpath:=payload->>'signature_path'; evidencepath:=payload->>'evidence_path';
  if length(signer) not between 3 and 120 or length(ref) not between 10 and 1000 or signpath is null or evidencepath is null
   or signpath=evidencepath or exists(select 1 from kpm_private.release_document_submissions where signature_path in(signpath,evidencepath) or evidence_path in(signpath,evidencepath)) or not kpm_private.release_document_file(signpath,true) or not kpm_private.release_document_file(evidencepath,true)
   or not exists(select 1 from storage.objects where bucket_id='kpm-release-documents' and name=signpath and owner_id=actor::text)
   or not exists(select 1 from storage.objects where bucket_id='kpm-release-documents' and name=evidencepath and owner_id=actor::text)
   then raise exception 'Provide a signer, reference and both uploaded attachments';end if;
  if exists(select 1 from kpm_private.release_document_submissions s where s.hospital_id=h and s.key=tmpl.key and s.status in ('submitted','approved')) then raise exception 'Document already submitted; refresh status';end if;
  update kpm_private.release_document_submissions set status='returned',review_note='Draft replaced before submission' where hospital_id=h and key=tmpl.key and status='draft';
  insert into kpm_private.release_document_submissions(hospital_id,key,version,title,body,signer_id,signer_email,signer_name,signature_path,evidence_path,evidence_reference)
  values(h,tmpl.key,tmpl.version,tmpl.title,tmpl.body,actor,(select email from auth.users where id=actor),signer,signpath,evidencepath,ref);
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'clinical_release_documents','SAVE',tmpl.key);
 elsif op='submit' and who='hospital' then
  if (select count(*) from kpm_private.release_document_submissions s join kpm_private.release_document_templates t on t.key=s.key and t.version=s.version where s.hospital_id=h and s.status in ('draft','submitted','approved'))<>5
  or not exists(select 1 from kpm_private.release_document_submissions where hospital_id=h and status='draft') then raise exception 'Complete all five documents before submitting';end if;
  update kpm_private.release_document_submissions set status='submitted',submitted_at=now() where hospital_id=h and status='draft';
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'clinical_release_documents','SUBMIT',h::text);
 elsif op in ('approve','return') and who='super' then
  note:=btrim(coalesce(payload->>'note',''));
  if length(note) not between 10 and 1000 then raise exception 'Provide a review note and evidence verification';end if;
  select * into doc from kpm_private.release_document_submissions where id=(payload->>'id')::uuid and hospital_id=h and status='submitted' for update;
  if not found or doc.signer_id=actor then raise exception 'Submitted document or independent reviewer unavailable' using errcode='42501';end if;
  update kpm_private.release_document_submissions set status=case when op='approve' then 'approved' else 'returned' end,
   reviewed_by=actor,reviewed_at=now(),review_note=note where id=doc.id;
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'clinical_release_documents',upper(op),doc.id::text);
 elsif op='finalize' and who='super' then
  if payload->>'confirm' is distinct from 'true' or (select count(*) from kpm_private.release_document_submissions s join kpm_private.release_document_templates t on t.key=s.key and t.version=s.version where hospital_id=h and status='approved' and reviewed_by is not null and reviewed_by<>signer_id)<>5 then
   raise exception 'Five independently checked documents and final confirmation are required' using errcode='42501';end if;
  -- Every signing administrator must remain eligible; the existing gate checks identity and recorded onboarding.
  insert into kpm_private.clinical_release_approvals(hospital_id,approved_by,security_reviewed,privacy_reviewed,recovery_tested,clinical_accepted,billing_reconciled)
   values(h,actor,true,true,true,true,true);
  perform kpm_private.hospital_access_control(h,true,(select active from public.hospitals where id=h));
  for target in select distinct signer_id from kpm_private.release_document_submissions where hospital_id=h and status='approved' loop
   perform kpm_private.activate_clinical_admin(h,target);
  end loop;
  insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'clinical_release_documents','FINAL_APPROVE',h::text);
 else raise exception 'Action unavailable for this account' using errcode='42501';end if;
 return jsonb_build_object('ok',true);
end;$f$;
revoke all on function kpm_private.release_document_workflow(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function kpm_private.release_document_workflow(uuid,text,jsonb) to authenticated;
create function public.kpm_release_document_workflow(h uuid,op text,payload jsonb) returns jsonb
 language sql security invoker set search_path='' as $f$ select kpm_private.release_document_workflow(h,op,payload) $f$;
revoke all on function public.kpm_release_document_workflow(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.kpm_release_document_workflow(uuid,text,jsonb) to authenticated;
