-- Reusable hospital-local pharmacy categories and safe, enumerated line-icon keys.
-- No existing batches or stock movement records are rewritten.
create table kpm_private.pharmacy_categories (
 hospital_id uuid not null references public.hospitals(id),
 id uuid not null default gen_random_uuid(),
 category_name text not null check(char_length(category_name) between 1 and 80 and category_name=btrim(category_name) and category_name !~ '[[:cntrl:]]'),
 icon_key text not null check(icon_key in('tablet','capsule','liquid','injection','iv','kit','dressing','surgery','equipment','stethoscope','other')),
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now(),
 primary key(hospital_id,id)
);
create unique index pharmacy_category_unique_name on kpm_private.pharmacy_categories(hospital_id,lower(category_name));
alter table kpm_private.pharmacy_categories enable row level security;
revoke all on kpm_private.pharmacy_categories from public,anon,authenticated;

create function kpm_private.pharmacy_category_action(h uuid,op text,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare actor uuid:=auth.uid(); category_value text; icon_value text; new_id uuid;
 existing_row kpm_private.pharmacy_categories%rowtype;
begin
 if not kpm_private.clinical_ready(h) or not kpm_private.custom_module_allowed(h,'pharmacy')
 or not kpm_private.has_role(h,array['hospital_admin','pharmacist']::public.staff_role[])
 then raise exception 'Authorized pharmacy management role required' using errcode='42501';end if;
 if op='list' then
  return coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',category_name,'icon',icon_key) order by lower(category_name)) from kpm_private.pharmacy_categories where hospital_id=h),'[]'::jsonb);
 end if;
 if op is distinct from 'add' then raise exception 'Unsupported category action';end if;
 category_value:=btrim(coalesce(payload->>'name',''));
 icon_value:=coalesce(payload->>'icon','other');
 if char_length(category_value) not between 1 and 80 or category_value ~ '[[:cntrl:]]'
 or icon_value not in('tablet','capsule','liquid','injection','iv','kit','dressing','surgery','equipment','stethoscope','other')
 then raise exception 'Enter a category name (1–80 characters) and supported icon';end if;
 if lower(category_value) in('medicine — tablet','medicine — capsule','medicine — liquid','injection','iv fluid / glucose','medical kit','dressing / consumable','surgical supply','equipment / disposable','other')
 then raise exception 'This built-in category already exists';end if;
 -- Serialize additions within the hospital for limits and case-insensitive duplicate checks.
 perform 1 from public.hospitals where id=h for update;
 select * into existing_row from kpm_private.pharmacy_categories where hospital_id=h and lower(category_name)=lower(category_value);
 if found then
  if existing_row.icon_key<>icon_value then raise exception 'Category name already exists; select the existing category';end if;
  return jsonb_build_object('id',existing_row.id,'name',existing_row.category_name,'icon',existing_row.icon_key,'already_exists',true);
 end if;
 if (select count(*) from kpm_private.pharmacy_categories where hospital_id=h)>=200 then raise exception 'Hospital custom category limit reached';end if;
 insert into kpm_private.pharmacy_categories(hospital_id,category_name,icon_key,created_by) values(h,category_value,icon_value,actor) returning id into new_id;
 insert into public.audit_events(hospital_id,actor_id,entity,operation,record_id) values(h,actor,'pharmacy_categories','ADD',new_id::text);
 return jsonb_build_object('id',new_id,'name',category_value,'icon',icon_value);
end;$f$;
revoke all on function kpm_private.pharmacy_category_action(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function kpm_private.pharmacy_category_action(uuid,text,jsonb) to authenticated;
create function public.kpm_pharmacy_categories(h uuid,op text,payload jsonb) returns jsonb language sql security invoker set search_path='' as $f$
 select kpm_private.pharmacy_category_action(h,op,payload)
$f$;
revoke all on function public.kpm_pharmacy_categories(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.kpm_pharmacy_categories(uuid,text,jsonb) to authenticated;
