-- Optional uploads; a verified signer, attestation and at least one verification identifier remain mandatory.
alter table kpm_private.release_document_submissions alter column signature_path drop not null, alter column evidence_path drop not null;
create or replace function kpm_private.release_document_workflow(h uuid,op text, payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare who text; actor uuid:=auth.uid(); tmpl kpm_private.release_document_templates%rowtype;
 doc kpm_private.release_document_submissions%rowtype; draft kpm_private.release_document_submissions%rowtype; signpath text; evidencepath text; note text;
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
    'evidence_reference',case when who='super' or (who='hospital' and d.status='draft' and d.signer_id=actor) then d.evidence_reference end,
    'has_signature',coalesce(d.signature_path is not null,false),'has_evidence',coalesce(d.evidence_path is not null,false),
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
  signpath:=nullif(payload->>'signature_path',''); evidencepath:=nullif(payload->>'evidence_path','');
  if length(signer) not between 2 and 120 or length(ref) not between 2 and 1000
   or (signpath is not null and evidencepath is not null and signpath=evidencepath)
   or exists(select 1 from kpm_private.release_document_submissions where signature_path in(signpath,evidencepath) or evidence_path in(signpath,evidencepath))
   or (signpath is not null and (not kpm_private.release_document_file(signpath,true) or not exists(select 1 from storage.objects where bucket_id='kpm-release-documents' and name=signpath and owner_id=actor::text)))
   or (evidencepath is not null and (not kpm_private.release_document_file(evidencepath,true) or not exists(select 1 from storage.objects where bucket_id='kpm-release-documents' and name=evidencepath and owner_id=actor::text)))
   then raise exception 'Provide your authorized signer name and any one verification reference, date or reviewer; attachments are optional but must be valid';end if;
  if exists(select 1 from kpm_private.release_document_submissions s where s.hospital_id=h and s.key=tmpl.key and s.status in ('submitted','approved')) then raise exception 'Document already submitted; refresh status';end if;
  select * into draft from kpm_private.release_document_submissions where hospital_id=h and key=tmpl.key and status='draft' for update;
  if found and draft.signer_id=actor then
   update kpm_private.release_document_submissions set version=tmpl.version,title=tmpl.title,body=tmpl.body,signer_name=signer,
    signer_email=(select email from auth.users where id=actor), signed_at=now(), evidence_reference=ref,
    signature_path=coalesce(signpath,draft.signature_path),evidence_path=coalesce(evidencepath,draft.evidence_path)
    where id=draft.id;
  else
   update kpm_private.release_document_submissions set status='returned',review_note='Draft replaced before submission' where hospital_id=h and key=tmpl.key and status='draft';
   insert into kpm_private.release_document_submissions(hospital_id,key,version,title,body,signer_id,signer_email,signer_name,signature_path,evidence_path,evidence_reference)
   values(h,tmpl.key,tmpl.version,tmpl.title,tmpl.body,actor,(select email from auth.users where id=actor),signer,signpath,evidencepath,ref);
  end if;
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
